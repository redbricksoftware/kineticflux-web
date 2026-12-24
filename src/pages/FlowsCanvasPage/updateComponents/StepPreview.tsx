import type { ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ComponentChangelogEntry } from '@kineticflux/shared-dto/components/component-changelog.dto';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import type { ComponentNodeData } from '@kineticflux/shared-dto/components/component-node.dto';
import { InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import type { StepUpgrade, UpgradeDecision, UpgradeQuestion, UpgradeReader } from '@/api/flows/componentUpgrade';
import { PrimaryButton, SecondaryButton } from '@/components/ui';
import { isUuid } from '@/lib/uuid';
import { ChangelogEntryView } from './ChangelogEntryView';
import { isEmpty, lostIn } from './lostIn';
import { QuestionView } from './QuestionView';
import { ValueText } from './ValueText';

interface Props {
  step: StepUpgrade;
  live: ComponentManifestDTO | undefined;
  /** The step as it was sent, and as it would be. */
  before: ComponentNodeData;
  after: ComponentNodeData;
  /** All entries of the changelog since the version of the step. */
  entries: ComponentChangelogEntry[];
  organizationId: string;
  savedSecretNames: ReadonlyMap<string, string> | undefined;
  nameOf: (nodeId: string) => string;
  hasAnswers: boolean;
  /** The answer to the last question is on its way, or an update. */
  isBusy: boolean;
  onAnswer: (input: string, decision: UpgradeDecision) => void;
  onUnstamped: (made: 'current' | 'first') => void;
  onStartOver: () => void;
  onUpgrade: () => void;
}

/** `rows.*.id`: null is any place in a list. */
const pathOf = (names: (string | null)[]) => names.map((name) => name ?? '*').join('.');

export function StepPreview({ step, live, before, after, entries, organizationId, savedSecretNames, nameOf, hasAnswers, isBusy, onAnswer, onUnstamped, onStartOver, onUpgrade }: Props) {
  const { t } = useTranslation('canvas');
  const inputOf = (name: string) => live?.inputs.find((input) => input.name === name);
  const labelOf = (name: string) => inputOf(name)?.displayName ?? name;
  // What svc asks about is shown with its question.
  const lost = lostIn(step, before).filter((change) => !step.questions.some((question) => question.about === 'gone' && question.input === change.input));
  const others = step.changes.filter((change) => change.kind !== 'removed');
  /** Of a field that is gone nobody can say any more whether it held a secret. */
  const mayBeSecret = ({ input, secret }: { input: string; secret?: true }) => secret === true || inputOf(input) === undefined;
  /** A secret that was typed into the step. Its field takes the id of a stored one now. */
  const holdsTypedSecret = ({ input, secret }: UpgradeQuestion) => secret === true && !(typeof before[input] === 'string' && isUuid(before[input]));
  const fieldsOf = (readers: UpgradeReader[]) => readers.map((r) => `${nameOf(r.nodeId)}: ${r.input}`).join(', ');
  const movedPaths = step.paths.filter((path) => path.references.length > 0);
  const moved = step.outputs.filter((output) => output.wires > 0 || output.references.length > 0);

  function valueOf(name: string, label: string, value: unknown, isSecret: boolean): ReactNode {
    // The id of a saved secret or of a connection says nothing to anybody. Any other id may have been typed.
    const secretName = typeof value === 'string' ? savedSecretNames?.get(value) : undefined;
    if (secretName !== undefined) return t('updateComponents.lost.savedSecretNamed', { name: secretName });
    return isEmpty(value) ? t('updateComponents.change.empty') : <ValueText name={name} label={label} value={value} isSecret={isSecret} />;
  }

  return (
    <>
      <h3 className="text-base font-semibold mb-3">
        {live?.displayName ?? step.componentId}
        {' '}— {step.from === null ? t('updateComponents.unstamped.arrow', { to: step.to }) : t('updateComponents.versionArrow', { from: step.from, to: step.to })}
      </h3>
      {entries.map((entry) => <ChangelogEntryView key={entry.version} entry={entry} />)}

      {step.status === 'newer' && <Note title={t('updateComponents.newer.title')} hint={t('updateComponents.newer.hint')} />}
      {step.status === 'failed' && <Note title={t('updateComponents.failed.title')} hint={step.failedAt === undefined ? t('updateComponents.failed.hintAny') : t('updateComponents.failed.hint', { version: step.failedAt })} />}
      {step.status === 'unstamped' && (
        <Note title={t('updateComponents.unstamped.title')} hint={t('updateComponents.unstamped.hint')}>
          <div className="mt-2 flex flex-wrap gap-2">
            <SecondaryButton type="button" disabled={isBusy} onClick={() => onUnstamped('current')}>{t('updateComponents.unstamped.current', { to: step.to })}</SecondaryButton>
            <SecondaryButton type="button" disabled={isBusy} onClick={() => onUnstamped('first')}>{t('updateComponents.unstamped.first')}</SecondaryButton>
          </div>
        </Note>
      )}

      {others.length > 0 && (
        <section aria-label={t('updateComponents.change.title')} className="mt-3 rounded border border-border p-3 text-sm">
          <h4 className="font-semibold">{t('updateComponents.change.title')}</h4>
          <dl className="mt-2 space-y-2 text-xs">
            {others.map((change) => {
              const name = change.to ?? change.input;
              const label = labelOf(name);
              const isConnection = inputOf(name)?.type === InputTypeENUM.CONNECTOR_INSTANCE;
              const old = before[change.input];
              const isSame = change.kind === 'renamed' && JSON.stringify(old) === JSON.stringify(after[name]);
              return (
                <div key={change.input}>
                  <dt className="font-medium">{change.kind === 'renamed' ? t('updateComponents.change.renamed', { from: change.input, to: label }) : label}</dt>
                  {change.text && <dd>{change.text}</dd>}
                  {isConnection && !isSame && <dd>{t('updateComponents.change.connection')}</dd>}
                  {!isConnection && !isSame && (
                    <>
                      {change.kind !== 'added' && <dd className="flex gap-2"><span className="w-16 shrink-0 text-muted-fg">{t('updateComponents.change.before')}</span>{valueOf(change.input, `${label} (${t('updateComponents.change.before')})`, old, change.secret === true)}</dd>}
                      {/* Of a step that is not moved yet svc tells the new value only when it is no secret. */}
                      {(step.status === 'upgraded' || !change.secret) && <dd className="flex gap-2"><span className="w-16 shrink-0 text-muted-fg">{t('updateComponents.change.after')}</span>{valueOf(name, `${label} (${t('updateComponents.change.after')})`, step.status === 'upgraded' ? after[name] : change.new, change.secret === true)}</dd>}
                    </>
                  )}
                </div>
              );
            })}
          </dl>
        </section>
      )}

      {moved.length > 0 && (
        <section aria-label={t('updateComponents.outputs.title')} className="mt-3 rounded border border-border p-3 text-sm">
          <h4 className="font-semibold">{t('updateComponents.outputs.title')}</h4>
          <ul className="mt-1 list-disc pl-5 text-xs">
            {moved.map((output) => (
              <li key={output.from}>
                {t('updateComponents.outputs.renamed', output)}
                {output.wires > 0 && ` ${t('updateComponents.outputs.wires', { count: output.wires })}`}
                {output.references.length > 0 && ` ${t('updateComponents.outputs.references', { fields: fieldsOf(output.references) })}`}
              </li>
            ))}
          </ul>
        </section>
      )}

      {movedPaths.length > 0 && (
        <section aria-label={t('updateComponents.paths.title')} className="mt-3 rounded border border-border p-3 text-sm">
          <h4 className="font-semibold">{t('updateComponents.paths.title')}</h4>
          <ul className="mt-1 list-disc pl-5 text-xs">
            {movedPaths.map(({ from, to, references }) => (
              <li key={pathOf(from)}>
                {t('updateComponents.outputs.renamed', { from: pathOf(from), to: pathOf(to) })} {t('updateComponents.outputs.references', { fields: fieldsOf(references) })}
              </li>
            ))}
          </ul>
        </section>
      )}

      {step.faults.length > 0 && (
        <Note title={t('updateComponents.faults.title')} hint={t('updateComponents.faults.hint')}>
          <ul className="mt-1 list-disc pl-5 text-xs">
            {step.faults.map(({ input, about, reason, readers = [] }) => (
              <li key={`${about} ${input}`}>{reason}{readers.length > 0 && ` ${t('updateComponents.faults.readBy', { fields: fieldsOf(readers) })}`}</li>
            ))}
          </ul>
        </Note>
      )}

      {lost.length > 0 && (
        <Note title={t('updateComponents.lost.title')} hint={t('updateComponents.lost.hint')}>
          <dl className="mt-2 space-y-1 text-xs">
            {lost.map((change) => (
              <div key={change.input}>
                <dt className="font-medium">{labelOf(change.input)}</dt>
                {change.text && <dd>{change.text}</dd>}
                <dd>{valueOf(change.input, labelOf(change.input), before[change.input], mayBeSecret(change))}</dd>
              </div>
            ))}
          </dl>
        </Note>
      )}

      {step.status !== 'unstamped' && step.questions.map((question) => (
        <QuestionView
          key={`${question.about} ${question.input}`}
          question={question}
          mayKeepValue={step.status === 'decide' && !holdsTypedSecret(question)}
          live={live}
          data={before}
          organizationId={organizationId}
          isBusy={isBusy}
          readers={fieldsOf(question.readers ?? [])}
          onAnswer={(decision) => onAnswer(question.input, decision)}
          valueOf={(value) => valueOf(question.input, `${labelOf(question.input)} (${t('updateComponents.change.before')})`, value, mayBeSecret(question))}
        />
      ))}

      <div className="mt-3 flex gap-2">
        {step.status === 'upgraded' && (
          <PrimaryButton type="button" disabled={isBusy} onClick={onUpgrade}>
            {t(lost.length > 0 ? 'updateComponents.upgradeAndLose' : 'updateComponents.upgradeThis')}
          </PrimaryButton>
        )}
        {hasAnswers && <SecondaryButton type="button" disabled={isBusy} onClick={onStartOver}>{t('updateComponents.startOver')}</SecondaryButton>}
      </div>
    </>
  );
}

export function Note({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) {
  return (
    <div
      role="note"
      aria-label={title}
      className="mt-3 rounded border border-orange-300 bg-orange-50 p-3 text-sm text-orange-800 dark:border-orange-700 dark:bg-orange-950 dark:text-orange-200"
    >
      <div className="flex items-center gap-1.5 font-semibold">
        <AlertTriangle size={14} aria-hidden="true" />
        {title}
      </div>
      {hint && <p className="mt-1 text-xs">{hint}</p>}
      {children}
    </div>
  );
}
