# smartfrank — Design

Data: 2026-12-22
Origem: projeto `Iot` (`Documents/GitHub/Iot`), branch `main`, commit `0546d0e7`.

## 1. Intenção

Recriar o sistema `Iot` como **smartfrank**: um framework de dispositivos inteligentes
(nuvem / rede local) com frontend, backend, servidores MCP e toda a camada de IA
(Genkit + Gemini, motor agêntico, relatórios, notificações, visão) — **sem nada de
microcontrolador** (ESP32, ESP32‑CAM, MQTT, Mosquitto, OTA, Wi‑Fi manager, serial,
firmware).

O porquê: no `Iot` cada dispositivo está codificado à mão em quatro lugares
(`mcp-server-iot/index.js`, `genkitService.ts`, o `if/else` de `mcpBridgeService.ts` e
um componente React próprio). No smartfrank, adicionar um tipo de dispositivo deve
significar **escrever um driver** — o resto (ferramentas MCP, ferramentas da IA,
rotas REST, card no frontend) deriva dele.

## 2. Objetivos

- G1. Paridade funcional com o `Iot` para os dispositivos não‑microcontrolador:
  lâmpadas Elgin (Tuya), câmera Elgin 360 (Tuya), TV LG (webOS), lavadora LG (ThinQ).
- G2. Modelo de **drivers**: cada driver declara tipo, capacidades (com schema zod),
  estado e como executar cada capacidade.
- G3. Ferramentas MCP e ferramentas Genkit **geradas** a partir do registro de drivers.
- G4. IA configurada de ponta a ponta: assistente de chat/voz, motor agêntico
  (autopilot, modos eco/security/balanced/performance), instruções customizadas,
  tarefas agendadas, relatório diário, agente de relatório de status, fallback de
  modelos Gemini, thought logs.
- G5. Servidores MCP utilizáveis tanto pelo backend (STDIO filho) quanto por clientes
  externos (Claude Desktop / Claude Code) via `mcp_config.json` com caminhos relativos.
- G6. Frontend Next.js com as mesmas páginas: início, dispositivos, assistente,
  automação, segurança, alertas, login.

## 3. Não‑objetivos

- App mobile (Expo) — fica para depois.
- Qualquer integração com microcontrolador: LED RGB, portão, fechadura, motor,
  cortina, ar‑condicionado (todos dependiam do ESP32), sensores DHT22/Sonar/PIR,
  broker MQTT local (aedes) ou remoto (HiveMQ), `commandBus`, `hardwareDispatcher`,
  `mqttContract`, `localBrokerService`, OTA, Plug‑and‑Play serial, Wi‑Fi manager,
  `docker-compose`/Mosquitto, ESP32‑CAM (stream, flash).
- Banco de dados (PostgreSQL). Persistência continua em arquivos JSON em `backend/data/`
  como no `Iot`.
- Reescrever a UI visualmente. O visual é portado.

## 4. Anti‑objetivos (seria falha mesmo funcionando)

- Restos de ESP32/MQTT no código (imports mortos, estados `esp32IpAddress`,
  `serialLogs`, tópicos `casa/esp32-*`, textos "ESP32‑CAM" em prompts da IA).
- Precisar editar mais de um lugar do núcleo para adicionar um driver.
- Segredos reais copiados de `backend/.env` ou de `backend/data/*.json`
  (`lg_thinq_config.json`, `lg_webos_devices.json`, `devices_registry.json` com IDs
  reais). Só entram `.example`.
- Caminhos absolutos da máquina do usuário em configs.
- Quebrar ESLint ou usar JS sem tipos onde hoje é TS (regras do `gemini.md`).

## 5. Restrições

- Stack mantida: backend Node + Express + TypeScript (`ts-node-dev`), Genkit
  `@genkit-ai/google-genai`, zod; frontend Next.js 16 + React 19 + Tailwind 4.
- Portas: frontend `3001`, backend `8080`.
- Auth existente mantido (JWT, `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`, `JWT_SECRET`,
  rate limit no login).
- MCP: protocolo STDIO JSON‑RPC 2.0, versão `2024-11-05`, como hoje.
- Idioma da UI, logs e prompts: português (como no `Iot`).

## 6. Abordagens consideradas

| | Abordagem | Trade‑off |
|---|---|---|
| A | **Copiar e podar**: copiar o `Iot`, apagar ESP32/MQTT. | Rápido; mas continua um produto, não framework — 4 lugares por dispositivo. |
| B | **Framework com drivers** (escolhida): núcleo genérico + drivers; MCP, Genkit, REST e cards derivados do registro. Reaproveita a lógica dos serviços Tuya/LG/IA do `Iot`. | Mais trabalho inicial; exige reestruturar `genkitService`, `mcpBridgeService`, `automationState` e `mcp-server-iot`. |
| C | Framework com drivers como pacotes npm separados (monorepo com workspaces por driver). | Máxima separação; burocracia excessiva para 4 drivers hoje. Pode evoluir de B depois. |

