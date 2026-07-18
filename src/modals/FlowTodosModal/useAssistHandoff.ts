import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { FlowTodoKindENUM } from '@kineticflux/shared-dto/enums/flowTodoKind.enum';
import type { FlowTodoItemRead } from '@/api/flow-todos';
import { useAssistantStore } from '@/stores/assistantStore';
import { useAssistAvailability } from '@/hooks/useAssistAvailability';

/**
 * "Send to Assist" handoff (spec §3): close the modal, open the panel, PREFILL
 * the composer — the user reviews and hits send. Deliberately never sets
 * composerAutoSend (contrast: VertexInspectorDrawer's "Fix autonomously").
 */
export function useAssistHandoff(orgId: string, canEdit: boolean, onClose: () => void) {
  const { t } = useTranslation('canvas');
  const { available } = useAssistAvailability(orgId);
  const assistEnabled = canEdit && available;

  const sendToAssist = useCallback(
    (item: FlowTodoItemRead) => {
      onClose();
      const s = useAssistantStore.getState();
      s.open('panel');
      s.setComposerDraft(
        t(item.kind === FlowTodoKindENUM.IDEA ? 'todos.assistPrompt.IDEA' : 'todos.assistPrompt.TODO', { text: item.text }),
      );
    },
    [onClose, t],
  );

  return { assistEnabled, sendToAssist };
}
