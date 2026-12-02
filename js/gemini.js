/**
 * Accento — AI client.
 *
 * Exposes two high-level functions (tutorReply, summarize) and hides
 * how the request reaches Gemini. Two transports share the exact same
 * request body:
 *   - 'local':  browser → Gemini API, using the key saved in localStorage
 *   - 'worker': browser → Cloudflare Worker → Gemini API (key kept as a secret)
 */
import { CONFIG } from './config.js';
import { loadSettings, getApiKey } from './storage.js';
import { buildSystemPrompt, SUMMARY_PROMPT } from './scenarios.js';

/* ---------- Errors ---------- */

/**
 * Error codes the UI knows how to explain to the student.
 * NO_KEY · NO_WORKER · INVALID_KEY · RATE_LIMIT · MODEL_NOT_FOUND · NETWORK · SERVER · BLOCKED · BAD_RESPONSE
 */
export class AIError extends Error {
  constructor(code, message, details) {
    super(message || code);
    this.name = 'AIError';
    this.code = code;
    this.details = details;
  }
}

/* ---------- JSON schemas (Gemini structured output) ---------- */

const CHAT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    say: { type: 'STRING' },
    help_es: { type: 'STRING' },
  },
  required: ['say', 'help_es'],
};

const SUMMARY_SCHEMA = {
  type: 'OBJECT',
  properties: {
    grammar: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          said: { type: 'STRING' },
          correct: { type: 'STRING' },
          explanation_es: { type: 'STRING' },
        },
        required: ['said', 'correct', 'explanation_es'],
      },
    },
    vocabulary: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          word: { type: 'STRING' },
          meaning_es: { type: 'STRING' },
          example: { type: 'STRING' },
        },
        required: ['word', 'meaning_es', 'example'],
      },
    },
    natural_phrases: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          original: { type: 'STRING' },
          natural: { type: 'STRING' },
          note_es: { type: 'STRING' },
        },
        required: ['original', 'natural', 'note_es'],
      },
    },
    encouragement_es: { type: 'STRING' },
  },
  required: ['grammar', 'vocabulary', 'natural_phrases', 'encouragement_es'],
};

/* ---------- Transport ---------- */

/** Sends a generateContent body and returns Gemini's raw JSON response. */
async function send(body) {
  const { backend, workerUrl } = loadSettings();
  let url;
  const headers = { 'Content-Type': 'application/json' };

  if (backend === 'worker') {
    if (!workerUrl) throw new AIError('NO_WORKER');
    url = workerUrl.replace(/\/+$/, '') + '/chat';
  } else {
    const key = getApiKey();
    if (!key) throw new AIError('NO_KEY');
    url = `${CONFIG.GEMINI_API_BASE}/models/${encodeURIComponent(CONFIG.GEMINI_MODEL)}:generateContent`;
    headers['x-goog-api-key'] = key; // header, never in the URL
  }

  let res;
  try {
    res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
  } catch (err) {
    throw new AIError('NETWORK', err.message);
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON error page */
  }

  if (!res.ok) throw classifyHttpError(res.status, data);
  return data;
}

function classifyHttpError(status, data) {
  const err = data?.error || {};
  const text = `${err.status || ''} ${err.message || ''} ${JSON.stringify(err.details || '')}`;
  if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(text)) return new AIError('RATE_LIMIT', err.message);
  if (/API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(text) || status === 401 || status === 403) {
    return new AIError('INVALID_KEY', err.message);
  }
  if (status === 404) return new AIError('MODEL_NOT_FOUND', err.message);
  if (status >= 500) return new AIError('SERVER', err.message);
  return new AIError('SERVER', err.message || `HTTP ${status}`);
}

/** Extracts and parses the JSON text from a generateContent response. */
function parseJsonResponse(data) {
  if (data?.promptFeedback?.blockReason) throw new AIError('BLOCKED', data.promptFeedback.blockReason);
  const candidate = data?.candidates?.[0];
  if (!candidate) throw new AIError('BAD_RESPONSE', 'No candidates');
  if (candidate.finishReason === 'SAFETY') throw new AIError('BLOCKED', 'SAFETY');

  const text = (candidate.content?.parts || [])
    .filter((p) => typeof p.text === 'string' && !p.thought)
    .map((p) => p.text)
    .join('')
    .trim();

  try {
    // Tolerate an accidental ```json fence.
    return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
  } catch {
    throw new AIError('BAD_RESPONSE', 'Invalid JSON', text);
  }
}

