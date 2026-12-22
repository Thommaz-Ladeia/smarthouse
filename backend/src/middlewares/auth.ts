import type { NextFunction, Request, Response } from 'express';
import { findUserById, verifyToken, type UserPublicProfile } from '../services/userService';
import { isValidInternalSecret } from './internalSecret';

export interface AuthenticatedRequest extends Request {
  user?: UserPublicProfile;
}

const INTERNAL_USER: UserPublicProfile = {
  id: 'admin_fixed',
  name: 'Subsistema MCP interno',
  username: 'mcp-agent',
  role: 'admin',
};

function extractToken(req: Request, allowQuery: boolean): string | null {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice(7);
  // EventSource e <img>/<video> não enviam headers: aceitamos ?token= só em rotas de stream/mídia.
  if (allowQuery && typeof req.query.token === 'string') return req.query.token;
  return null;
}

function authenticate(allowQuery: boolean, allowInternal: boolean) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (allowInternal && isValidInternalSecret(req.headers['x-internal-secret'])) {
      req.user = INTERNAL_USER;
      return next();
    }
    const token = extractToken(req, allowQuery);
    if (!token) {
      return res.status(401).json({ success: false, error: 'Token de autenticação não fornecido.' });
    }
    const payload = verifyToken(token);
    const user = payload?.id ? findUserById(payload.id as string) : null;
    if (!user) {
      return res.status(401).json({ success: false, error: 'Token inválido ou expirado.' });
    }
    req.user = user;
    next();
  };
}

/** Exige JWT no header Authorization. */
export const requireAuth = authenticate(false, false);
/** Exige JWT no header ou em ?token= (SSE, imagens, streams). */
export const requireAuthOrQueryToken = authenticate(true, false);
/** Aceita JWT ou o segredo interno dos servidores MCP (header x-internal-secret). */
export const requireAuthOrInternal = authenticate(false, true);
/** Igual a requireAuthOrInternal, aceitando também ?token=. */
export const requireAuthOrInternalOrQuery = authenticate(true, true);
