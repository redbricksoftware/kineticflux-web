import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center">
      <h1 className="text-xl font-semibold">404 — Not found</h1>
      <Link to="/" className="mt-4 text-sm underline">Back to home</Link>
    </div>
  );
}
