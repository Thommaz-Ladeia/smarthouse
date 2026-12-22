import dotenv from 'dotenv';
dotenv.config();

import path from 'path';
import { createApp } from './app';
import { buildContainer } from './container';

const port = Number(process.env.PORT || 8080);
const container = buildContainer({ dataDir: path.join(__dirname, '../data') });
const app = createApp(container);

app.listen(port, () => {
  console.log(`⚡ [SERVER] smartfrank rodando em http://localhost:${port}`);
});
