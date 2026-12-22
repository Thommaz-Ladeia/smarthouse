import { Router, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { loginUser } from '../services/userService';
import { requireAuth, type AuthenticatedRequest } from '../middlewares/auth';

export function authRoutes(): Router {
  const router = Router();

  /** Máximo de 10 tentativas de login por IP a cada 15 minutos. */
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: { success: false, error: 'Muitas tentativas de login. Tente novamente em 15 minutos.' },
    standardHeaders: true,
    legacyHeaders: false,
    validate: { xForwardedForHeader: false },
  });

  router.post('/login', loginLimiter, async (req: Request, res: Response) => {
    try {
      const { identifier, username, password } = req.body ?? {};
      const userIdentifier = String(identifier || username || '').trim();
      if (!userIdentifier || !password) {
        return res.status(400).json({ success: false, error: 'Usuário e senha são obrigatórios.' });
      }
      const result = await loginUser(userIdentifier, String(password));
      return res.json({ success: true, message: 'Login realizado com sucesso!', user: result.user, token: result.token });
    } catch (error) {
      return res.status(401).json({ success: false, error: error instanceof Error ? error.message : 'Erro ao realizar login.' });
    }
  });

  router.get('/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ success: true, user: req.user });
  });

  router.post('/logout', requireAuth, (_req, res) => {
    res.json({ success: true, message: 'Logout realizado com sucesso.' });
  });

  return router;
}
