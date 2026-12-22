import dotenv from 'dotenv';
dotenv.config();

import path from 'path';
import { createApp } from './app';
import { loadDrivers } from './drivers';
import { initDrivers } from './container';
import { startPresenceService } from './services/presenceService';
import { buildContainer } from './container';
import { validateAuthEnv } from './services/userService';

try {
  validateAuthEnv();
} catch (err) {
  console.error('❌ [BOOT] Configuração de autenticação inválida:', (err as Error).message);
  console.error('   Defina ADMIN_USERNAME, ADMIN_PASSWORD_HASH e JWT_SECRET no backend/.env (veja .env.example).');
  process.exit(1);
}

const port = Number(process.env.PORT || 8080);
const container = buildContainer({ dataDir: path.join(__dirname, '../data'), drivers: loadDrivers() });
const app = createApp(container);

app.listen(port, async () => {
  console.log(`⚡ [SERVER] smartfrank rodando em http://localhost:${port}`);
  startPresenceService(container, container.lights);
  container.agentic.start();
  container.dailyReport.startScheduler();
  container.statusAgent.start();
  await initDrivers(container);
});

const shutdown = () => {
  container.agentic.stop();
  container.dailyReport.stop();
  container.statusAgent.stop();
  container.tasks.stopAll();
  container.mcpNotifications.shutdown();
  container.mcpVision.shutdown();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
