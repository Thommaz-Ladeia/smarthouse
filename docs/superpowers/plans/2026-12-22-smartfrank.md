# smartfrank Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir o smartfrank — framework de dispositivos inteligentes com backend, frontend, servidores MCP e camada de IA, portado do projeto `Iot` sem nada de microcontrolador.

**Architecture:** Núcleo genérico (drivers → registro → store de dispositivos → executor de capacidades) do qual derivam o catálogo de ferramentas MCP, as ferramentas Genkit, as rotas REST e os cards do frontend. Lógica de nuvem (Tuya, LG webOS, LG ThinQ), IA (Genkit/Gemini, motor agêntico, relatórios) e notificações é portada dos serviços existentes do `Iot`, adaptada ao núcleo.

**Tech Stack:** Node 20 + Express 4 + TypeScript 5, Genkit `@genkit-ai/google-genai`, zod 4, `ws`, Vitest + supertest; Next.js 16 + React 19 + Tailwind 4.

**Spec:** `docs/superpowers/specs/2026-12-22-smartfrank-design.md`

**Origem do porte:** `ORIG=/Users/thomazladeia/Documents/GitHub/Iot` (somente leitura — nunca modificar). "Portar X" = copiar o arquivo de `$ORIG`, remover tudo que envolve ESP32/MQTT/serial/OTA/Wi‑Fi/ESP32‑CAM, trocar acesso a `automationState` pelas interfaces do núcleo definidas aqui, manter comportamento e textos em português.

## Global Constraints

- Portas: frontend `3001`, backend `8080`.
- Backend Node + Express + TypeScript; frontend Next.js 16 + React 19 + Tailwind 4 (versões de `$ORIG/backend/package.json` e `$ORIG/frontend/package.json`).
- Sempre TypeScript, inclusive servidores MCP (compilados para `backend/dist/mcp-servers/`).
- `npm run lint` sem erros em backend e frontend ao fim de cada task que toca o pacote.
- MCP: STDIO JSON‑RPC 2.0, `protocolVersion: '2024-11-05'`.
- Nome de ferramenta gerada: `<driverType com '-'→'_'>_<capability>` (ex: `tuya_light_set_power`).
- Ferramentas genéricas: `devices_list`, `devices_get_status`, `devices_get_alerts_history`, `devices_query_history`, `devices_generate_daily_report`.
- Persistência em JSON em `backend/data/` (gitignored); só `*.example.json` versionados.
- Proibido no código/config do smartfrank: `esp32`, `mqtt`, `mosquitto`, `aedes`, `serial`, `ota`, `CAMERA_IP`, caminhos absolutos `/Users/`, segredos/IDs reais de `$ORIG/backend/.env` ou `$ORIG/backend/data/*.json`.
- Auth: JWT com `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`, `JWT_SECRET`; login com rate limit 10 tentativas/IP/15 min.
- UI, logs, descrições de ferramentas e prompts em português.
- Adicionar um driver toca apenas `backend/src/drivers/index.ts` no núcleo (e opcionalmente `frontend/src/components/devices/registry.tsx` para card próprio).

## Review Focus

1. **`target` ambíguo** ("luz" com duas lâmpadas): não agir em nenhuma; retornar `success:false` com os nomes candidatos para a IA perguntar. → Task 2.
2. **Credenciais de nuvem ausentes ou dispositivo offline**: o servidor sobe mesmo sem Tuya/LG configurados; a capacidade retorna `success:false` com mensagem clara, nunca HTTP 500 nem exceção não tratada. → Tasks 3, 7.
3. **Argumento inválido vindo da IA** (`brightness: 150`, cor `"azul"`): validação zod devolve mensagem legível para o modelo corrigir, sem chamar a nuvem. → Task 3.
4. **Servidor MCP `devices` iniciado com o backend fora do ar**: `initialize` responde, `tools/list` devolve lista vazia, `tools/call` devolve `isError: true` com motivo; o processo não morre. → Task 12.
5. **Arquivo JSON de persistência corrompido**: o backend sobe com estado vazio e renomeia o arquivo para `<nome>.corrupt-<timestamp>.json`. → Task 2.

---

## File Structure

```
smartfrank/
├── package.json  .gitignore  README.md  mcp_config.json
├── backend/
│   ├── package.json  tsconfig.json  eslint.config.mjs  vitest.config.ts  .env.example
│   ├── data/*.example.json
│   ├── src/
│   │   ├── index.ts                 # boot: buildContainer + createApp + listen + init drivers
│   │   ├── app.ts                   # createApp(container): Express app (testável sem listen)
│   │   ├── container.ts             # buildContainer(opts): composição de dependências
│   │   ├── core/   types.ts driverRegistry.ts deviceStore.ts jsonFile.ts resolveDevice.ts
│   │   │           toolNames.ts executor.ts eventBus.ts sseHub.ts historyStore.ts alertsStore.ts
│   │   ├── drivers/ index.ts tuya-light/ tuya-camera/ lg-webos/ lg-thinq/ example-switch/
│   │   ├── integrations/ tuyaClient.ts telegram.ts twilio.ts
│   │   ├── services/ userService.ts presenceService.ts lightAutoOff.ts snapshots.ts
│   │   │            emergencyService.ts mcpProcessClient.ts visionPersons.ts
│   │   ├── ai/ genkit.ts geminiFallback.ts thoughtLog.ts customInstructions.ts systemPrompt.ts
│   │   │       aiTools.ts assistant.ts agenticEngine.ts scheduledTasks.ts dailyReport.ts
│   │   │       statusReportAgent.ts desktopCommands.ts
│   │   ├── mcp-servers/ shared/stdioServer.ts devices/index.ts notifications/index.ts vision/index.ts
│   │   ├── routes/ health auth devices mcp realtime events chat agentic emergency vision
│   │   └── middlewares/ auth.ts internalSecret.ts
│   └── test/ (espelha src/)
└── frontend/ (estrutura de $ORIG/frontend, sem componentes de microcontrolador)
    └── src/components/devices/ registry.tsx GenericCapabilityCard.tsx
```

Nota: o spec cita `backend/mcp-servers/`; o plano os coloca em `backend/src/mcp-servers/` para compartilharem o `tsc`/lint do backend. Saída: `backend/dist/mcp-servers/<nome>/index.js`.

---

### Task 1: Scaffold do monorepo e app Express testável

**Files:**
- Create: `package.json`, `.gitignore`, `backend/package.json`, `backend/tsconfig.json`, `backend/eslint.config.mjs`, `backend/vitest.config.ts`, `backend/.env.example`, `backend/src/app.ts`, `backend/src/container.ts`, `backend/src/index.ts`, `backend/src/routes/health.ts`
- Test: `backend/test/app.test.ts`, `backend/test/noMicrocontroller.test.ts`

**Interfaces:**
- Produces: `createApp(c: Container): express.Express`; `buildContainer(opts: { dataDir: string }): Container` (nesta task `Container = {}`; tasks seguintes adicionam campos); `GET /health → 200 { status: 'ok' }`.

