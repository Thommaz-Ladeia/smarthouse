'use client';

/**
 * SERVIÇO DE SÍNTESE DE VOZ REALISTA & SUAVE (TTS)
 * 
 * Seleciona automaticamente a melhor voz neural/natural em português do Brasil
 * (como Microsoft Francisca Natural, Google Português Brasil, Luciana Premium/Enhanced da Apple)
 * com entonação aveludada, cadência humana e remoção de ruídos de formatação.
 */

let cachedVoices: SpeechSynthesisVoice[] = [];

/**
 * Carrega a lista de vozes disponíveis no navegador
 */
export function getAvailableVoices(): Promise<SpeechSynthesisVoice[]> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !window.speechSynthesis) {
      resolve([]);
      return;
    }

    if (cachedVoices.length > 0) {
      resolve(cachedVoices);
      return;
    }

    const voices = window.speechSynthesis.getVoices();
    if (voices.length > 0) {
      cachedVoices = voices;
      resolve(voices);
      return;
    }

    const onVoicesChanged = () => {
      const v = window.speechSynthesis.getVoices();
      cachedVoices = v;
      window.speechSynthesis.removeEventListener('voiceschanged', onVoicesChanged);
      resolve(v);
    };

    window.speechSynthesis.addEventListener('voiceschanged', onVoicesChanged);
    setTimeout(() => {
      resolve(window.speechSynthesis.getVoices());
    }, 400);
  });
}

/**
 * Seleciona a melhor e mais suave voz em português do Brasil disponível no sistema.
 * Prioridade:
 * 1. Microsoft Francisca / Antonio / Thalita Online (Natural)
 * 2. Apple Siri / Luciana / Letícia (Premium / Enhanced)
 * 3. Google Português do Brasil (Neural Chrome)
 * 4. Vozes padrão pt-BR
 */
export function selectBestPtBrVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;

  const ptVoices = voices.filter((v) => {
    const lang = v.lang.replace('_', '-').toLowerCase();
    return lang.startsWith('pt');
  });

  if (ptVoices.length === 0) return null;

  // Lista de prioridades de vozes neurais e humanas de alta fidelidade
  const priorityPatterns = [
    /francisca.*natural/i,
    /francisca/i,
    /antonio.*natural/i,
    /thalita.*natural/i,
    /luciana.*premium/i,
    /luciana.*enhanced/i,
    /luciana/i,
    /let[ií]cia.*premium/i,
    /let[ií]cia.*enhanced/i,
    /let[ií]cia/i,
    /felipe.*premium/i,
    /felipe.*enhanced/i,
    /google.*portugu[eê]s/i,
    /google/i,
    /natural/i,
    /brazil/i,
    /brasil/i,
  ];

  for (const pattern of priorityPatterns) {
    const match = ptVoices.find((v) => pattern.test(v.name) && (v.lang.includes('BR') || v.lang.includes('pt')));
    if (match) return match;
  }

  const ptBr = ptVoices.find((v) => v.lang.toLowerCase().includes('br'));
  return ptBr || ptVoices[0];
}

/**
 * Higieniza e humaniza o texto para fala contínua e natural
 */
export function sanitizeTextForSpeech(text: string): string {
  if (!text) return '';

  return text
    // Remove emojis e caracteres gráficos Unicode
    .replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F1E6}-\u{1F1FF}\u{1F600}-\u{1F64F}\u{1F680}-\u{1F6FF}]/gu, '')
    // Remove links/URLs
    .replace(/https?:\/\/\S+/g, '')
    // Remove marcações de Markdown (negrito, itálico, código, listas)
    .replace(/[*_#`~\[\]{}]/g, '')
    // Humaniza termos técnicos para pronúncia mais fluida
    .replace(/°C/g, ' graus')
    .replace(/%/g, ' por cento')
    // Remove pontuações duplas e espaços extras
    .replace(/[•\->]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Executa a síntese de voz com entonação suave, tom calmo e voz natural
 */
export async function speakSmoothVoice(text: string): Promise<void> {
  if (typeof window === 'undefined' || !window.speechSynthesis) return;

  const cleanText = sanitizeTextForSpeech(text);
  if (!cleanText) return;

  window.speechSynthesis.cancel();

  const voices = await getAvailableVoices();
  const selectedVoice = selectBestPtBrVoice(voices);

  const utterance = new SpeechSynthesisUtterance(cleanText);
  utterance.lang = 'pt-BR';

  if (selectedVoice) {
    utterance.voice = selectedVoice;
  }

  // Parâmetros acústicos calibrados para som aveludado, suave e não robótico
  utterance.rate = 1.0;   // Velocidade de fala padrão natural
  utterance.pitch = 0.98;  // Tom levemente mais quente e aveludado
  utterance.volume = 0.95;

  window.speechSynthesis.speak(utterance);
}
