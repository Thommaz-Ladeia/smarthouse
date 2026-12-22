#!/usr/bin/env node
/**
 * Servidor MCP de visão computacional: detecção de rostos, reconhecimento facial e análise de segurança
 * com Gemini multimodal. O frame ao vivo vem do backend (GET /api/vision/capture-frame).
 *
 * Regra de segurança: se a IA falhar ou não estiver configurada, NUNCA se inventa resultado
 * (nada de "rosto detectado" ou "pessoa autorizada" por padrão).
 */
import fs from 'fs';
import path from 'path';
import { GoogleGenerativeAI, type Part } from '@google/generative-ai';
import { log, runStdioServer, type McpTool } from '../shared/stdioServer';

const NAME = 'smartfrank-vision';
const DATA_DIR = process.env.SMARTFRANK_DATA_DIR || path.resolve(__dirname, '../../../data');
const FACES_DIR = path.join(DATA_DIR, 'faces');
fs.mkdirSync(FACES_DIR, { recursive: true });

const genAI = process.env.GEMINI_API_KEY ? new GoogleGenerativeAI(process.env.GEMINI_API_KEY) : null;
let quotaCooldownUntil = 0;

const TOOLS: McpTool[] = [
  {
    name: 'vision_capture_frame',
    description: 'Captura o frame JPEG mais recente da câmera de segurança ativa.',
    inputSchema: { type: 'object', properties: { deviceId: { type: 'string', description: 'Câmera específica (opcional)' } } },
  },
  {
    name: 'vision_detect_faces',
    description: 'Detecta rostos humanos no enquadramento da câmera (contagem e características).',
    inputSchema: { type: 'object', properties: { imageBase64: { type: 'string', description: 'JPEG em base64 (opcional; padrão: frame ao vivo)' } } },
  },
  {
    name: 'vision_identify_person',
    description: 'Compara a pessoa diante da câmera com as faces cadastradas (moradores/visitantes).',
    inputSchema: {
      type: 'object',
      properties: {
        targetImageBase64: { type: 'string', description: 'JPEG em base64 (opcional; padrão: frame ao vivo)' },
        personName: { type: 'string', description: 'Verificar apenas esta pessoa (opcional)' },
      },
    },
  },
  {
    name: 'vision_register_person',
    description: 'Cadastra uma pessoa no banco de faces de referência.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        imageBase64: { type: 'string', description: 'JPEG do rosto em base64' },
        role: { type: 'string', description: 'morador, visitante, prestador...' },
      },
      required: ['name', 'imageBase64'],
    },
  },
  {
    name: 'vision_list_registered_persons',
    description: 'Lista as pessoas cadastradas no reconhecimento facial.',
    inputSchema: { type: 'object', properties: { includePhotos: { type: 'boolean' } } },
  },
  {
    name: 'vision_delete_person',
    description: 'Remove uma pessoa do banco de faces.',
    inputSchema: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
  },
  {
    name: 'vision_analyze_security',
    description: 'Análise multimodal de segurança da cena (pessoas, objetos, nível de ameaça).',
    inputSchema: {
      type: 'object',
      properties: { prompt: { type: 'string', description: 'Foco da análise (opcional)' }, imageBase64: { type: 'string' } },
    },
  },
];

const cleanB64 = (b64: string) => b64.replace(/^data:[^;]+;base64,/, '').trim();
const safeName = (name: string) => name.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
const imagePart = (b64: string): Part => ({ inlineData: { data: cleanB64(b64), mimeType: 'image/jpeg' } });

