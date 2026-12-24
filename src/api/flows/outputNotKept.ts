/** What of the last output is not in the answer, because it was too large for the run history. In shared-dto from 0.0.331 on (`OutputNotKeptDTO`). */
interface OutputNotKept {
  /** Nothing was kept, not even the names of the fields. */
  everything: boolean;
  /** The fields that the step gave and that are missing. */
  fields: string[];
}

export interface WithNotKept {
  /** Absent or null: the output is complete. */
  notKept?: OutputNotKept | null;
}
