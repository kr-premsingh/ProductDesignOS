"use client";

import React, { createContext, useContext, useEffect, useState } from 'react';
import { showToast } from './toast';

type User = { id: string; username: string; email?: string; display_name?: string; avatar_url?: string; verified?: boolean; roles?: string[] } | null;

type AuthContextValue = {
  user: User;
  token: string | null;
  login: (username: string, password: string) => Promise<void>;
  signup: (username: string, email: string, password: string, role: string) => Promise<void>;
  refreshUser: () => Promise<User>;
  logout: () => void;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User>(null);
  const [token, setToken] = useState<string | null>(null);

  async function refreshUser(): Promise<User> {
    const response = await fetch('/core-api/auth/me', { credentials: 'same-origin', cache: 'no-store' });
    if (!response.ok) {
      setUser(null);
      setToken(null);
      return null;
    }
    const currentUser: User = await response.json();
    setUser(currentUser);
    setToken('cookie-session');
    return currentUser;
  }

  useEffect(() => {
    const controller = new AbortController();
    async function restoreSession() {
      let legacyToken: string | null = null;
      try {
        const raw = localStorage.getItem('pdos_auth');
        if (raw) legacyToken = JSON.parse(raw)?.token || null;
        localStorage.removeItem('pdos_auth');
      } catch {
        localStorage.removeItem('pdos_auth');
      }

      if (legacyToken) {
        await fetch('/core-api/auth/session', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { Authorization: `Bearer ${legacyToken}` },
          signal: controller.signal
        }).catch(() => undefined);
      }

      try {
        const response = await fetch('/core-api/auth/me', {
          credentials: 'same-origin',
          cache: 'no-store',
          signal: controller.signal
        });
        if (!response.ok) return;
        setUser(await response.json());
        setToken('cookie-session');
        const url=new URL(window.location.href);
        if(url.searchParams.get('auth')==='google'){
          showToast(url.searchParams.get('welcome')==='true'?'Welcome! Start with 50 free credits and create up to 5 generations a day.':'Welcome back. Your next idea is waiting.');
          url.searchParams.delete('auth');url.searchParams.delete('welcome');
          window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
        }
      } catch {}
    }
    void restoreSession();
    return () => controller.abort();
  }, []);

  async function login(username: string, password: string) {
    const res = await fetch('/core-api/auth/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-PDOS-Session': 'cookie' },
      body: JSON.stringify({ username, password })
    });
    if (!res.ok) throw new Error('Invalid credentials');
    const data = await res.json();
    setUser(data.user);
    setToken('cookie-session');
    showToast('Welcome back. Your next idea is waiting.');
  }

  async function signup(username: string, email: string, password: string, role: string) {
    const res = await fetch('/core-api/auth/signup', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-PDOS-Session': 'cookie' },
      body: JSON.stringify({ username, email, password, role })
    });
    if (!res.ok) throw new Error('Signup failed');
    const data = await res.json();
    setUser(data.user);
    setToken('cookie-session');
    showToast('Welcome! Start with 50 free credits and create up to 5 generations a day.');
  }

  function logout() {
    void fetch('/core-api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
    setToken(null);
    setUser(null);
    localStorage.removeItem('pdos_auth');
  }

  return <AuthContext.Provider value={{ user, token, login, signup, refreshUser, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export default AuthContext;
