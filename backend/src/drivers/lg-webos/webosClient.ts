/**
 * Cliente LG webOS (SSAP sobre WebSocket na porta 3000), Wake-on-LAN e descoberta SSDP.
 * Funciona apenas na mesma rede local da TV.
 */
import dgram from 'dgram';
import net from 'net';
import WebSocket from 'ws';

export interface TvTarget {
  ip: string;
  clientKey?: string;
  mac?: string;
}

export type RemoteButton = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT' | 'ENTER' | 'BACK' | 'HOME' | 'MENU';

const MANIFEST = {
  manifestVersion: 1,
  appVersion: '1.0',
  signed: {
    created: '20240101',
    appId: 'com.smartfrank.controller',
    vendorId: 'smartfrank',
    localizedAppNames: { '': 'smartfrank' },
    permissions: [
      'LAUNCH',
      'LAUNCH_WEBAPP',
      'APP_TO_APP',
      'CONTROL_AUDIO',
      'CONTROL_POWER',
      'CONTROL_INPUT_TEXT',
      'CONTROL_MOUSE_AND_KEYBOARD',
      'READ_INSTALLED_APPS',
      'READ_CURRENT_CHANNEL',
      'READ_RUNNING_APPS',
      'READ_INPUT_DEVICE_LIST',
      'READ_NETWORK_STATE',
      'READ_TV_CHANNEL_LIST',
      'WRITE_NOTIFICATION_TOAST',
    ],
    serial: 'smartfrank-0001',
  },
};

function registerPayload(clientKey?: string): Record<string, unknown> {
  return { forcePairing: false, pairingType: 'PROMPT', manifest: MANIFEST, ...(clientKey ? { 'client-key': clientKey } : {}) };
}

export class LgWebOsClient {
  private sockets = new Map<string, WebSocket>();
  private counter = 1;

