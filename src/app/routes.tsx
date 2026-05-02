import { Route, Routes as RRRoutes } from 'react-router';

export function Routes() {
  return (
    <RRRoutes>
      <Route
        path="/"
        element={
          <div className="flex h-screen items-center justify-center text-fg">
            <div className="text-center">
              <h1 className="text-2xl font-semibold">⬢ integrationbuilder</h1>
              <p className="mt-2 text-sm text-muted-fg">Web shell bootstrapping…</p>
            </div>
          </div>
        }
      />
    </RRRoutes>
  );
}
