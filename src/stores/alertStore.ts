import { create } from 'zustand';

export type AlertVariant = 'success' | 'error' | 'info';

export interface Alert {
  id: string;
  variant: AlertVariant;
  title: string;
  description?: string;
  ttl?: number; // ms, default 4000
}

interface AlertStore {
  alerts: Alert[];
  push(alert: Omit<Alert, 'id'>): void;
  dismiss(id: string): void;
}

export const useAlertStore = create<AlertStore>((set, get) => ({
  alerts: [],
  push(alert) {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const ttl = alert.ttl ?? 4000;
    set({ alerts: [...get().alerts, { ...alert, id }] });
    setTimeout(() => get().dismiss(id), ttl);
  },
  dismiss(id) {
    set({ alerts: get().alerts.filter((a) => a.id !== id) });
  },
}));
