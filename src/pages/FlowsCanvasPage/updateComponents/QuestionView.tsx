import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { ComponentManifestDTO, InputDefinitionDTO } from '@kineticflux/shared-dto/components/component.dto';
import type { ComponentNodeData } from '@kineticflux/shared-dto/components/component-node.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import type { UpgradeDecision, UpgradeQuestion } from '@/api/flows/componentUpgrade';
import { canBeSaved } from '@/canvas/stepsAreSaved';
import { PrimaryButton, SecondaryButton } from '@/components/ui';
import { NodeInputForm } from '../nodes/NodeInputForm';

interface Props {
  question: UpgradeQuestion;
  /** The saved value can be the right one: only its meaning is in doubt. Otherwise the new version does not take it. */
  mayKeepValue: boolean;
  live: ComponentManifestDTO | undefined;
  /** The step as it is. */
  data: ComponentNodeData;
  organizationId: string;
  isBusy: boolean;
  /** `question.readers`, for people. */
  readers: string;
  onAnswer: (decision: UpgradeDecision) => void;
  valueOf: (value: unknown) => ReactNode;
}

/** The connection of a step is chosen in a part of the panel of its own. */
const NOT_HERE: ReadonlySet<InputTypeENUM> = new Set([InputTypeENUM.CONNECTOR_INSTANCE, InputTypeENUM.HANDLE]);

/** svc can be newer than this page. */
const KNOWN: ReadonlySet<UpgradeQuestion['about']> = new Set(['value', 'wire', 'missing', 'gone', 'output', 'shape']);

/** This one field, whatever the others say. */
const alone = (live: ComponentManifestDTO, input: InputDefinitionDTO): ComponentManifestDTO => ({ ...live, webhookSignature: undefined, inputs: [{ ...input, activeWhen: undefined, advanced: false } as InputDefinitionDTO] });

export function QuestionView({ question, mayKeepValue, live, data, organizationId, isBusy, readers, onAnswer, valueOf }: Props) {
  const { t } = useTranslation('canvas');
  const { input: name, about } = question;
  const isOutput = about === 'output' || about === 'shape';
  const input = isOutput ? undefined : live?.inputs.find((i) => i.name === name);
  const label = (isOutput ? live?.outputs.find((o) => o.name === name) : input)?.displayName ?? name;
  const old = data[name] ?? question.old;
  const [draft, setDraft] = useState<unknown>(question.proposed ?? (mayKeepValue ? old : undefined));
  const [isUnreadable, setIsUnreadable] = useState(false);
  const form = useRef<HTMLDivElement>(null);
  const isValue = about === 'value' || about === 'missing';
  const canAnswer = isValue && live !== undefined && input !== undefined && !NOT_HERE.has(input.type);

  function use() {
    // Half of a JSON object, say: the draft would be the last text that could be read.
    if (!canBeSaved([form.current!])) return setIsUnreadable(true);
    onAnswer({ value: draft });
  }

  return (
    <section aria-label={label} className="mt-3 rounded border border-orange-300 p-3 text-sm dark:border-orange-700">
      <h4 className="font-semibold">{label}</h4>
      <p className="mt-1 text-xs">{question.reason}</p>
      {about === 'shape' && <p className="mt-1 text-xs">{t('updateComponents.question.shape', { fields: readers })}</p>}
      {(about === 'value' || about === 'gone') && old !== undefined && (
        <div className="mt-2 flex gap-2 text-xs">
          <span className="w-16 shrink-0 text-muted-fg">{t('updateComponents.change.before')}</span>
          {valueOf(old)}
        </div>
      )}
      {canAnswer && (
        <div ref={form} className="mt-2">
          <NodeInputForm
            manifest={alone(live, input)}
            data={{ ...data, [name]: draft }}
            organizationId={organizationId}
            onChange={(_name, value) => { setDraft(value); setIsUnreadable(false); }}
          />
          {isUnreadable && <p role="alert" className="text-xs text-destructive">{t('canvas.unreadableField')}</p>}
        </div>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        {canAnswer && <PrimaryButton type="button" disabled={isBusy || draft === undefined || draft === ''} onClick={use}>{t('updateComponents.question.use')}</PrimaryButton>}
        {canAnswer && about === 'value' && mayKeepValue && old !== undefined && <SecondaryButton type="button" disabled={isBusy} onClick={() => onAnswer({ value: old })}>{t('updateComponents.question.keepValue')}</SecondaryButton>}
        {about === 'missing' && <SecondaryButton type="button" disabled={isBusy} onClick={() => onAnswer({ keep: true })}>{t('updateComponents.question.leaveEmpty')}</SecondaryButton>}
        {/* A wire to a field that is gone cannot stay. */}
        {about === 'wire' && input && <SecondaryButton type="button" disabled={isBusy} onClick={() => onAnswer({ keep: true })}>{t('updateComponents.question.keepWire')}</SecondaryButton>}
        {about === 'gone' && <SecondaryButton type="button" disabled={isBusy} onClick={() => onAnswer({ keep: true })}>{t('updateComponents.question.letGo')}</SecondaryButton>}
        {about === 'shape' && <SecondaryButton type="button" disabled={isBusy} onClick={() => onAnswer({ keep: true })}>{t('updateComponents.question.takeShape')}</SecondaryButton>}
      </div>
      {about === 'output' && readers !== '' && <p className="text-xs text-muted-fg">{t('updateComponents.question.readBy', { fields: readers })}</p>}
      {((about === 'wire' && !input) || (about === 'output' && readers === '')) && <p className="text-xs text-muted-fg">{t('updateComponents.question.onCanvas')}</p>}
      {about === 'value' && !canAnswer && <p className="text-xs text-muted-fg">{t('updateComponents.question.inStep')}</p>}
      {!KNOWN.has(about) && <p className="text-xs text-muted-fg">{t('updateComponents.question.unknown')}</p>}
    </section>
  );
}
