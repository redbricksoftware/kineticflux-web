import type { ReactNode } from 'react';
import { Navigate } from 'react-router';
import { useAuthStore } from '@/auth/authStore';

/** PL-1: users still on a temporary password are locked to /change-password. */
export function RequirePasswordChanged({ children }: { children: ReactNode }) {
  const mustChange = useAuthStore((s) => s.user?.mustChangePassword ?? false);
  if (mustChange) return <Navigate to="/change-password" replace />;
  return <>{children}</>;
}
