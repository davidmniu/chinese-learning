import { createClient, type Session, type SupabaseClient, type User } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export function isSupabaseConfigured(): boolean {
  return Boolean(
    supabaseUrl &&
      supabaseAnonKey &&
      !supabaseUrl.includes('your-project-id') &&
      !supabaseAnonKey.includes('your-anon-public-key')
  );
}

export const supabase: SupabaseClient | null = isSupabaseConfigured()
  ? createClient(supabaseUrl!, supabaseAnonKey!, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export type AuthUser = User;
export type AuthSession = Session;

export interface UserProfileInfo {
  displayName: string;
  email: string | null;
  avatarUrl: string | null;
  initials: string;
}

export function getUserProfile(user: AuthUser): UserProfileInfo {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const identityData = ((user.identities?.[0]?.identity_data ?? {}) as Record<string, unknown>);

  const rawName =
    (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
    (typeof meta.name === 'string' && meta.name.trim()) ||
    (typeof identityData.full_name === 'string' && identityData.full_name.trim()) ||
    (typeof identityData.name === 'string' && identityData.name.trim()) ||
    user.email?.split('@')[0] ||
    'Account';

  const rawAvatar =
    (typeof meta.avatar_url === 'string' && meta.avatar_url.trim()) ||
    (typeof meta.picture === 'string' && meta.picture.trim()) ||
    (typeof identityData.avatar_url === 'string' && identityData.avatar_url.trim()) ||
    (typeof identityData.picture === 'string' && identityData.picture.trim()) ||
    null;

  const avatarUrl = rawAvatar && rawAvatar.startsWith('https://') ? rawAvatar : null;
  const parts = rawName.split(/\s+/).filter(Boolean);
  const initials =
    parts.length >= 2
      ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
      : rawName.slice(0, 2).toUpperCase();

  return {
    displayName: rawName,
    email: user.email ?? null,
    avatarUrl,
    initials,
  };
}

export async function signInWithGoogle(): Promise<void> {
  if (!supabase) {
    throw new Error('Supabase is not configured');
  }
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin,
    },
  });
  if (error) {
    throw error;
  }
}

export async function signInWithMagicLink(email: string): Promise<void> {
  if (!supabase) {
    throw new Error('Supabase is not configured');
  }
  const trimmed = email.trim();
  if (!trimmed) {
    throw new Error('Please enter an email address');
  }
  const { error } = await supabase.auth.signInWithOtp({
    email: trimmed,
    options: {
      emailRedirectTo: window.location.origin,
    },
  });
  if (error) {
    throw error;
  }
}

export async function signOut(): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.auth.signOut();
  if (error) {
    throw error;
  }
}
