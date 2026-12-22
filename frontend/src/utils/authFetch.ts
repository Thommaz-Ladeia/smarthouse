/**
 * authFetch — fetch com o token JWT. Em 401 (token ausente, inválido ou expirado)
 * limpa a sessão e avisa o AuthContext via evento `smartfrank-unauthorized`.
 */
export const TOKEN_KEY = 'smartfrank_token';
export const UNAUTHORIZED_EVENT = 'smartfrank-unauthorized';

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEY);
}

export async function authFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (options.body && typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(url, { ...options, headers });
  if (res.status === 401 && typeof window !== 'undefined') {
    localStorage.removeItem(TOKEN_KEY);
    window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
  }
  return res;
}

/** Atalho para JSON: lança Error com a mensagem do backend em respostas não-2xx. */
export async function apiJson<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await authFetch(url, options);
  const data = (await res.json().catch(() => ({}))) as T & {
    error?: string;
    message?: string;
    issues?: Array<{ path?: Array<string | number>; message: string }>;
  };
  if (!res.ok) {
    const issues = data.issues?.map((i) => `${i.path?.join('.') || 'campo'}: ${i.message}`).join('; ');
    throw new Error(data.error || issues || data.message || `Erro ${res.status}`);
  }
  return data;
}

/** Acrescenta ?token= para recursos que não enviam headers (EventSource, <img>, <video>). */
export function withToken(url: string): string {
  const token = getStoredToken();
  if (!token) return url;
  return `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;
}
