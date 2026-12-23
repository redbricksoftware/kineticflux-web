import { fieldsAreSaved, isUnreadable } from '@/lib/unsavedWork';

const steps = () => [...document.querySelectorAll('.react-flow, [data-step-settings]')];

/**
 * Before a save. False when text in a field there cannot be read, such as half of a JSON object: what
 * would be stored is another value, the last one that could be. Each such field is told (`onInvalid`) to say so.
 */
export function canBeSaved(parts: Element[] = steps()): boolean {
  const unreadable = parts.flatMap((part) => [...part.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')].filter(isUnreadable));
  for (const field of unreadable) field.checkValidity();
  return unreadable.length === 0;
}

/** After a save with no edit since: what stands in the steps, and in the panel of one, is saved. */
export function stepsAreSaved(): void {
  fieldsAreSaved(...steps());
}