- [ ] **Step 1:** Root `package.json` (`name: "smartfrank"`), scripts `dev` (`npm run build:mcp --prefix backend && concurrently ...`), `dev:backend`, `dev:frontend`, `build`, `install:all`, `test` (`npm test --prefix backend`), `lint`. `.gitignore` cobre `node_modules`, `dist`, `.next`, `.env`, `backend/data/*.json` exceto `*.example.json`, `.DS_Store`.
- [ ] **Step 2:** `backend/package.json`: dependências de `$ORIG/backend/package.json` **menos** `aedes`, `mqtt`, `@types/mqtt`; **mais** `ws`; dev: `vitest`, `supertest`, `@types/supertest`, `@types/ws`. Scripts: `dev` (`ts-node-dev --respawn --transpile-only src/index.ts`), `build` (`tsc`), `build:mcp` (`tsc -p tsconfig.json`), `start`, `lint`, `test` (`vitest run`). `tsconfig`/`eslint` copiados de `$ORIG/backend` (`rootDir: src`, `outDir: dist`).
- [ ] **Step 3:** `.env.example`: `PORT=8080`, `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`, `JWT_SECRET`, `INTERNAL_SECRET`, `ALLOWED_ORIGINS`, `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-2.5-flash`, `TUYA_CLIENT_ID`, `TUYA_CLIENT_SECRET`, `TUYA_ENDPOINT=https://openapi.tuyaus.com`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_NUMBER`, `WHATSAPP_DESTINATION_NUMBER`, `PRESENCE_POLL_INTERVAL_MS=5000`, `BACKEND_URL=http://localhost:8080`. Valores placeholder.
- [ ] **Step 4: Write failing tests**

```ts
// app.test.ts
it('GET /health responde ok', async () => {
  const app = createApp(buildContainer({ dataDir: tmpDir() }));
  const res = await request(app).get('/health');
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ status: 'ok' });
});
// noMicrocontroller.test.ts — varre backend/src, frontend/src, mcp_config.json, .env.example
it('não contém termos de microcontrolador', () => {
  const offenders = scan(['backend/src','frontend/src'], /esp32|mqtt|mosquitto|aedes|\bota\b|CAMERA_IP|\/Users\//i);
  expect(offenders).toEqual([]);
});
```

- [ ] **Step 5:** `cd backend && npm install && npx vitest run` → FAIL (módulos ausentes).
- [ ] **Step 6:** Implementar `app.ts` (helmet, compression com exceção SSE, CORS de `$ORIG/backend/src/index.ts` com origens `localhost:3000/3001` + `ALLOWED_ORIGINS`, sem domínios `iot*` do original), `routes/health.ts`, `container.ts`, `index.ts` (carrega dotenv, `buildContainer({ dataDir: path.join(__dirname,'../data') })`, `listen(PORT)`).
- [ ] **Step 7:** `npx vitest run && npm run lint` → PASS.
- [ ] **Step 8:** Commit `chore: scaffold smartfrank backend`.

---

### Task 2: Núcleo — contrato de driver, registro, store e resolução de dispositivo

**Files:**
- Create: `backend/src/core/types.ts`, `core/driverRegistry.ts`, `core/jsonFile.ts`, `core/deviceStore.ts`, `core/resolveDevice.ts`
- Test: `backend/test/core/deviceStore.test.ts`, `core/resolveDevice.test.ts`, `core/driverRegistry.test.ts`

**Interfaces:**
- Produces (`core/types.ts`):

```ts
export interface CapabilityResult { success: boolean; message: string; state?: Record<string, unknown>; data?: unknown }
export interface DeviceInstance {
  id: string; driverType: string; name: string; room?: string; tags?: string[];
  config: Record<string, unknown>; state: Record<string, unknown>;
  online: boolean; lastUpdated: string | null;   // ISO
}
export interface DiscoveredDevice { externalId: string; driverType: string; name: string; config: Record<string, unknown> }
export interface DriverContext { store: DeviceStore; events: EventBus; dataDir: string; log: (msg: string) => void }
export interface Capability<I extends z.ZodObject = z.ZodObject> {
  name: string; description: string; kind: 'action' | 'query'; input: I;
  run(device: DeviceInstance, input: z.infer<I>, ctx: DriverContext): Promise<CapabilityResult>;
}
export interface Driver {
  type: string; label: string; category: string; capabilities: Capability[];
  configSchema: z.ZodObject; events?: Array<'presence' | 'state_changed' | 'offline'>;
  init?(ctx: DriverContext): Promise<void>;
  discover?(ctx: DriverContext): Promise<DiscoveredDevice[]>;
  refreshState?(device: DeviceInstance, ctx: DriverContext): Promise<Record<string, unknown>>;
  routes?(ctx: DriverContext): import('express').Router;   // montado em /api/drivers/<type>
  stop?(): Promise<void>;
}
export const defineDriver = (d: Driver): Driver => d;
```

- `class DriverRegistry { register(d: Driver): void /* lança se type duplicado */; get(type: string): Driver | undefined; list(): Driver[] }`
- `readJsonFile<T>(file: string, fallback: T): T` — arquivo ausente → fallback; JSON inválido → renomeia para `<base>.corrupt-<Date.now()>.json` e retorna fallback. `writeJsonFileDebounced(file, data, ms = 500): void`; `flushJsonWrites(): Promise<void>`.
- `class DeviceStore { constructor(file: string, onChange?: (d: DeviceInstance) => void); list(f?: { driverType?: string }): DeviceInstance[]; get(id): DeviceInstance | undefined; upsert(d: DeviceInstance): DeviceInstance; patchState(id: string, partial: Record<string, unknown>): DeviceInstance /* atualiza lastUpdated, chama onChange */; setOnline(id, online: boolean): void; remove(id): boolean }` — arquivo `devices.json`.
- `resolveDevice(devices: DeviceInstance[], ref: { deviceId?: string; target?: string }): { ok: true; device: DeviceInstance } | { ok: false; reason: 'not_found' | 'ambiguous'; candidates: DeviceInstance[] }`
  Regras: `deviceId` exato vence; sem ref e 1 dispositivo → ele; sem ref e >1 → `ambiguous`; `target` normalizado (minúsculo, sem acento, tokens) casa com `name`, `room` e `tags`; escolhe o de maior número de tokens casados; empate → `ambiguous`; zero → `not_found`.

- [ ] **Step 1: Write failing tests** — deviceStore: persiste e recarrega (`upsert` → `flushJsonWrites` → nova instância lê); JSON corrompido → `list()` vazio e existe arquivo `devices.corrupt-*.json`; `patchState` dispara `onChange`. resolveDevice: `{target:'luz da sala'}` com "Luz Sala" e "Luz Quarto" → "Luz Sala"; `{target:'luz'}` com as duas → `ambiguous` com 2 candidatos; `{target:'Cozinha'}` com `room:'cozinha'` → casa (acento/caixa); `{}` com 1 → ele; `{deviceId:'x'}` inexistente → `not_found`. registry: tipo duplicado lança.
- [ ] **Step 2:** `npx vitest run test/core` → FAIL.
- [ ] **Step 3:** Implementar os arquivos com as assinaturas acima.
- [ ] **Step 4:** `npx vitest run test/core && npm run lint` → PASS.
- [ ] **Step 5:** Commit `feat(core): driver contract, registry, device store, resolver`.

---

### Task 3: Executor de capacidades e catálogo de ferramentas

**Files:**
- Create: `backend/src/core/toolNames.ts`, `core/executor.ts`
- Modify: `backend/src/container.ts` (adiciona `registry`, `store`, `events`, `executor`)
- Test: `backend/test/core/executor.test.ts`

