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
import { SUMMARY_PROMPT } from './prompts.js';

/* ---------- Errors ---------- */

/**
 * Error codes the UI knows how to explain to the student.
 * NO_KEY · NO_WORKER · INVALID_KEY · RATE_LIMIT · MODEL_NOT_FOUND · NETWORK · OVERLOADED · SERVER · BAD_REQUEST · BLOCKED · BAD_RESPONSE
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

// Order matters: the reply is streamed in this order, and Kiko starts speaking
// as soon as the correction and "say" have arrived.
const REPLY_STRING_FIELDS = ['correction_es', 'correction_en', 'say', 'say_es','suggested_reply', 'help_es', 'suggest_category', 'enter_category', 'enter_subtopic'];

// Standard JSON Schema (lowercase types), sent as generationConfig.responseJsonSchema.

/** Object schema where every listed property is a string and required. */
const stringObject = (...fields) => ({
  type: 'object',
  properties: Object.fromEntries(fields.map((f) => [f, { type: 'string' }])),
  required: fields,
});

const CHAT_SCHEMA = {
  type: 'object',
  properties: {
    ...stringObject(...REPLY_STRING_FIELDS).properties,
    exit_topic: { type: 'boolean' },
  },
  required: [...REPLY_STRING_FIELDS, 'exit_topic'],
};

const SUMMARY_SCHEMA = {
  type: 'object',
  properties: {
    grammar: { type: 'array', items: stringObject('said', 'correct', 'explanation_es') },
    vocabulary: { type: 'array', items: stringObject('word', 'meaning_es', 'example') },
    natural_phrases: { type: 'array', items: stringObject('original', 'natural', 'note_es') },
    encouragement_es: { type: 'string' },
  },
  required: ['grammar', 'vocabulary', 'natural_phrases', 'encouragement_es'],
};

/**
 * Generation settings shared by every request.
 * - No temperature/topP/topK: Gemini 3.6+ ignores them and marks them deprecated.
 * - maxOutputTokens includes the model's "thinking" tokens, so it needs headroom.
 */
const jsonConfig = (schema) => ({
  maxOutputTokens: 8192,
  responseMimeType: 'application/json',
  responseJsonSchema: schema,
});

/* ---------- Transport ---------- */

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Errors worth retrying: the model is overloaded or had a temporary failure. */
const isTemporary = (err) => err.code === 'OVERLOADED' || err.code === 'SERVER';

/**
 * Sends a generateContent body and returns Gemini's raw JSON response.
 * On temporary errors it retries, then falls back to other models
 * (local mode only: in Worker mode the Worker chooses the model).
 * @param {object} body
 * @param {{ primary: string, onText?: (textSoFar: string) => void }} options
 *   primary: main model for this request
 *   onText:  if set (and streaming is on), the reply is streamed and this is
 *            called with the accumulated text as it arrives
 */
async function send(body, { primary, onText }) {
  const { backend, workerUrl } = loadSettings();
  const headers = { 'Content-Type': 'application/json' };
  const stream = Boolean(onText) && CONFIG.GEMINI_STREAM && backend !== 'worker';
  let urls;

  if (backend === 'worker') {
    if (!workerUrl) throw new AIError('NO_WORKER');
    urls = [workerUrl.replace(/\/+$/, '') + '/chat'];
  } else {
    const key = getApiKey();
    if (!key) throw new AIError('NO_KEY');
    headers['x-goog-api-key'] = key; // header, never in the URL
    const method = stream ? 'streamGenerateContent?alt=sse' : 'generateContent';
    urls = modelOrder(primary).map((model) =>
      `${CONFIG.GEMINI_API_BASE}/models/${encodeURIComponent(model)}:${method}`);
  }

  let lastError;
  for (const url of urls) {
    const model = backend === 'worker' ? null : modelFromUrl(url);
    for (let attempt = 0; attempt <= CONFIG.GEMINI_RETRIES; attempt++) {
      if (attempt > 0) await sleep(CONFIG.GEMINI_RETRY_DELAY_MS * attempt);
      try {
        const data = await postWithThinking(url, headers, body, model, stream ? onText : null);
        if (model) rememberWorkingModel(primary, model);
        return data;
      } catch (err) {
        lastError = err;
        // A fallback model that doesn't exist (anymore) is skipped like an overloaded one.
        if (err.code === 'MODEL_NOT_FOUND' && url !== urls[0]) break;
        if (!isTemporary(err)) throw err;
        console.warn(`[gemini] ${err.code} on ${model || url} (attempt ${attempt + 1})`);
      }
    }
  }
  throw lastError;
}