Escolhida **B**, aprovada pelo usuário em 2026‑12‑22.

## 7. Arquitetura

```
smartfrank/
├── package.json            # scripts raiz (dev, build, install:all) com concurrently
├── mcp_config.json         # servidores MCP com caminhos relativos
├── README.md               # como rodar, como escrever um driver
├── backend/
│   ├── .env.example
│   ├── data/               # JSON de runtime (gitignored) + *.example.json
│   ├── mcp-servers/
│   │   ├── devices/        # MCP genérico de dispositivos (substitui mcp-server-iot)
│   │   ├── notifications/  # portado de mcp-server-notifications
│   │   └── vision/         # portado de mcp-server-vision, fonte = câmeras via backend
│   └── src/
│       ├── index.ts
│       ├── core/
│       │   ├── driver.ts           # interface Driver / Capability
│       │   ├── driverRegistry.ts   # registra drivers, instâncias de dispositivos
│       │   ├── deviceStore.ts      # estado por dispositivo + persistência JSON
│       │   ├── eventBus.ts, sseHub.ts
│       │   └── capabilityTools.ts  # gera tools Genkit + catálogo MCP a partir do registro
│       ├── drivers/
│       │   ├── tuya-light/
│       │   ├── tuya-camera/
│       │   ├── lg-webos/
│       │   └── lg-thinq/
│       ├── integrations/   # clientes de nuvem: tuyaClient, telegram, twilio
│       ├── ai/             # genkit, agenticEngine, geminiFallback, customInstructions,
│       │                   # scheduledTasks, dailyReport, statusReportAgent, thoughtLog
│       ├── services/       # auth/user, emergency, presence, camera snapshots, alerts
│       ├── routes/
│       └── middlewares/
└── frontend/
    └── src/ (app/, components/, components/devices/, services/, context/, types/)
```

### 7.1 Contrato de driver

```ts
interface Capability<I extends z.ZodTypeAny = z.ZodTypeAny> {
  name: string;                 // ex: 'set_power', 'set_brightness', 'snapshot', 'ptz_move'
  description: string;          // em português, vai para MCP/IA
  input: I;                     // schema zod
  kind: 'action' | 'query';
  run(device: DeviceInstance, input: z.infer<I>): Promise<CapabilityResult>;
}

interface Driver {
  type: string;                 // 'tuya-light' | 'tuya-camera' | 'lg-webos' | 'lg-thinq'
  label: string;
  category: 'light' | 'camera' | 'tv' | 'appliance' | string;
  capabilities: Capability[];
  configSchema: z.ZodTypeAny;   // credenciais/config por instância
  init?(ctx: DriverContext): Promise<void>;
  discover?(ctx: DriverContext): Promise<DiscoveredDevice[]>;
  refreshState?(device: DeviceInstance): Promise<Record<string, unknown>>;
  events?: ('presence' | 'state_changed' | 'offline')[];
}
```

- `DeviceInstance` = `{ id, driverType, name, room?, config, state, online, lastUpdated }`.
- Múltiplas instâncias por driver (várias lâmpadas, várias câmeras, várias TVs) —
  generaliza o `TUYA_LAMP_IDS`/`findLampByText` e `elginCameras[]` atuais.
- Registrar um driver novo = criar a pasta em `drivers/` e adicioná‑la a
  `drivers/index.ts` (**único** ponto do núcleo tocado).

### 7.2 Camada IA ↔ MCP

- `capabilityTools.ts` gera, para cada (driver, capability), uma ferramenta com nome
  `<driverType>_<capability>` (ex: `tuya_light_set_power`) e entrada
  `{ deviceId?: string, target?: string, ...input }`. `target` é texto livre
  ("luz da sala") resolvido por nome/cômodo — generaliza `findLampByText`.
- Ferramentas genéricas sempre presentes: `devices_list`, `devices_get_status`,
  `devices_get_alerts_history`, `devices_query_history`, `devices_generate_daily_report`.
- O backend expõe `GET /api/mcp/catalog` (lista de tools geradas) e
  `POST /api/mcp/execute` (autenticado por segredo interno, como o
  `internalSecret.ts` atual). O servidor MCP `devices` é fino: no `tools/list` busca o
  catálogo, no `tools/call` chama `execute`. Assim clientes externos (Claude) veem
  exatamente as mesmas ferramentas que o Genkit.