**Interfaces:**
- Consumes: Task 2.
- Produces:

```ts
export const toolName = (driverType: string, cap: string) => `${driverType.replace(/-/g, '_')}_${cap}`;
export interface ToolDescriptor {
  name: string; description: string; inputSchema: Record<string, unknown>;  // JSON Schema (z.toJSONSchema)
  kind: 'action' | 'query'; driverType?: string; capability?: string;
}
export type GenericToolHandler = (args: Record<string, unknown>) => Promise<CapabilityResult>;
export class Executor {
  constructor(deps: { registry: DriverRegistry; store: DeviceStore; ctx: DriverContext });
  registerGenericTool(desc: Omit<ToolDescriptor, 'driverType' | 'capability'>, handler: GenericToolHandler): void;
  catalog(): ToolDescriptor[];
  execute(name: string, args: Record<string, unknown>): Promise<CapabilityResult>;
}
```

- Schema de cada ferramenta de driver = `input` da capacidade estendido com `deviceId?: string` e `target?: string` ("nome ou cômodo do dispositivo em texto livre"). Descrição = `"[<label>] <description>"`.
- `execute`: ferramenta desconhecida → `success:false, message:"Ferramenta desconhecida: <name>"`; zod falha → `success:false`, mensagem com `issue.path` e `issue.message` de cada erro, sem chamar `run`; `resolveDevice` `ambiguous` → `"Mais de um dispositivo corresponde: A, B. Especifique qual."`; `not_found` → lista dispositivos disponíveis daquele driver; `run` lança → `success:false` com `err.message`; sucesso com `state` → `store.patchState`.
- `Executor` registra `devices_list` e `devices_get_status` no construtor (lista/estado de `store`). Os outros genéricos são registrados pelas tasks 4 e 15.

- [ ] **Step 1: Write failing tests** (driver fake `fake-lamp` com `set_brightness { brightness: z.number().min(0).max(100) }`):
  - `catalog()` contém `fake_lamp_set_brightness` com `inputSchema.properties` incluindo `brightness`, `deviceId`, `target`; e contém `devices_list`.
  - `execute('fake_lamp_set_brightness', { brightness: 150 })` → `success:false`, mensagem contém `brightness`; `run` não chamado.
  - `execute(..., { brightness: 40, target: 'sala' })` → `run` recebe o dispositivo "Luz Sala"; `store.get(id).state.brightness === 40`.
  - `target:'luz'` ambíguo → `success:false`, mensagem contém os dois nomes.
  - `run` que lança `new Error('Tuya offline')` → `{ success:false, message:'Tuya offline' }`.
  - `execute('nao_existe', {})` → `success:false`.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** PASS + lint. **Step 5:** Commit `feat(core): capability executor and tool catalog`.

---

### Task 4: Eventos, SSE, histórico e alertas

**Files:**
- Create: `backend/src/core/eventBus.ts`, `core/sseHub.ts`, `core/historyStore.ts`, `core/alertsStore.ts`, `backend/src/routes/realtime.ts`
- Modify: `container.ts`, `app.ts` (monta `/api/realtime`)
- Test: `backend/test/core/history.test.ts`, `backend/test/routes/realtime.test.ts`

**Interfaces:**
- Produces:

```ts
type Events = {
  presence: { deviceId: string; source: string; at: string };
  device_state: { deviceId: string; state: Record<string, unknown> };
  alert: AlertRecord;
  thought: ThoughtLog;            // tipo definido em ai/thoughtLog.ts (Task 14); aqui `unknown`-compatível
};
export class EventBus { on<K extends keyof Events>(k: K, fn: (p: Events[K]) => void): () => void; emit<K extends keyof Events>(k: K, p: Events[K]): void }
export interface AlertRecord { id: string; at: string; level: 'info' | 'warning' | 'critical'; title: string; message: string; deviceId?: string; snapshotUrl?: string }
export class AlertsStore { constructor(file: string, events: EventBus); add(a: Omit<AlertRecord,'id'|'at'>): AlertRecord /* dedup: mesmo title+deviceId em <30s retorna o existente */; list(limit?: number): AlertRecord[]; clear(): void }
export interface HistoryPoint { at: string; deviceId: string; metric: string; value: number | string | boolean }
export class HistoryStore { constructor(file: string, maxPoints = 5000); record(p: Omit<HistoryPoint,'at'>): void; query(f: { deviceId?: string; metric?: string; sinceMs?: number }): HistoryPoint[]; stats(): { total: number; byDevice: Record<string, number> } }
export class SseHub { attach(req, res): void; broadcast(event: string, data: unknown): void; clientCount(): number }
```

- `container` liga: `store.onChange → events.emit('device_state')`; `device_state` → `sse.broadcast('device_state', …)` e `history.record` para cada campo numérico/booleano do state; `alert` → `sse.broadcast('alert')`; `presence` → `sse.broadcast('presence')`. Heartbeat SSE a cada 25 s (portar de `$ORIG/backend/src/services/sseHub.ts`).
- Registra genéricos no executor: `devices_get_alerts_history { limit?: number }`, `devices_query_history { deviceId?, metric?, hours?: number }`.
- Rotas (`requireAuth` aplicado na Task 5): `GET /api/alerts?limit=`, `DELETE /api/alerts`, `GET /api/history?deviceId=&metric=&hours=`, `GET /api/history/stats`.

- [ ] **Step 1: Failing tests:** `patchState` de um dispositivo gera ponto em `history.query({ deviceId })`; alerta duplicado em <30 s retorna mesmo `id`; `GET /api/realtime/stream` responde `content-type: text/event-stream` e recebe `event: device_state` após `patchState` (teste lê o primeiro chunk com timeout de 2 s).
- [ ] **Step 2–4:** FAIL → implementar → PASS + lint.
- [ ] **Step 5:** Commit `feat(core): event bus, SSE, history and alerts`.

---

### Task 5: Autenticação

**Files:**
- Create: `backend/src/services/userService.ts`, `middlewares/auth.ts`, `middlewares/internalSecret.ts`, `routes/auth.ts`
- Modify: `app.ts`, `index.ts` (chama `validateAuthEnv()` no boot; sai com código 1 se inválido)
- Test: `backend/test/routes/auth.test.ts`

**Interfaces:**
- Produces: `requireAuth` (Express middleware; aceita `Authorization: Bearer <jwt>` e `?token=` só em rotas SSE/stream como no original); `requireInternalSecret` (header `x-internal-secret` === `INTERNAL_SECRET`); `requireAuthOrInternal`. Rotas `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`.
- Porte direto de `$ORIG/backend/src/services/userService.ts`, `middlewares/authMiddleware.ts`, `routes/authRoutes.ts`, `config/internalSecret.ts`.

- [ ] **Step 1: Failing tests:** login com senha correta (hash bcrypt gerado no teste) → 200 com `token`; senha errada → 401; `/api/auth/me` sem token → 401, com token → 200 `{ username }`; 11ª tentativa de login → 429.
- [ ] **Step 2–4:** FAIL → portar → PASS + lint. Em `realtime`, aplicar `requireAuth`.
- [ ] **Step 5:** Commit `feat(auth): JWT login ported`.

---

### Task 6: Rotas REST de dispositivos e ponte MCP

