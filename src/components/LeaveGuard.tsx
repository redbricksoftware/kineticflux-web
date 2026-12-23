import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';

/** While it is shown, leaving the page asks `question` first. A page can have only one at a time. */
export function LeaveGuard({ question }: { question: string }) {
  useUnsavedChangesGuard(true, question);
  return null;
}
