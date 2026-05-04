import axios, { AxiosError, AxiosRequestConfig } from 'axios';
import { useAuthStore } from '@/auth/authStore';

const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

export const client = axios.create({ baseURL: apiBase, withCredentials: true });

client.interceptors.request.use((cfg) => {
  const token = useAuthStore.getState().accessToken;
  if (token) {
    cfg.headers = cfg.headers ?? {};
    (cfg.headers as Record<string, string>).Authorization = `Bearer ${token}`;
  }
  return cfg;
});

let refreshPromise: Promise<void> | null = null;

client.interceptors.response.use(undefined, async (err: AxiosError) => {
  const original = err.config as (AxiosRequestConfig & { _retry?: boolean }) | undefined;
  if (!original || err.response?.status !== 401 || original._retry) throw err;
  if (original.url?.includes('/auth/refresh_token') || original.url?.includes('/auth/login')) throw err;

  original._retry = true;
  refreshPromise ??= useAuthStore
    .getState()
    .refreshAccessToken()
    .catch(async (e) => {
      await useAuthStore.getState().logout();
      if (typeof window !== 'undefined') {
        window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`;
      }
      throw e;
    })
    .finally(() => {
      refreshPromise = null;
    });

  await refreshPromise;
  return client.request(original);
});
