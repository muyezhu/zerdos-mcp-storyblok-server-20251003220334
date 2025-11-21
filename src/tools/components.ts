import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { 
  handleApiResponse, 
  getManagementHeaders, 
  buildManagementUrl,
  createPaginationParams,
  addOptionalParams
} from "../utils/api";

export function registerComponentTools(server: McpServer) {
  // Fetch components
  server.tool(
    "fetch-components",
    "Fetches components from Storyblok space, with optional filtering and response shaping.",
    {
      component_summary: z.boolean().optional().describe("If true, return only component names, IDs, and display_names."),
      include_schema_details: z.boolean().optional().default(true).describe("If false, exclude the detailed 'schema' field (used if component_summary is false)."),
      filter_by_name: z.string().optional().describe("Filter components by name (case-insensitive substring match on 'name' or 'display_name').")
    },
    async (params) => {
      const { component_summary, include_schema_details, filter_by_name } = params;
      try {
        const endpointUrl = buildManagementUrl('/components');
        const response = await fetch(endpointUrl, { headers: getManagementHeaders() });
        const { data } = await handleApiResponse(response, endpointUrl);

        let components = data.components || [];

        // Apply filter_by_name
        if (filter_by_name) {
          const filterLower = filter_by_name.toLowerCase();
          components = components.filter((comp: any) =>
            (comp.name && comp.name.toLowerCase().includes(filterLower)) ||
            (comp.display_name && comp.display_name.toLowerCase().includes(filterLower))
          );
        }

        // Apply response shaping
        if (component_summary) {
          components = components.map((comp: any) => ({
            id: comp.id,
            name: comp.name,
            display_name: comp.display_name,
          }));
        } else if (!include_schema_details) {
          components = components.map((comp: any) => {
            const { schema, ...rest } = comp; // Destructure to omit schema
            return rest;
          });
        }

        // The original API call for all components returns an object like { components: [...] }
        // To maintain consistency or if the user expects that shape, we can return { components: components }
        // Or, if just the array is fine (more common for a "fetch list" type tool after processing):
        const finalResponseData = { components_count: components.length, components: components };

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(finalResponseData, null, 2)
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

  // Get specific component
  server.tool(
    "get-component",
    "Gets a specific component by ID",
    {
      id: z.string().describe("Component ID")
    },
    async ({ id }) => {
      try {
        const response = await fetch(
          buildManagementUrl(`/components/${id}`),
          { headers: getManagementHeaders() }
        );

        const { data } = await handleApiResponse(response, buildManagementUrl(`/components/${id}`));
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

  // Create component
  server.tool(
    "create-component",
    "Creates a new component (block) in Storyblok",
    {
      name: z.string().describe("Component name"),
      display_name: z.string().optional().describe("Display name for the component"),
      schema: z.record(z.unknown()).describe("Component schema definition"),
      is_root: z.boolean().optional().describe("Whether this is a root component (default: false)"),
      is_nestable: z.boolean().optional().describe("Whether this component can be nested (default: true)")
    },
    async ({ name, display_name, schema, is_root = false, is_nestable = true }) => {
      try {
        const componentData = {
          component: {
            name,
            display_name: display_name || name,
            schema,
            is_root,
            is_nestable
          }
        };

        const response = await fetch(
          buildManagementUrl('/components'),
          {
            method: 'POST',
            headers: getManagementHeaders(),
            body: JSON.stringify(componentData)
          }
        );

        const { data } = await handleApiResponse(response, buildManagementUrl('/components'));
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

  // Update component
  server.tool(
    "update-component",
    "Updates an existing component in Storyblok",
    {
      id: z.string().describe("Component ID"),
      name: z.string().optional().describe("Component name"),
      display_name: z.string().optional().describe("Display name for the component"),
      schema: z.record(z.unknown()).optional().describe("Component schema definition"),
      is_root: z.boolean().optional().describe("Whether this is a root component"),
      is_nestable: z.boolean().optional().describe("Whether this component can be nested")
    },
    async ({ id, name, display_name, schema, is_root, is_nestable }) => {
      try {
        const updateData: Record<string, unknown> = {};
        if (name !== undefined) updateData.name = name;
        if (display_name !== undefined) updateData.display_name = display_name;
        if (schema !== undefined) updateData.schema = schema;
        if (is_root !== undefined) updateData.is_root = is_root;
        if (is_nestable !== undefined) updateData.is_nestable = is_nestable;

        const componentData = { component: updateData };

        const response = await fetch(
          buildManagementUrl(`/components/${id}`),
          {
            method: 'PUT',
            headers: getManagementHeaders(),
            body: JSON.stringify(componentData)
          }
        );

        const { data } = await handleApiResponse(response, buildManagementUrl(`/components/${id}`));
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

  // Delete component
  server.tool(
    "delete-component",
    "Deletes a component from Storyblok",
    {
      id: z.string().describe("Component ID")
    },
    async ({ id }) => {
      try {
        const response = await fetch(
          buildManagementUrl(`/components/${id}`),
          {
            method: 'DELETE',
            headers: getManagementHeaders()
          }
        );

        await handleApiResponse(response, buildManagementUrl(`/components/${id}`));
        return {
          content: [
            {
              type: "text",
              text: `Component ${id} has been successfully deleted.`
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

  server.tool(
    "get-component-usage",
    "Finds all stories where a specific component is used, including as a nested component. WARNING: This can be slow on spaces with many stories.",
    {
      component_name: z.string().describe("The name of the component to search for."),
      content_status: z.enum(["draft", "published"]).optional().default("draft").describe("The content version to search in (draft or published). 'both' is not supported due to performance concerns."),
    },
    async ({ component_name, content_status }) => {
      try {
        const responseMessages = [];
        const usedInStories = [];
        let currentPage = 1;
        const perPage = 100; // Max per page
        let totalStories = 0;
        let fetchedAll = false;

        const findComponentInBody = (body: any, targetComponent: string): boolean => {
          if (Array.isArray(body)) {
            return body.some(item => findComponentInBody(item, targetComponent));
          }
          if (typeof body === 'object' && body !== null) {
            if (body.component === targetComponent) {
              return true;
            }
            return Object.values(body).some(value => findComponentInBody(value, targetComponent));
          }
          return false;
        };
        
        responseMessages.push(`Starting search for component '${component_name}' in '${content_status}' stories...`);

        while (!fetchedAll) {
          const endpointPath = '/stories';
          const urlParams = createPaginationParams(currentPage, perPage);
          addOptionalParams(urlParams, {
            version: content_status,
            with_content: 1,
          });

          const fullUrl = `${buildManagementUrl(endpointPath)}?${urlParams}`;
          const response = await fetch(fullUrl, { headers: getManagementHeaders() });
          const { data, pagination } = await handleApiResponse(response, fullUrl);

          const stories = data.stories || [];
          if (currentPage === 1) {
            totalStories = (pagination as { total?: number }).total || 0;
            if (totalStories > 500) {
                 responseMessages.push(`Warning: The space contains ${totalStories} stories. This operation may be slow and consume significant resources.`);
            }
          }
          
          for (const story of stories) {
            if (story.content && findComponentInBody(story.content, component_name)) {
              usedInStories.push({
                id: story.id,
                name: story.name,
                slug: story.full_slug,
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
        
        responseMessages.push(`Search complete. Found ${usedInStories.length} stories using '${component_name}'.`);

        return {
          content: [{
            type: "text",
            text: JSON.stringify({
              messages: responseMessages,
              component_usage_count: usedInStories.length,
              stories: usedInStories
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

// Helper function to get a component's schema by its name
export async function getComponentSchemaByName(componentName: string, spaceId?: string): Promise<Record<string, unknown> | null> {
  // If spaceId is provided, it implies a more complex setup, possibly different credentials.
  // For now, this example assumes it uses the primary configured space.
  // A real implementation might need to handle different Storyblok clients if spaceId implies different tokens.
  if (spaceId) {
  }

  const endpoint = buildManagementUrl('/components');
  const response = await fetch(endpoint, { headers: getManagementHeaders() });
  const { data } = await handleApiResponse(response, endpoint);

  if (data && data.components && Array.isArray(data.components)) {
    const foundComponent = data.components.find((comp: any) => comp.name === componentName);
    if (foundComponent) {
      return foundComponent.schema || null; // Return the schema object
    }
  }
  return null;
}
