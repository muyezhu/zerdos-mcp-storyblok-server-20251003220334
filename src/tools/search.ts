import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { 
  handleApiResponse, 
  getManagementHeaders, 
  buildManagementUrl,
  createPaginationParams,
  addOptionalParams
} from "../utils/api";

export function registerSearchTools(server: McpServer) {
  // Search stories using Content Delivery API
  server.tool(
    "search-content",
    "Performs a deep search within the content of stories, with powerful filtering options.",
    {
      query: z.string().describe("The text or value to search for within story content."),
      content_types: z.array(z.string()).optional().describe("Array of content types (component names) to filter by."),
      fields: z.array(z.string()).optional().describe("Specific content fields to search within (e.g., 'source_url', 'destination_url'). Searches all fields if not provided."),
      content_status: z.enum(["draft", "published"]).optional().default("draft").describe("The content version to search in."),
      deep_content_search: z.boolean().optional().default(false).describe("If true, recursively searches within nested components for the query."),
    },
    async ({ query, content_types, fields, content_status, deep_content_search }) => {
      try {
        const responseMessages = [];
        const matchingStories = [];
        let currentPage = 1;
        const perPage = 100;
        let totalStories = 0;
        let fetchedAll = false;

        const searchInValue = (value: any, searchTerm: string): boolean => {
          if (typeof value === 'string') {
            return value.includes(searchTerm);
          }
          if (typeof value === 'number' || typeof value === 'boolean') {
            return String(value) === searchTerm;
          }
          return false;
        };

        const findInBody = (body: any, searchTerm: string, targetFields?: string[], deepSearch?: boolean): boolean => {
          if (!body) return false;
          if (Array.isArray(body)) {
            return body.some(item => findInBody(item, searchTerm, targetFields, deepSearch));
          }
          if (typeof body === 'object' && body !== null) {
            for (const key in body) {
              if (body.hasOwnProperty(key)) {
                const value = body[key];
                if (targetFields && targetFields.length > 0) {
                  if (targetFields.includes(key) && searchInValue(value, searchTerm)) {
                    return true;
                  }
                } else {
                  if (searchInValue(value, searchTerm)) {
                    return true;
                  }
                }
                if (deepSearch && (typeof value === 'object' || Array.isArray(value))) {
                  if (findInBody(value, searchTerm, targetFields, deepSearch)) {
                    return true;
                  }
                }
              }
            }
          }
          return false;
        };
        
        responseMessages.push(`Starting content search for '${query}' in '${content_status}' stories...`);

        while (!fetchedAll) {
          const endpointPath = '/stories';
          const urlParams = createPaginationParams(currentPage, perPage);
          addOptionalParams(urlParams, {
            version: content_status,
            with_content: 1,
            ...(content_types && content_types.length > 0 && { content_type: content_types.join(',') })
          });

          const fullUrl = `${buildManagementUrl(endpointPath)}?${urlParams}`;
          const response = await fetch(fullUrl, { headers: getManagementHeaders() });
          const { data, pagination } = await handleApiResponse(response, fullUrl);

          const stories = data.stories || [];
          if (currentPage === 1) {
            totalStories = (pagination as { total?: number }).total || 0;
            if (totalStories > 500) {
              responseMessages.push(`Warning: The space contains ${totalStories} stories. This operation may be slow.`);
            }
          }

          for (const story of stories) {
            if (story.content && findInBody(story.content, query, fields, deep_content_search)) {
              matchingStories.push({
                id: story.id,
                name: story.name,
                slug: story.full_slug,
                content_type: story.content.component
              });
            }
          }
          
          if (totalStories > 0) {
            if ((currentPage * perPage) >= totalStories) {
              fetchedAll = true;
            }
          } else {
            if (stories.length < perPage) {
              fetchedAll = true;
            }
          }
          currentPage++;
        }
        
        responseMessages.push(`Search complete. Found ${matchingStories.length} matching stories.`);

        return {
          content: [{
            type: "text",
            text: JSON.stringify({
              messages: responseMessages,
              matches_found: matchingStories.length,
              stories: matchingStories
            }, null, 2)
          }]
        };

      } catch (error) {
        return {
          isError: true,
          content: [{
            type: "text",
            text: `Error: ${error instanceof Error ? error.message : String(error)}`
          }]
        };
      }
    }
  );
}