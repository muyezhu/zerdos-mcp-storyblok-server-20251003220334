import type { CursorState } from '../types/index';

/**
 * Normalize a path string to support both dot and bracket notation for arrays.
 */
function normalizePath(path: string): string[] {
  return path
    .replace(/\[(\w+)\]/g, '.$1')
    .split('.')
    .map(segment => segment.trim())
    .filter(segment => segment.length > 0);
}

/**
 * Safely access a nested value within an object using dot/bracket notation.
 */
export function getValueByPath(target: unknown, path: string): unknown {
  if (target === null || target === undefined) return undefined;
  if (!path) return target;

  const segments = normalizePath(path);
  let current: any = target;

  for (const segment of segments) {
    if (current === null || current === undefined) {
      return undefined;
    }

    const isArrayIndex = /^\d+$/.test(segment);
    if (isArrayIndex) {
      if (!Array.isArray(current)) return undefined;
      const index = Number(segment);
      if (index < 0 || index >= current.length) return undefined;
      current = current[index];
      continue;
    }

    if (typeof current !== 'object' || !Object.prototype.hasOwnProperty.call(current, segment)) {
      return undefined;
    }

    current = (current as any)[segment];
  }

  return current;
}

/**
 * Set a nested value on an object, creating objects/arrays as needed.
 */
export function setValueByPath(target: Record<string, unknown>, path: string, value: unknown): void {
  const segments = normalizePath(path);
  if (segments.length === 0) return;

  let current: any = target;
  segments.forEach((segment, index) => {
    const isLast = index === segments.length - 1;
    if (isLast) {
      current[segment] = value;
      return;
    }

    if (current[segment] === undefined || current[segment] === null || typeof current[segment] !== 'object') {
      current[segment] = {};
    }

    current = current[segment];
  });
}

/**
 * Derive the primary component/content type from a story.
 */
export function deriveStoryContentType(story: any): string | null {
  if (!story || typeof story !== 'object') return null;
  return story.content?.component ?? story.content_type ?? null;
}

/**
 * Provide a condensed summary of a story to reduce payload size.
 */
export function createStorySummary(story: any) {
  if (!story || typeof story !== 'object') return story;
  return {
    id: story.id,
    uuid: story.uuid,
    name: story.name,
    slug: story.slug,
    full_slug: story.full_slug,
    content_type: deriveStoryContentType(story),
    parent_id: story.parent_id,
    is_folder: story.is_folder,
    is_startpage: story.is_startpage,
    published_at: story.published_at,
    first_published_at: story.first_published_at,
    tag_list: story.tag_list,
    alternates: story.alternates,
    updated_at: story.updated_at,
    created_at: story.created_at,
    path: story.path,
    publish_at: story.publish_at,
    published: story.published,
  };
}

/**
 * Transform a story according to summary/field selection options.
 */
export function transformStoryForResponse(
  story: any,
  options: { fields?: string[]; summaryMode?: boolean } = {}
) {
  const { fields, summaryMode } = options;

  if (summaryMode) {
    const summary = { ...createStorySummary(story) };
    if ((story as any)?.validation) {
      (summary as any).validation = (story as any).validation;
    }

    if (!fields || fields.length === 0) {
      return summary;
    }

    const picked: Record<string, unknown> = {};
    for (const field of fields) {
      const value = getValueByPath(summary, field === 'content_type' ? 'content_type' : field);
      if (value !== undefined) {
        setValueByPath(picked, field, value);
      }
    }
    return picked;
  }

  if (!fields || fields.length === 0) {
    return story;
  }

  const base = { ...story };
  const derivedContentType = deriveStoryContentType(story);
  if (derivedContentType !== null && derivedContentType !== undefined) {
    (base as any).content_type = derivedContentType;
  }

  const picked: Record<string, unknown> = {};
  for (const field of fields) {
    const value = getValueByPath(base, field);
    if (value !== undefined) {
      setValueByPath(picked, field, value);
    }
  }

  return picked;
}

/**
 * Track pagination state for cursor-based navigation.
 */
export function decodeCursor(cursor?: string | null): CursorState | null {
  if (!cursor) return null;
  try {
    const decoded = Buffer.from(cursor, 'base64').toString('utf-8');
    const parsed = JSON.parse(decoded);
    if (
      parsed &&
      typeof parsed.page === 'number' &&
      !Number.isNaN(parsed.page) &&
      typeof parsed.per_page === 'number' &&
      !Number.isNaN(parsed.per_page)
    ) {
      return { page: parsed.page, per_page: parsed.per_page };
    }
  } catch (error) {
    return null;
  }
  return null;
}

export function encodeCursor(state: CursorState): string {
  return Buffer.from(JSON.stringify(state)).toString('base64');
}

export function determinePagination(
  page?: number,
  per_page?: number,
  cursor?: string
): CursorState & { fromCursor: boolean; rawCursor?: string } {
  const decoded = decodeCursor(cursor);
  if (decoded) {
    return { ...decoded, fromCursor: true, rawCursor: cursor ?? undefined };
  }

  return {
    page: page ?? 1,
    per_page: per_page ?? 25,
    fromCursor: false,
  };
}

/**
 * Locate component usage paths within a story's content structure.
 */
export function findComponentUsages(
  content: any,
  componentName: string,
  includeNested = true,
  currentPath = 'content',
  visited = new WeakSet<object>()
): string[] {
  if (!content || typeof content !== 'object') {
    if (Array.isArray(content)) {
      return [];
    }
    return [];
  }

  if (visited.has(content)) {
    return [];
  }
  visited.add(content);

  const matches: string[] = [];
  const component = (content as any).component;
  if (component === componentName) {
    matches.push(currentPath);
    if (!includeNested) {
      return matches;
    }
  }

  if (!includeNested) {
    return matches;
  }

  if (Array.isArray(content)) {
    content.forEach((item, index) => {
      matches.push(
        ...findComponentUsages(item, componentName, includeNested, `${currentPath}[${index}]`, visited)
      );
    });
    return matches;
  }

  Object.entries(content).forEach(([key, value]) => {
    if (key === 'component') return;
    const childPath = Array.isArray(value) ? `${currentPath}.${key}` : `${currentPath}.${key}`;
    matches.push(...findComponentUsages(value as any, componentName, includeNested, childPath, visited));
  });

  return matches;
}

/**
 * Determine whether a story uses a specific component.
 */
export function storyUsesComponent(
  story: any,
  componentName: string,
  includeNested = true
): { found: boolean; matches: string[] } {
  if (!story || typeof story !== 'object') {
    return { found: false, matches: [] };
  }

  if (!includeNested) {
    const topLevelMatch = story.content?.component === componentName;
    return { found: Boolean(topLevelMatch), matches: topLevelMatch ? ['content'] : [] };
  }

  const matches = findComponentUsages(story.content, componentName, includeNested);
  return { found: matches.length > 0, matches };
}
