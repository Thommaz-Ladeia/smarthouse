# smartfrank

Framework de casa inteligente com assistente de IA. Cada tipo de dispositivo é um **driver**. A partir das capacidades declaradas no driver, o smartfrank gera:

- as **ferramentas MCP** (para o Claude Desktop, o Claude Code ou qualquer cliente MCP);
- as **ferramentas da IA interna** (Gemini via Genkit), usadas no chat e na voz;
- as **rotas REST** (`/api/devices/:id/capabilities/:cap`);
- os **controles da interface**: um card próprio, ou o card genérico montado a partir do schema.

Já vem com drivers para lâmpadas e câmeras **Tuya**, Smart TVs **LG webOS** e lava e seca **LG ThinQ**. Inclui também um driver de exemplo para servir de modelo.

```
frontend (Next.js, :3001) ──► backend (Express, :8080) ──► drivers ──► nuvem Tuya / LG / rede local
                                   ▲        │
        Gemini (Genkit) ◄──────────┘        ├── /api/mcp/catalog + /api/mcp/execute
                                            ▼
             servidores MCP (STDIO): devices · notifications · vision
```

## Pré-requisitos

- Node.js 20 ou superior (testado no 24)
- Chave do Google Gemini, para o assistente, os relatórios e a visão: <https://aistudio.google.com>
- Opcional, conforme os seus dispositivos: projeto na Tuya IoT Platform, token LG ThinQ, bot do Telegram e conta Twilio

## Instalação

```bash
npm run install:all
cp backend/.env.example backend/.env
```

Edite `backend/.env`:

| Variável | O que é |
|---|---|
| `ADMIN_USERNAME` / `ADMIN_PASSWORD_HASH` | Login do painel. Gere o hash com o comando abaixo. |
| `JWT_SECRET` | Segredo longo e aleatório (32 caracteres ou mais). |
| `INTERNAL_SECRET` | Segredo compartilhado entre o backend e os servidores MCP (32 caracteres ou mais). |
| `GEMINI_API_KEY` | Chave do Gemini. Sem ela, o painel funciona, mas o assistente avisa que a IA não está configurada. |
| `TUYA_*`, `LG_THINQ_*` | Credenciais de nuvem. Também podem ser salvas pela tela **Dispositivos → Integrações de nuvem**. |
| `TELEGRAM_*`, `TWILIO_*` | Canais de notificação e emergência. Também configuráveis em **Alertas**. |

Para gerar o hash da senha e os segredos:

```bash
cd backend
node -e "console.log(require('bcryptjs').hashSync('sua_senha', 10))"
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"   # JWT_SECRET / INTERNAL_SECRET
```

O login tem limite de 10 tentativas por IP a cada 15 minutos. Atrás de um proxy reverso (nginx, Caddy), defina `TRUST_PROXY=1` para o limite usar o IP real do cliente; sem proxy, deixe vazio.

> Um `INTERNAL_SECRET` com menos de 32 caracteres é ignorado, e o log de inicialização avisa. Nesse caso os clientes MCP externos recebem 401.

## Rodando

```bash
npm run dev        # compila os servidores MCP e sobe o backend (:8080) e o frontend (:3001)
```

Abra <http://localhost:3001>, entre com o usuário admin e cadastre os dispositivos em **Dispositivos**. Pela mesma tela você pode buscar os dispositivos da sua conta Tuya ou ThinQ.

Outros comandos, sempre na raiz:

```bash
npm test           # testes do backend (Vitest)
npm run lint       # ESLint do backend e do frontend
npm run build      # build de produção
```

Os dados ficam em `backend/data/`, em arquivos JSON ignorados pelo git. Os arquivos `*.example.json` mostram o formato de cada um. Se um JSON estiver corrompido, o backend inicia vazio e guarda o original como `*.corrupt-<data>.json`.

## Páginas

- **Automação**: controles rápidos de todos os dispositivos e instrução rápida para a IA. Tem ainda a IA agêntica (piloto automático, modos eco, segurança, equilibrado e conforto, diretrizes, tarefas agendadas e relatórios) e o histórico em gráfico.
- **Segurança**: câmeras ao vivo, controle PTZ, fotos, monitor de presença (detecção de rosto no navegador, pela webcam ou pelo frame da câmera) e reconhecimento facial com Gemini.
- **Dispositivos**: cadastro, descoberta, edição e card completo de cada dispositivo.
- **Alertas**: histórico de alertas com fotos e configuração dos canais de emergência.
- **Assistente**: chat por texto ou voz com a IA, que age nos dispositivos através das ferramentas.

