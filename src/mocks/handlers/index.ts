import { authHandlers } from './auth';
import { adminUsersHandlers } from './admin-users';
import { assistConfigHandlers } from './assistConfig';
import { organizationsHandlers } from './organizations';
import { membershipsHandlers } from './memberships';
import { tokenSvcHandlers } from './tokenSvc';
import { vaultHandlers } from './vault';
import { flowsHandlers } from './flows';

export const handlers = [
  ...authHandlers,
  ...adminUsersHandlers,
  ...assistConfigHandlers,
  ...organizationsHandlers,
  ...membershipsHandlers,
  ...tokenSvcHandlers,
  ...vaultHandlers,
  ...flowsHandlers,
];
