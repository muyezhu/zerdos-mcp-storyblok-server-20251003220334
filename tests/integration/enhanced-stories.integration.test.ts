// tests/integration/enhanced-stories.integration.test.ts
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerStoryTools } from '@src/tools/stories';
import { registerSearchTools } from '@src/tools/search';

// Mock fetch globally for this test file
global.fetch = jest.fn();

// Mock the config module
jest.mock('@src/config/index', () => ({
  config: {
    spaceId: 'mock-space-id',
    managementToken: 'mock-management-token',
    publicToken: 'mock-public-token',
  },
  API_ENDPOINTS: {
    MANAGEMENT: 'https://mock-mapi.storyblok.com/v1',
    CONTENT: 'https://mock-api.storyblok.com/v2',
  },
  getConfig: () => ({
    spaceId: 'mock-space-id',
    managementToken: 'mock-management-token',
    publicToken: 'mock-public-token',
  }),
}));

describe('Enhanced Story Tools Integration Tests', () => {
  let server: McpServer;

  beforeEach(() => {
    server = new McpServer({ name: 'enhanced-story-test-server', version: '1.0.0' });
    (global.fetch as jest.Mock).mockClear();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('fetch-stories-by-component tool', () => {
    let fetchStoriesByComponentHandler: (args: any) => Promise<any>;

    beforeEach(() => {
      const toolSpy = jest.spyOn(server, 'tool');
      registerStoryTools(server);

      const fetchStoriesByComponentCall = toolSpy.mock.calls.find(call => call[0] === 'fetch-stories-by-component');
      if (!fetchStoriesByComponentCall || typeof fetchStoriesByComponentCall[3] !== 'function') {
        throw new Error('fetch-stories-by-component handler not found');
      }
      fetchStoriesByComponentHandler = fetchStoriesByComponentCall[3];
    });

    it('should fetch stories by component name', async () => {
      const mockStories = [
        {
          id: 1,
          name: 'Homepage Redirect',
          slug: 'redirect-1',
          content: { component: 'Redirect', source_url: '/old', destination_url: '/new' }
        },
        {
          id: 2,
          name: 'About Page',
          slug: 'about',
          content: { component: 'page', title: 'About Us' }
        },
        {
          id: 3,
          name: 'Product Redirect',
          slug: 'redirect-2',
          content: { component: 'Redirect', source_url: '/product-old', destination_url: '/product-new' }
        }
      ];

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ stories: mockStories }),
      });

      const result = await fetchStoriesByComponentHandler({
        component_name: 'Redirect',
        content_status: 'draft'
      });

      const parsedResult = JSON.parse(result.content[0].text);
      expect(parsedResult.component_name).toBe('Redirect');
      expect(parsedResult.total_stories).toBe(2);
      expect(parsedResult.stories).toHaveLength(2);
      expect(parsedResult.stories.every((s: any) => s.content.component === 'Redirect')).toBe(true);
    });

    it('should support summary mode', async () => {
      const mockStories = [
        {
          id: 1,
          name: 'Homepage Redirect',
          slug: 'redirect-1',
          full_slug: 'redirects/redirect-1',
          content: { component: 'Redirect', source_url: '/old', destination_url: '/new' },
          published_at: '2024-01-01T00:00:00Z',
          created_at: '2024-01-01T00:00:00Z',
          updated_at: '2024-01-02T00:00:00Z'
        }
      ];

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ stories: mockStories }),
      });

      const result = await fetchStoriesByComponentHandler({
        component_name: 'Redirect',
        summary_mode: true
      });

      const parsedResult = JSON.parse(result.content[0].text);
      const story = parsedResult.stories[0];
      
      // Check that only summary fields are included
      expect(story).toHaveProperty('id');
      expect(story).toHaveProperty('name');
      expect(story).toHaveProperty('slug');
      expect(story).toHaveProperty('full_slug');
      expect(story).toHaveProperty('component');
      expect(story).toHaveProperty('published');
      expect(story).not.toHaveProperty('content'); // Full content should not be included
    });

    it('should support field filtering', async () => {
      const mockStories = [
        {
          id: 1,
          name: 'Homepage Redirect',
          slug: 'redirect-1',
          content: { 
            component: 'Redirect', 
            source_url: '/old', 
            destination_url: '/new',
            extra_field: 'should not be included'
          }
        }
      ];

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ stories: mockStories }),
      });

      const result = await fetchStoriesByComponentHandler({
        component_name: 'Redirect',
        fields: ['id', 'name', 'content.source_url', 'content.destination_url']
      });

      const parsedResult = JSON.parse(result.content[0].text);
      const story = parsedResult.stories[0];
      
      expect(story).toHaveProperty('id');
      expect(story).toHaveProperty('name');
      expect(story.content).toHaveProperty('source_url');
      expect(story.content).toHaveProperty('destination_url');
      expect(story.content).not.toHaveProperty('extra_field');
      expect(story).not.toHaveProperty('slug'); // Not in fields list
    });
  });

  describe('get-component-usage tool', () => {
    let getComponentUsageHandler: (args: any) => Promise<any>;

    beforeEach(() => {
      const toolSpy = jest.spyOn(server, 'tool');
      registerStoryTools(server);

      const getComponentUsageCall = toolSpy.mock.calls.find(call => call[0] === 'get-component-usage');
      if (!getComponentUsageCall || typeof getComponentUsageCall[3] !== 'function') {
        throw new Error('get-component-usage handler not found');
      }
      getComponentUsageHandler = getComponentUsageCall[3];
    });

    it('should get component usage statistics', async () => {
      const mockStories = [
        {
          id: 1,
          name: 'Page 1',
          slug: 'page-1',
          full_slug: 'pages/page-1',
          content: { component: 'page' },
          published_at: '2024-01-01T00:00:00Z'
        },
        {
          id: 2,
          name: 'Redirect 1',
          slug: 'redirect-1',
          full_slug: 'redirects/redirect-1',
          content: { component: 'Redirect' },
          published_at: null
        },
        {
          id: 3,
          name: 'Page 2',
          slug: 'page-2',
          full_slug: 'pages/page-2',
          content: { component: 'page' },
          published_at: '2024-01-01T00:00:00Z'
        }
      ];

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ stories: mockStories }),
      });

      const result = await getComponentUsageHandler({
        component_name: 'page'
      });

      const parsedResult = JSON.parse(result.content[0].text);
      expect(parsedResult.component_name).toBe('page');
      expect(parsedResult.total_usage_count).toBe(2);
      expect(parsedResult.total_stories_scanned).toBe(3);
      expect(parsedResult.statistics.usage_percentage).toBe('66.67%');
      expect(parsedResult.statistics.published_count).toBe(2);
      expect(parsedResult.statistics.draft_only_count).toBe(0);
    });

    it('should group by folder when requested', async () => {
      const mockStories = [
        {
          id: 1,
          name: 'Page 1',
          slug: 'page-1',
          full_slug: 'docs/guides/page-1',
          content: { component: 'page' }
        },
        {
          id: 2,
          name: 'Page 2',
          slug: 'page-2',
          full_slug: 'docs/guides/page-2',
          content: { component: 'page' }
        },
        {
          id: 3,
          name: 'Page 3',
          slug: 'page-3',
          full_slug: 'blog/page-3',
          content: { component: 'page' }
        }
      ];

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ stories: mockStories }),
      });

      const result = await getComponentUsageHandler({
        component_name: 'page',
        group_by_folder: true
      });

      const parsedResult = JSON.parse(result.content[0].text);
      expect(parsedResult.usage_by_folder).toHaveProperty('docs/guides');
      expect(parsedResult.usage_by_folder['docs/guides']).toHaveLength(2);
      expect(parsedResult.usage_by_folder).toHaveProperty('blog');
      expect(parsedResult.usage_by_folder['blog']).toHaveLength(1);
    });
  });

  describe('Enhanced fetch-stories with fields and summary mode', () => {
    let fetchStoriesHandler: (args: any) => Promise<any>;

    beforeEach(() => {
      const toolSpy = jest.spyOn(server, 'tool');
      registerStoryTools(server);

      const fetchStoriesCall = toolSpy.mock.calls.find(call => call[0] === 'fetch-stories');
      if (!fetchStoriesCall || typeof fetchStoriesCall[3] !== 'function') {
        throw new Error('fetch-stories handler not found');
      }
      fetchStoriesHandler = fetchStoriesCall[3];
    });

    it('should support summary mode in fetch-stories', async () => {
      const mockStories = [
        {
          id: 1,
          name: 'Story 1',
          slug: 'story-1',
          full_slug: 'stories/story-1',
          content: { component: 'article', title: 'Title 1', body: 'Long content...' },
          published_at: '2024-01-01T00:00:00Z',
          created_at: '2024-01-01T00:00:00Z',
          updated_at: '2024-01-02T00:00:00Z'
        }
      ];

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ stories: mockStories }),
      });

      const result = await fetchStoriesHandler({
        summary_mode: true
      });

      const parsedResult = JSON.parse(result.content[0].text);
      expect(parsedResult.response_mode).toBe('summary');
      const story = parsedResult.stories[0];
      
      expect(story).toHaveProperty('id');
      expect(story).toHaveProperty('component', 'article');
      expect(story).not.toHaveProperty('content'); // Full content excluded in summary
    });

    it('should support field filtering in fetch-stories', async () => {
      const mockStories = [
        {
          id: 1,
          name: 'Story 1',
          slug: 'story-1',
          content: { 
            component: 'article', 
            title: 'Title 1', 
            body: 'Content',
            meta: { author: 'John', date: '2024-01-01' }
          }
        }
      ];

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ stories: mockStories }),
      });

      const result = await fetchStoriesHandler({
        fields: ['id', 'name', 'content.title', 'content.meta.author']
      });

      const parsedResult = JSON.parse(result.content[0].text);
      expect(parsedResult.response_mode).toBe('filtered_fields');
      const story = parsedResult.stories[0];
      
      expect(story).toHaveProperty('id');
      expect(story).toHaveProperty('name');
      expect(story.content).toHaveProperty('title');
      expect(story.content.meta).toHaveProperty('author');
      expect(story.content).not.toHaveProperty('body');
      expect(story).not.toHaveProperty('slug');
    });
  });

  describe('search-content tool', () => {
    let searchContentHandler: (args: any) => Promise<any>;

    beforeEach(() => {
      const toolSpy = jest.spyOn(server, 'tool');
      registerSearchTools(server);

      const searchContentCall = toolSpy.mock.calls.find(call => call[0] === 'search-content');
      if (!searchContentCall || typeof searchContentCall[3] !== 'function') {
        throw new Error('search-content handler not found');
      }
      searchContentHandler = searchContentCall[3];
    });

    it('should search within story content', async () => {
      const mockStories = [
        {
          id: 1,
          name: 'Article 1',
          slug: 'article-1',
          full_slug: 'blog/article-1',
          content: { 
            component: 'article',
            title: 'How to redirect pages',
            body: 'This article explains how to set up redirects in your website.'
          }
        },
        {
          id: 2,
          name: 'Article 2',
          slug: 'article-2',
          full_slug: 'blog/article-2',
          content: { 
            component: 'article',
            title: 'SEO Best Practices',
            body: 'Learn about meta tags and content optimization.'
          }
        }
      ];

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ stories: mockStories }),
      });

      const result = await searchContentHandler({
        query: 'redirect',
        include_metadata: true
      });

      const parsedResult = JSON.parse(result.content[0].text);
      expect(parsedResult.total_results).toBe(1);
      expect(parsedResult.results[0].story.id).toBe(1);
      expect(parsedResult.results[0].match_count).toBe(2); // Found in title and body
    });

    it('should search in specific fields only', async () => {
      const mockStories = [
        {
          id: 1,
          name: 'Article 1',
          slug: 'article-1',
          content: { 
            component: 'article',
            title: 'Regular Article',
            body: 'This body contains the search term: redirect'
          }
        },
        {
          id: 2,
          name: 'Article 2',
          slug: 'article-2',
          content: { 
            component: 'article',
            title: 'How to redirect pages',
            body: 'This body does not contain the search term'
          }
        }
      ];

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ stories: mockStories }),
      });

      const result = await searchContentHandler({
        query: 'redirect',
        fields: ['title']  // Changed from 'content.title' to 'title' since we're searching within content already
      });

      const parsedResult = JSON.parse(result.content[0].text);
      expect(parsedResult.total_results).toBe(1);
      expect(parsedResult.results[0].story.id).toBe(2); // Only found in title of second article
    });

    it('should filter by content types', async () => {
      const mockStories = [
        {
          id: 1,
          name: 'Page 1',
          slug: 'page-1',
          content: { 
            component: 'page',
            title: 'Redirect information page'
          }
        },
        {
          id: 2,
          name: 'Article 1',
          slug: 'article-1',
          content: { 
            component: 'article',
            title: 'How to redirect'
          }
        }
      ];

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ stories: mockStories }),
      });

      const result = await searchContentHandler({
        query: 'redirect',
        content_types: ['article']
      });

      const parsedResult = JSON.parse(result.content[0].text);
      expect(parsedResult.total_results).toBe(1);
      expect(parsedResult.results[0].story.content.component).toBe('article');
    });

    it('should support summary mode in search results', async () => {
      const mockStories = [
        {
          id: 1,
          name: 'Article 1',
          slug: 'article-1',
          full_slug: 'blog/article-1',
          content: { 
            component: 'article',
            title: 'How to redirect',
            body: 'Large body content...'
          }
        }
      ];

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => ({ stories: mockStories }),
      });

      const result = await searchContentHandler({
        query: 'redirect',
        summary_mode: true
      });

      const parsedResult = JSON.parse(result.content[0].text);
      const resultItem = parsedResult.results[0];
      
      expect(resultItem).toHaveProperty('id');
      expect(resultItem).toHaveProperty('name');
      expect(resultItem).toHaveProperty('component');
      expect(resultItem).toHaveProperty('match_count');
      expect(resultItem).not.toHaveProperty('story'); // Full story not included in summary
    });
  });
});