## Conectando um cliente MCP

Os três servidores ficam em `backend/dist/mcp-servers/` depois de `npm run dev` ou de `npm run build:mcp --prefix backend`. O arquivo `mcp_config.json` na raiz já os declara:

| Servidor | Para quê |
|---|---|
| `smartfrank-devices` | Uma ferramenta por capacidade de cada driver, além das ferramentas gerais. Lê o catálogo do backend a cada `tools/list`. |
| `smartfrank-notifications` | Telegram, relatório de status, WhatsApp e alerta de emergência. |
| `smartfrank-vision` | Frame da câmera, detecção e identificação de pessoas, cadastro de rostos e análise de segurança. |

1. Preencha `INTERNAL_SECRET` (o mesmo do `backend/.env`) e, para a visão, `GEMINI_API_KEY`.
2. Os caminhos são **relativos à raiz do repositório**. No Claude Code, rode o cliente a partir da raiz. No Claude Desktop, troque os caminhos por absolutos na sua cópia local; não faça commit desses caminhos.
3. O backend precisa estar rodando. Se ele estiver fora do ar, `smartfrank-devices` responde com uma lista vazia e as chamadas retornam erro legível, sem derrubar o processo.

Teste rápido, com o backend no ar:

```bash
printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}' '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' \
  | BACKEND_URL=http://localhost:8080 INTERNAL_SECRET=<seu_segredo> node backend/dist/mcp-servers/devices/index.js
```

### Ferramentas geradas

O nome segue `<tipo do driver com _>_<capacidade>`. Para indicar o dispositivo, use `deviceId` (id exato) ou `target` (nome ou cômodo, ex.: "luz da sala"). Se mais de um dispositivo corresponder, a ferramenta **não age** e responde "Mais de um dispositivo corresponde: …", e a IA pergunta qual.

| Driver | Ferramentas |
|---|---|
| Gerais | `devices_list`, `devices_get_status`, `devices_get_alerts_history`, `devices_query_history`, `devices_generate_daily_report` |
| `tuya-light` | `tuya_light_set_power`, `_toggle`, `_set_brightness`, `_set_color_temperature`, `_set_color`, `_set_presence_trigger`, `_set_presence_color`, `_refresh` |
| `tuya-camera` | `tuya_camera_ptz_move`, `_goto_preset`, `_save_preset`, `_set_cruise`, `_set_motion_tracking`, `_set_privacy`, `_set_night_vision`, `_set_siren`, `_set_flip`, `_set_motion_detection`, `_set_indicator_led`, `_set_recording`, `_set_sound_detection`, `_set_mic_mute`, `_set_speaker_volume`, `_set_presence_snapshot`, `_snapshot`, `_get_stream_url` |
| `lg-webos` | `lg_webos_power_on`, `_power_off`, `_power_toggle`, `_set_volume`, `_volume_up`, `_volume_down`, `_set_mute`, `_channel_up`, `_channel_down`, `_home`, `_launch_app`, `_media_control`, `_remote_button`, `_show_toast` |
| `lg-thinq` | `lg_thinq_power`, `_start`, `_pause`, `_resume`, `_select_cycle`, `_complete_test`, `_refresh` |
| `example-switch` | `example_switch_set_power`, `example_switch_toggle` (só com `SMARTFRANK_EXAMPLE_DRIVER=1`) |

Argumentos inválidos voltam com uma mensagem legível (ex.: `brightness: Too big: expected number to be <=100`). Credenciais ausentes ou dispositivo offline retornam `success: false` com o motivo, nunca erro 500.

## Escrevendo um driver

Use o `example-switch` (`backend/src/drivers/example-switch/index.ts`) como modelo. Ligue `SMARTFRANK_EXAMPLE_DRIVER=1` no `.env` para vê-lo funcionando na interface e nas ferramentas MCP.

**1. Crie a pasta** `backend/src/drivers/minha-tomada/index.ts`:

