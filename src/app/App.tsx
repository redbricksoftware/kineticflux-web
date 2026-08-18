import { RouterProvider } from 'react-router';
import { Providers } from './providers';
import { router } from './routes';
import { AppErrorBoundary } from './AppErrorBoundary';

export default function App() {
  // AppErrorBoundary wraps EVERYTHING, including Providers — see its own
  // doc comment for why: it's the last-resort catch for render throws
  // outside the router tree (routes.tsx's RootErrorPage/RouteErrorPage
  // already cover everything inside <RouterProvider>).
  return (
    <AppErrorBoundary>
      <Providers>
        <RouterProvider router={router} />
      </Providers>
    </AppErrorBoundary>
  );
}
