'use client';
import { apiUrl } from '@/config/api';
import { realtimeClient } from '@/services/realtimeClient';
import { TOKEN_KEY, UNAUTHORIZED_EVENT } from '@/utils/authFetch';
import React, { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';

export interface UserProfile {
  id: string;
  name: string;
  username: string;
  email?: string;
  role: 'admin' | 'user';
}

interface AuthContextType {
  user: UserProfile | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (identifier: string, password: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => void;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);
const API_BASE = apiUrl('/api/auth');

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const clearSession = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUser(null);
    realtimeClient.stop();
  }, []);

  const fetchUserProfile = useCallback(
    async (jwt: string) => {
      try {
        const res = await fetch(`${API_BASE}/me`, { headers: { Authorization: `Bearer ${jwt}` } });
        if (res.ok) {
          const data = await res.json();
          if (data.success && data.user) {
            setUser(data.user);
            setToken(jwt);
            localStorage.setItem(TOKEN_KEY, jwt);
            realtimeClient.start();
            return;
          }
        }
        if (res.status === 401) clearSession();
      } catch (err) {
        console.warn('Falha ao validar a sessão:', err);
      } finally {
        setIsLoading(false);
      }
    },
    [clearSession]
  );

  useEffect(() => {
    const saved = localStorage.getItem(TOKEN_KEY);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- restauração de sessão no mount
    if (saved) void fetchUserProfile(saved);
    else setIsLoading(false);
    window.addEventListener(UNAUTHORIZED_EVENT, clearSession);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, clearSession);
  }, [fetchUserProfile, clearSession]);

  const login = async (identifier: string, password: string) => {
    try {
      const res = await fetch(`${API_BASE}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && data.token && data.user) {
        localStorage.setItem(TOKEN_KEY, data.token);
        setToken(data.token);
        setUser(data.user);
        realtimeClient.start();
        return { success: true };
      }
      if (res.status === 429) return { success: false, error: 'Muitas tentativas. Aguarde 15 minutos e tente novamente.' };
      return { success: false, error: data.error || 'Credenciais inválidas.' };
    } catch {
      return { success: false, error: 'Não foi possível conectar ao servidor de autenticação.' };
    }
  };

  const refreshProfile = async () => {
    if (token) await fetchUserProfile(token);
  };

  return (
    <AuthContext.Provider
      value={{ user, token, isAuthenticated: !!user && !!token, isLoading, login, logout: clearSession, refreshProfile }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de um AuthProvider');
  return ctx;
};
