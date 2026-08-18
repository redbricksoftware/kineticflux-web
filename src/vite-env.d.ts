/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_USE_MOCKS?: string;
  readonly VITE_SSE_GATEWAY_URL?: string;
  /** Request timeout (ms) for the app's own axios clients (client.ts,
   *  authStore.ts's authClient). Defaults to 20000 when unset. */
  readonly VITE_API_TIMEOUT_MS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
