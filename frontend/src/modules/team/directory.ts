import type { AuthMeResponse, TeamInvitation, TeamMember } from '../../types/api';

type ReadResult<T> = { ok: true; value: T } | { ok: false; message: string };

/** Keep independent directory reads independent. A rejected read is not an empty list. */
export async function readTeamDirectory<T extends Record<string, () => Promise<unknown>>>(
  readers: T,
): Promise<{ [K in keyof T]: ReadResult<Awaited<ReturnType<T[K]>>> }> {
  const entries = await Promise.all(Object.entries(readers).map(async ([key, read]) => {
    try {
      return [key, { ok: true, value: await read() }] as const;
    } catch (error) {
      return [key, { ok: false, message: error instanceof Error ? error.message : 'Request failed.' }] as const;
    }
  }));
  return Object.fromEntries(entries) as { [K in keyof T]: ReadResult<Awaited<ReturnType<T[K]>>> };
}

export type InvitationMode = 'authenticated' | 'signed-out' | 'legacy';
type InvitationApi = {
  acceptAuthInvitation: (token: string) => Promise<AuthMeResponse>;
  acceptTeamInvitation: (input: { token: string }) => Promise<{ member: TeamMember; invitation: TeamInvitation }>;
};

/** Acceptance does not depend on any directory response or management permission. */
export async function submitInvitationToken(token: string, mode: InvitationMode, api: InvitationApi) {
  const cleaned = token.trim();
  if (!cleaned) throw new Error('Enter an invitation token.');
  if (mode === 'signed-out') throw new Error('Sign in before accepting your invitation.');
  if (mode === 'authenticated') {
    const profile = await api.acceptAuthInvitation(cleaned);
    if (!profile?.authenticated || !profile.workspace_id) {
      throw new Error('Invitation response did not include a verified workspace. Refresh your profile before retrying.');
    }
    return { kind: 'authenticated' as const, profile };
  }
  // Only the pre-existing unconfigured development mode uses the legacy route.
  const result = await api.acceptTeamInvitation({ token: cleaned });
  return { kind: 'legacy' as const, ...result };
}
