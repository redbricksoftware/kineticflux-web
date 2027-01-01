/** Keys of what this browser tab remembers for the person who is signed in, each followed by an id. */
export const ORG_NAME_KEY_PREFIX = 'kf_org_name:';
export const TEST_RUN_INPUT_KEY_PREFIX = 'kf_test_run_input:';

/** At the end of a session: whoever signs in next on this tab must not find it. */
export function forgetSignedInTabStorage(): void {
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(ORG_NAME_KEY_PREFIX) || key.startsWith(TEST_RUN_INPUT_KEY_PREFIX)) sessionStorage.removeItem(key);
    }
  } catch {
    // sessionStorage unavailable
  }
}
