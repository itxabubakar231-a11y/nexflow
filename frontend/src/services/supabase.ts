import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const PLACEHOLDER_VALUES = new Set([
  '',
  'your_supabase_project_url',
  'your_supabase_publishable_key',
  'your_supabase_anon_key',
]);

const REMEMBER_ME_KEY = 'nexflow.auth.remember_me';

function isPlaceholder(value: string | undefined): boolean {
  return PLACEHOLDER_VALUES.has((value ?? '').trim());
}

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? '').trim().replace(/\/$/, '');
const SUPABASE_KEY = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
  import.meta.env.VITE_SUPABASE_ANON_KEY ??
  ''
).trim();

export function isSupabaseAuthConfigured(): boolean {
  if (isPlaceholder(SUPABASE_URL) || isPlaceholder(SUPABASE_KEY)) {
    return false;
  }
  return SUPABASE_URL.startsWith('https://') || SUPABASE_URL.startsWith('http://');
}

export function getRememberMePreference(): boolean {
  try {
    const saved = window.localStorage.getItem(REMEMBER_ME_KEY);
    return saved === null ? true : saved === 'true';
  } catch {
    return true;
  }
}

export function setRememberMePreference(remember: boolean): void {
  try {
    window.localStorage.setItem(REMEMBER_ME_KEY, remember ? 'true' : 'false');
  } catch {
    // Ignore storage quota errors in restricted browsing modes.
  }
}

function getStorageAdapter() {
  return {
    getItem(key: string): string | null {
      try {
        const preferred = getRememberMePreference()
          ? window.localStorage
          : window.sessionStorage;
        const value = preferred.getItem(key);
        if (value !== null) {
          return value;
        }
        return (
          window.localStorage.getItem(key) ?? window.sessionStorage.getItem(key)
        );
      } catch {
        return null;
      }
    },
    setItem(key: string, value: string): void {
      try {
        const primary = getRememberMePreference()
          ? window.localStorage
          : window.sessionStorage;
        const secondary = getRememberMePreference()
          ? window.sessionStorage
          : window.localStorage;
        primary.setItem(key, value);
        secondary.removeItem(key);
      } catch {
        // Ignore storage write errors in restricted browsing modes.
      }
    },
    removeItem(key: string): void {
      try {
        window.localStorage.removeItem(key);
        window.sessionStorage.removeItem(key);
      } catch {
        // Ignore storage removal errors.
      }
    },
  };
}

export const supabase: SupabaseClient | null = isSupabaseAuthConfigured()
  ? createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        storage: typeof window !== 'undefined' ? getStorageAdapter() : undefined,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
