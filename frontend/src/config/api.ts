/**
 * Configuração Centralizada da URL da API do Backend
 * Em desenvolvimento: http://localhost:8080 (padrão)
 * Em produção (Vercel / Railway): Configurado via NEXT_PUBLIC_API_URL
 */
const rawApiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";
const formattedApiUrl =
  rawApiUrl.startsWith("http://") || rawApiUrl.startsWith("https://")
    ? rawApiUrl
    : `https://${rawApiUrl}`;

export const API_BASE_URL = formattedApiUrl.replace(/\/+$/, "");

/**
 * Monta a URL completa para um endpoint da API
 * @param path Endpoint (ex: "/api/automation/status" ou "api/chat")
 */
export const apiUrl = (path: string): string => {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  return `${API_BASE_URL}${cleanPath}`;
};

/**
 * Normaliza e resolve URLs de mídia (snapshots, gravações e streams)
 * Garante que URLs relativas ou com localhost sejam convertidas para a URL de produção do Backend
 */
export const resolveMediaUrl = (url: string | undefined | null): string => {
  if (!url) return "";
  if (url.includes("localhost:8080")) {
    return url.replace(/http:\/\/localhost:8080/g, API_BASE_URL);
  }
  if (url.startsWith("/")) {
    return apiUrl(url);
  }
  return url;
};