**Files:**
- Create: `backend/src/routes/devices.ts`, `routes/mcp.ts`, `backend/src/drivers/example-switch/index.ts`, `backend/src/drivers/index.ts` (lista inicial: `example-switch` condicional)
- Modify: `app.ts`
- Test: `backend/test/routes/devices.test.ts`, `routes/mcp.test.ts`

**Interfaces:**
- Consumes: Tasks 2–5.
- Produces (todas com `requireAuth`, exceto `/api/mcp/*` com `requireAuthOrInternal`):
  - `GET /api/devices` → `{ devices: DeviceInstance[] }`
  - `GET /api/devices/drivers` → `{ drivers: Array<{ type, label, category, capabilities: ToolDescriptor[], configSchema: JSONSchema }> }` (usado pelo frontend para cards genéricos e formulário de cadastro)
  - `GET /api/devices/:id` → `DeviceInstance` | 404
  - `POST /api/devices/:id/refresh` → chama `driver.refreshState` → `DeviceInstance`
  - `POST /api/devices/:id/capabilities/:cap` body = input → `executor.execute(toolName(driverType, cap), { ...body, deviceId: id })` → `CapabilityResult` (200 mesmo com `success:false`)
  - `POST /api/devices` body `{ driverType, name, room?, tags?, config }` → valida `config` com `driver.configSchema` → 201 `DeviceInstance` (id = `<driverType>-<slug(name)>`, sufixo numérico se colidir)
  - `PATCH /api/devices/:id` `{ name?, room?, tags? }`; `DELETE /api/devices/:id`
  - `POST /api/devices/discover/:driverType` → `driver.discover()` → `{ discovered: DiscoveredDevice[] }`
  - `GET /api/mcp/catalog` → `{ tools: ToolDescriptor[] }`; `POST /api/mcp/execute` `{ name, arguments }` → `CapabilityResult`
  - Monta `driver.routes(ctx)` em `/api/drivers/<type>` com `requireAuth` para cada driver registrado.
- `example-switch`: driver em memória (`category:'switch'`, `configSchema: {}`, capacidades `set_power {isOn: boolean}` e `toggle {}`), incluído em `drivers` só quando `SMARTFRANK_EXAMPLE_DRIVER=1`. Usado nos testes de rota e como modelo no README.

- [ ] **Step 1: Failing tests** (driver `example-switch`): com `SMARTFRANK_EXAMPLE_DRIVER=1` o catálogo contém `example_switch_set_power` e `toggle` inverte `isOn`; sem a env, não contém; capability via REST altera estado; `POST /api/devices` com config inválida → 400 com issues; `/api/mcp/catalog` com `x-internal-secret` correto → 200, errado → 401; `/api/mcp/execute` de ferramenta inexistente → 200 `success:false`.
- [ ] **Step 2–4:** FAIL → implementar → PASS + lint.
- [ ] **Step 5:** Commit `feat(api): device REST routes and MCP bridge endpoints`.

---

### Task 7: Integração Tuya + driver `tuya-light`

**Files:**
- Create: `backend/src/integrations/tuyaClient.ts`, `backend/src/drivers/tuya-light/index.ts`, `drivers/tuya-light/color.ts`, `backend/data/tuya.example.json`
- Modify: `backend/src/drivers/index.ts`
- Modify: `container.ts` (registra `drivers/index.ts`; chama `init` de cada driver protegido por try/catch com log)
- Test: `backend/test/drivers/tuyaLight.test.ts`

**Interfaces:**
- `tuyaClient` porta `$ORIG/backend/src/services/tuyaClient.ts`: `getTuyaConfig(): TuyaConfig | null` (env + `data/tuya.json`), `saveTuyaConfig(cfg)`, `isTuyaConfigured(): boolean`, `getTuyaAccessToken()`, `sendTuyaDeviceCommands(deviceId, commands: Array<{code: string; value: unknown}>): Promise<{ success: boolean; msg?: string }>`, `getTuyaDeviceStatus(deviceId): Promise<Array<{code; value}>>`, `listTuyaDevices(): Promise<DiscoveredTuyaDevice[]>`, `mapTuyaCategoryToType(category): 'tuya-light' | 'tuya-camera' | null` (`dj`,`dd`,`xdd`→light; `sp`→camera).
- `drivers/index.ts`: `export const drivers: Driver[]` — adiciona `tuyaLight`; único ponto de registro.
- Driver `tuya-light` (`category: 'light'`, `configSchema: { tuyaDeviceId: z.string() }`, `events: ['state_changed']`). Capacidades (porte de `$ORIG/backend/src/services/tuyaLightService.ts`, códigos DP e conversão HSV idênticos):
  `set_power {isOn: boolean}`, `toggle {}`, `set_brightness {brightness: 0–100}`, `set_color_temperature {temperature: 0–100}`, `set_color {color: /^#[0-9a-fA-F]{6}$/}`, `set_presence_trigger {enabled: boolean}`, `set_presence_color {color: hex}`, `refresh {}` (query).
  Estado: `{ isOn, brightness, temperature, color, mode: 'white'|'colour', presenceTrigger, presenceColor }`.
  `discover` = `listTuyaDevices()` filtrado por `tuya-light`. `refreshState` = `getTuyaDeviceStatus` → estado. `routes`: `GET/POST /config` (config Tuya pública/sem segredo no GET).
- Tuya não configurada → toda capacidade retorna `{ success:false, message:'Tuya Cloud não configurada. Defina TUYA_CLIENT_ID/TUYA_CLIENT_SECRET.' }`.

- [ ] **Step 1: Failing tests** (mock de `tuyaClient` via `vi.mock`): `set_color '#ff0000'` envia `colour_data_v2` com HSV esperado (mesmo valor de `hexToTuyaHsv` do original — copiar o caso de teste calculando com a função original); `set_brightness 50` envia `bright_value_v2` com o valor escalado do original; Tuya não configurada → `success:false` sem chamar `sendTuyaDeviceCommands`; `hexToTuyaHsv`/`tuyaHsvToHex` ida‑e‑volta para `#00bfff`.
- [ ] **Step 2–4:** FAIL → portar → PASS + lint. Teste extra: `buildContainer` com Tuya sem env sobe sem lançar.
- [ ] **Step 5:** Commit `feat(drivers): tuya client and tuya-light driver`.

---

### Task 8: Driver `tuya-camera`, snapshots e stream

**Files:**
- Create: `backend/src/drivers/tuya-camera/index.ts`, `drivers/tuya-camera/motionPoller.ts`, `backend/src/services/snapshots.ts`
- Modify: `drivers/index.ts`
- Test: `backend/test/drivers/tuyaCamera.test.ts`

