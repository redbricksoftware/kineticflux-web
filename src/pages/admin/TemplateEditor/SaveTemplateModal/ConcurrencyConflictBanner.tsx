interface Props {
  currentLockVersion: number;
  yourLockVersion: number;
  lastUpdatedByUserId: string | null;
  onReload: () => void;
}

export function ConcurrencyConflictBanner({
  currentLockVersion,
  yourLockVersion,
  lastUpdatedByUserId,
  onReload,
}: Props) {
  return (
    <div role="alert" className="rounded border border-amber-400 bg-amber-50 p-3 text-sm">
      <p>
        Template was edited in another session
        {lastUpdatedByUserId ? ` by ${lastUpdatedByUserId}` : ''}.
        Server has version {currentLockVersion}; your edits are based on version {yourLockVersion}.
      </p>
      <p className="mt-1">Reload to see the latest version. Your in-memory edits will be lost.</p>
      <button
        type="button"
        className="mt-2 rounded bg-amber-600 px-2 py-1 text-xs text-white"
        onClick={onReload}
      >
        Reload
      </button>
    </div>
  );
}
