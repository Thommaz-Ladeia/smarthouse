import bcrypt from 'bcryptjs';

export const TEST_PASSWORD = 'senha-de-teste';
export const TEST_INTERNAL_SECRET = 'x'.repeat(40);

/** Define as variáveis de autenticação usadas pelos testes. */
export function setupAuthEnv(): void {
  process.env.ADMIN_USERNAME = 'admin';
  process.env.ADMIN_PASSWORD_HASH = bcrypt.hashSync(TEST_PASSWORD, 4);
  process.env.JWT_SECRET = 'j'.repeat(40);
  process.env.INTERNAL_SECRET = TEST_INTERNAL_SECRET;
}

setupAuthEnv();

export async function testToken(): Promise<string> {
  const { generateToken } = await import('../../src/services/userService');
  return generateToken();
}