/* ---------- Thinking level & timing ---------- */

/** Models that rejected thinkingConfig: from then on they're called without it. */
const thinkingUnsupported = new Set();

/** Adds the model's thinking level (if any) to the request body. */
function withThinking(body, model) {
  const level = model && !thinkingUnsupported.has(model) ? CONFIG.GEMINI_THINKING_LEVELS[model] : null;
  if (!level) return body;
  return { ...body, generationConfig: { ...body.generationConfig, thinkingConfig: { thinkingLevel: level } } };
}

/**
 * Posts with the configured thinking level. If Gemini rejects the thinking
 * setting (HTTP 400 mentioning "thinking"), retries once without it, so a
 * config mistake or API change never breaks the conversation.
 */
async function postWithThinking(url, headers, body, model, onText) {
  const request = withThinking(body, model);
  const timing = { started: performance.now(), firstText: null };
  const track = onText && ((text) => { timing.firstText ??= performance.now(); onText(text); });
  try {
    const data = await post(url, headers, request, track);
    logUsage(model, timing, data, request);
    return data;
  } catch (err) {
    if (request === body || err.code !== 'BAD_REQUEST' || !/thinking/i.test(err.message)) throw err;
    console.warn(`[gemini] ${model} rejected thinkingConfig; using its default from now on.`, err.message);
    thinkingUnsupported.add(model);
    timing.started = performance.now();
    const data = await post(url, headers, body, track);
    logUsage(model, timing, data, body);
    return data;
  }
}

/** Console line per request: model, time and tokens (handy to tune speed and quota). */
function logUsage(model, { started, firstText }, data, request) {
  const ms = Math.round(performance.now() - started);
  const first = firstText ? ` (first text at ${Math.round(firstText - started)} ms)` : '';
  const u = data?.usageMetadata || {};
  const level = request.generationConfig?.thinkingConfig?.thinkingLevel || 'default';
  console.info(
    `[gemini] ${model || 'worker'} · ${ms} ms${first} · thinking ${level} · tokens in ${u.promptTokenCount ?? '?'}`
    + ` / out ${u.candidatesTokenCount ?? '?'} / thoughts ${u.thoughtsTokenCount ?? 0}`,
  );
}

/* ---------- Sticky fallback ---------- */

// When a main model is overloaded, the fallback that worked is used first
// for a while, so each message doesn't spend a request on the busy model.
/** @type {Map<string, { model: string, until: number }>} main model → fallback in use */
const sticky = new Map();

const modelFromUrl = (url) => decodeURIComponent(url.split('/models/')[1]?.split(':')[0] || url);

function modelOrder(primary) {
  const all = [primary, ...CONFIG.GEMINI_FALLBACK_MODELS.filter((m) => m !== primary)];
  const fallback = sticky.get(primary);
  if (!fallback || Date.now() > fallback.until) return all;
  return [fallback.model, ...all.filter((m) => m !== fallback.model)];
}

function rememberWorkingModel(primary, model) {
  if (model === primary) {
    sticky.delete(primary);
    return;
  }
  const current = sticky.get(primary);
  if (current?.model === model && Date.now() <= current.until) return;
  sticky.set(primary, { model, until: Date.now() + CONFIG.GEMINI_FALLBACK_STICKY_MS });
  console.info(`[gemini] ${primary} is busy: using ${model} for the next ${CONFIG.GEMINI_FALLBACK_STICKY_MS / 60000} min`);
}

async function post(url, headers, body, onText) {
  let res;
  try {
    res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
  } catch (err) {
    throw new AIError('NETWORK', err.message);
  }

  if (res.ok && onText && res.body) return readStream(res, onText);

  let data = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON error page */
  }

  if (!res.ok) throw classifyHttpError(res.status, data);
  return data;
}

/**
 * Reads a streamGenerateContent (?alt=sse) response. Each "data:" line is a
 * partial generateContent response; their text parts are joined. Returns one
 * response object shaped like a normal generateContent result, so the rest of
 * the code doesn't care whether it was streamed.
 */
