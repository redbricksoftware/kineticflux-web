import { authHandlers } from './auth';
import { adminUsersHandlers } from './admin-users';
import { organizationsHandlers } from './organizations';
import { membershipsHandlers } from './memberships';
import { tokenSvcHandlers } from './tokenSvc';
import { vaultHandlers } from './vault';

export const handlers = [
  ...authHandlers,
  ...adminUsersHandlers,
  ...organizationsHandlers,
  ...membershipsHandlers,
  ...tokenSvcHandlers,
  ...vaultHandlers,
];
