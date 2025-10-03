import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  handleApiResponse,
  getContentHeaders,
  buildContentUrl,
  createPaginationParams,
  addOptionalParams,
  buildManagementUrl,
  getManagementHeaders
} from "../utils/api";
import { config } from '../config/index';
import type { SearchParams } from '../types/index';
import {
  determinePagination,
  encodeCursor,
  getValueByPath,
  transformStoryForResponse
} from '../utils/story';

export function registerSearchTools(server: McpServer) {
  // Search stories using Content Delivery API
  server.tool(
    "search-stories",
    "Search stories using the Content Delivery API with advanced filtering",
    {
      starts_with: z.string().optional().describe("Filter by story slug starting with this value"),
      by_uuids: z.string().optional().describe("Filter by comma-separated story UUIDs"),
      by_slugs: z.string().optional().describe("Filter by comma-separated story slugs"),
      excluding_slugs: z.string().optional().describe("Exclude stories with these comma-separated slugs"),
      with_tag: z.string().optional().describe("Filter by tag"),
      is_startpage: z.boolean().optional().describe("Filter for startpage stories"),
      sort_by: z.string().optional().describe("Sort field (e.g., 'created_at:desc', 'name:asc')"),
      search_term: z.string().optional().describe("Search term to filter stories"),
      filter_query: z.record(z.unknown()).optional().describe("Advanced filter query object"),
      page: z.number().optional().describe("Page number for pagination (default: 1)"),
      per_page: z.number().optional().describe("Number of stories per page (default: 25, max: 100)"),
      resolve_links: z.string().optional().describe("Resolve links ('story' or 'url')"),
      resolve_relations: z.string().optional().describe("Comma-separated list of component fields to resolve")
    },
    async (searchParams: SearchParams) => {
      try {
        const params = createPaginationParams(searchParams.page, searchParams.per_page);
        
        // Add token and version
        params.set('token', config.publicToken);
        params.set('version', 'draft');

        // Add optional parameters
        addOptionalParams(params, {
          starts_with: searchParams.starts_with,
          by_uuids: searchParams.by_uuids,
          by_slugs: searchParams.by_slugs,
          excluding_slugs: searchParams.excluding_slugs,
          with_tag: searchParams.with_tag,
          is_startpage: searchParams.is_startpage,
          sort_by: searchParams.sort_by,
          search_term: searchParams.search_term,
          resolve_links: searchParams.resolve_links,
          resolve_relations: searchParams.resolve_relations
        });

        // Handle filter_query object
        if (searchParams.filter_query) {
          Object.entries(searchParams.filter_query).forEach(([key, value]) => {
            params.append(`filter_query[${key}]`, String(value));
          });
        }

        const url = `${buildContentUrl('/stories')}?${params}`;
        const response = await fetch(
          url,
          { headers: getContentHeaders() }
        );

        const data = await handleApiResponse(response, url);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(data, null, 2)
            }
          ]
        };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Error: ${error instanceof Error ? error.message : String(error)}`
            }
          ]
        };
      }
    }
  );

  // Search within content using the Management API for deep inspection
  server.tool(
    "search-content",
    "Searches story content (including nested fields) with combined filters and lightweight responses.",
    {
      query: z.string().describe("Text to search for within stories."),
      content_status: z.enum(["draft", "published", "both"]).optional().describe("Which content version(s) to search."),
      content_types: z.array(z.string()).optional().describe("Restrict results to these component names."),
      search_fields: z.array(z.string()).optional().describe("Specific fields (dot notation) to search within."),
      fields: z.array(z.string()).optional().describe("Fields to include in the response."),
      field_filters: z.record(z.string()).optional().describe("Filter stories by specific content field values (dot notation)."),
      deep_content_search: z.boolean().optional().describe("Search nested content structures (default: true)."),
      case_sensitive: z.boolean().optional().describe("Perform case-sensitive matching (default: false)."),
      starts_with: z.string().optional().describe("Limit candidate stories by slug prefix."),
      by_slugs: z.string().optional().describe("Comma separated list of slugs to include."),
      excluding_slugs: z.string().optional().describe("Comma separated list of slugs to exclude."),
      sort_by: z.string().optional().describe("Sort order (e.g. 'created_at:desc')."),
      search_term: z.string().optional().describe("Apply Storyblok's search_term filter before content inspection."),
      page: z.number().optional().describe("Starting page when not using a cursor."),
      per_page: z.number().optional().describe("Items per page (default 25, max 100)."),
      cursor: z.string().optional().describe("Cursor token for pagination."),
      max_pages: z.number().optional().describe("Maximum number of pages to scan (default 3)."),
      max_results: z.number().optional().describe("Maximum number of matches to return."),
      summary_mode: z.boolean().optional().describe("Return condensed story information (default: true)."),
      return_match_paths: z.boolean().optional().describe("Include the matching paths/snippets in the response (default: true)."),
    },
    async (params) => {
      try {
        if (params.query.trim().length === 0) {
          return {
            isError: true,
            content: [{ type: "text", text: "Error: Query cannot be empty." }]
          };
        }

        const summaryMode = params.summary_mode ?? true;
        const outputFields = params.fields ?? [];
        const searchFields = params.search_fields ?? outputFields;
        const includeNested = params.deep_content_search ?? true;
        const caseSensitive = params.case_sensitive ?? false;
        const showMatchDetails = params.return_match_paths ?? true;
        const normalizedQuery = caseSensitive ? params.query : params.query.toLowerCase();
        const paginationState = determinePagination(params.page, params.per_page, params.cursor);
        const maxPages = Math.max(1, params.max_pages ?? 3);
        const maxResults = params.max_results && params.max_results > 0 ? params.max_results : undefined;

        const createSnippet = (value: string) => {
          const snippetRadius = 40;
          const haystack = caseSensitive ? value : value.toLowerCase();
          const index = haystack.indexOf(normalizedQuery);
          if (index === -1) {
            return value.length > 120 ? `${value.slice(0, 117)}...` : value;
          }
          const start = Math.max(0, index - snippetRadius);
          const end = Math.min(value.length, index + normalizedQuery.length + snippetRadius);
          const prefix = start > 0 ? '…' : '';
          const suffix = end < value.length ? '…' : '';
          return `${prefix}${value.slice(start, end)}${suffix}`;
        };

        const inspectValue = (value: unknown, path: string, allowDeep: boolean, matches: Array<{ path: string; snippet: string }>) => {
          if (value === null || value === undefined) return;

          if (typeof value === 'string') {
            const haystack = caseSensitive ? value : value.toLowerCase();
            if (haystack.includes(normalizedQuery)) {
              matches.push({ path, snippet: createSnippet(value) });
            }
            return;
          }

          if (typeof value === 'number' || typeof value === 'boolean') {
            const strValue = String(value);
            const haystack = caseSensitive ? strValue : strValue.toLowerCase();
            if (haystack.includes(normalizedQuery)) {
              matches.push({ path, snippet: strValue });
            }
            return;
          }

          if (!allowDeep) return;

          if (Array.isArray(value)) {
            value.forEach((item, index) => {
              inspectValue(item, `${path}[${index}]`, allowDeep, matches);
            });
            return;
          }

          if (typeof value === 'object') {
            Object.entries(value as Record<string, unknown>).forEach(([key, child]) => {
              inspectValue(child, `${path}.${key}`, allowDeep, matches);
            });
          }
        };

        const fetchStoriesForVersion = async (page: number, version?: "draft" | "published") => {
          const urlParams = createPaginationParams(page, paginationState.per_page);
          addOptionalParams(urlParams, {
            starts_with: params.starts_with,
            by_slugs: params.by_slugs,
            excluding_slugs: params.excluding_slugs,
            sort_by: params.sort_by,
            search_term: params.search_term,
            content_type: params.content_types && params.content_types.length === 1 ? params.content_types[0] : undefined,
            version,
          });

          urlParams.set('with_content', '1');

          const fullUrl = `${buildManagementUrl('/stories')}?${urlParams}`;
          const response = await fetch(fullUrl, { headers: getManagementHeaders() });
          return handleApiResponse(response, fullUrl);
        };

        let page = paginationState.page;
        let pagesScanned = 0;
        let hasMore = false;
        let totalCandidates = 0;
        const matches: Array<{ story: any; matchDetails: Array<{ path: string; snippet: string }> }> = [];

        const allowedContentTypes = params.content_types ? new Set(params.content_types) : null;

        while (pagesScanned < maxPages && (!maxResults || matches.length < maxResults)) {
          let draftResponse: any;
          let publishedResponse: any;
          let candidates: any[] = [];

          if (params.content_status === 'both') {
            [draftResponse, publishedResponse] = await Promise.all([
              fetchStoriesForVersion(page, 'draft'),
              fetchStoriesForVersion(page, 'published')
            ]);

            const storiesMap = new Map<number, any>();
            const pushStories = (storyList: any[]) => {
              storyList.forEach((story) => {
                if (!storiesMap.has(story.id)) {
                  storiesMap.set(story.id, story);
                } else {
                  storiesMap.set(story.id, { ...storiesMap.get(story.id), ...story });
                }
              });
            };

            pushStories(publishedResponse?.stories ?? []);
            pushStories(draftResponse?.stories ?? []);
            candidates = Array.from(storiesMap.values());
          } else {
            const response = await fetchStoriesForVersion(page, params.content_status);
            candidates = response?.stories ?? [];
            publishedResponse = response;
          }

          totalCandidates += candidates.length;

          if (allowedContentTypes && allowedContentTypes.size > 0) {
            candidates = candidates.filter((story) => allowedContentTypes.has(story?.content?.component ?? story?.content_type));
          }

          if (params.field_filters && Object.keys(params.field_filters).length > 0) {
            candidates = candidates.filter((story) => {
              return Object.entries(params.field_filters as Record<string, string>).every(([path, expectedValue]) => {
                const normalizedPath = path.startsWith('content.') ? path : `content.${path}`;
                const value = getValueByPath(story, normalizedPath);
                return value !== undefined && String(value) === expectedValue;
              });
            });
          }

          for (const story of candidates) {
            if (maxResults && matches.length >= maxResults) {
              break;
            }

            const matchDetails: Array<{ path: string; snippet: string }> = [];

            if (searchFields.length > 0) {
              searchFields.forEach((fieldPath) => {
                const value = getValueByPath(story, fieldPath);
                inspectValue(value, fieldPath, includeNested, matchDetails);
              });
            } else {
              inspectValue(story.name, 'name', false, matchDetails);
              inspectValue(story.slug, 'slug', false, matchDetails);
              inspectValue(story.full_slug, 'full_slug', false, matchDetails);
              inspectValue(story.content, 'content', includeNested, matchDetails);
            }

            if (matchDetails.length > 0) {
              matches.push({ story, matchDetails });
            }
          }

          const pageHasMore = (() => {
            if (params.content_status === 'both') {
              const draftCount = draftResponse?.stories?.length ?? 0;
              const publishedCount = publishedResponse?.stories?.length ?? 0;
              return draftCount === paginationState.per_page || publishedCount === paginationState.per_page;
            }
            return (publishedResponse?.stories?.length ?? 0) === paginationState.per_page;
          })();

          pagesScanned += 1;
          page += 1;

          if (!pageHasMore) {
            hasMore = false;
            break;
          }

          hasMore = true;

          if (maxResults && matches.length >= maxResults) {
            break;
          }
        }

        const nextCursor = hasMore ? encodeCursor({ page, per_page: paginationState.per_page }) : null;

        const results = matches.map((match) => {
          const entry: Record<string, unknown> = {
            story: transformStoryForResponse(match.story, { fields: outputFields, summaryMode }),
            match_count: match.matchDetails.length,
          };

          if (showMatchDetails) {
            entry.matches = match.matchDetails;
          }

          return entry;
        });

        const responseMetadata = {
          query: params.query,
          content_status: params.content_status ?? 'draft',
          content_types: params.content_types ?? null,
          summary_mode: summaryMode,
          output_fields: outputFields.length > 0 ? outputFields : null,
          search_fields: searchFields.length > 0 ? searchFields : null,
          deep_content_search: includeNested,
          case_sensitive: caseSensitive,
          total_candidates: totalCandidates,
          results_returned: results.length,
          pagination: {
            page: paginationState.page,
            per_page: paginationState.per_page,
            cursor_provided: paginationState.fromCursor,
            applied_cursor: paginationState.rawCursor ?? null,
            next_cursor: nextCursor,
            has_next_page: Boolean(nextCursor),
            max_pages_scanned: pagesScanned,
          },
          filters: {
            starts_with: params.starts_with,
            by_slugs: params.by_slugs,
            excluding_slugs: params.excluding_slugs,
            sort_by: params.sort_by,
            search_term: params.search_term,
            field_filters: params.field_filters ?? null,
          },
        };

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                responseMetadata,
                results,
              }, null, 2)
            }
          ]
        };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Error: ${error instanceof Error ? error.message : String(error)}`
            }
          ]
        };
      }
    }
  );

  // Get story by slug using Content Delivery API
  server.tool(
    "get-story-by-slug",
    "Gets a story by its slug using the Content Delivery API",
    {
      slug: z.string().describe("Story slug (full path)"),
      resolve_links: z.string().optional().describe("Resolve links ('story' or 'url')"),
      resolve_relations: z.string().optional().describe("Comma-separated list of component fields to resolve"),
      version: z.enum(['draft', 'published']).optional().describe("Content version (default: draft)")
    },
    async ({ slug, resolve_links, resolve_relations, version = 'draft' }) => {
      try {
        const params = new URLSearchParams({
          token: config.publicToken,
          version
        });

        addOptionalParams(params, {
          resolve_links,
          resolve_relations
        });

        const url = `${buildContentUrl(`/stories/${slug}`)}?${params}`;
        const response = await fetch(
          url,
          { headers: getContentHeaders() }
        );

        const data = await handleApiResponse(response, url);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(data, null, 2)
            }
          ]
        };
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `Error: ${error instanceof Error ? error.message : String(error)}`
            }
          ]
        };
      }
    }
  );
}
