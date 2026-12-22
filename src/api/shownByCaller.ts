/**
 * The `onError` of a mutation hook whose callers all show the error themselves, in
 * a dialog or with words of their own. It keeps the global alert (queryClient.ts)
 * quiet, which would say it a second time. src/api/oneErrorMessage.test.ts checks
 * that such callers do show it, and that hooks without it have callers that don't.
 */
export function shownByCaller(): void {}
