"use client";

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useAuth } from '@/lib/auth';

function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" className="h-[18px] w-[18px] shrink-0">
      <path fill="#4285F4" d="M43.6 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11c-.5 2.7-2 5-4.3 6.5v5.3h7c4.1-3.8 6.4-9.4 6.4-15.8z" />
      <path fill="#34A853" d="M24 44c5.9 0 10.9-2 14.6-5.4l-7-5.3c-2 1.3-4.6 2.2-7.6 2.2-5.8 0-10.7-3.9-12.5-9.1h-7.2v5.5C8 39.3 15.3 44 24 44z" />
      <path fill="#FBBC05" d="M11.5 26.4c-.5-1.4-.8-2.9-.8-4.4s.3-3 .8-4.4v-5.5H4.3C2.8 14.9 2 18.3 2 22s.8 7.1 2.3 9.9l7.2-5.5z" />
      <path fill="#EA4335" d="M24 8.5c3.2 0 5.9 1.1 8.1 3.2l6.1-6.1C34.5 2 29.6 0 24 0 15.3 0 8 4.7 4.3 11.6l7.2 5.5C13.3 11.9 18.2 8.5 24 8.5z" />
    </svg>
  );
}

export function AuthModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { login, signup } = useAuth();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [error, setError] = useState<string | null>(null);
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [passwordEnabled, setPasswordEnabled] = useState(false);
  const [methodsLoaded, setMethodsLoaded] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setGoogleEnabled(false);
    setPasswordEnabled(false);
    setMethodsLoaded(false);
    setError(null);
    fetch('/core-api/auth/google/status', { cache: 'no-store' })
      .then((response) => {
        if (!response.ok) throw new Error('Sign-in methods could not be loaded. Please try again.');
        return response.json();
      })
      .then((status) => {
        if (!active) return;
        setGoogleEnabled(Boolean(status.enabled));
        setPasswordEnabled(status.password_enabled === true);
      })
      .catch((error) => { if (active) setError(error.message || 'Sign-in is temporarily unavailable.'); })
      .finally(() => { if (active) setMethodsLoaded(true); });
    return () => { active = false; };
  }, [open]);

  async function handleSubmit(e: any) {
    e.preventDefault();
    if (!passwordEnabled) return;
    setError(null);
    const form = e.target as HTMLFormElement;
    const fd = new FormData(form);
    try {
      if (mode === 'login') {
        await login(String(fd.get('username') || ''), String(fd.get('password') || ''));
      } else {
        await signup(String(fd.get('username') || ''), String(fd.get('email') || ''), String(fd.get('password') || ''), String(fd.get('role') || 'user'));
      }
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed');
    }
  }

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/72 px-4">
      <div className="glass-panel w-full max-w-md rounded-panel p-5">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold">{passwordEnabled && mode === 'signup' ? 'Create account' : 'Sign in'}</h3>
          <button aria-label="Close" className="rounded-full p-2 hover:bg-white/10" onClick={onClose}><X size={16} /></button>
        </div>
        {passwordEnabled ? <div className="mb-3 flex gap-2">
          <button onClick={() => setMode('login')} className={`rounded-full px-3 py-1 ${mode === 'login' ? 'bg-cyan text-charcoal' : 'bg-white/6'}`}>Login</button>
          <button onClick={() => setMode('signup')} className={`rounded-full px-3 py-1 ${mode === 'signup' ? 'bg-cyan text-charcoal' : 'bg-white/6'}`}>Sign up</button>
        </div> : null}
        {!methodsLoaded ? <p role="status" className="mb-4 text-sm">Loading sign-in...</p> : null}
        {error ? <p role="alert" className="mb-4 text-sm text-magenta">{error}</p> : null}
        {methodsLoaded && !googleEnabled && !passwordEnabled && !error ? <p role="alert" className="mb-4 text-sm">Sign-in is temporarily unavailable.</p> : null}
        {googleEnabled ? (
          <div className="mb-4">
            <button
              type="button"
              onClick={() => window.location.assign('/core-api/auth/google/start')}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-white/15 bg-white px-4 py-3 text-sm font-semibold text-charcoal transition hover:border-cyan"
            >
              <GoogleMark /> Continue with Google
            </button>
            {passwordEnabled ? <div className="my-4 flex items-center gap-3 text-[10px] font-semibold uppercase tracking-wider text-white/35">
              <span className="h-px flex-1 bg-white/10" /> or use email <span className="h-px flex-1 bg-white/10" />
            </div> : null}
          </div>
        ) : null}
        {passwordEnabled ? <form className="grid gap-3" onSubmit={handleSubmit}>
          {mode === 'signup' && <input name="email" type="email" placeholder="Email" className="rounded-card border border-white/10 bg-white/8 px-3 py-3" required />}
          <input name="username" placeholder="Username" className="rounded-card border border-white/10 bg-white/8 px-3 py-3" required />
          <input name="password" type="password" placeholder="Password" className="rounded-card border border-white/10 bg-white/8 px-3 py-3" required />
          {mode === 'signup' && (
            <select name="role" className="rounded-card border border-white/10 bg-white/8 px-3 py-3">
              <option value="user">Just exploring</option>
              <option value="creator">Creator</option>
              <option value="provider">Provider</option>
            </select>
          )}
          <div className="mt-2 flex justify-end">
            <button type="submit" className="rounded-full bg-cyan px-4 py-2 font-semibold text-charcoal">{mode === 'login' ? 'Sign in' : 'Create'}</button>
          </div>
        </form> : null}
      </div>
    </div>
  );
}

export default AuthModal;
