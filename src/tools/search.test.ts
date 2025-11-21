import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerSearchTools } from '@src/tools/search';
// Import config and API_ENDPOINTS for verifying URL construction AFTER mocking them.

// Mock fetch globally for this test file
global.fetch = jest.fn();

// Mock the config module
jest.mock('@src/config/index', () => ({
  config: {
    spaceId: 'mock-space-id',
    managementToken: 'mock-management-token',
    publicToken: 'mock-public-token', // Include publicToken for completeness if any part of stories.ts might use it
  },
  API_ENDPOINTS: {
    MANAGEMENT: 'https://mock-mapi.storyblok.com/v1', // Use a distinct mock URL
    CONTENT: 'https://mock-api.storyblok.com/v2',
  },
  getConfig: () => ({ // Mock getConfig as well
    spaceId: 'mock-space-id',
    managementToken: 'mock-management-token',
    publicToken: 'mock-public-token',
  }),
}));

// Import mocked versions for assertions
import { config as mockedConfig, API_ENDPOINTS as mockedApiEndpoints } from '@src/config/index';

describe('Components Tools', () => {
  let server: McpServer;

  beforeEach(() => {
    server = new McpServer({ name: 'search-test-server', version: '1.0.0' });
    (global.fetch as jest.Mock).mockClear();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('search-content tool', () => {
    let searchContentHandler: (args: { query: string, content_status?: string }) => Promise<any>;

    beforeEach(() => {
      const toolSpy = jest.spyOn(server, 'tool');
      registerSearchTools(server); // Register all story tools

      const searchContentCall = toolSpy.mock.calls.find(call => call[0] === 'search-content');
      if (!searchContentCall || typeof searchContentCall[3] !== 'function') {
        throw new Error('search content handler was not registered correctly or not found by spy.');
      }
      searchContentHandler = searchContentCall[3];
      toolSpy.mockRestore();
    });

    it('should return all stories of the correct component', async () => {
      const mockSearchData = {
        stories: [
            {
            id: 1,
            name: 'Test Story 1',
            slug: 'test-story-1',
            version: 'published',
            content: { component: 'page', body: 'Hello world 1. test' }
            },
            {
            id: 2,
            name: 'Test Story 2',
            slug: 'test-story-2',
            version: 'published',
            content: { component: 'other', body: 'Hello world 2 test' }
            },
            {
            id: 3,
            name: 'Test Story 3',
            slug: 'test-story-3',
            version: 'published',
            content: { component: 'page', body: 'Hello world 3' }
            }
        ]
      };

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => mockSearchData,
        text: async () => JSON.stringify(mockSearchData),
        headers: {
          get: (header: string) => {
            if (header === 'total') return '1';
            if (header === 'per-page') return '25';
            return null;
          }
        }
      });

      const result = await searchContentHandler({ query: "test", content_status: 'published' });
      
      expect(global.fetch).toHaveBeenCalledTimes(1);
      const expectedUrl = `${mockedApiEndpoints.MANAGEMENT}/spaces/${mockedConfig.spaceId}/stories?page=1&per_page=100&version=published&with_content=1`;
      expect((global.fetch as jest.Mock).mock.calls[0][0]).toBe(expectedUrl);

      expect(result.isError).toBeUndefined();
      expect(result.content).toBeDefined();
      expect(result.content[0].type).toBe('text');
      expect(JSON.parse(result.content[0].text).matches_found).toEqual(2);
    });
    })
})
