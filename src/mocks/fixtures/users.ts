export interface MockUser {
  userId: string;
  emailOrUserName: string;
  name: string;
  isAccountActive: boolean;
  preferredLanguage: 'en';
  preferredTheme: 'light' | 'dark' | 'system';
  notificationPreferences: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  password: string | null; // mock-only; 'password' for everyone, null until they set one
}

export const MOCK_PASSWORD = 'password';

export const mockUsers: MockUser[] = [
  {
    userId: '11111111-1111-1111-1111-111111111111',
    emailOrUserName: 'super@redbrick.com',
    name: 'Super Admin',
    isAccountActive: true,
    preferredLanguage: 'en',
    preferredTheme: 'light',
    notificationPreferences: {},
    createdAt: '2026-04-01T00:00:00Z',
    updatedAt: '2026-04-01T00:00:00Z',
    password: MOCK_PASSWORD,
  },
  {
    userId: '22222222-2222-2222-2222-222222222222',
    emailOrUserName: 'platform@redbrick.com',
    name: 'Platform Admin',
    isAccountActive: true,
    preferredLanguage: 'en',
    preferredTheme: 'light',
    notificationPreferences: {},
    createdAt: '2026-04-02T00:00:00Z',
    updatedAt: '2026-04-02T00:00:00Z',
    password: MOCK_PASSWORD,
  },
  {
    userId: '33333333-3333-3333-3333-333333333333',
    emailOrUserName: 'bryce@acme.com',
    name: 'Bryce Deneen',
    isAccountActive: true,
    preferredLanguage: 'en',
    preferredTheme: 'light',
    notificationPreferences: {},
    createdAt: '2026-04-05T00:00:00Z',
    updatedAt: '2026-04-05T00:00:00Z',
    password: MOCK_PASSWORD,
  },
  {
    userId: '44444444-4444-4444-4444-444444444444',
    emailOrUserName: 'alice@acme.com',
    name: 'Alice Engineer',
    isAccountActive: true,
    preferredLanguage: 'en',
    preferredTheme: 'light',
    notificationPreferences: {},
    createdAt: '2026-04-14T00:00:00Z',
    updatedAt: '2026-04-14T00:00:00Z',
    password: MOCK_PASSWORD,
  },
  {
    userId: '55555555-5555-5555-5555-555555555555',
    emailOrUserName: 'diana@acme.com',
    name: 'Diana Operator',
    isAccountActive: true,
    preferredLanguage: 'en',
    preferredTheme: 'light',
    notificationPreferences: {},
    createdAt: '2026-04-22T00:00:00Z',
    updatedAt: '2026-04-22T00:00:00Z',
    password: MOCK_PASSWORD,
  },
  {
    userId: '66666666-6666-6666-6666-666666666666',
    emailOrUserName: 'eve@globex.com',
    name: 'Eve Viewer',
    isAccountActive: false,
    preferredLanguage: 'en',
    preferredTheme: 'light',
    notificationPreferences: {},
    createdAt: '2026-04-30T00:00:00Z',
    updatedAt: '2026-04-30T00:00:00Z',
    password: MOCK_PASSWORD,
  },
];

export function findUserByEmail(email: string): MockUser | undefined {
  return mockUsers.find((u) => u.emailOrUserName === email);
}

export function findUserById(id: string): MockUser | undefined {
  return mockUsers.find((u) => u.userId === id);
}
