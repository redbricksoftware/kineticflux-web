import { client } from '@/api/client';
import { authClient } from '@/auth/authStore';
import type {
  AcceptedInvitationResponse,
  AcceptedNewInvitationResponse,
  InvitationPreviewResponse,
} from './types';

const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

export async function previewInvitation(token: string): Promise<InvitationPreviewResponse> {
  const res = await authClient.post<InvitationPreviewResponse>(`${apiBase}/invitations/preview`, {
    token,
  });
  return res.data;
}

export async function acceptInvitation(token: string): Promise<AcceptedInvitationResponse> {
  const res = await client.post<AcceptedInvitationResponse>('/invitations/accept', { token });
  return res.data;
}

export async function acceptNewInvitation(input: {
  token: string;
  name: string;
  password: string;
}): Promise<AcceptedNewInvitationResponse> {
  const res = await authClient.post<AcceptedNewInvitationResponse>(
    `${apiBase}/invitations/accept-new`,
    input,
  );
  return res.data;
}
