import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import type { Container } from './container';
import healthRoutes from './routes/health';
import { realtimeRoutes } from './routes/realtime';
import { alertsRoutes, historyRoutes } from './routes/history';
import { authRoutes } from './routes/auth';
import { requireAuth, requireAuthOrInternal, requireAuthOrQueryToken } from './middlewares/auth';
import { devicesRoutes } from './routes/devices';
import { mcpRoutes } from './routes/mcp';
import { eventsRoutes } from './routes/events';
import { emergencyRoutes } from './routes/emergency';
import { chatRoutes } from './routes/chat';
import { agenticRoutes } from './routes/agentic';
import { visionRoutes } from './routes/vision';

const DEFAULT_ORIGINS = [
  'http://localhost:3001',
  'http://localhost:3000',
  'http://127.0.0.1:3001',
  'http://127.0.0.1:3000',
];

function allowedOrigins(): string[] {
  const extra = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  return [...DEFAULT_ORIGINS, ...extra];
}

export function isOriginAllowed(origin: string): boolean {
  const list = allowedOrigins();
  return list.includes('*') || list.includes(origin);
}

export function createApp(c: Container): express.Express {
  const app = express();
  // Só confie em X-Forwarded-For atrás de um proxy reverso (TRUST_PROXY=1); senão o IP do limite de login seria forjável.
  if (process.env.TRUST_PROXY) app.set('trust proxy', /^\d+$/.test(process.env.TRUST_PROXY) ? Number(process.env.TRUST_PROXY) : process.env.TRUST_PROXY);

  app.use(
    compression({
      filter: (req, res) => {
        // Não comprimir SSE para não bufferizar eventos em tempo real
        if (req.headers.accept?.includes('text/event-stream')) return false;
        return compression.filter(req, res);
      },
      threshold: 1024,
    })
  );

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'blob:', '*'],
          mediaSrc: ["'self'", 'blob:', '*'],
          connectSrc: ["'self'", '*'],
        },
      },
    })
  );

  const corsOptions: cors.CorsOptions = {
    origin: (origin, callback) => {
      if (!origin || isOriginAllowed(origin)) return callback(null, true);
      console.warn(`⚠️ [CORS] Origem bloqueada: ${origin}`);
      return callback(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-internal-secret', 'Accept', 'Origin'],
    credentials: true,
    optionsSuccessStatus: 200,
  };
  app.use(cors(corsOptions));
  app.options('*', cors(corsOptions));

  const jsonSmall = express.json({ limit: '200kb' });

  app.use('/health', healthRoutes);
  app.use('/api/auth', jsonSmall, authRoutes());
  app.use('/api/realtime', requireAuthOrQueryToken, realtimeRoutes(c));
  app.use('/api/alerts', requireAuth, jsonSmall, alertsRoutes(c));
  app.use('/api/history', requireAuth, jsonSmall, historyRoutes(c));
  app.use('/api/devices', requireAuth, jsonSmall, devicesRoutes(c));
  app.use('/api/mcp', requireAuthOrInternal, jsonSmall, mcpRoutes(c));
  app.use('/api/events', requireAuthOrInternal, jsonSmall, eventsRoutes(c));
  app.use('/api/chat', requireAuth, jsonSmall, chatRoutes(c));
  app.use('/api/agentic', requireAuth, jsonSmall, agenticRoutes(c));
  app.use('/api/vision', requireAuthOrInternal, express.json({ limit: '15mb' }), visionRoutes(c));
  app.use('/api/emergency', requireAuthOrInternal, jsonSmall, emergencyRoutes(c));

  // Rotas específicas de cada driver: /api/drivers/<type>/*
  // (autenticação fica a cargo do driver: rotas de mídia aceitam ?token=)
  const jsonLarge = express.json({ limit: '15mb' });
  for (const driver of c.registry.list()) {
    if (driver.routes) app.use(`/api/drivers/${driver.type}`, jsonLarge, driver.routes(c.ctx));
  }

  return app;
}