async function liveFrame(deviceId?: string): Promise<string> {
  const base = (process.env.BACKEND_URL || 'http://localhost:8080').replace(/\/+$/, '');
  const url = `${base}/api/vision/capture-frame${deviceId ? `?deviceId=${encodeURIComponent(deviceId)}` : ''}`;
  const res = await fetch(url, { headers: { 'x-internal-secret': process.env.INTERNAL_SECRET || '' }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error('Nenhum frame disponível da câmera. Abra o vídeo ao vivo da câmera no painel.');
  return Buffer.from(await res.arrayBuffer()).toString('base64');
}

async function generate(parts: Array<string | Part>): Promise<string> {
  if (!genAI) throw new Error('GEMINI_API_KEY não configurada; análise de visão indisponível.');
  if (Date.now() < quotaCooldownUntil) throw new Error('Cota da API Gemini esgotada; tente novamente em alguns minutos.');
  const models = [...new Set([(process.env.GEMINI_MODEL || 'gemini-2.5-flash').replace('googleai/', ''), 'gemini-2.5-flash'])];
  let lastErr: unknown;
  for (const m of models) {
    try {
      const result = await genAI.getGenerativeModel({ model: m }).generateContent(parts);
      return result.response.text().trim();
    } catch (err) {
      lastErr = err;
      if (/429|quota|exhausted/i.test(String(err))) {
        quotaCooldownUntil = Date.now() + 15 * 60_000;
        break;
      }
    }
  }
  throw new Error(`Falha na análise de visão: ${lastErr instanceof Error ? lastErr.message : String(lastErr)}`);
}

function parseJson(text: string): Record<string, unknown> {
  const clean = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try {
    return JSON.parse(clean) as Record<string, unknown>;
  } catch {
    return { rawText: text };
  }
}

const reply = (data: unknown, isError = false) => ({ text: JSON.stringify(data, null, 2), isError });

async function detectFaces(args: Record<string, unknown>) {
  const img = (args.imageBase64 as string) || (await liveFrame());
  const text = await generate([
    `Você é um módulo de visão computacional de segurança residencial. Analise a imagem e identifique rostos humanos.
Responda SOMENTE com JSON: {"hasFace": boolean, "faceCount": number, "confidencePercent": number,
"description": "pessoas, idade aproximada, posição", "accessories": ["óculos", "boné", "máscara", "nenhum"],
"securityNotice": "aviso relevante, se houver"}`,
    imagePart(img),
  ]);
  return reply({ success: true, ...parseJson(text) });
}

async function identifyPerson(args: Record<string, unknown>) {
  const files = fs.readdirSync(FACES_DIR).filter((f) => f.endsWith('.jpg'));
  const wanted = args.personName ? safeName(String(args.personName)).toLowerCase() : null;
  const refs = files.filter((f) => !wanted || path.basename(f, '.jpg').toLowerCase() === wanted);
  if (refs.length === 0) {
    return reply({
      success: true,
      isMatch: false,
      personName: 'Desconhecido',
      clearanceStatus: 'uncertain',
      message: 'Nenhuma face cadastrada para comparar. Cadastre pessoas com vision_register_person.',
    });
  }
  const img = (args.targetImageBase64 as string) || (await liveFrame());
  const parts: Array<string | Part> = [
    `Você é um perito em reconhecimento facial para controle de acesso. Compare a IMAGEM DA CÂMERA (última)
com as referências cadastradas. Considere estrutura facial; ignore iluminação e expressão.
Responda SOMENTE com JSON: {"isMatch": boolean, "confidencePercent": number, "personName": "nome ou Desconhecido",
"role": "morador|visitante|desconhecido", "clearanceStatus": "authorized|denied|uncertain",
"justification": "explicação", "recommendedAction": "keep_locked|notify_owner|trigger_alert"}
Se não tiver certeza, use clearanceStatus "uncertain".`,
  ];
  for (const f of refs) {
    const meta = readMeta(path.basename(f, '.jpg'));
    parts.push(`Referência: [${meta?.name ?? path.basename(f, '.jpg')}] (${meta?.role ?? 'morador'})`);
    parts.push(imagePart(fs.readFileSync(path.join(FACES_DIR, f)).toString('base64')));
  }
  parts.push('IMAGEM ATUAL DA CÂMERA:', imagePart(img));
  return reply({ success: true, ...parseJson(await generate(parts)) });
}

function readMeta(clean: string): { name: string; role: string; registeredAt: string } | null {
  const p = path.join(FACES_DIR, `${clean}.json`);
  try {
    return JSON.parse(fs.readFileSync(p, 'utf-8'));
  } catch {
    return null;
  }
}

function registerPerson(args: Record<string, unknown>) {
  const name = String(args.name ?? '').trim();
  const img = String(args.imageBase64 ?? '');
  if (!name || !img) return reply({ success: false, message: 'name e imageBase64 são obrigatórios.' }, true);
  const clean = safeName(name);
  const buf = Buffer.from(cleanB64(img), 'base64');
  fs.writeFileSync(path.join(FACES_DIR, `${clean}.jpg`), buf);
  const meta = { name, role: String(args.role ?? 'morador'), registeredAt: new Date().toISOString(), fileSizeKb: Math.round(buf.length / 1024) };
  fs.writeFileSync(path.join(FACES_DIR, `${clean}.json`), JSON.stringify(meta, null, 2));
  return reply({ success: true, message: `Pessoa '${name}' cadastrada.`, person: meta });
}

function listPersons(args: Record<string, unknown>) {
  const persons = fs
    .readdirSync(FACES_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      const clean = path.basename(f, '.json');
      const meta = readMeta(clean) ?? { name: clean, role: 'morador', registeredAt: '' };
      const img = path.join(FACES_DIR, `${clean}.jpg`);
      return {
        ...meta,
        ...(args.includePhotos && fs.existsSync(img) ? { photoBase64: `data:image/jpeg;base64,${fs.readFileSync(img).toString('base64')}` } : {}),
      };
    });
  return reply({ success: true, total: persons.length, persons });
}

function deletePerson(args: Record<string, unknown>) {
  const clean = safeName(String(args.name ?? ''));
  let deleted = false;
  for (const ext of ['jpg', 'json']) {
    const p = path.join(FACES_DIR, `${clean}.${ext}`);
    if (fs.existsSync(p)) {
      fs.unlinkSync(p);
      deleted = true;
    }
  }
  return reply({ success: deleted, deleted, message: deleted ? `Pessoa '${args.name}' removida.` : `Pessoa '${args.name}' não encontrada.` }, !deleted);
}

async function analyzeSecurity(args: Record<string, unknown>) {
  const img = (args.imageBase64 as string) || (await liveFrame());
  const focus = (args.prompt as string) || 'Segurança geral do local, pessoas, ações, pacotes/objetos e situações suspeitas.';
  const text = await generate([
    `Você é um analista de segurança residencial. Avalie a imagem: pessoas (quantidade, postura), objetos
(pacotes, ferramentas), nível de ameaça e recomendação. Foco do operador: ${focus}
Responda SOMENTE com JSON: {"threatLevel": "low|medium|high", "summary": "1 parágrafo",
"detectedItems": ["..."], "peopleCount": number, "recommendedAction": "Nenhuma | Acender luzes | Disparar alerta"}`,
    imagePart(img),
  ]);
  return reply({ success: true, analysis: parseJson(text) });
}

runStdioServer({
  name: NAME,
  version: '1.0.0',
  listTools: async () => TOOLS,
  async callTool(name, args) {
    try {
      switch (name) {
        case 'vision_capture_frame': {
          const b64 = await liveFrame(args.deviceId as string | undefined);
          return reply({ success: true, message: 'Frame capturado.', sizeKb: Math.round((b64.length * 3) / 4 / 1024), imageBase64: b64 });
        }
        case 'vision_detect_faces':
          return await detectFaces(args);
        case 'vision_identify_person':
          return await identifyPerson(args);
        case 'vision_register_person':
          return registerPerson(args);
        case 'vision_list_registered_persons':
          return listPersons(args);
        case 'vision_delete_person':
          return deletePerson(args);
        case 'vision_analyze_security':
          return await analyzeSecurity(args);
        default:
          return reply({ success: false, message: `Ferramenta desconhecida: ${name}` }, true);
      }
    } catch (err) {
      log(NAME, `${name} falhou: ${(err as Error).message}`);
      return reply({ success: false, message: (err as Error).message }, true);
    }
  },
});
