// src/tools/index.ts

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerPingTool } from './ping';
import { registerStoryTools } from './stories';
import { registerReleaseTools } from './releases';
import { registerTagTools } from './tags';
import { registerAssetTools } from './assets';
import { registerComponentTools } from './components';
import { registerSearchTools } from './search';
import { registerSpaceTools } from './space';
import { registerMetaTools, ToolInfo } from './meta'; // Import ToolInfo

/**
 * Register all available tools with the MCP server
 */
export function registerAllTools(server: McpServer) {
  const registeredToolsInfo: ToolInfo[] = [];

  // Manually gather tool info for the 'list_tools' meta-tool.
  
  // System Tools
  registeredToolsInfo.push({ name: 'ping', description: 'Checks if the server is alive and responding.' });
  const listToolsInfo: ToolInfo = { name: 'list_tools', description: 'Lists all available tools with their names and descriptions.' };
  registeredToolsInfo.push(listToolsInfo);

  // Story Tools
  registeredToolsInfo.push({ name: 'fetch-stories', description: 'Fetches stories from Storyblok space with optional filtering and response shaping' });
  registeredToolsInfo.push({ name: 'fetch-stories-by-component', description: 'Fetches stories that use a specific component as their content type' });
  registeredToolsInfo.push({ name: 'get-story', description: 'Gets a specific story by ID or slug' });
  registeredToolsInfo.push({ name: 'create-story', description: 'Creates a new story in Storyblok' });
  registeredToolsInfo.push({ name: 'update-story', description: 'Updates an existing story in Storyblok' });
  registeredToolsInfo.push({ name: 'delete-story', description: 'Deletes a story from Storyblok' });
  registeredToolsInfo.push({ name: 'publish-story', description: 'Publishes a story in Storyblok' });
  registeredToolsInfo.push({ name: 'unpublish-story', description: 'Unpublishes a story in Storyblok' });
  registeredToolsInfo.push({ name: 'validate-story-content', description: "Validates a story's content against a component schema" });

  // Component Tools
  registeredToolsInfo.push({ name: 'fetch-components', description: 'Fetches components from Storyblok space, with optional filtering and response shaping.' });
  registeredToolsInfo.push({ name: 'get-component', description: 'Gets a specific component by ID' });
  registeredToolsInfo.push({ name: 'get-component-usage', description: "Finds all stories where a specific component is used, including as a nested component. WARNING: This can be slow on spaces with many stories." });

  // Search Tools
  registeredToolsInfo.push({ name: 'search-content', description: 'Performs a deep search within the content of stories, with powerful filtering options.' });

  // Space Tools
  registeredToolsInfo.push({ name: 'get_space_info', description: 'Retrieves information about the current space.' });

  // Register all tool modules
  registerPingTool(server);
  registerStoryTools(server);
  registerReleaseTools(server);
  registerTagTools(server);
  registerAssetTools(server);
  registerComponentTools(server);
  registerSearchTools(server);
  registerSpaceTools(server);
  
  // Register Meta Tools LAST, and pass the collected info
  registerMetaTools(server, registeredToolsInfo);
}