- Dentro do backend, o Genkit chama o executor direto (sem STDIO), como o
  `mcpBridgeService` já faz hoje para o IoT ("Direct Core Execution"); notificações e
  visão continuam via processos filho `McpProcessClient`.
- Prompts de sistema montados dinamicamente com a lista de dispositivos/capacidades +
  diretivas ativas (`getActiveDirectivesPrompt`).

### 7.3 Presença e eventos (decisão minha)

No `Iot` a presença vinha do PIR do ESP32. No smartfrank:
- Evento genérico `presence` no `eventBus`, emitido por qualquer driver que declare
  `events: ['presence']`. O driver `tuya-camera` emite a partir de detecção de
  movimento (polling do status/mensagens Tuya em intervalo configurável).
- Endpoint `POST /api/events/presence` (autenticado) para fontes externas.
- Consumidores portados: acendimento com auto‑off (`lightAutoOffService`, agora
  sobre qualquer dispositivo com capacidade `set_power` marcado como "luz de
  presença"), snapshot por presença, alertas/emergência, motor agêntico.

### 7.4 Estado e tempo real

- `automationState` monolítico é substituído por `deviceStore` (estado por instância) +
  `alertsStore` + `historyStore` (séries por dispositivo/métrica, persistidas em JSON
  com debounce, como `scheduleSaveHistoryToDisk`).
- SSE em `/api/realtime/stream` mantém o formato de eventos, com `device_state`
  genérico `{ deviceId, state }`.

### 7.5 Frontend

- Mesmas páginas e layout (Sidebar, TopHeader, tema, AuthGuard, assistente de voz,
  AgenticMonitor, NotificationCenter, RealtimeChartPanel, alertas, segurança com
  reconhecimento facial).
- `components/devices/registry.tsx`: mapa `driverType → Card` com os controladores
  ricos portados (`ElginLightController`, `ElginCamera360Controller`,
  `LgTvController`, `LgWasherController` + quick cards). Driver sem card próprio usa
  `GenericCapabilityCard`, que renderiza controles a partir do catálogo de
  capacidades (boolean → switch, number com min/max → slider, enum → select,
  string hex → color picker).
- Removidos: `LedController`, `GateController`, `SmartLockController`,
  `MotorController`, `CurtainController`, `AcController`, `TemperatureSensor`,
  `PresenceSensor` (do ESP32), `MicrocontrollerLiveCard`, `OtaFirmwareManager`,
  `PlugAndPlayManager`, `WifiConnectionManager` e quick cards correspondentes.

### 7.6 Configuração entregue

- `backend/.env.example`: PORT, auth, GEMINI_API_KEY/GEMINI_MODEL, Tuya, Telegram,
  Twilio, ALLOWED_ORIGINS, INTERNAL_SECRET — sem nenhuma variável MQTT/CAMERA_IP.
- `mcp_config.json` com `"command": "node"` e `args` relativos + `BACKEND_URL` em `env`.
- `README.md`: setup, `npm run install:all`, `npm run dev`, configurar o Claude com o
  `mcp_config.json`, e o guia "Escrevendo um driver" com um driver de exemplo mínimo.

## 8. Decisões do usuário

- Pasta `Documents/GitHub/smartfrank`, repositório git próprio.
- Arquitetura de drivers (abordagem B) com MCP gerado a partir deles.
- Drivers iniciais: Tuya Light, Tuya Camera, LG webOS, LG ThinQ.
- Servidores MCP: dispositivos (único, gerado), notificações, visão.
- Frontend com as mesmas páginas; mobile fora.

## 9. Decisões minhas (podem ser corrigidas)

- Presença derivada de câmera + endpoint externo (7.3).
- Nomes de ferramentas `<driverType>_<capability>` (com `-` → `_`).
- Persistência em JSON, sem banco.
- Servidores MCP em JS puro (como hoje) ou TS compilado: **TS compilado para `dist/`**,
  para cumprir "sempre TypeScript".
- Visão: remove `vision_control_flash` e a captura direta da ESP32‑CAM; frame vem de
  `GET /api/vision/capture-frame` (snapshot da câmera ativa).
- Testes: Vitest no backend para núcleo (registro, geração de tools, resolução de
  `target`, executor) e drivers com cliente de nuvem mockado.

## 10. Deixado para quem implementa

- Ordem e granularidade de porte de cada serviço de IA.
- Intervalo padrão do polling de movimento da câmera. Se a API Tuya não expuser movimento por polling, a presença vem só do endpoint externo e do detector no frontend (`faceTracker`) — decisão minha.
- Detalhes do `GenericCapabilityCard`.
