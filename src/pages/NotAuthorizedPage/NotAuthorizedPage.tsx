import { Link } from 'react-router';

export function NotAuthorizedPage() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center">
      <h1 className="text-xl font-semibold">403 — Not authorized</h1>
      <p className="text-sm text-muted-fg">You don't have permission to view this page.</p>
      <Link to="/" className="mt-4 text-sm underline">Back to home</Link>
    </div>
  );
}
