import { useState } from 'react';
import { Cloud, CloudOff, LogOut, Mail, RefreshCw, X } from 'lucide-react';
import {
  getUserProfile,
  isSupabaseConfigured,
  signInWithGoogle,
  signInWithMagicLink,
  signOut,
  type AuthUser,
} from '../lib/supabase';
import type { SyncStatus } from '../lib/sync';
import { UserAvatar } from './UserAvatar';

export interface LocalSyncSummary {
  reviewedCharacters: number;
  knownCharacters: number;
  radicalsTracked: number;
  currentStreak: number;
}

interface AuthModalProps {
  open: boolean;
  user: AuthUser | null;
  syncStatus: SyncStatus;
  pendingOutboxCount: number;
  lastSyncedAt: number | null;
  syncError: string | null;
  localStats?: LocalSyncSummary;
  onClose: () => void;
  onSyncNow: () => void;
}

export function AuthModal({
  open,
  user,
  syncStatus,
  pendingOutboxCount,
  lastSyncedAt,
  syncError,
  localStats,
  onClose,
  onSyncNow,
}: AuthModalProps) {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [magicLinkSent, setMagicLinkSent] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  if (!open) return null;

  const configured = isSupabaseConfigured();

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed');
      setBusy(false);
    }
  };

  const handleMagicLinkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setMagicLinkSent(false);
    setBusy(true);
    try {
      await signInWithMagicLink(email);
      setMagicLinkSent(true);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to send magic link');
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthError(null);
    setBusy(true);
    try {
      await signOut();
      onClose();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-out failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-stone-200 bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-stone-900">
              {user ? 'Account & Cloud Sync' : 'Sign in to Sync Progress'}
            </h2>
            <p className="mt-0.5 text-xs text-stone-500">
              {user
                ? 'Local IndexedDB updates immediately and syncs asynchronously to Supabase.'
                : 'Study works offline in your browser. Sign in to sync across desktop and mobile.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!configured ? (
          <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
            <div className="flex items-center gap-2 font-semibold">
              <CloudOff className="h-4 w-4" />
              <span>Supabase Environment Not Configured</span>
            </div>
            <p className="mt-1.5 leading-relaxed text-amber-800">
              Running in <strong>Local-Only mode</strong>. To enable Google OAuth, Magic Link login,
              and cross-device sync, add <code className="rounded bg-amber-100 px-1">VITE_SUPABASE_URL</code>{' '}
              and <code className="rounded bg-amber-100 px-1">VITE_SUPABASE_ANON_KEY</code> to{' '}
              <code className="rounded bg-amber-100 px-1">.env.local</code> and run{' '}
              <code className="rounded bg-amber-100 px-1">supabase/migrations/001_init.sql</code> in
              your Supabase SQL Editor.
            </p>
          </div>
        ) : user ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <UserAvatar user={user} size="md" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-stone-900">
                      {getUserProfile(user).displayName}
                    </p>
                    {user.email && (
                      <p className="truncate text-xs text-stone-500">{user.email}</p>
                    )}
                  </div>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs font-medium text-stone-700 ring-1 ring-stone-200">
                  <Cloud className="h-3.5 w-3.5 text-emerald-600" />
                  {syncStatus === 'syncing'
                    ? 'Syncing...'
                    : syncStatus === 'offline'
                      ? 'Offline'
                      : syncStatus === 'error'
                        ? 'Sync Error'
                        : 'Synced'}
                </span>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-stone-200/80 pt-3 text-xs text-stone-500">
                <span>Pending uploads: {pendingOutboxCount}</span>
                <span>
                  {lastSyncedAt
                    ? `Last synced ${new Date(lastSyncedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}`
                    : 'Not synced yet'}
                </span>
              </div>
            </div>

            {syncError && (
              <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {syncError}
              </p>
            )}

            <div className="flex gap-3">
              <button
                type="button"
                onClick={onSyncNow}
                disabled={busy || syncStatus === 'syncing'}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-stone-800 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-4 w-4 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`}
                />
                <span>Sync Now</span>
              </button>

              <button
                type="button"
                onClick={() => void handleSignOut()}
                disabled={busy}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-medium text-stone-700 transition hover:bg-stone-50 disabled:opacity-50"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {localStats &&
              (localStats.reviewedCharacters > 0 ||
                localStats.knownCharacters > 0 ||
                localStats.radicalsTracked > 0) && (
                <div className="rounded-2xl border border-amber-200/80 bg-amber-50/70 p-3.5 text-xs text-stone-700">
                  <p className="font-semibold text-stone-900">
                    Your local progress is ready to back up
                  </p>
                  <p className="mt-1 leading-relaxed text-stone-600">
                    Saved only in this browser:{' '}
                    <strong className="text-stone-900">
                      {[
                        localStats.reviewedCharacters > 0 &&
                          `${localStats.reviewedCharacters} reviewed ${
                            localStats.reviewedCharacters === 1 ? 'character' : 'characters'
                          }`,
                        localStats.knownCharacters > 0 &&
                          `${localStats.knownCharacters} known`,
                        localStats.radicalsTracked > 0 &&
                          `${localStats.radicalsTracked} ${
                            localStats.radicalsTracked === 1 ? 'radical' : 'radicals'
                          }`,
                        localStats.currentStreak > 0 &&
                          `${localStats.currentStreak}d streak`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </strong>
                    . Signing in merges everything automatically—nothing will be overwritten.
                  </p>
                </div>
              )}

            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              disabled={busy}
              className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-sm font-medium text-stone-900 shadow-xs transition hover:bg-stone-50 disabled:opacity-50"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              <span>Continue with Google</span>
            </button>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-stone-200" />
              <span className="mx-3 text-[11px] font-medium uppercase tracking-wider text-stone-400">
                or magic link
              </span>
              <div className="flex-grow border-t border-stone-200" />
            </div>

            <form onSubmit={(e) => void handleMagicLinkSubmit(e)} className="space-y-3">
              <div>
                <label htmlFor="magic-email" className="sr-only">
                  Email address
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400" />
                  <input
                    id="magic-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-stone-200 bg-stone-50 py-2.5 pr-3 pl-9 text-sm text-stone-900 placeholder:text-stone-400 focus:border-stone-400 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-stone-800 disabled:opacity-50"
              >
                {busy ? 'Sending link...' : 'Email Me a Magic Link'}
              </button>
            </form>

            {magicLinkSent && (
              <p className="rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                Magic link sent to <strong>{email}</strong>. Check your inbox and open the link on
                this device.
              </p>
            )}

            <p className="pt-1 text-center text-[11px] text-stone-400">
              By signing in, you agree to our{' '}
              <a href="/terms.html" className="underline hover:text-stone-600">
                Terms
              </a>{' '}
              and{' '}
              <a href="/privacy.html" className="underline hover:text-stone-600">
                Privacy Policy
              </a>
              .
            </p>
          </div>
        )}

        {authError && (
          <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {authError}
          </p>
        )}
      </div>
    </div>
  );
}
