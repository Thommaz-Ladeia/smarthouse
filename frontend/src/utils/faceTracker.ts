import { authFetch } from './authFetch';
import { apiUrl } from '../config/api';

/** Intervalo mínimo entre avisos de presença enviados ao backend. */
export const PRESENCE_DEBOUNCE_MS = 30_000;
let lastPresenceReport = 0;

/**
 * Avisa o backend que há alguém na imagem (POST /api/events/presence).
 * O motor agêntico e as luzes de presença reagem a esse evento.
 * Retorna false quando ignorado pelo debounce de 30 s.
 */
export async function reportPresence(deviceId?: string): Promise<boolean> {
  const now = Date.now();
  if (now - lastPresenceReport < PRESENCE_DEBOUNCE_MS) return false;
  lastPresenceReport = now;
  try {
    await authFetch(apiUrl('/api/events/presence'), {
      method: 'POST',
      body: JSON.stringify({ source: 'frontend-face-tracker', ...(deviceId ? { deviceId } : {}) }),
    });
    return true;
  } catch {
    return false;
  }
}
/**
 * faceTracker.ts
 * Motor Neural de Detecção e Rastreamento Facial (Google BlazeFace & TensorFlow.js)
 * Especializado em alta precisão para rostos, olhos e proporções anatômicas.
 */

export interface DetectedFaceBox {
  id: string;
  x: number;       // Posição X em porcentagem (0-100)
  y: number;       // Posição Y em porcentagem (0-100)
  width: number;   // Largura em porcentagem (0-100)
  height: number;  // Altura em porcentagem (0-100)
  label?: string;
  role?: string;
  confidence?: number;
  status?: 'authorized' | 'unknown' | 'tracking' | 'threat';
  category?: 'person' | 'face' | 'object';
}

type BlazeFaceModelInstance = Awaited<ReturnType<typeof import('@tensorflow-models/blazeface').load>>;
type CocoModelInstance = Awaited<ReturnType<typeof import('@tensorflow-models/coco-ssd').load>>;

// Singletons para modelos neurais
let blazeFaceModel: BlazeFaceModelInstance | null = null;
let isBlazeLoading = false;
let blazePromise: Promise<BlazeFaceModelInstance | null> | null = null;

let cocoModel: CocoModelInstance | null = null;
let isCocoLoading = false;
let cocoPromise: Promise<CocoModelInstance | null> | null = null;

// Carrega o modelo BlazeFace (Rede Neural especializada em Faces)
async function getOrLoadBlazeFace() {
  if (blazeFaceModel) return blazeFaceModel;
  if (isBlazeLoading && blazePromise) return blazePromise;

  isBlazeLoading = true;
  blazePromise = (async () => {
    try {
      const tf = await import('@tensorflow/tfjs');
      await tf.ready();
      const blazeface = await import('@tensorflow-models/blazeface');
      blazeFaceModel = await blazeface.load();
      console.log('BlazeFace Neural Face Detector carregado com sucesso!');
      return blazeFaceModel;
    } catch (err) {
      console.warn('Falha ao carregar BlazeFace:', err);
      return null;
    } finally {
      isBlazeLoading = false;
    }
  })();

  return blazePromise;
}

// Carrega o modelo COCO-SSD (Objetos e Pessoas)
async function getOrLoadCoco() {
  if (cocoModel) return cocoModel;
  if (isCocoLoading && cocoPromise) return cocoPromise;

  isCocoLoading = true;
  cocoPromise = (async () => {
    try {
      const tf = await import('@tensorflow/tfjs');
      await tf.ready();
      const cocoSsd = await import('@tensorflow-models/coco-ssd');
      cocoModel = await cocoSsd.load({ base: 'mobilenet_v2' });
      return cocoModel;
    } catch (err) {
      console.warn('Falha ao carregar COCO-SSD:', err);
      return null;
    } finally {
      isCocoLoading = false;
    }
  })();

  return cocoPromise;
}

// Dicionário de tradução amigável para categorias do COCO-SSD
const TRANSLATIONS: Record<string, string> = {
  person: 'PESSOA',
  'cell phone': 'SMARTPHONE',
  laptop: 'NOTEBOOK / PC',
  cup: 'COPO / XÍCARA',
  bottle: 'GARRAFA',
  chair: 'CADEIRA',
  backpack: 'MOCHILA',
  handbag: 'BOLSA',
  cat: 'GATO',
  dog: 'CACHORRO',
  book: 'LIVRO',
  tv: 'MONITOR / TV',
  mouse: 'MOUSE',
  keyboard: 'TECLADO',
  car: 'VEÍCULO / CARRO',
  bicycle: 'BICICLETA',
  clock: 'RELÓGIO',
  umbrella: 'GUARDA-CHUVA',
  tie: 'GRAVATA',
  suitcase: 'MALA',
  bowl: 'TIGELA',
  banana: 'BANANA',
  apple: 'MAÇÃ',
  sandwich: 'SANDUÍCHE',
  orange: 'LARANJA',
  broccoli: 'BRÓCOLIS',
  carrot: 'CENOURA',
  pizza: 'PIZZA',
  donut: 'ROSQUINHA',
  cake: 'BOLO',
  bed: 'CAMA',
  'dining table': 'MESA',
  toilet: 'BANHEIRO',
  remote: 'CONTROLE REMOTO',
  scissors: 'TESOURA',
};

