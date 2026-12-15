import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import {
  getRememberMePreference,
  isSupabaseAuthConfigured,
  setRememberMePreference,
  supabase,
} from '../services/supabase';
import {
  ApiHttpError,
  bootstrapAuthWorkspace,
  configureApiAuthProvider,
  fetchAuthMe,
} from '../services/api';
import type { AuthMeResponse, ModulePermissionFlags, WorkspaceRole } from '../types/api';

const ACTIVE_WORKSPACE_KEY = 'nexflow.auth.workspace_id';

export type WorkspaceSyncStatus = 'idle' | 'syncing' | 'synced' | 'backend_pending' | 'error';

export interface SignUpInput {
  fullName: string;
  workspaceName?: string;
  inviteToken?: string;
  email: string;
  password: string;
}

export interface SignUpOutcome {
  needsEmailConfirmation: boolean;
  message: string;
}

interface AuthContextValue {
  isAuthConfigured: boolean;
  isInitializing: boolean;
  isRecoveryMode: boolean;
  session: Session | null;
  user: User | null;
  authMe: AuthMeResponse | null;
  activeWorkspaceId: string | null;
  workspaceSyncStatus: WorkspaceSyncStatus;
  workspaceSyncError: string | null;
  rememberMe: boolean;
  signIn: (email: string, password: string, rememberMe: boolean) => Promise<void>;
  signUp: (input: SignUpInput) => Promise<SignUpOutcome>;
  resendConfirmation: (email: string) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
  clearRecoveryMode: () => void;
  signOut: () => Promise<void>;
  setActiveWorkspaceId: (workspaceId: string) => void;
  refreshWorkspaceProfile: () => Promise<void>;
  canViewModule: (moduleKey: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function getSavedWorkspaceId(): string | null {
  try {
    return window.localStorage.getItem(ACTIVE_WORKSPACE_KEY);
  } catch {
    return null;
  }
}

function saveWorkspaceId(workspaceId: string | null): void {
  try {
    if (workspaceId) {
      window.localStorage.setItem(ACTIVE_WORKSPACE_KEY, workspaceId);
    } else {
      window.localStorage.removeItem(ACTIVE_WORKSPACE_KEY);
    }
  } catch {
    // Ignore storage failures.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const isAuthConfigured = isSupabaseAuthConfigured() && supabase !== null;
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isInitializing, setIsInitializing] = useState<boolean>(isAuthConfigured);
  const [isRecoveryMode, setIsRecoveryMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.location.hash.includes('type=recovery') ||
      window.location.hash.startsWith('#reset-password')
    );
  });
  const [rememberMe, setRememberMe] = useState<boolean>(getRememberMePreference);
  const [authMe, setAuthMe] = useState<AuthMeResponse | null>(null);
  const [activeWorkspaceId, setActiveWorkspaceIdState] = useState<string | null>(
    getSavedWorkspaceId
  );
  const [workspaceSyncStatus, setWorkspaceSyncStatus] = useState<WorkspaceSyncStatus>('idle');
  const [workspaceSyncError, setWorkspaceSyncError] = useState<string | null>(null);

  const sessionRef = useRef<Session | null>(session);
  sessionRef.current = session;
  const workspaceRef = useRef<string | null>(activeWorkspaceId);
  workspaceRef.current = activeWorkspaceId;

  useEffect(() => {
    configureApiAuthProvider(() => ({
      accessToken: sessionRef.current?.access_token ?? null,
      workspaceId: workspaceRef.current,
    }));
    return () => configureApiAuthProvider(null);
  }, []);

  // Supabase may emit INITIAL_SESSION and SIGNED_IN for the same restore.
  // Only the latest session/workspace pair may commit a profile or bootstrap.
  const syncVersion = useRef(0);
  const syncBackendWorkspace = useCallback(async (activeSession: Session | null) => {
    const version = ++syncVersion.current;
    if (!activeSession?.access_token) {
      setAuthMe(null);
      setWorkspaceSyncStatus('idle');
      setWorkspaceSyncError(null);
      return;
    }

    setWorkspaceSyncStatus('syncing');
    setWorkspaceSyncError(null);

    try {
      let profile: AuthMeResponse;
      try {
        profile = await fetchAuthMe();
      } catch (err) {
        if (version !== syncVersion.current) return;
        if (err instanceof ApiHttpError && err.status === 404) {
          setAuthMe(null);
          setWorkspaceSyncStatus('backend_pending');
          return;
        }
        if (
          err instanceof ApiHttpError &&
          err.status === 403 &&
          err.code === 'membership_required'
        ) {
          const fullName =
            typeof activeSession.user?.user_metadata?.full_name === 'string'
              ? activeSession.user.user_metadata.full_name
              : undefined;
          const workspaceName =
            typeof activeSession.user?.user_metadata?.workspace_name === 'string'
              ? activeSession.user.user_metadata.workspace_name
              : undefined;
          const inviteToken =
            typeof activeSession.user?.user_metadata?.invite_token === 'string'
              ? activeSession.user.user_metadata.invite_token
              : undefined;
          profile = await bootstrapAuthWorkspace({
            full_name: fullName,
            workspace_name: workspaceName,
            invite_token: inviteToken,
          });
        } else {
          throw err;
        }
      }

      if (version !== syncVersion.current) return;
      workspaceRef.current = profile.workspace_id;
      setAuthMe(profile);
      setActiveWorkspaceIdState(profile.workspace_id);
      saveWorkspaceId(profile.workspace_id);
      setWorkspaceSyncStatus('synced');
    } catch (err) {
      if (version !== syncVersion.current) return;
      setAuthMe(null);
      setWorkspaceSyncStatus('error');
      setWorkspaceSyncError(
        err instanceof Error ? err.message : 'Unable to sync NexFlow workspace permissions.'
      );
    }
  }, []);

