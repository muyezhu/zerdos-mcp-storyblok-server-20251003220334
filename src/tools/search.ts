import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { 
  handleApiResponse, 
  getContentHeaders, 
  buildContentUrl,
  createPaginationParams,
  addOptionalParams
} from "../utils/api";
import { config } from '../config/index';
import type { SearchParams } from '../types/index';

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

  // Unified content search tool
  server.tool(
    "search-content",
    "Powerful unified search tool that can search within story content, not just names/slugs",
    {
      query: z.string().describe("Search query to find in story content"),
      content_types: z.array(z.string()).optional().describe("Array of content types/component names to filter by"),
      fields: z.array(z.string()).optional().describe("Specific content fields to search within (e.g., ['content.title', 'content.description'])"),
      content_status: z.enum(["draft", "published", "both"]).optional().default("draft").describe("Search in draft, published, or both versions"),
      deep_content_search: z.boolean().optional().default(true).describe("Search within nested component content"),
      include_metadata: z.boolean().optional().default(false).describe("Include search match metadata in results"),
      summary_mode: z.boolean().optional().default(false).describe("Return condensed results"),
      page: z.number().optional().describe("Page number for pagination (default: 1)"),
      per_page: z.number().optional().describe("Number of results per page (default: 25, max: 100)"),
      sort_by: z.string().optional().describe("Sort field (e.g., 'relevance', 'created_at:desc', 'name:asc')")
    },
    async (params) => {
      try {
        const { 
          query, 
          content_types, 
          fields, 
          content_status = "draft", 
          deep_content_search = true,
          include_metadata = false,
          summary_mode = false,
          page = 1,
          per_page = 25,
          sort_by
        } = params;

        // Helper function to search within an object recursively
        const searchInObject = (obj: any, searchQuery: string, searchFields?: string[], path: string = ''): { found: boolean; matches: Array<{ field: string; value: string; context: string }> } => {
          const matches: Array<{ field: string; value: string; context: string }> = [];
          const lowerQuery = searchQuery.toLowerCase();
          
          const searchValue = (value: any, currentPath: string) => {
            if (typeof value === 'string' && value.toLowerCase().includes(lowerQuery)) {
              // Extract context around the match
              const index = value.toLowerCase().indexOf(lowerQuery);
              const start = Math.max(0, index - 50);
              const end = Math.min(value.length, index + searchQuery.length + 50);
              const context = value.substring(start, end);
              
              matches.push({
                field: currentPath,
                value: value,
                context: start > 0 ? '...' + context : context + (end < value.length ? '...' : '')
              });
              return true;
            }
            return false;
          };

          // If specific fields are provided, only search those
          if (searchFields && searchFields.length > 0) {
            for (const field of searchFields) {
              const parts = field.split('.');
              let current = obj;
              let currentPath = '';
              
              for (let i = 0; i < parts.length; i++) {
                const part = parts[i];
                currentPath = currentPath ? `${currentPath}.${part}` : part;
                
                if (current && typeof current === 'object' && part in current) {
                  if (i === parts.length - 1) {
                    // Last part - search the value
                    searchValue(current[part], currentPath);
                  } else {
                    current = current[part];
                  }
                } else {
                  break;
                }
              }
            }
          } else if (deep_content_search) {
            // Deep search through all fields
            const traverse = (value: any, currentPath: string) => {
              if (value === null || value === undefined) return;
              
              if (typeof value === 'string') {
                searchValue(value, currentPath);
              } else if (Array.isArray(value)) {
                value.forEach((item, index) => {
                  traverse(item, `${currentPath}[${index}]`);
                });
              } else if (typeof value === 'object') {
                Object.entries(value).forEach(([key, val]) => {
                  traverse(val, currentPath ? `${currentPath}.${key}` : key);
                });
              }
            };
            
            traverse(obj, path);
          }
          
          return { found: matches.length > 0, matches };
        };

        // Fetch stories based on content status
        const fetchStoriesForSearch = async (version: "draft" | "published") => {
          const urlParams = new URLSearchParams({
            token: config.publicToken,
            version: version,
            per_page: "100", // Get more stories for searching
            page: "1"
          });

          // Don't use search_term for initial filtering when fields are specified
          // as we need to search within specific fields client-side
          if (!fields || fields.length === 0) {
            // Only use search_term for general searches
            urlParams.set('search_term', query);
          }

          const url = `${buildContentUrl('/stories')}?${urlParams}`;
          const response = await fetch(url, { headers: getContentHeaders() });
          return handleApiResponse(response, url);
        };

        let allStories: any[] = [];
        
        // Fetch stories based on content status
        if (content_status === "both") {
          const [draftResponse, publishedResponse] = await Promise.all([
            fetchStoriesForSearch("draft"),
            fetchStoriesForSearch("published")
          ]);
          
          // Merge and deduplicate
          const storiesMap = new Map();
          (publishedResponse.stories || []).forEach((story: any) => storiesMap.set(story.id, story));
          (draftResponse.stories || []).forEach((story: any) => storiesMap.set(story.id, story));
          allStories = Array.from(storiesMap.values());
        } else {
          const response = await fetchStoriesForSearch(content_status);
          allStories = response.stories || [];
        }

        // Filter by content types if specified
        if (content_types && content_types.length > 0) {
          allStories = allStories.filter((story: any) => 
            content_types.includes(story.content?.component)
          );
        }

        // Perform deep content search
        const searchResults = allStories.map((story: any) => {
          const searchResult = searchInObject(
            story.content || story, 
            query, 
            fields,
            'content'
          );
          
          return {
            story,
            found: searchResult.found,
            matches: searchResult.matches
          };
        }).filter(result => result.found);

        // Sort results
        if (sort_by === 'relevance') {
          searchResults.sort((a, b) => b.matches.length - a.matches.length);
        } else if (sort_by && searchResults.length > 0) {
          // Apply other sorting
          const [field, direction] = sort_by.split(':');
          searchResults.sort((a, b) => {
            const aVal = a.story[field];
            const bVal = b.story[field];
            const compare = aVal > bVal ? 1 : aVal < bVal ? -1 : 0;
            return direction === 'desc' ? -compare : compare;
          });
        }

        // Pagination
        const startIndex = (page - 1) * per_page;
        const endIndex = startIndex + per_page;
        const paginatedResults = searchResults.slice(startIndex, endIndex);

        // Format results
        let formattedResults;
        if (summary_mode) {
          formattedResults = paginatedResults.map(result => ({
            id: result.story.id,
            name: result.story.name,
            slug: result.story.slug,
            full_slug: result.story.full_slug,
            component: result.story.content?.component,
            match_count: result.matches.length,
            ...(include_metadata && { first_match: result.matches[0] })
          }));
        } else {
          formattedResults = paginatedResults.map(result => ({
            story: result.story,
            ...(include_metadata && { 
              match_count: result.matches.length,
              matches: result.matches 
            })
          }));
        }

        const response = {
          query,
          content_status,
          total_results: searchResults.length,
          page,
          per_page,
          total_pages: Math.ceil(searchResults.length / per_page),
          results: formattedResults,
          search_metadata: {
            content_types_filter: content_types || [],
            fields_searched: fields || ['all'],
            deep_search: deep_content_search,
            stories_scanned: allStories.length
          }
        };

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(response, null, 2)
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