**Interfaces:**
- `snapshots.ts` (porte de `$ORIG/backend/src/services/cameraService.ts`): `class SnapshotStore { constructor(dir: string); save(deviceId: string, jpegBase64: string, reason: string): SnapshotRecord; list(deviceId?: string): SnapshotRecord[]; remove(id): boolean; removeAll(): void; filePath(file: string): string | null }`, `SnapshotRecord = { id, deviceId, at, reason, url: '/api/drivers/tuya-camera/snapshots/file/<file>' }`. Adicionado ao `DriverContext` como `snapshots` (estender interface em `core/types.ts`).
- Driver `tuya-camera` (`category: 'camera'`, `configSchema: { tuyaDeviceId: z.string() }`, `events: ['presence','state_changed']`). Capacidades (porte de `$ORIG/backend/src/services/tuyaCameraService.ts`, mesmos códigos DP):
  `ptz_move {direction: 'up'|'down'|'left'|'right'|'stop'}`, `goto_preset {name}`, `save_preset {name}`, `set_cruise {enabled}`, `set_motion_tracking {enabled}`, `set_privacy {enabled}`, `set_night_vision {mode: 'auto'|'on'|'off'}`, `set_siren {enabled}`, `set_flip {enabled}`, `set_motion_detection {enabled}`, `set_indicator_led {enabled}`, `set_recording {enabled}`, `set_mic_mute {muted}`, `set_speaker_volume {volume: 0–100}`, `set_sound_detection {enabled}`, `set_presence_snapshot {enabled}`, `snapshot {}` (salva frame mais recente; sem frame → SVG placeholder do original), `get_stream_url {}` (query).
- `routes`: `GET /stream-url/:deviceId`, `GET /hls-proxy` (porte), `POST /sync-frame` (frontend envia frame base64 do player HLS → `updateLatestFrame`), `GET /snapshots`, `GET /snapshots/file/:file`, `DELETE /snapshots/:id`, `DELETE /snapshots`, `GET /capture-frame/:deviceId` (JPEG mais recente — usado pela visão).
- `motionPoller`: `startMotionPoller(ctx, intervalMs = Number(process.env.PRESENCE_POLL_INTERVAL_MS ?? 5000)): () => void` — para cada câmera com `motion_switch` ativo, consulta status Tuya; transição de `movement_detect_pic`/`motion_detect` (o que o status expuser) para novo valor → `events.emit('presence', { deviceId, source: 'tuya-camera', at })`. Se a API não expuser nenhum código de movimento, loga uma vez `"[tuya-camera] movimento não disponível por polling; use POST /api/events/presence"` e para.

- [ ] **Step 1: Failing tests:** `ptz_move up` envia o DP do original; `snapshot` sem frame cria registro com SVG; `motionPoller` com status mockado mudando valor emite `presence` uma vez; sem código de movimento → não emite e loga uma vez.
- [ ] **Step 2–4:** FAIL → portar → PASS + lint.
- [ ] **Step 5:** Commit `feat(drivers): tuya-camera driver with snapshots and motion polling`.

---

### Task 9: Driver `lg-webos`

**Files:**
- Create: `backend/src/drivers/lg-webos/index.ts`, `drivers/lg-webos/webosClient.ts`, `backend/data/lg_webos.example.json`
- Modify: `drivers/index.ts`
- Test: `backend/test/drivers/lgWebos.test.ts`

**Interfaces:**
- `webosClient.ts` = porte de `$ORIG/backend/src/services/lgWebOsService.ts` (classe `LgWebOsClient`, mesmos métodos públicos), sem `publishMqttTopic`, sem `deviceRegistryService`; persistência em `data/lg_webos.json` via `readJsonFile`; emite mudanças chamando um callback `onState(tvId, state)` passado no construtor.
- Driver `lg-webos` (`category: 'tv'`, `configSchema: { ip: z.string(), mac?: z.string(), clientKey?: z.string() }`). Capacidades → método do cliente:
  `power_on`→`turnOn`, `power_off`→`turnOff`, `power_toggle`→`powerToggle`, `set_volume {volume 0–100}`→`setVolume`, `volume_up`, `volume_down`, `set_mute {mute}`, `channel_up`, `channel_down`, `home`→`openHome`, `launch_app {appId}`, `media_control {action: 'play'|'pause'|'stop'}`, `remote_button {button: 'UP'|'DOWN'|'LEFT'|'RIGHT'|'ENTER'|'BACK'|'HOME'|'MENU'}`, `show_toast {message}`.
  `discover` = `scanNetwork()`; `refreshState` = `refreshDeviceState`. `routes`: `POST /pair {ip}` (fluxo de pareamento original, grava `clientKey` no config do dispositivo), `GET /scan`.
- Booleano `false` do cliente → `success:false, message:'TV <nome> não respondeu (verifique se está na mesma rede).'`

- [ ] **Step 1: Failing tests** (cliente mockado): `set_volume 30` chama `setVolume(ip, 30)`; retorno `false` → `success:false`; `remote_button 'X'` → erro de validação.
- [ ] **Step 2–4:** FAIL → portar → PASS + lint.
- [ ] **Step 5:** Commit `feat(drivers): lg-webos driver`.

---

### Task 10: Driver `lg-thinq`

**Files:**
- Create: `backend/src/drivers/lg-thinq/index.ts`, `drivers/lg-thinq/thinqClient.ts`, `backend/data/lg_thinq.example.json`
- Modify: `drivers/index.ts`
- Test: `backend/test/drivers/lgThinq.test.ts`

**Interfaces:**
- `thinqClient.ts` = porte de `$ORIG/backend/src/services/lgThinqService.ts` **somente a parte de lavadora** (`saveConfig`, `getConfig`, `getWasherState`, `fetchRealWasherStatus`, `discoverDevices`, `sendWasherCommand`); TV fica no `lg-webos`. `complete_test`, ao concluir, chama `onCycleComplete(washerId)` em vez de falar direto com a TV.
- Driver `lg-thinq` (`category: 'appliance'`, `configSchema: { thinqDeviceId: z.string() }`). Capacidades: `power {on: boolean}`, `start {}`, `pause {}`, `resume {}`, `select_cycle {cycle: string}`, `complete_test {}`, `refresh {}` (query). `routes`: `GET/POST /config`.
- `onCycleComplete` no container: `alerts.add({ level:'info', title:'Ciclo da lavadora concluído', ... })` e, para cada dispositivo `lg-webos`, `executor.execute('lg_webos_show_toast', { deviceId, message: 'Lavagem concluída!' })`.

- [ ] **Step 1: Failing tests:** `select_cycle 'Rápido 14 min'` chama `sendWasherCommand(id, 'select_cycle', { cycle })`; `complete_test` gera alerta e chama o toast da TV fake.
- [ ] **Step 2–4:** FAIL → portar → PASS + lint.
- [ ] **Step 5:** Commit `feat(drivers): lg-thinq washer driver`.

---

### Task 11: Presença, auto‑off de luz e snapshot por presença

**Files:**
- Create: `backend/src/services/presenceService.ts`, `services/lightAutoOff.ts`, `routes/events.ts`
- Modify: `container.ts`, `app.ts`
- Test: `backend/test/services/presence.test.ts`

**Interfaces:**
- `POST /api/events/presence {deviceId?: string, source: string}` (`requireAuthOrInternal`) → `events.emit('presence', …)` → 202.
- `startPresenceService(c: Container): () => void` assina `presence` e:
  1. alerta `{ level:'warning', title:'Presença detectada', deviceId }`;
  2. para cada câmera `tuya-camera` com `state.presenceSnapshot === true` → `executor.execute('tuya_camera_snapshot', { deviceId })`, anexando `snapshotUrl` ao alerta;
  3. `lightAutoOff.handle()`.
