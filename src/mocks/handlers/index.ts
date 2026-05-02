import { authHandlers } from './auth';
import { adminUsersHandlers } from './admin-users';

export const handlers = [...authHandlers, ...adminUsersHandlers];
