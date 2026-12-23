import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { McpServerModeENUM, McpServerFlowKindENUM } from '@kineticflux/shared-dto/enums/index';
// Plain-value re-export (no decorators, no NestJS import chain) — safe to pull
// straight from shared-dto into the browser bundle, unlike the DTO classes.
// Importing (not hand-mirroring) keeps this in lockstep with the server's
// UpsertMcpServerFlowDTO.toolName @Matches validator.
import { MCP_TOOL_NAME_REGEX } from '@kineticflux/shared-dto/mcp-server/mcpServerFlow.constants';
import {
  PrimaryButton,
  SecondaryButton,
  DeleteButton,
  SaveButton,
  StatusBadge,
  Input,
  Textarea,
  Field,
  Label,
  ErrorMessage,
  UnsavedForm,
} from '@/components/ui';
import type { EligibleFlowDTO, UpsertMcpServerFlowDTO } from '@/api/mcp-servers';

interface Props {
  flow: EligibleFlowDTO;
  mode: McpServerModeENUM;
  canManage: boolean;
  isSaving: boolean;
  onAssign: (body: UpsertMcpServerFlowDTO) => void;
  onRemove: () => void;
}

/**
 * One row of the Flows tab's eligible-flow picker (program D task 13, spec
 * §15). The reasons are those of `MCP_FLOW_INELIGIBILITY_REASONS` — no
 * PRIVATE/PUBLIC affordance exists on the wire (`EligibleFlowDTO.reason`), so
 * none is rendered here.
 *
 * An ineligible flow (say, unpublished) keeps its assignment and is exposed again
 * once it is eligible: it can be taken out, or kept out, but not added or edited.
 *
 * Mode-dependent affordances:
 *   - SELECTED: the toolset IS the explicit INCLUDE assignments. Unassigned
 *     eligible flows get an "Add" action; assigned ones get "Remove" +
 *     override editors.
 *   - ALL_EXCEPT: every eligible flow is in the toolset by default. An
 *     EXCLUDE assignment carves a flow OUT ("Exclude" / "Include again");
 *     an INCLUDE row on a non-excluded flow is an override CARRIER only
 *     (mcpServerToolset.service.ts: "INCLUDE rows are override carriers
 *     only" in ALL_EXCEPT mode) — it does not itself control membership.
 */
export function FlowAssignmentRow({ flow, mode, canManage, isSaving, onAssign, onRemove }: Props) {
  const { t } = useTranslation('mcp-servers');
  const assignment = flow.assignment;
  const [toolName, setToolName] = useState(assignment?.toolName ?? '');
  const [toolDescription, setToolDescription] = useState(assignment?.toolDescription ?? '');

  const isExcluded = mode === McpServerModeENUM.ALL_EXCEPT && assignment?.kind === McpServerFlowKindENUM.EXCLUDE;
  const isIncluded =
    mode === McpServerModeENUM.SELECTED ? assignment?.kind === McpServerFlowKindENUM.INCLUDE : !isExcluded;

  const toolNameTrimmed = toolName.trim();
  const toolNameValid = toolNameTrimmed === '' || MCP_TOOL_NAME_REGEX.test(toolNameTrimmed);

  const handleSaveOverride = () => {
    onAssign({
      kind: McpServerFlowKindENUM.INCLUDE,
      toolName: toolNameTrimmed === '' ? null : toolNameTrimmed,
      toolDescription: toolDescription.trim() === '' ? null : toolDescription.trim(),
      enabled: assignment?.enabled ?? true,
    });
  };

  return (
    <li className={`rounded-lg border border-zinc-200 p-3 dark:border-zinc-700 ${flow.eligible || assignment ? '' : 'opacity-60'}`}>
      <UnsavedForm active={toolName !== (assignment?.toolName ?? '') || toolDescription !== (assignment?.toolDescription ?? '')} />
      <div role="group" aria-label={flow.flowName} className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-medium text-zinc-950 dark:text-white">{flow.flowName}</span>
          <div className="flex flex-wrap items-center gap-2">
            {!flow.eligible && flow.reason && (
              <StatusBadge intent="neutral">{t(`detail.flows.reason.${flow.reason}`)}</StatusBadge>
            )}
            {mode === McpServerModeENUM.SELECTED &&
              (flow.eligible || isIncluded) &&
              (isIncluded ? (
                <StatusBadge intent="success">{t('detail.flows.status.included')}</StatusBadge>
              ) : (
                <StatusBadge intent="neutral">{t('detail.flows.status.notIncluded')}</StatusBadge>
              ))}
            {mode === McpServerModeENUM.ALL_EXCEPT &&
              (flow.eligible || isExcluded) &&
              (isExcluded ? (
                <StatusBadge intent="warning">{t('detail.flows.status.excluded')}</StatusBadge>
              ) : (
                <StatusBadge intent="success">{t('detail.flows.status.includedDefault')}</StatusBadge>
              ))}

            {canManage && flow.eligible && mode === McpServerModeENUM.SELECTED && !isIncluded && (
              <PrimaryButton
                onClick={() => onAssign({ kind: McpServerFlowKindENUM.INCLUDE })}
                disabled={isSaving}
              >
                {t('detail.flows.action.add')}
              </PrimaryButton>
            )}
            {canManage && mode === McpServerModeENUM.SELECTED && isIncluded && (
              <DeleteButton onClick={onRemove} disabled={isSaving}>
                {t('detail.flows.action.remove')}
              </DeleteButton>
            )}
            {canManage && mode === McpServerModeENUM.ALL_EXCEPT && !isExcluded && (
              <SecondaryButton
                onClick={() => onAssign({ kind: McpServerFlowKindENUM.EXCLUDE })}
                disabled={isSaving}
              >
                {t('detail.flows.action.exclude')}
              </SecondaryButton>
            )}
            {canManage && mode === McpServerModeENUM.ALL_EXCEPT && isExcluded && (
              <SecondaryButton onClick={onRemove} disabled={isSaving}>
                {t('detail.flows.action.unexclude')}
              </SecondaryButton>
            )}
          </div>
        </div>

        {canManage && flow.eligible && isIncluded && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field>
              <Label htmlFor={`mcp-flow-toolname-${flow.flowId}`}>
                {t('detail.flows.override.toolNameLabel')}
              </Label>
              <Input
                id={`mcp-flow-toolname-${flow.flowId}`}
                value={toolName}
                onChange={(e) => setToolName(e.target.value)}
                placeholder={t('detail.flows.override.toolNamePlaceholder')}
              />
              {!toolNameValid && <ErrorMessage>{t('detail.flows.override.toolNameError')}</ErrorMessage>}
            </Field>
            <Field>
              <Label htmlFor={`mcp-flow-tooldesc-${flow.flowId}`}>
                {t('detail.flows.override.toolDescriptionLabel')}
              </Label>
              <Textarea
                id={`mcp-flow-tooldesc-${flow.flowId}`}
                value={toolDescription}
                onChange={(e) => setToolDescription(e.target.value)}
                rows={2}
              />
            </Field>
            <div className="sm:col-span-2">
              <SaveButton onClick={handleSaveOverride} disabled={isSaving || !toolNameValid}>
                {t('common:actions.save')}
              </SaveButton>
            </div>
          </div>
        )}
      </div>
    </li>
  );
}
