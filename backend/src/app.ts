import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import type { Container } from './container';
import healthRoutes from './routes/health';
import { realtimeRoutes } from './routes/realtime';
import { alertsRoutes, historyRoutes } from './routes/history';
import { authRoutes } from './routes/auth';
import { requireAuth, requireAuthOrQueryToken } from './middlewares/auth';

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
  app.set('trust proxy', 1);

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

  return app;
}
