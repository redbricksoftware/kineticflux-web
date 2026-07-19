import { describe, it, expect } from 'vitest';
import { RunStatusENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import { STATUS_STYLES, STATUS_DOT_CLASS } from '../statusLabels';

const ALL_STATUSES = Object.values(RunStatusENUM);

/** Pulls the Tailwind color family (e.g. "amber") out of a `bg-<family>-<shade>` class. */
function bgFamily(classes: string): string | undefined {
  return classes.match(/(?:^|\s)bg-([a-z]+)-\d+/)?.[1];
}

describe('statusLabels', () => {
  it('STATUS_DOT_CLASS declares an entry for every RunStatusENUM value', () => {
    for (const status of ALL_STATUSES) {
      expect(STATUS_DOT_CLASS[status]).toBeTruthy();
    }
  });

  // Regression guard for the RunChainStrip/RunHistoryTab dot-color drift
  // (Task 8 fix round 1): a status must render the SAME hue everywhere it
  // appears, whether as a StatusBadge pill (STATUS_STYLES) or a compact dot
  // (STATUS_DOT_CLASS). Two independently hand-rolled maps previously
  // disagreed on RUNNING/QUEUED/CANCELLED.
  it('STATUS_DOT_CLASS uses the same color family as STATUS_STYLES for every status', () => {
    for (const status of ALL_STATUSES) {
      const pillFamily = bgFamily(STATUS_STYLES[status]);
      const dotFamily = bgFamily(STATUS_DOT_CLASS[status]);
      expect(dotFamily).toBe(pillFamily);
    }
  });
});
