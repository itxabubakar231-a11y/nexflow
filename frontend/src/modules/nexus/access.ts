import type { Account } from '../../layouts/workspace';
import { kinds, modules, uuid, type Source } from './graph.ts';

export function nexusScope(auth: Account['auth']) {
  const me = auth?.authMe;
  if (
    !auth?.isAuthConfigured ||
    auth.workspaceSyncStatus !== 'synced' ||
    !me?.authenticated ||
    !auth.session?.access_token ||
    !auth.user?.id ||
    me.auth_user_id !== auth.user.id ||
    !uuid(me.workspace_id) ||
    me.workspace_id !== auth.activeWorkspaceId
  )
    return null;
  const sources = kinds.filter(
    (k): k is Source => k !== 'payment' && me.permissions[modules[k]]?.can_view === true
  );
  return { workspace: me.workspace_id, sources };
}
