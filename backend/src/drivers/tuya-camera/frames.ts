/** Último frame JPEG (base64) de cada câmera, enviado pelo player do frontend via /sync-frame. */
const latestFrames = new Map<string, { base64: string; at: number }>();
/** Hosts de streams HLS alocados pela Tuya — únicos destinos aceitos pelo hls-proxy. */
const allowedStreamHosts = new Set<string>();

export function setLatestFrame(deviceId: string, base64: string): void {
  latestFrames.set(deviceId, { base64: base64.replace(/^data:[^;]+;base64,/, ''), at: Date.now() });
}

export function getLatestFrame(deviceId: string, maxAgeMs = 5 * 60_000): string | null {
  const f = latestFrames.get(deviceId);
  return f && Date.now() - f.at <= maxAgeMs ? f.base64 : null;
}

export function allowStreamHost(url: string): void {
  try {
    allowedStreamHosts.add(new URL(url).host);
  } catch {
    // URL inválida: ignora
  }
}

export function isAllowedStreamUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return (u.protocol === 'https:' || u.protocol === 'http:') && allowedStreamHosts.has(u.host);
  } catch {
    return false;
  }
}

export function placeholderSvg(cameraName: string, date = new Date()): string {
  const ts = date.toLocaleString('pt-BR');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
<rect width="640" height="360" fill="#0f172a"/>
<text x="320" y="170" fill="#94a3b8" font-family="sans-serif" font-size="22" text-anchor="middle">${cameraName.replace(/[<&>]/g, '')}</text>
<text x="320" y="205" fill="#64748b" font-family="sans-serif" font-size="16" text-anchor="middle">Sem frame ao vivo — ${ts}</text>
</svg>`;
}