  /** Pede pareamento: a TV exibe um aviso e o usuário deve aceitar no controle remoto (até 60 s). */
  pair(ip: string, timeoutMs = 60_000): Promise<{ success: boolean; clientKey?: string; message: string }> {
    return new Promise((resolve) => {
      let ws: WebSocket;
      try {
        ws = new WebSocket(`ws://${ip}:3000`, { handshakeTimeout: 5000 });
      } catch (err) {
        return resolve({ success: false, message: `Falha ao conectar à TV (${ip}): ${(err as Error).message}` });
      }
      let done = false;
      const finish = (r: { success: boolean; clientKey?: string; message: string }) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (r.success) this.sockets.set(ip, ws);
        else ws.terminate();
        resolve(r);
      };
      const timer = setTimeout(
        () => finish({ success: false, message: 'Tempo esgotado. Aceite o pedido de pareamento na TV com o controle remoto.' }),
        timeoutMs
      );
      ws.on('open', () => ws.send(JSON.stringify({ id: 'register_0', type: 'register', payload: registerPayload() })));
      ws.on('message', (data) => {
        try {
          const msg = JSON.parse(data.toString()) as { type?: string; error?: string; payload?: { 'client-key'?: string } };
          if (msg.type === 'registered' && msg.payload?.['client-key']) {
            finish({ success: true, clientKey: msg.payload['client-key'], message: 'TV pareada com sucesso.' });
          } else if (msg.type === 'error') {
            finish({ success: false, message: `Pareamento recusado: ${msg.error || 'cancelado'}` });
          }
        } catch {
          // mensagem não-JSON: ignora
        }
      });
      ws.on('error', (err) => finish({ success: false, message: `Falha de conexão com a TV (${ip}): ${err.message}` }));
      ws.on('close', () => this.sockets.delete(ip));
    });
  }

  private connect(t: TvTarget): Promise<WebSocket> {
    const existing = this.sockets.get(t.ip);
    if (existing && existing.readyState === WebSocket.OPEN) return Promise.resolve(existing);
    if (!t.clientKey) return Promise.reject(new Error('TV não pareada (sem clientKey). Faça o pareamento primeiro.'));
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://${t.ip}:3000`, { handshakeTimeout: 3000 });
      const timer = setTimeout(() => {
        ws.terminate();
        reject(new Error(`Timeout ao conectar à TV ${t.ip}`));
      }, 5000);
      ws.on('open', () => ws.send(JSON.stringify({ id: 'register_0', type: 'register', payload: registerPayload(t.clientKey) })));
      ws.on('message', function onMsg(data) {
        try {
          const msg = JSON.parse(data.toString()) as { type?: string; error?: string };
          if (msg.type === 'registered') {
            clearTimeout(timer);
            ws.off('message', onMsg);
            resolve(ws);
          } else if (msg.type === 'error') {
            clearTimeout(timer);
            ws.terminate();
            reject(new Error(msg.error || 'Registro recusado pela TV'));
          }
        } catch {
          // ignora
        }
      });
      ws.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
      ws.on('close', () => this.sockets.delete(t.ip));
      this.sockets.set(t.ip, ws);
    });
  }

  /** Envia uma requisição SSAP e aguarda a resposta. */
  async request(t: TvTarget, uri: string, payload: Record<string, unknown> = {}): Promise<{ success: boolean; result?: unknown; error?: string }> {
    try {
      const ws = await this.connect(t);
      const id = `req_${this.counter++}`;
      return await new Promise((resolve) => {
        const timer = setTimeout(() => {
          ws.off('message', onMsg);
          resolve({ success: false, error: 'Timeout de resposta da TV' });
        }, 5000);
        const onMsg = (data: WebSocket.RawData) => {
          try {
            const msg = JSON.parse(data.toString()) as { id?: string; type?: string; error?: string; payload?: { returnValue?: boolean } };
            if (msg.id !== id) return;
            clearTimeout(timer);
            ws.off('message', onMsg);
            if (msg.type === 'error') resolve({ success: false, error: msg.error });
            else resolve({ success: msg.payload?.returnValue !== false, result: msg.payload });
          } catch {
            // ignora
          }
        };
        ws.on('message', onMsg);
        ws.send(JSON.stringify({ id, type: 'request', uri, payload }));
      });
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  }

  /** Botões do controle remoto via socket de ponteiro. */
  async sendButton(t: TvTarget, button: RemoteButton): Promise<boolean> {
    const res = await this.request(t, 'ssap://com.webos.service.networkinput/getPointerInputSocket');
    const socketPath = (res.result as { socketPath?: string } | undefined)?.socketPath;
    if (!res.success || !socketPath) return false;
    return new Promise((resolve) => {
      const ws = new WebSocket(socketPath, { handshakeTimeout: 3000 });
      const timer = setTimeout(() => {
        ws.terminate();
        resolve(false);
      }, 4000);
      ws.on('open', () => {
        ws.send(`type:button\nname:${button}\n\n`, (err) => {
          clearTimeout(timer);
          ws.close();
          resolve(!err);
        });
      });
      ws.on('error', () => {
        clearTimeout(timer);
        resolve(false);
      });
    });
  }

  /** Liga a TV via Wake-on-LAN (magic packet UDP nas portas 9 e 7). */
  wakeOnLan(mac: string, ip?: string): Promise<boolean> {
    const clean = mac.replace(/[^0-9a-fA-F]/g, '');
    if (clean.length !== 12) return Promise.resolve(false);
    const macBuf = Buffer.from(clean, 'hex');
    const packet = Buffer.alloc(102, 0xff);
    for (let i = 0; i < 16; i++) macBuf.copy(packet, 6 + i * 6);
    const targets = ['255.255.255.255', ...(ip ? [ip.replace(/\.\d+$/, '.255')] : [])];
    return new Promise((resolve) => {
      const sock = dgram.createSocket('udp4');
      sock.once('error', () => {
        sock.close();
        resolve(false);
      });
      sock.bind(() => {
        sock.setBroadcast(true);
        let pending = targets.length * 2;
        for (const host of targets) {
          for (const port of [9, 7]) {
            sock.send(packet, port, host, () => {
              if (--pending === 0) {
                sock.close();
                resolve(true);
              }
            });
          }
        }
      });
    });
  }

  /** A TV responde na porta 3000? */
  isReachable(ip: string, timeoutMs = 800): Promise<boolean> {
    return new Promise((resolve) => {
      const s = new net.Socket();
      const done = (ok: boolean) => {
        s.destroy();
        resolve(ok);
      };
      s.setTimeout(timeoutMs);
      s.once('connect', () => done(true));
      s.once('timeout', () => done(false));
      s.once('error', () => done(false));
      s.connect(3000, ip);
    });
  }

  /** Estado atual: ligada/online, volume, mudo e app em primeiro plano. */
  async readState(t: TvTarget): Promise<Record<string, unknown>> {
    if (!(await this.isReachable(t.ip, 600))) return { online: false, powerOn: false };
    const vol = await this.request(t, 'ssap://audio/getVolume');
    const app = await this.request(t, 'ssap://com.webos.applicationManager/getForegroundAppInfo');
    const v = (vol.result ?? {}) as { volume?: number; muted?: boolean; volumeStatus?: { volume?: number; muteStatus?: boolean } };
    const state: Record<string, unknown> = { online: true, powerOn: true };
    const volume = v.volume ?? v.volumeStatus?.volume;
    const muted = v.muted ?? v.volumeStatus?.muteStatus;
    if (typeof volume === 'number') state.volume = volume;
    if (typeof muted === 'boolean') state.muted = muted;
    const appId = (app.result as { appId?: string } | undefined)?.appId;
    if (appId) state.currentApp = appId;
    return state;
  }

  /** Descoberta SSDP de TVs LG na rede local. */
  scan(timeoutMs = 3500): Promise<Array<{ name: string; ip: string; model?: string }>> {
    const found = new Map<string, { name: string; ip: string; model?: string }>();
    return new Promise((resolve) => {
      let sock: dgram.Socket;
      try {
        sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      } catch {
        return resolve([]);
      }
      sock.on('message', async (msg, rinfo) => {
        const text = msg.toString();
        if (!/lg|webos|lge/i.test(text) || found.has(rinfo.address)) return;
        const entry: { name: string; ip: string; model?: string } = { name: `TV LG (${rinfo.address})`, ip: rinfo.address };
        found.set(rinfo.address, entry);
        const loc = text.match(/LOCATION:\s*(http:\/\/[^\r\n]+)/i)?.[1];
        if (loc) {
          try {
            const xml = await (await fetch(loc, { signal: AbortSignal.timeout(1500) })).text();
            entry.name = xml.match(/<friendlyName>([^<]+)<\/friendlyName>/i)?.[1]?.trim() || entry.name;
            entry.model = xml.match(/<modelName>([^<]+)<\/modelName>/i)?.[1]?.trim();
          } catch {
            // sem descrição: mantém nome padrão
          }
        }
      });
      sock.on('error', () => undefined);
      sock.bind(0, () => {
        try {
          sock.setBroadcast(true);
          const search = (st: string) =>
            Buffer.from(['M-SEARCH * HTTP/1.1', 'HOST: 239.255.255.250:1900', 'MAN: "ssdp:discover"', 'MX: 3', `ST: ${st}`, '', ''].join('\r\n'));
          sock.send(search('urn:schemas-upnp-org:device:MediaRenderer:1'), 1900, '239.255.255.250');
          sock.send(search('urn:lge-com:service:webos-second-screen:1'), 1900, '239.255.255.250');
        } catch {
          // ignora falha de multicast
        }
      });
      setTimeout(() => {
        try {
          sock.close();
        } catch {
          // ignora
        }
        resolve([...found.values()]);
      }, timeoutMs);
    });
  }

  closeAll(): void {
    for (const ws of this.sockets.values()) ws.terminate();
    this.sockets.clear();
  }
}

export const webosClient = new LgWebOsClient();