- `lightAutoOff` (porte de `$ORIG/backend/src/services/lightAutoOffService.ts`): luzes com `state.presenceTrigger === true` → `set_power {isOn:true}` (+ `set_color presenceColor` se definido); guarda o estado anterior de cada luz (`isOn`, `color`, `brightness`); timer de `PRESENCE_LIGHT_SECONDS` (env, padrão `5`, como `handlePresenceLightWithAutoOff(5)` do original) reiniciado a cada presença; ao expirar → restaura o estado anterior (desliga se estava desligada). `cancelPresenceLightTimer()` exportado.

- [ ] **Step 1: Failing tests** (fake timers): presença liga luz com trigger e não liga a sem trigger; segunda presença antes de expirar reinicia o timer; após expirar restaura o estado anterior (luz que estava desligada volta a desligar; luz que estava ligada em branco volta ao branco); câmera com `presenceSnapshot` gera snapshot e o alerta traz `snapshotUrl`.
- [ ] **Step 2–4:** FAIL → implementar → PASS + lint.
- [ ] **Step 5:** Commit `feat(presence): presence events, light auto-off, snapshot on presence`.

---

### Task 12: Servidores MCP (devices, notifications, vision)

**Files:**
- Create: `backend/src/mcp-servers/shared/stdioServer.ts`, `mcp-servers/devices/index.ts`, `mcp-servers/notifications/index.ts`, `mcp-servers/vision/index.ts`
- Test: `backend/test/mcp/devicesServer.test.ts`, `mcp/stdioServer.test.ts`

**Interfaces:**
- `runStdioServer(opts: { name: string; version: string; listTools: () => Promise<McpTool[]>; callTool: (name: string, args: Record<string, unknown>) => Promise<{ text: string; isError?: boolean }> }): void` — lê linhas JSON‑RPC de stdin, responde `initialize` (`protocolVersion:'2024-11-05'`, `capabilities:{ tools:{} }`, `serverInfo`), `notifications/initialized` (sem resposta), `tools/list`, `tools/call` (`content:[{type:'text', text}]`, `isError`), `ping`; método desconhecido → erro `-32601`; JSON inválido → erro `-32700`; exceção em handler → resposta `isError:true`, processo continua. Logs só em stderr.
- `devices`: `listTools` = `GET ${BACKEND_URL}/api/mcp/catalog` com `x-internal-secret: INTERNAL_SECRET`; falha → `[]` + log stderr. `callTool` = `POST /api/mcp/execute`; falha de rede → `isError:true, text:'Backend smartfrank indisponível em <url>'`.
- `notifications`: porte de `$ORIG/backend/mcp-server-notifications/index.js` para TS; mesmas 4 ferramentas (`send_telegram_notification`, `send_telegram_status_report`, `send_whatsapp_message`, `trigger_emergency_alert`).
- `vision`: porte de `$ORIG/backend/mcp-server-vision/index.js` para TS **sem** `vision_control_flash` e sem captura direta da ESP32‑CAM; `vision_capture_frame` usa `GET ${BACKEND_URL}/api/vision/capture-frame`; prompts sem menção a ESP32 ("câmera de segurança").

- [ ] **Step 1: Failing tests:** spawn de `devices` compilado (`npm run build:mcp` no `beforeAll`) com `BACKEND_URL` apontando para servidor HTTP fake na porta efêmera: `initialize` ok; `tools/list` devolve as do fake; com `BACKEND_URL=http://127.0.0.1:1` → `tools/list` = `[]`, `tools/call` → `isError:true`, processo ainda vivo após (`ping` responde). `stdioServer`: linha `{oops` → erro `-32700`.
- [ ] **Step 2–4:** FAIL → implementar → PASS + lint.
- [ ] **Step 5:** Commit `feat(mcp): stdio servers for devices, notifications and vision`.

---

### Task 13: Notificações, emergência e cliente MCP de processo

**Files:**
- Create: `backend/src/integrations/telegram.ts`, `integrations/twilio.ts`, `services/emergencyService.ts`, `services/mcpProcessClient.ts`, `routes/emergency.ts`
- Modify: `container.ts`, `app.ts`
- Test: `backend/test/services/emergency.test.ts`, `services/mcpProcessClient.test.ts`

**Interfaces:**
- `telegram.ts`/`emergencyService.ts`: porte de `$ORIG/backend/src/services/telegramService.ts` e `emergencyService.ts` (config em `data/emergency.json`, `data/telegram.json`; dedup de mensagens igual ao original). `twilio.ts` extraído da parte WhatsApp/ligação do `emergencyService` original.
- `class McpProcessClient { constructor(name: string, scriptRelPath: string /* relativo a backend/dist/mcp-servers */, env?: Record<string,string>); callTool(name, args): Promise<{ success: boolean; text: string }>; listTools(): Promise<McpTool[]>; shutdown(): void }` — porte de `$ORIG/backend/src/services/mcpClient.ts` (spawn lazy, reinício em crash, timeout por chamada). Instâncias `mcpNotifications`, `mcpVision` no container; encerradas em `SIGINT/SIGTERM`.
- Rotas `/api/emergency/*`: porte de `$ORIG/backend/src/routes/emergencyRoutes.ts` (config, logs, test, telegram config/report).

- [ ] **Step 1: Failing tests:** `triggerEmergencyDispatch` com Telegram mockado envia uma vez e deduplica a segunda idêntica; `McpProcessClient` contra um script de teste que ecoa → `callTool` retorna o texto; processo morto é reiniciado na próxima chamada.
- [ ] **Step 2–4:** FAIL → portar → PASS + lint.
- [ ] **Step 5:** Commit `feat(notify): telegram, whatsapp, emergency and MCP process client`.

---

### Task 14: Núcleo de IA — Genkit, ferramentas geradas, prompt e chat

**Files:**
- Create: `backend/src/ai/genkit.ts`, `ai/geminiFallback.ts`, `ai/thoughtLog.ts`, `ai/customInstructions.ts`, `ai/systemPrompt.ts`, `ai/aiTools.ts`, `ai/desktopCommands.ts`, `ai/assistant.ts`, `routes/chat.ts`
- Modify: `container.ts`, `app.ts`
- Test: `backend/test/ai/aiTools.test.ts`, `ai/systemPrompt.test.ts`, `routes/chat.test.ts`

**Interfaces:**
- `genkit.ts`: `export const ai` (Genkit + `googleAI`, modelo `googleai/${GEMINI_MODEL ?? 'gemini-2.5-flash'}` — lógica de `$ORIG/.../genkitService.ts` linhas 39–50).
- `geminiFallback.ts`, `thoughtLog.ts` (`ThoughtLog` type, `addThoughtLog` também emite `events.emit('thought')`), `customInstructions.ts` (persistência em `data/instructions.json`), `desktopCommands.ts` (porte de `commandService.ts`, whitelist macOS): portes diretos.
- `buildAiTools(executor: Executor, extra: { mcpNotifications, mcpVision }): ToolAction[]` — **para cada** `executor.catalog()` cria `ai.defineTool({ name, description, inputJsonSchema: desc.inputSchema }, args => executor.execute(name, args))`; mais ferramentas fixas: `send_telegram_notification`, `send_telegram_status_report` (via `mcpNotifications`), `vision_analyze_security`, `vision_list_registered_persons`, `camera_get_snapshots` (via `mcpVision`/`SnapshotStore`), `execute_desktop_app`. Reconstruído a cada requisição de chat (catálogo pode ter mudado).
- `buildSystemPrompt(c: { store: DeviceStore; registry: DriverRegistry }, directives: string): string` — persona e regras do assistente portadas de `$ORIG/.../genkitService.ts` (`executeInstructionWithGenkit`), **removendo** qualquer menção a LED/portão/fechadura/AC/cortina/motor/ESP32; inclui seção "Dispositivos disponíveis" com uma linha por dispositivo: `- <name> (id: <id>, tipo: <label>, cômodo: <room|—>, online: sim/não)`; e regra: "Quando o pedido for ambíguo e a ferramenta responder 'Mais de um dispositivo corresponde', pergunte ao usuário qual."
- `runAssistant(c: Container, input: { message: string; history?: ChatTurn[] }): Promise<{ reply: string; toolCalls: Array<{ name: string; args: unknown; result: CapabilityResult }> }>` — `ai.generate` com tools + fallback de modelos; registra thought log.
- `POST /api/chat { message, history? }` (`requireAuth`) → `runAssistant`; `GET/POST/PATCH/DELETE /api/agentic/instructions` fica na Task 15.

