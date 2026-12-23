import { fieldsAreSaved } from '@/lib/unsavedWork';

/** After a save with no edit since: what stands in the steps, and in the panel of one, is saved. */
export function stepsAreSaved(): void {
  fieldsAreSaved(...document.querySelectorAll('.react-flow, [data-step-settings]'));
}