async function readStream(res, onText) {
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  let text = '';
  let last = null;
  let feedback;

  const handleLine = (line) => {
    line = line.trim();
    if (!line.startsWith('data:')) return;
    let chunk;
    try {
      chunk = JSON.parse(line.slice(5));
    } catch {
      return;
    }
    if (chunk.error) throw classifyHttpError(chunk.error.code || 500, chunk);
    last = chunk;
    feedback = chunk.promptFeedback || feedback;
    const piece = (chunk.candidates?.[0]?.content?.parts || [])
      .filter((p) => typeof p.text === 'string' && !p.thought)
      .map((p) => p.text)
      .join('');
    if (piece) {
      text += piece;
      onText(text);
    }
  };

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      let newline;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        handleLine(buffer.slice(0, newline));
        buffer = buffer.slice(newline + 1);
      }
    }
    handleLine(buffer);
  } catch (err) {
    if (err instanceof AIError) throw err;
    throw new AIError('NETWORK', err.message);
  }

  const candidate = last?.candidates?.[0];
  return {
    ...last,
    promptFeedback: feedback,
    candidates: candidate || text ? [{ ...candidate, content: { parts: [{ text }] } }] : [],
  };
}

function classifyHttpError(status, data) {
  const err = data?.error || {};
  const text = `${err.status || ''} ${err.message || ''} ${JSON.stringify(err.details || '')}`;
  if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(text)) return new AIError('RATE_LIMIT', err.message);
  if (/API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(text) || status === 401 || status === 403) {
    return new AIError('INVALID_KEY', err.message);
  }
  if (status === 404) return new AIError('MODEL_NOT_FOUND', err.message);
  if (status === 503 || /UNAVAILABLE|overloaded|high demand/i.test(text)) return new AIError('OVERLOADED', err.message);
  if (status >= 500) return new AIError('SERVER', err.message || `HTTP ${status}`);
  // 400 and anything else: the request itself was rejected. Keep the API's message for the UI.
  return new AIError('BAD_REQUEST', `HTTP ${status}: ${err.message || err.status || 'Bad request'}`);
}