// Cache de nomes cadastrados no backend
let registeredPersonsCache: Array<{ name: string; role?: string }> = [];
let lastFetchTime = 0;

export function clearRegisteredPersonsCache(): void {
  registeredPersonsCache = [];
  lastFetchTime = 0;
}

async function getRegisteredPersons(): Promise<Array<{ name: string; role?: string }>> {
  const now = Date.now();
  if (registeredPersonsCache.length > 0 && now - lastFetchTime < 8000) {
    return registeredPersonsCache;
  }
  try {
    const res = await authFetch(apiUrl('/api/vision/persons'));
    if (res.ok) {
      const data = await res.json();
      if (data.persons && Array.isArray(data.persons)) {
        registeredPersonsCache = data.persons;
        lastFetchTime = now;
      }
    }
  } catch {}
  return registeredPersonsCache;
}

let lastTaintWarningTime = 0;

/**
 * Verifica de forma ultrarrápida (1x1 pixel) se o elemento de vídeo ou imagem
 * possui permissão CORS ativa e não corrompe/mancha (taint) o contexto WebGL.
 */
export function isElementOriginClean(
  element: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement
): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const testCanvas = document.createElement('canvas');
    testCanvas.width = 1;
    testCanvas.height = 1;
    const ctx = testCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return true;
    ctx.drawImage(element, 0, 0, 1, 1);
    // Se o canvas estiver contaminado por cross-origin, getImageData lança SecurityError
    ctx.getImageData(0, 0, 1, 1);
    return true;
  } catch (err: unknown) {
    const errStr = String(err);
    if (
      errStr.includes('SecurityError') ||
      errStr.includes('tainted') ||
      errStr.includes('Tainted')
    ) {
      const now = Date.now();
      if (now - lastTaintWarningTime > 20000) {
        lastTaintWarningTime = now;
        console.warn(
          '[IA VISÃO] O feed atual possui restrição CORS de origem cruzada no navegador. Detecção neural WebGL suspensa até que uma fonte com CORS válido esteja ativa.'
        );
      }
      return false;
    }
    return true;
  }
}

/**
 * Detecta simultaneamente rostos (BlazeFace) e objetos (COCO-SSD) em tempo real
 */