- [ ] **Step 1: Failing tests:** `buildAiTools` gera uma tool por item do catálogo + as fixas (nomes conferidos); `buildSystemPrompt` contém nome/id de cada dispositivo e não contém `/led|portão|fechadura|esp32/i`; `POST /api/chat` com `runAssistant` mockado → 200 `{ reply }`; sem token → 401.
- [ ] **Step 2–4:** FAIL → portar → PASS + lint.
- [ ] **Step 5:** Commit `feat(ai): genkit tools generated from driver catalog, assistant chat`.

---

### Task 15: Motor agêntico, tarefas agendadas e relatórios

**Files:**
- Create: `backend/src/ai/agenticEngine.ts`, `ai/scheduledTasks.ts`, `ai/dailyReport.ts`, `ai/statusReportAgent.ts`, `routes/agentic.ts`
- Modify: `container.ts`, `index.ts` (inicia scheduler do relatório diário e agente de status), `app.ts`
- Test: `backend/test/ai/agenticEngine.test.ts`, `ai/dailyReport.test.ts`, `routes/agentic.test.ts`

**Interfaces:**
- `agenticEngine` (porte de `$ORIG/backend/src/services/agenticEngine.ts`): `getAgenticStatus()`, `toggleAutopilot(enabled?)`, `setAgentMode('eco'|'security'|'balanced'|'performance')`, `processAgentCommand(text)` (delegando a `runAssistant`), `evaluateAndAct(c)` — substitui `evaluateTelemetryAndAct`: entrada = eventos `presence`, `device_state` e alertas (não há telemetria de sensores); debounce de presença 30 s como no original; no modo `security` presença dispara `trigger_emergency_alert` via `mcpNotifications`; no `eco` desliga luzes ligadas sem presença há mais de `ECO_IDLE_MINUTES` (env, padrão `30`).
- `scheduledTasks`, `statusReportAgent` (relatório via Telegram/WhatsApp a cada N s, com `getAiRecommendation`): portes; relatório usa `store.list()` + `alerts.list()` + `history.stats()` em vez de `automationState`.
- `dailyReport` (porte, às 20:00): `aggregateReportData(c): { devices, alertsByLevel, presenceCount, historyStats }`, `generateDailyReport(c)`, `getLatestDailyReport()`, `initDailyReportScheduler(c)`. Registra no executor `devices_generate_daily_report {}`.
- Rotas `/api/agentic/*`: porte de `$ORIG/backend/src/routes/agenticRoutes.ts` + partes de IA de `automationRoutes.ts` (status, autopilot, mode, command, evaluate, thought logs, instructions CRUD, tasks CRUD/execute, reports/daily latest/generate, report-agent config/trigger, recommendation/refresh). Nenhuma rota de sensores/MQTT/OTA/Wi‑Fi/ports.

- [ ] **Step 1: Failing tests:** modo `security` + `presence` → chama `trigger_emergency_alert` uma vez; segunda presença em 10 s não chama de novo; `aggregateReportData` conta presenças do dia a partir dos alertas; `GET /api/agentic/status` → `{ autopilotEnabled, activeMode, ... }`; `devices_generate_daily_report` aparece no catálogo.
- [ ] **Step 2–4:** FAIL → portar → PASS + lint.
- [ ] **Step 5:** Commit `feat(ai): agentic engine, scheduled tasks, daily and status reports`.

---

### Task 16: Rotas de visão e cadastro de pessoas

**Files:**
- Create: `backend/src/services/visionPersons.ts`, `routes/vision.ts`
- Modify: `app.ts`
- Test: `backend/test/routes/vision.test.ts`

**Interfaces:**
- Porte de `$ORIG/backend/src/routes/visionRoutes.ts`: `GET /api/vision/capture-frame` (frame da câmera ativa = primeiro `tuya-camera` online, ou `?deviceId=`; `requireAuthOrInternal`; sem frame → 404 `{ error:'Nenhum frame disponível' }`), `POST /detect`, `POST /identify`, `POST /register`, `GET /persons`, `DELETE /persons/:name`, `POST /analyze` — todas delegando a `mcpVision.callTool`. Pessoas em `data/persons.json`.

- [ ] **Step 1: Failing tests:** `capture-frame` sem câmera → 404; com frame sincronizado via `POST /api/drivers/tuya-camera/sync-frame` → 200 `image/jpeg`; `POST /api/vision/analyze` com `mcpVision` mockado repassa o resultado.
- [ ] **Step 2–4:** FAIL → portar → PASS + lint.
- [ ] **Step 5:** Commit `feat(vision): vision routes backed by camera frames`.

---

### Task 17: Frontend — base, autenticação e cliente da API

**Files:**
- Create: `frontend/` copiando de `$ORIG/frontend`: `package.json` (nome `smartfrank-frontend`), `next.config.ts`, `tsconfig.json`, `eslint.config.mjs`, `postcss.config.mjs`, `public/`, `src/app/{layout.tsx,globals.css,icon.svg,manifest.ts,login/}`, `src/context/*`, `src/components/{AuthGuard,AuthScreen,AppLogo,Sidebar,TopHeader,ParticleBackground,NotificationCenter,ui/*}.tsx`, `src/config/api.ts`, `src/utils/authFetch.ts`, `src/hooks/*`, `src/services/realtimeClient.ts`
- Create: `frontend/src/services/devicesApi.ts`, `frontend/src/types/devices.ts`

**Interfaces:**
- `types/devices.ts`: espelha `DeviceInstance`, `ToolDescriptor`, `CapabilityResult`, `DriverInfo = { type; label; category; capabilities: ToolDescriptor[] }`.
- `devicesApi.ts`: `listDevices(): Promise<DeviceInstance[]>`, `listDrivers(): Promise<DriverInfo[]>`, `runCapability(id: string, cap: string, input: Record<string, unknown>): Promise<CapabilityResult>`, `refreshDevice(id)`, `addDevice(body)`, `updateDevice(id, body)`, `removeDevice(id)`, `discover(driverType)`.
- `useRealtimeState` passa a manter `Record<deviceId, DeviceInstance>` atualizado por `device_state` do SSE.
- Manifest/textos/logo: nome "smartfrank". Sidebar sem itens de microcontrolador.

