import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the axios client before importing the module under test so the
// interceptors (which pull in auth stores, i18n, etc.) never execute.
vi.mock('@/api/client', () => ({
  client: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

import { client } from '@/api/client';
import {
  fetchOrgConversation,
  postOrgGreet,
  postOrgReset,
  orgMessagesUrl,
} from './index';

const mockGet = vi.mocked(client.get);
const mockPost = vi.mocked(client.post);

const ORG_ID = 'org-abc123';

describe('orgAssist API client', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('fetchOrgConversation', () => {
    it('calls GET /organizations/:orgId/assist/conversation and returns data', async () => {
      const conversation = { id: 'conv-1', messages: [] };
      mockGet.mockResolvedValueOnce({ data: conversation });

      const result = await fetchOrgConversation(ORG_ID);

      expect(mockGet).toHaveBeenCalledWith(
        `/organizations/${ORG_ID}/assist/conversation`,
      );
      expect(result).toBe(conversation);
    });
  });

  describe('postOrgGreet', () => {
    it('calls POST /organizations/:orgId/assist/greet and returns data', async () => {
      const message = { id: 'm-1', role: 'ASSISTANT' };
      mockPost.mockResolvedValueOnce({ data: message });

      const result = await postOrgGreet(ORG_ID);

      expect(mockPost).toHaveBeenCalledWith(
        `/organizations/${ORG_ID}/assist/greet`,
      );
      expect(result).toBe(message);
    });
  });

  describe('postOrgReset', () => {
    it('calls POST /organizations/:orgId/assist/reset and returns data', async () => {
      const conversation = { id: 'conv-2', messages: [] };
      mockPost.mockResolvedValueOnce({ data: conversation });

      const result = await postOrgReset(ORG_ID);

      expect(mockPost).toHaveBeenCalledWith(
        `/organizations/${ORG_ID}/assist/reset`,
      );
      expect(result).toBe(conversation);
    });
  });

  describe('orgMessagesUrl', () => {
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