export async function detectFacesInElement(
  element: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement
): Promise<DetectedFaceBox[]> {
  if (!element) return [];

  // Se for elemento de vídeo, valida se os dados do quadro já estão prontos
  if (element instanceof HTMLVideoElement) {
    if (element.readyState < 2 || element.videoWidth === 0 || element.videoHeight === 0) {
      return [];
    }
  }

  // Se for elemento de imagem, valida se a imagem já foi carregada completamente e tem dimensões válidas
  if (element instanceof HTMLImageElement) {
    if (!element.complete || element.naturalWidth === 0 || element.naturalHeight === 0) {
      return [];
    }
  }

  const naturalW =
    (element as HTMLImageElement).naturalWidth ||
    (element as HTMLVideoElement).videoWidth ||
    (element as HTMLElement).clientWidth ||
    element.width ||
    0;

  const naturalH =
    (element as HTMLImageElement).naturalHeight ||
    (element as HTMLVideoElement).videoHeight ||
    (element as HTMLElement).clientHeight ||
    element.height ||
    0;

  if (naturalW < 40 || naturalH < 40) return [];

  // Evita acionar texSubImage2D no WebGL se o canvas estiver bloqueado por CORS
  if (!isElementOriginClean(element)) {
    return [];
  }

  const results: DetectedFaceBox[] = [];
  const registered = await getRegisteredPersons();
  let hasFoundFace = false;

  // O detector local só encontra rostos; quem é a pessoa é decidido pela visão (Gemini) no backend.
  const faceLabel = 'ROSTO DETECTADO';
  const faceRole = registered.length > 0 ? 'Não identificado' : 'Visitante';
  const faceStatus: 'authorized' | 'tracking' = 'tracking';

  // ── 1. Detecção Facial de Alta Precisão (Google BlazeFace Neural Model) ──
  try {
    const blaze = await getOrLoadBlazeFace();
    if (blaze) {
      const predictions = await blaze.estimateFaces(element, false);
      if (predictions && predictions.length > 0) {
        predictions.forEach((face, idx) => {
          const topLeft = face.topLeft as [number, number];
          const bottomRight = face.bottomRight as [number, number];
          const rawW = bottomRight[0] - topLeft[0];
          const rawH = bottomRight[1] - topLeft[1];

          // Expande ligeiramente o box para enquadrar a cabeça com margem estética
          const marginX = rawW * 0.15;
          const marginY = rawH * 0.18;

          const boxX = Math.max(0, topLeft[0] - marginX);
          const boxY = Math.max(0, topLeft[1] - marginY);
          const boxW = Math.min(naturalW - boxX, rawW + marginX * 2);
          const boxH = Math.min(naturalH - boxY, rawH + marginY * 2.2);

          const px = Math.max(0, Math.min(100, (boxX / naturalW) * 100));
          const py = Math.max(0, Math.min(100, (boxY / naturalH) * 100));
          const pw = Math.max(5, Math.min(98, (boxW / naturalW) * 100));
          const ph = Math.max(5, Math.min(98, (boxH / naturalH) * 100));

          const prob = Array.isArray(face.probability) ? face.probability[0] : face.probability || 0.98;
          const confidence = Math.min(99, Math.round(prob * 100));

          hasFoundFace = true;
          results.push({
            id: `blaze_face_${idx}`,
            x: px,
            y: py,
            width: pw,
            height: ph,
            label: faceLabel,
            role: faceRole,
            confidence: confidence,
            status: faceStatus,
            category: 'face',
          });
        });
      }
    }
  } catch (blazeErr: unknown) {
    const msg = String(blazeErr);
    if (!msg.includes('SecurityError') && !msg.includes('Tainted')) {
      console.warn('BlazeFace frame evaluation:', blazeErr);
    }
  }

  // ── 2. Fallback de Face com Shape Detection API se BlazeFace não encontrou ──
  if (!hasFoundFace && typeof window !== 'undefined' && 'FaceDetector' in window) {
    try {
      // @ts-expect-error - Shape Detection API experimental nativa
      const detector = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 3 });
      const nativeFaces = await detector.detect(element);
      if (nativeFaces && nativeFaces.length > 0) {
        nativeFaces.forEach((f: { boundingBox: { x: number; y: number; width: number; height: number } }, idx: number) => {
          const bb = f.boundingBox;
          const px = Math.max(0, Math.min(100, (bb.x / naturalW) * 100));
          const py = Math.max(0, Math.min(100, (bb.y / naturalH) * 100));
          const pw = Math.max(8, Math.min(95, (bb.width / naturalW) * 100));
          const ph = Math.max(10, Math.min(95, (bb.height / naturalH) * 100));

          hasFoundFace = true;
          results.push({
            id: `native_face_${idx}`,
            x: px,
            y: py,
            width: pw,
            height: ph,
            label: 'ROSTO DETECTADO',
            role: 'Não identificado',
            confidence: 90,
            status: 'tracking',
            category: 'face',
          });
        });
      }
    } catch {}
  }

  // ── 3. Detecção Neural Simultânea de Objetos (COCO-SSD) ──
  try {
    const coco = await getOrLoadCoco();
    if (coco) {
      const predictions = await coco.detect(element, 5, 0.42);
      if (predictions && predictions.length > 0) {
        predictions.forEach((pred, idx) => {
          const isPerson = pred.class === 'person';

          // Se já identificamos a face via BlazeFace com precisão, ignora o box genérico de 'person' do COCO-SSD
          if (isPerson && hasFoundFace) {
            return;
          }

          const [bx, by, bw, bh] = pred.bbox;
          let targetX = bx;
          const targetY = by;
          let targetW = bw;
          let targetH = bh;

          if (isPerson) {
            targetH = Math.max(bh * 0.45, bw * 1.15);
            targetW = Math.min(bw * 0.9, bw);
            targetX = bx + (bw - targetW) / 2;
          }

          const px = Math.max(0, Math.min(100, (targetX / naturalW) * 100));
          const py = Math.max(0, Math.min(100, (targetY / naturalH) * 100));
          const pw = Math.max(4, Math.min(98, (targetW / naturalW) * 100));
          const ph = Math.max(4, Math.min(98, (targetH / naturalH) * 100));

          const translated = TRANSLATIONS[pred.class] || pred.class.toUpperCase();
          const confidence = Math.min(99, Math.round(pred.score * 100));

          results.push({
            id: `coco_${pred.class}_${idx}`,
            x: px,
            y: py,
            width: pw,
            height: ph,
            label: isPerson ? 'PESSOA' : `${translated} [OBJETO]`,
            confidence,
            status: 'tracking',
            category: isPerson ? 'person' : 'object',
          });
        });
      }
    }
  } catch (cocoErr: unknown) {
    const msg = String(cocoErr);
    if (!msg.includes('SecurityError') && !msg.includes('Tainted')) {
      console.warn('COCO-SSD frame evaluation:', cocoErr);
    }
  }

  return results;
}