/** Extracts and parses the JSON text from a generateContent response. */
function parseJsonResponse(data) {
  if (data?.promptFeedback?.blockReason) throw new AIError('BLOCKED', data.promptFeedback.blockReason);
  const candidate = data?.candidates?.[0];
  if (!candidate) throw new AIError('BAD_RESPONSE', 'No candidates');
  if (candidate.finishReason === 'SAFETY') throw new AIError('BLOCKED', 'SAFETY');
  if (candidate.finishReason === 'MAX_TOKENS') throw new AIError('BAD_RESPONSE', 'Reply cut off (MAX_TOKENS)');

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
 * @typedef {{ correction_es:string, correction_en:string, say:string, say_es:string, suggested_reply:string, help_es:string,
 *   suggest_category:string, enter_category:string, enter_subtopic:string, exit_topic:boolean }} TutorReply
 * @typedef {{ role: 'tutor', reply: TutorReply } | { role: 'student', text: string, hidden?: boolean }} Message
 *   hidden student messages are app events (e.g. "[The student selected ...]"): sent to the AI, never shown.
 */

export const messageText = (m) => (m.role === 'tutor' ? m.reply.say : m.text);

function toGeminiContents(messages) {
  const contents = [];
  for (const m of messages.slice(-CONFIG.MAX_HISTORY_MESSAGES)) {
    const role = m.role === 'tutor' ? 'model' : 'user';
    // Tutor turns are replayed with only what Kiko said: the translation and
    // suggestion are UI extras the model doesn't need (≈70 → ≈17 tokens per turn).
    const text = m.role === 'tutor' ? JSON.stringify({ say: m.reply.say }) : m.text;
    const last = contents.at(-1);
    // Merge consecutive turns of the same role so roles always alternate.
    if (last?.role === role) last.parts.push({ text });
    else contents.push({ role, parts: [{ text }] });
  }
  // The conversation must start with a user turn.
  if (contents[0]?.role !== 'user') contents.unshift({ role: 'user', parts: [{ text: '[The student opened the app.]' }] });
  return contents;
}

/** Normalizes the model's JSON into a complete TutorReply. */
export function normalizeReply(json) {
  if (!json || typeof json !== 'object') throw new AIError('BAD_RESPONSE', 'Reply is not an object');
  const reply = Object.fromEntries(REPLY_STRING_FIELDS.map((f) => [f, typeof json[f] === 'string' ? json[f].trim() : '']));
  reply.exit_topic = json.exit_topic === true;
  if (!reply.say) throw new AIError('BAD_RESPONSE', 'Empty reply', json);
  return reply;
}

/**
 * Pulls a finished string value out of a partial JSON reply, or '' if it hasn't
 * fully arrived yet.
 */
export function extractString(partialJson, key) {
  const match = new RegExp(`"${key}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`).exec(partialJson);
  if (!match) return '';
  try {
    return JSON.parse(`"${match[1]}"`).trim();
  } catch {
    return '';
  }
}

/**
 * Gets the mascot's next turn.
 * @param {string} systemPrompt prompt for the current mode (see prompts.js)
 * @param {Message[]} messages full conversation so far (ends with the student's message)
 * @param {{ onSay?: (early: { say: string, correction_es: string, correction_en: string }) => void }} [options]
 *   onSay: called once, as soon as Kiko's sentence has streamed in (before the rest of the JSON),
 *          with the correction that came before it
 * @returns {Promise<TutorReply>}
 */
export async function tutorReply(systemPrompt, messages, { onSay } = {}) {
  let said = false;
  const onText = onSay && ((text) => {
    if (said) return;
    const say = extractString(text, 'say');
    if (say) {
      said = true;
      onSay({
        say,
        correction_es: extractString(text, 'correction_es'),
        correction_en: extractString(text, 'correction_en'),
      });
    }
  });
  const data = await send({
    systemInstruction: { parts: [{ text: systemPrompt }] },
    contents: toGeminiContents(messages),
    generationConfig: jsonConfig(CHAT_SCHEMA),
  }, { primary: CONFIG.GEMINI_CHAT_MODEL, onText });
  return normalizeReply(parseJsonResponse(data));
}

/* ---------- Summary ---------- */

/** How each student line was produced, so the summary judges errors fairly. */
const STUDENT_LABEL = {
  voice: '(spoken)',
  text: '(typed)',
  button: '(button: preset phrase, not the student\'s own English — ignore)',
};

function transcript(topicsLabel, messages) {
  const lines = messages
    .filter((m) => !m.hidden)
    .map((m) => `${m.role === 'tutor' ? 'TUTOR' : `STUDENT ${STUDENT_LABEL[m.via] || '(typed)'}`}: ${messageText(m)}`);
  return `Topics practiced: ${topicsLabel}\n\n${lines.join('\n')}`;
}

/**
 * Asks Gemini for the end-of-session feedback and validates it.
 * @param {string} topicsLabel e.g. "Free conversation; Food & drink > Ordering at a restaurant"
 * @param {Message[]} messages
 * @returns {Promise<Summary>}
 */
export async function summarize(topicsLabel, messages) {
  const data = await send({
    systemInstruction: { parts: [{ text: SUMMARY_PROMPT }] },
    contents: [{ role: 'user', parts: [{ text: transcript(topicsLabel, messages) }] }],
    generationConfig: jsonConfig(SUMMARY_SCHEMA),
  }, { primary: CONFIG.GEMINI_SUMMARY_MODEL });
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

/** Lowercase, no punctuation, single spaces: for comparing sentences. */
const normalize = (s) => s.toLowerCase().replace(/[^\w\s']/g, '').replace(/\s+/g, ' ').trim();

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
  const grammar = cleanList(json.grammar, ['said', 'correct', 'explanation_es'], ['said', 'correct'], 6)
    // A "mistake" whose correction is identical is not a mistake.
    .filter((g) => normalize(g.said) !== normalize(g.correct));
  const alreadyCorrected = new Set(grammar.map((g) => normalize(g.said)));

  const summary = {
    grammar,
    vocabulary: cleanList(json.vocabulary, ['word', 'meaning_es', 'example'], ['word', 'meaning_es'], 8),
    natural_phrases: cleanList(json.natural_phrases, ['original', 'natural', 'note_es'], ['natural'], 3)
      // Drop "improvements" that change nothing or repeat a grammar correction.
      .filter((p) => !p.original || (normalize(p.original) !== normalize(p.natural) && !alreadyCorrected.has(normalize(p.original)))),
    encouragement_es: str(json.encouragement_es),
  };
  if (!summary.encouragement_es) summary.encouragement_es = '¡Buen trabajo! Cada conversación te acerca a hablar con más confianza.';
  return summary;
}
