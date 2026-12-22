import type { Request, Response } from 'express';

interface SseClient {
  id: string;
  res: Response;
}

/** Hub de Server-Sent Events com heartbeat a cada 25 s. */
export class SseHub {
  private clients = new Map<string, SseClient>();
  private heartbeat: NodeJS.Timeout;

  constructor() {
    this.heartbeat = setInterval(() => {
      if (this.clients.size > 0) this.broadcast('ping', { timestamp: new Date().toISOString() });
    }, 25_000);
    this.heartbeat.unref?.();
  }

  attach(req: Request, res: Response): void {
    const id = `sse-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(`event: connected\ndata: ${JSON.stringify({ clientId: id })}\n\n`);
    this.clients.set(id, { id, res });
    req.on('close', () => this.clients.delete(id));
  }

  broadcast(event: string, data: unknown): void {
    const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const c of this.clients.values()) {
      try {
        c.res.write(frame);
      } catch {
        this.clients.delete(c.id);
      }
    }
  }

  clientCount(): number {
    return this.clients.size;
  }

  stop(): void {
    clearInterval(this.heartbeat);
  }
}
