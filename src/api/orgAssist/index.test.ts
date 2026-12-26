import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';

vi.hoisted(() => {
  vi.stubEnv('VITE_API_BASE_URL', '');
});

// Mock the axios client before importing the module under test so the
// interceptors (which pull in auth stores, i18n, etc.) never execute.
vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    delete: vi.fn(),
  },
}));

import { client } from '@/api/client';
import {
  fetchOrgConversations,
  fetchOrgConversationById,
  deleteOrgConversation,
  orgMessagesUrl,
} from './index';

const mockGet = vi.mocked(client.get);
const mockDelete = vi.mocked(client.delete);

const ORG_ID = 'org-abc123';

describe('orgAssist API client', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('fetchOrgConversations', () => {
    it('calls GET /organizations/:orgId/assist/conversations with no params when cursor is omitted', async () => {
      const page = { items: [], nextCursor: null };
      mockGet.mockResolvedValueOnce({ data: page });

      const result = await fetchOrgConversations(ORG_ID);

      expect(mockGet).toHaveBeenCalledWith(
        `/organizations/${ORG_ID}/assist/conversations`,
        { params: undefined },
      );
      expect(result).toBe(page);
    });

    it('passes the cursor as a query param when provided', async () => {
      const page = { items: [], nextCursor: 'next-1' };
      mockGet.mockResolvedValueOnce({ data: page });

      const result = await fetchOrgConversations(ORG_ID, 'cursor-1');

      expect(mockGet).toHaveBeenCalledWith(
        `/organizations/${ORG_ID}/assist/conversations`,
        { params: { cursor: 'cursor-1' } },
      );
      expect(result).toBe(page);
    });
  });

  describe('fetchOrgConversationById', () => {
    it('calls GET /organizations/:orgId/assist/conversations/:conversationId and returns data', async () => {
      const conversation = { id: 'conv-1', messages: [] };
      mockGet.mockResolvedValueOnce({ data: conversation });

      const result = await fetchOrgConversationById(ORG_ID, 'conv-1');

      expect(mockGet).toHaveBeenCalledWith(
        `/organizations/${ORG_ID}/assist/conversations/conv-1`,
      );
      expect(result).toBe(conversation);
    });
  });

  describe('deleteOrgConversation', () => {
    it('calls DELETE /organizations/:orgId/assist/conversations/:conversationId', async () => {
      mockDelete.mockResolvedValueOnce({ data: undefined });

      await deleteOrgConversation(ORG_ID, 'conv-1');

      expect(mockDelete).toHaveBeenCalledWith(
        `/organizations/${ORG_ID}/assist/conversations/conv-1`,
      );
    });
  });

  describe('orgMessagesUrl', () => {
    afterAll(() => {
      vi.unstubAllEnvs();
    });

    it('returns the SSE POST URL for the given orgId', () => {
      const url = orgMessagesUrl(ORG_ID);
      // VITE_API_BASE_URL is not set in the test environment, so the prefix is ''.
      expect(url).toBe(`/organizations/${ORG_ID}/assist/messages`);
    });

    it('uses a different orgId correctly', () => {
      const url = orgMessagesUrl('org-xyz');
      expect(url).toBe('/organizations/org-xyz/assist/messages');
    });
  });
});