- [ ] **Step 1:** Copiar/adaptar arquivos; remover imports de componentes que não existem mais.
- [ ] **Step 2:** `cd frontend && npm install && npm run lint && npm run build` → sucesso.
- [ ] **Step 3:** Rodar `npm run dev` na raiz com `.env` de teste; abrir `http://localhost:3001/login`, logar, ver o layout sem erros no console.
- [ ] **Step 4:** Commit `feat(frontend): base layout, auth and devices API client`.

---

### Task 18: Frontend — cards de dispositivos

**Files:**
- Create: `frontend/src/components/devices/registry.tsx`, `components/devices/GenericCapabilityCard.tsx`
- Port: `ElginLightController.tsx`, `ElginCamera360Controller.tsx`, `LgTvController.tsx`, `LgWasherController.tsx`, `DynamicDeviceCard.tsx`, `DeviceManager.tsx`, `AddDeviceModal.tsx`, `DiscoveredDeviceNotification.tsx`, `QuickControlsModal.tsx`, `quick-controls/{QuickElginCard,QuickTvCard,QuickWasherCard,QuickAgentInstruction,index}.tsx`
- Modify: `frontend/src/app/dispositivos/page.tsx`, `frontend/src/app/page.tsx`

**Interfaces:**
- `deviceCards: Record<string, React.ComponentType<{ device: DeviceInstance; driver: DriverInfo }>>` = `{ 'tuya-light': ElginLightController, 'tuya-camera': ElginCamera360Controller, 'lg-webos': LgTvController, 'lg-thinq': LgWasherController }`; `cardFor(driverType)` → card ou `GenericCapabilityCard`.
- Controladores portados recebem `device` por props e chamam `runCapability(device.id, '<cap>', input)` com os nomes de capacidade das Tasks 7–10, em vez das rotas antigas (`/api/automation/elgin-light/*`, `/api/camera/elgin/*`, `/api/devices/lg/*`). Rotas específicas (stream HLS, snapshots, pareamento, config) vão para `/api/drivers/<type>/*`.
- `GenericCapabilityCard`: para cada capacidade `kind:'action'`, controle a partir de `inputSchema.properties` (sem contar `deviceId`/`target`): sem propriedades → botão; `boolean` → switch; `number` com `minimum`/`maximum` → slider; `enum` → select; `string` com `pattern` de hex → color input; outra `string` → input de texto + botão. Mostra `message` do `CapabilityResult` como toast.
- `AddDeviceModal`: escolhe driver de `listDrivers()`, mostra campos de `configSchema` (de `GET /api/devices/drivers`, campo `configSchema`) ou importa de `discover()`.

- [ ] **Step 1:** Implementar/portar.
- [ ] **Step 2:** `npm run lint && npm run build` → sucesso.
- [ ] **Step 3:** Com backend rodando e `SMARTFRANK_EXAMPLE_DRIVER=1` (driver `example-switch`, Task 6), adicionar um dispositivo pela UI, acionar uma capacidade pelo card genérico e ver o estado mudar em tempo real (SSE).
- [ ] **Step 4:** Commit `feat(frontend): driver-based device cards`.

---

### Task 19: Frontend — assistente, automação, segurança, alertas

**Files:**
- Port: `app/assistente/page.tsx`, `app/automacao/page.tsx`, `app/seguranca/page.tsx`, `app/alertas/page.tsx`, `VoiceAssistant.tsx`, `VoiceAssistantWidget.tsx`, `AgenticMonitor.tsx`, `AiDataRecommendation.tsx`, `EmergencyAlertSettings.tsx`, `FacialRecognitionPanel.tsx`, `RealtimeChartPanel.tsx`, `LocalStorageAnalyticsPanel.tsx`, `services/voiceService.ts`, `services/storageService.ts`, `services/actuatorAiService.ts`, `utils/faceTracker.ts`, `types/*` (sem tipos de microcontrolador)

**Interfaces:**
- Chat/voz → `POST /api/chat`; agentic → `/api/agentic/*`; emergência → `/api/emergency/*`; visão → `/api/vision/*`; alertas → `GET/DELETE /api/alerts` e `GET /api/history` (Task 4).
- `RealtimeChartPanel`: séries de `history` por dispositivo/métrica (ex: brilho, volume), não temperatura/umidade.
- `faceTracker` no `seguranca`: ao detectar rosto, `POST /api/events/presence { source: 'frontend-face-tracker' }` (debounce 30 s).
- Removido: `actuatorAiService` chamadas a led/gate/lock/ac/curtain/motor; painéis de sensores/MQTT/serial.

- [ ] **Step 1:** Portar e adaptar.
- [ ] **Step 2:** `npm run lint && npm run build` → sucesso; `npx vitest run test/noMicrocontroller.test.ts` no backend → PASS (varre `frontend/src`).
- [ ] **Step 3:** Manual: enviar "liga a luz da sala" no assistente com backend real ou driver fake → resposta e ação refletida no card.
- [ ] **Step 4:** Commit `feat(frontend): assistant, automation, security and alerts pages`.

---

### Task 20: Configuração MCP e documentação

**Files:**
- Create: `mcp_config.json`, `README.md`, `backend/data/*.example.json` restantes

**Interfaces:**
- `mcp_config.json`:

```json
{ "mcpServers": {
  "smartfrank-devices":       { "command": "node", "args": ["backend/dist/mcp-servers/devices/index.js"],       "env": { "BACKEND_URL": "http://localhost:8080", "INTERNAL_SECRET": "<igual ao backend/.env>" } },
  "smartfrank-notifications": { "command": "node", "args": ["backend/dist/mcp-servers/notifications/index.js"], "env": { "BACKEND_URL": "http://localhost:8080" } },
  "smartfrank-vision":        { "command": "node", "args": ["backend/dist/mcp-servers/vision/index.js"],        "env": { "BACKEND_URL": "http://localhost:8080", "INTERNAL_SECRET": "<igual ao backend/.env>" } }
} }
```

- `README.md` (pt‑BR): visão geral; pré‑requisitos; `npm run install:all`; copiar `.env.example`; gerar `ADMIN_PASSWORD_HASH` (comando `node -e` com bcryptjs); `npm run dev`; conectar Claude Desktop/Claude Code ao `mcp_config.json` (caminhos relativos à raiz do repo — instruir a rodar o cliente a partir da raiz ou ajustar para absoluto localmente); seção "Escrevendo um driver" usando `example-switch` passo a passo (criar pasta, `defineDriver`, registrar em `drivers/index.ts`, opcional card no frontend); lista de ferramentas geradas.

- [ ] **Step 1:** Escrever `mcp_config.json`, `README.md`, exemplos de `data/`.
- [ ] **Step 2: Verificação MCP:** `npm run build:mcp --prefix backend`; com backend rodando, `printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}' '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' | BACKEND_URL=http://localhost:8080 INTERNAL_SECRET=... node backend/dist/mcp-servers/devices/index.js` → duas respostas, a segunda listando as ferramentas do catálogo.
- [ ] **Step 3: Verificação final:** na raiz, `npm run lint && npm test && npm run build` → tudo verde; `grep -rniE "esp32|mqtt|mosquitto|aedes|/Users/" backend/src frontend/src mcp_config.json backend/.env.example` → sem saída.
- [ ] **Step 4:** Commit `docs: README and MCP config`.