/* ---------- Conversation ---------- */

/**
 * @typedef {{ role: 'tutor'|'student', text: string, help?: string }} Message
 */

function toGeminiContents(messages) {
  return messages.slice(-CONFIG.MAX_HISTORY_MESSAGES).map((m) => ({
    role: m.role === 'tutor' ? 'model' : 'user',
    // Tutor turns are replayed in the same JSON shape the model is asked to produce.
    parts: [{ text: m.role === 'tutor' ? JSON.stringify({ say: m.text, help_es: m.help || '' }) : m.text }],
  }));
}

/**
 * Gets the tutor's next turn.
 * @param {object} scenario
 * @param {Message[]} messages full conversation so far (ends with the student's message)
 * @returns {Promise<{ say: string, help: string }>}
 */
export async function tutorReply(scenario, messages) {
  const data = await send({
    systemInstruction: { parts: [{ text: buildSystemPrompt(scenario) }] },
    contents: toGeminiContents(messages),
    generationConfig: {
      temperature: 0.8,
      maxOutputTokens: 1024,
      responseMimeType: 'application/json',
      responseSchema: CHAT_SCHEMA,
    },
  });

  const json = parseJsonResponse(data);
  const say = typeof json.say === 'string' ? json.say.trim() : '';
  if (!say) throw new AIError('BAD_RESPONSE', 'Empty reply', json);
  return { say, help: typeof json.help_es === 'string' ? json.help_es.trim() : '' };
}

/* ---------- Summary ---------- */

function transcript(scenario, messages) {
  const lines = messages.map((m) => `${m.role === 'tutor' ? 'TUTOR' : 'STUDENT'}: ${m.text}`);
  return `Scenario: ${scenario.title} (tutor role: ${scenario.role})\n\n${lines.join('\n')}`;
}

/**
 * Asks Gemini for the end-of-session feedback and validates it.
 * @returns {Promise<Summary>}
 */
export async function summarize(scenario, messages) {
  const data = await send({
    systemInstruction: { parts: [{ text: SUMMARY_PROMPT }] },
    contents: [{ role: 'user', parts: [{ text: transcript(scenario, messages) }] }],
    generationConfig: {
      temperature: 0.3,
      maxOutputTokens: 4096,
      responseMimeType: 'application/json',
      responseSchema: SUMMARY_SCHEMA,
    },
  });
  return validateSummary(parseJsonResponse(data));
}

/**
 * @typedef {{
 *   grammar: {said:string, correct:string, explanation_es:string}[],
 *   vocabulary: {word:string, meaning_es:string, example:string}[],
 *   natural_phrases: {original:string, natural:string, note_es:string}[],
 *   encouragement_es: string
 * }} Summary
 */

const str = (v) => (typeof v === 'string' ? v.trim() : '');

/** Normalizes list items to trimmed strings and drops items missing required fields. */
function cleanList(list, fields, required, max) {
  if (!Array.isArray(list)) throw new AIError('BAD_RESPONSE', 'Summary list is not an array');
  return list
    .filter((item) => item && typeof item === 'object')
    .map((item) => Object.fromEntries(fields.map((f) => [f, str(item[f])])))
    .filter((item) => required.every((f) => item[f]))
    .slice(0, max);
}

/**
 * Validates and normalizes the summary JSON. Throws AIError('BAD_RESPONSE')
 * if the overall structure is wrong; silently drops malformed items.
 * Exported so it can be unit-tested.
 * @returns {Summary}
 */
export function validateSummary(json) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) {
    throw new AIError('BAD_RESPONSE', 'Summary is not an object');
  }
  const summary = {
    grammar: cleanList(json.grammar, ['said', 'correct', 'explanation_es'], ['said', 'correct'], 6)
      // A "mistake" whose correction is identical is not a mistake.
      .filter((g) => g.said.toLowerCase().replace(/[^\w\s']/g, '') !== g.correct.toLowerCase().replace(/[^\w\s']/g, '')),
    vocabulary: cleanList(json.vocabulary, ['word', 'meaning_es', 'example'], ['word', 'meaning_es'], 8),
    natural_phrases: cleanList(json.natural_phrases, ['original', 'natural', 'note_es'], ['natural'], 3),
    encouragement_es: str(json.encouragement_es),
  };
  if (!summary.encouragement_es) summary.encouragement_es = '¡Buen trabajo! Cada conversación te acerca a hablar con más confianza.';
  return summary;
}
