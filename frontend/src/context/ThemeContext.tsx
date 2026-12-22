'use client';

import React, { createContext, useContext, useEffect } from 'react';

type Theme = 'dark' | 'light';

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextType>({
  theme: 'dark',
  toggleTheme: () => {},
  setTheme: () => {},
});

function getThemeSnapshot(): Theme {
  if (typeof window === 'undefined') return 'dark';
  const saved = localStorage.getItem('iot-theme');
  return saved === 'light' || saved === 'dark' ? saved : 'dark';
}

function subscribeTheme(callback: () => void) {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('storage', callback);
  window.addEventListener('iot-theme-change', callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener('iot-theme-change', callback);
  };
}

function applyThemeToDom(theme: Theme) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
    root.classList.remove('light');
    document.body.style.backgroundColor = '#09090b';
    document.body.style.color = '#fafafa';
    root.style.colorScheme = 'dark';
  } else {
    root.classList.add('light');
    root.classList.remove('dark');
    document.body.style.backgroundColor = '#f8fafc';
    document.body.style.color = '#09090b';
    root.style.colorScheme = 'light';
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const theme = React.useSyncExternalStore(subscribeTheme, getThemeSnapshot, () => 'dark' as Theme);

  useEffect(() => {
    applyThemeToDom(theme);
    try {
      localStorage.setItem('iot-theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const setTheme = React.useCallback((newTheme: Theme) => {
    applyThemeToDom(newTheme);
    try {
      localStorage.setItem('iot-theme', newTheme);
    } catch {
      // ignore
    }
    window.dispatchEvent(new Event('iot-theme-change'));
  }, []);

  const toggleTheme = React.useCallback(() => {
    const current = getThemeSnapshot();
    const next = current === 'dark' ? 'light' : 'dark';
    setTheme(next);
  }, [setTheme]);

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
