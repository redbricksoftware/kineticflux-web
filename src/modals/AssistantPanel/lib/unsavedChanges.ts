import type { TFunction } from 'i18next';

/** The person saved the flow while the assistant worked on it, and that version stays. */
export const FLOW_CHANGED_MEANWHILE = 'flow_changed_meanwhile';

const NAME = '"(?:[^"\\\\]|\\\\.)*"';
const CHANGE = new RegExp(`(added|removed) (${NAME})|changed (${NAME}) \\((.*?)\\)(?=; |$)|(changed the connections between steps)|and (\\d+) more`, 'g');

const nameIn = (quoted: string): string => JSON.parse(quoted) as string;

/**
 * What svc says was not saved, one line for each change and in the language of the user.
 * Undefined if the message has no such list. A list in words that we do not know is one line.
 */
export function unsavedChangesIn(message: string, t: TFunction): string[] | undefined {
  const list = /were not saved: (.+)\. Ask again/s.exec(message)?.[1];
  if (!list) return undefined;
  const found = [...list.matchAll(CHANGE)];
  if (found.map((m) => m[0]).join('; ') !== list) return [list];
  return found.map(([, verb, step, changed, fields, , more]) => {
    if (step) return t(verb === 'added' ? 'unsaved.added' : 'unsaved.removed', { step: nameIn(step) });
    if (changed) return t('unsaved.changed', { step: nameIn(changed), fields });
    return more ? t('unsaved.more', { n: more }) : t('unsaved.connections');
  });
}
