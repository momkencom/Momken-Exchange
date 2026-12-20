import { GoogleGenAI, type GoogleGenAIInteraction } from '@google/genai';

export const GEMINI_MAIL_MODEL = 'gemini-helium';

export class GeminiConfigError extends Error {
  readonly code = 'GEMINI_KEY_MISSING';

  constructor(
    message = 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.'
  ) {
    super(message);
    this.name = 'GeminiConfigError';
  }
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiConfigError();
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function extractInteractionText(interaction: GoogleGenAIInteraction): string {
  if (typeof interaction.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text;
  }

  const steps = interaction.steps ?? [];
  for (let i = steps.length - 1; i >= 0; i -= 1) {
    const step = steps[i];
    if (step && step.type === 'model_output' && Array.isArray(step.content)) {
      const textParts: string[] = [];
      for (const item of step.content) {
        if (item && item.type === 'text' && 'text' in item && typeof item.text === 'string') {
          textParts.push(item.text);
        }
      }
      const combined = textParts.join('');
      if (combined.trim()) {
        return combined;
      }
    }
  }
  return '';
}

