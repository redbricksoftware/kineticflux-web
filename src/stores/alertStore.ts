import { create } from 'zustand';

export type AlertVariant = 'success' | 'error' | 'info';

export interface AlertAction {
  label: string;
  onClick: () => void;
}

export interface Alert {
  id: string;
  variant: AlertVariant;
  title: string;
  description?: string;
  /** ms before auto-dismiss. Pass `null` to keep the alert sticky until manually dismissed. Default 4000. */
  ttl?: number | null;
  action?: AlertAction;
}

interface AlertStore {
  alerts: Alert[];
  push(alert: Omit<Alert, 'id'>): void;
  dismiss(id: string): void;
}

const DEFAULT_TTL = 4000;

export const useAlertStore = create<AlertStore>((set, get) => ({
  alerts: [],
  push(alert) {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const ttl = alert.ttl === undefined ? DEFAULT_TTL : alert.ttl;
    set({ alerts: [...get().alerts, { ...alert, id }] });
    if (ttl !== null) {
      setTimeout(() => get().dismiss(id), ttl);
    }
  },
  dismiss(id) {
    set({ alerts: get().alerts.filter((a) => a.id !== id) });
  },
}));