  useEffect(() => {
    if (!supabase) {
      setIsInitializing(false);
      return;
    }

    let isMounted = true;

    // The initial Supabase event includes the restored session.
    const { data: subscription } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!isMounted) return;
      if (event === 'PASSWORD_RECOVERY') {
        setIsRecoveryMode(true);
      }
      const previous = sessionRef.current;
      const changed = previous?.access_token !== nextSession?.access_token;
      if (previous?.user.id !== nextSession?.user.id) setAuthMe(null);
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      sessionRef.current = nextSession;
      setIsInitializing(false);

      if (!nextSession) {
        ++syncVersion.current;
        if (event === 'SIGNED_OUT') setIsRecoveryMode(false);
        if (event === 'INITIAL_SESSION') return;
        workspaceRef.current = null;
        setAuthMe(null);
        setActiveWorkspaceIdState(null);
        saveWorkspaceId(null);
        setWorkspaceSyncStatus('idle');
        setWorkspaceSyncError(null);
      } else if (changed) {
        void syncBackendWorkspace(nextSession);
      }
    });

    return () => {
      isMounted = false;
      ++syncVersion.current;
      sessionRef.current = null;
      subscription.subscription.unsubscribe();
    };
  }, [syncBackendWorkspace]);

  const signIn = useCallback(async (email: string, password: string, remember: boolean) => {
    if (!supabase) {
      throw new Error(
        'Supabase Auth is not configured in frontend/.env yet (missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY).'
      );
    }
    setRememberMe(remember);
    setRememberMePreference(remember);

    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) {
      throw new Error(error.message);
    }
  }, []);

  const signUp = useCallback(
    async ({
      fullName,
      workspaceName,
      inviteToken,
      email,
      password,
    }: SignUpInput): Promise<SignUpOutcome> => {
      if (!supabase) {
        throw new Error(
          'Supabase Auth is not configured in frontend/.env yet (missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY).'
        );
      }
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/#login`,
          data: {
            full_name: fullName.trim(),
            workspace_name: workspaceName?.trim() || undefined,
            invite_token: inviteToken?.trim() || undefined,
          },
        },
      });
      if (error) {
        throw new Error(error.message);
      }
      if (!data.session) {
        return {
          needsEmailConfirmation: true,
          message: 'Check your inbox for a confirmation link before signing in.',
        };
      }
      return {
        needsEmailConfirmation: false,
        message: 'Account created and signed in.',
      };
    },
    []
  );

  const resendConfirmation = useCallback(async (email: string) => {
    if (!supabase) {
      throw new Error(
        'Supabase Auth is not configured in frontend/.env yet (missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY).'
      );
    }
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim(),
      options: {
        emailRedirectTo: `${window.location.origin}/#login`,
      },
    });
    if (error) {
      throw new Error(error.message);
    }
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    if (!supabase) {
      throw new Error(
        'Supabase Auth is not configured in frontend/.env yet (missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY).'
      );
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/#reset-password`,
    });
    if (error) {
      throw new Error(error.message);
    }
  }, []);

  const updatePassword = useCallback(async (newPassword: string) => {
    if (!supabase) {
      throw new Error(
        'Supabase Auth is not configured in frontend/.env yet (missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY).'
      );
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      throw new Error(error.message);
    }
  }, []);

  const clearRecoveryMode = useCallback(() => {
    setIsRecoveryMode(false);
  }, []);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) {
      throw new Error(error.message);
    }
  }, []);

  const setActiveWorkspaceId = useCallback(
    (workspaceId: string) => {
      setAuthMe(null);
      setActiveWorkspaceIdState(workspaceId || null);
      saveWorkspaceId(workspaceId);
      workspaceRef.current = workspaceId || null;
      void syncBackendWorkspace(sessionRef.current);
    },
    [syncBackendWorkspace]
  );

  const refreshWorkspaceProfile = useCallback(async () => {
    await syncBackendWorkspace(sessionRef.current);
  }, [syncBackendWorkspace]);

  const canViewModule = useCallback(
    (moduleKey: string): boolean => {
      const permissions: Record<string, ModulePermissionFlags> | undefined = authMe?.permissions;
      if (!permissions) return true;
      const entry = permissions[moduleKey];
      return entry ? Boolean(entry.can_view) : true;
    },
    [authMe]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      isAuthConfigured,
      isInitializing,
      isRecoveryMode,
      session,
      user,
      authMe,
      activeWorkspaceId,
      workspaceSyncStatus,
      workspaceSyncError,
      rememberMe,
      signIn,
      signUp,
      resendConfirmation,
      requestPasswordReset,
      updatePassword,
      clearRecoveryMode,
      signOut,
      setActiveWorkspaceId,
      refreshWorkspaceProfile,
      canViewModule,
    }),
    [
      isAuthConfigured,
      isInitializing,
      isRecoveryMode,
      session,
      user,
      authMe,
      activeWorkspaceId,
      workspaceSyncStatus,
      workspaceSyncError,
      rememberMe,
      signIn,
      signUp,
      resendConfirmation,
      requestPasswordReset,
      updatePassword,
      clearRecoveryMode,
      signOut,
      setActiveWorkspaceId,
      refreshWorkspaceProfile,
      canViewModule,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider.');
  }
  return ctx;
}

export type { WorkspaceRole };
