import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

// ==========================================
// TIPOS PÚBLICOS
// ==========================================

export interface UserPublicProfile {
  id: string;
  name: string;
  username: string;
  role: 'admin';
}

// ==========================================
// CONFIGURAÇÃO DE AMBIENTE (OBRIGATÓRIA, SEM FALLBACKS)
// ==========================================

const MIN_JWT_SECRET_LENGTH = 32;

function requireEnv(name: 'ADMIN_USERNAME' | 'ADMIN_PASSWORD_HASH' | 'JWT_SECRET'): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Variável de ambiente obrigatória ausente: ${name}`);
  }
  return value;
}

function getAdminUsername(): string {
  return requireEnv('ADMIN_USERNAME');
}

function getAdminPasswordHash(): string {
  return requireEnv('ADMIN_PASSWORD_HASH');
}

function getJwtSecret(): string {
  return requireEnv('JWT_SECRET');
}

/**
 * Valida no boot do servidor a configuração de autenticação.
 * Lança erro se alguma variável obrigatória estiver ausente ou fraca.
 */
export function validateAuthEnv(): void {
  getAdminUsername();
  const hash = getAdminPasswordHash();
  const secret = getJwtSecret();

  if (!/^\$2[aby]\$\d{2}\$/.test(hash)) {
    throw new Error('ADMIN_PASSWORD_HASH deve ser um hash bcrypt válido.');
  }
  if (secret.length < MIN_JWT_SECRET_LENGTH) {
    throw new Error(`JWT_SECRET deve ter pelo menos ${MIN_JWT_SECRET_LENGTH} caracteres.`);
  }
  console.log('🔐 [AUTH] Configuração de autenticação validada com sucesso.');
}

// ==========================================
// PERFIL DO ÚNICO ADMINISTRADOR
// ==========================================

function getAdminProfile(): UserPublicProfile {
  return {
    id: 'admin_fixed',
    name: process.env.ADMIN_DISPLAY_NAME || 'Administrador',
    username: getAdminUsername(),
    role: 'admin',
  };
}

/**
 * Gera um token JWT assinado para a sessão do administrador
 */
export function generateToken(): string {
  const profile = getAdminProfile();
  return jwt.sign(
    {
      id: profile.id,
      username: profile.username,
      role: profile.role,
      name: profile.name,
    },
    getJwtSecret(),
    { expiresIn: '30d' }
  );
}

/**
 * Valida e decodifica um token JWT
 */
export function verifyToken(token: string): jwt.JwtPayload | null {
  try {
    return jwt.verify(token, getJwtSecret()) as jwt.JwtPayload;
  } catch {
    return null;
  }
}

// ==========================================
// AUTENTICAÇÃO
// ==========================================

/**
 * Autentica o usuário verificando as credenciais contra as variáveis de ambiente.
 * Só existe um único usuário (administrador) no sistema.
 */
export async function loginUser(
  username: string,
  password: string
): Promise<{ user: UserPublicProfile; token: string }> {
  if (!username || !password) {
    throw new Error('Usuário e senha são obrigatórios.');
  }

  const adminUsername = getAdminUsername();
  const adminPasswordHash = getAdminPasswordHash();

  // Comparação case-insensitive do username
  const usernameMatch = username.trim().toLowerCase() === adminUsername.toLowerCase();

  // Comparação timing-safe da senha via bcrypt
  const passwordMatch = await bcrypt.compare(password, adminPasswordHash);

  if (!usernameMatch || !passwordMatch) {
    // Mensagem genérica — não revela qual campo está errado
    throw new Error('Usuário ou senha incorretos.');
  }

  const user = getAdminProfile();
  const token = generateToken();

  return { user, token };
}

/**
 * Busca o perfil do usuário pelo ID (apenas o admin existe)
 */
export function findUserById(id: string): UserPublicProfile | null {
  if (id !== 'admin_fixed') return null;
  try {
    return getAdminProfile();
  } catch {
    return null;
  }
}