```ts
import { z } from 'zod';
import { defineCapability, defineDriver } from '../../core/types';

export const minhaTomada = defineDriver({
  type: 'minha-tomada',            // vira o prefixo das ferramentas: minha_tomada_*
  label: 'Minha tomada Wi-Fi',
  category: 'switch',              // light | camera | tv | appliance | switch | …
  configSchema: z.object({
    ip: z.string().describe('IP da tomada na rede local'),
  }),
  capabilities: [
    defineCapability({
      name: 'set_power',
      description: 'Liga (isOn=true) ou desliga (isOn=false) a tomada.',  // a IA lê esta descrição
      kind: 'action',
      input: z.object({ isOn: z.boolean() }),
      run: async (device, { isOn }) => {
        const ok = await fetch(`http://${device.config.ip}/relay?on=${isOn ? 1 : 0}`).then((r) => r.ok).catch(() => false);
        if (!ok) return { success: false, message: `${device.name} não respondeu.` };
        return { success: true, message: `${device.name} ${isOn ? 'ligada' : 'desligada'}.`, state: { isOn } };
      },
    }),
  ],
  // opcionais: init(ctx), discover(ctx), refreshState(device, ctx), routes(ctx), stop()
});
```

Regras de uma capacidade:

- `input` é um schema zod. Ele valida o que a IA, o MCP e a interface enviam, e vira o JSON Schema da ferramenta.
- `run` nunca deve lançar exceção por falha esperada (offline, sem credencial). Retorne `{ success: false, message }`.
- O `state` retornado é mesclado no dispositivo, gravado no histórico (números e booleanos) e enviado à interface em tempo real.
- Use `kind: 'query'` para leituras e `kind: 'action'` para comandos. O card genérico mostra apenas as ações.

**2. Registre** em `backend/src/drivers/index.ts`, que é o único arquivo do núcleo que você edita:

```ts
import { minhaTomada } from './minha-tomada';
// ...
const drivers: Driver[] = [tuyaLight, tuyaCamera, lgWebos, lgThinq, minhaTomada];
```

**3. Pronto.** Reinicie o backend. O driver aparece em **Dispositivos → Adicionar**, com os campos de `configSchema`. As ferramentas `minha_tomada_set_power` aparecem no MCP e no assistente, e o dispositivo ganha um card genérico com os controles derivados do schema:

| Tipo no schema | Controle |
|---|---|
| sem argumentos | botão |
| `boolean` | interruptor |
| `number` com `min`/`max` | slider |
| `enum` | seleção |
| `string` com regex de cor hex | seletor de cor |
| outra `string` | campo de texto |

**4. Opcional: card próprio.** Crie `frontend/src/components/devices/MinhaTomadaCard.tsx`, recebendo `{ device, driver }` e usando `useCapability(device).run('set_power', { isOn })`. Depois registre o card em `frontend/src/components/devices/registry.tsx`:

```ts
export const deviceCards = { ..., 'minha-tomada': MinhaTomadaCard }
```

**Testes:** veja `backend/test/drivers/*.test.ts`. O helper `test/helpers/fakeDriver.ts` monta um núcleo em memória para testar as capacidades sem rede.

## Estrutura

```
backend/src/
  core/          tipos, executor (catálogo + execução), resolução de alvo, stores JSON, SSE
  drivers/       um diretório por driver + index.ts (registro)
  ai/            Genkit, ferramentas da IA, prompt, assistente, motor agêntico, relatórios
  mcp-servers/   devices · notifications · vision (STDIO JSON-RPC)
  routes/        REST: auth, devices, mcp, chat, agentic, vision, emergency, alerts, history, events, realtime
  services/      presença, luzes automáticas, emergência, snapshots, cliente MCP
frontend/src/
  app/           páginas (automacao, seguranca, dispositivos, alertas, assistente, login)
  components/    devices/ (cards por driver + genérico), painéis de IA, segurança e alertas
```

## Eventos de presença externos

Qualquer automação pode avisar presença com `POST /api/events/presence { "source": "minha-fonte", "deviceId"?: "..." }`. A requisição usa JWT ou o header `x-internal-secret`. Esse evento acende as luzes configuradas para presença, tira fotos nas câmeras com essa opção ligada e, no modo segurança, dispara o alerta de emergência.
