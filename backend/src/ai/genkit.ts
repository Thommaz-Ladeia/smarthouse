/** Instância única do Genkit com o plugin Google AI (Gemini). */
import { googleAI } from '@genkit-ai/google-genai';
import { genkit } from 'genkit';

export const configuredModel = process.env.GEMINI_MODEL
  ? process.env.GEMINI_MODEL.startsWith('googleai/')
    ? process.env.GEMINI_MODEL
    : `googleai/${process.env.GEMINI_MODEL}`
  : 'googleai/gemini-2.5-flash';

export const ai = genkit({
  plugins: [googleAI({ apiKey: process.env.GEMINI_API_KEY || 'nao-configurada' })],
  model: configuredModel,
});
