import { create } from 'zustand';

/**
 * Ephemeral per-component Assist state.
 *
 * Owns the popover lifecycle for the "✦ Assist this node" feature: which
 * vertex's popover is open, the user's prompt, the in-flight stream flag, the
 * resulting proposal (callId + patch + rationale), any error, and the set of
 * fields the user edited locally between request-time and apply-time (used by
 * `ProposalBlock` to skip clobbering user edits).
 *
 * Fully ephemeral — nothing here persists to the DB. `open(vertexId)` clears
 * any prior state so a stale proposal doesn't bleed across vertices.
 */

export interface ComponentAssistProposal {
  callId: string;
  patch: Record<string, unknown>;
  rationale: string;
}

export interface ComponentAssistError {
  code: string;
  message: string;
}

interface ComponentAssistStoreState {
  openVertexId: string | null;
  userPrompt: string;
  streaming: boolean;
  proposal: ComponentAssistProposal | null;
  error: ComponentAssistError | null;
  userEditedFields: Set<string>;

  open(vertexId: string): void;
  close(): void;
  setUserPrompt(text: string): void;
  setStreaming(streaming: boolean): void;
  setProposal(proposal: ComponentAssistProposal | null): void;
  setError(error: ComponentAssistError | null): void;
  noteUserEdit(fieldName: string): void;
  reset(): void;
}

const emptyState = {
  userPrompt: '',
  streaming: false,
  proposal: null,
  error: null,
  userEditedFields: new Set<string>(),
} as const;

export const useComponentAssistStore = create<ComponentAssistStoreState>((set) => ({
  openVertexId: null,
  ...emptyState,

  open(vertexId) {
    // Reset all per-popover state on open so a previous proposal/edit-set never
    // bleeds into a new invocation (especially when re-opening a different
    // vertex's popover after dismissing the prior one without applying).
    set({
      openVertexId: vertexId,
      userPrompt: '',
      streaming: false,
      proposal: null,
      error: null,
      userEditedFields: new Set<string>(),
    });
  },

  close() {
    set({
      openVertexId: null,
      userPrompt: '',
      streaming: false,
      proposal: null,
      error: null,
      userEditedFields: new Set<string>(),
    });
  },

  setUserPrompt(text) {
    set({ userPrompt: text });
  },

  setStreaming(streaming) {
    set({ streaming });
  },

  setProposal(proposal) {
    set({ proposal });
  },

  setError(error) {
    set({ error });
  },

  noteUserEdit(fieldName) {
    set((s) => {
      // Always allocate a new Set so React/zustand subscribers see a referential
      // change — mutating the existing Set would skip re-renders.
      const next = new Set(s.userEditedFields);
      next.add(fieldName);
      return { userEditedFields: next };
    });
  },

  reset() {
    set({
      openVertexId: null,
      userPrompt: '',
      streaming: false,
      proposal: null,
      error: null,
      userEditedFields: new Set<string>(),
    });
  },
}));
