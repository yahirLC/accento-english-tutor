/**
 * Accento — central configuration.
 *
 * Everything that might need to change between environments lives here,
 * so the rest of the code never hard-codes model names, URLs or storage keys.
 */
export const CONFIG = Object.freeze({
  /**
   * Gemini model for the conversation. Kiko's turns are short, so speed matters
   * more than depth: Flash-Lite with minimal thinking answers fastest.
   * For smarter (but slower) replies use 'gemini-3.8-flash'.
   * Models: https://aistudio.google.com/docs/models (all of these are on the free tier).
   */
  GEMINI_CHAT_MODEL: 'gemini-3.5-flash-lite',

  /** Gemini model for the end-of-session summary, where quality matters more than speed. */
  GEMINI_SUMMARY_MODEL: 'gemini-3.8-flash',

  /**
   * Models tried, in order, when the main one is overloaded (HTTP 503) or failing.
   * The request's own main model is skipped from this list.
   */
  GEMINI_FALLBACK_MODELS: ['gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.8-flash'],

  /**
   * Stream the conversation reply (local key mode): Kiko starts speaking as soon
   * as his sentence arrives, while the translation and suggestion are still coming.
   */
  GEMINI_STREAM: true,

  /**
   * Retries on the same model for temporary errors (503/500) before moving to
   * the next one. 0 = switch models right away: every attempt counts against
   * the free-tier request limits, so retrying an overloaded model wastes quota.
   */
  GEMINI_RETRIES: 0,

  /**
   * How much each model "thinks" before answering (generationConfig.thinkingConfig.thinkingLevel).
   * Lower = faster replies and fewer output tokens. Short A1–A2 replies don't need deep reasoning.
   * gemini-3.8-flash defaults to "medium" and doesn't accept "minimal"; flash-lite defaults to "minimal".
   * Models not listed here use their default.
   */
  GEMINI_THINKING_LEVELS: Object.freeze({
    'gemini-3.8-flash': 'low',
    'gemini-3.6-flash': 'low',
    'gemini-3.5-flash-lite': 'minimal',
  }),
  GEMINI_RETRY_DELAY_MS: 1200,

  /** After falling back, keep using the fallback model this long before trying the main one again. */
  GEMINI_FALLBACK_STICKY_MS: 10 * 60 * 1000,

  /** Base URL of the Gemini REST API (used only in "local key" mode). */
  GEMINI_API_BASE: 'https://generativelanguage.googleapis.com/v1beta',

  /**
   * Default Cloudflare Worker URL (phase 2). Can also be set from the
   * settings panel at runtime, which takes precedence over this value.
   * Example: 'https://accento-proxy.<your-subdomain>.workers.dev'
   */
  DEFAULT_WORKER_URL: '',

  /** 'local' = API key stored in this browser · 'worker' = Cloudflare Worker proxy. */
  DEFAULT_BACKEND: 'local',

  /** The mascot's name (used in prompts and the UI). */
  MASCOT_NAME: 'Kiko',

  /**
   * If the student hasn't started answering this many ms after the mascot
   * finishes speaking, show the Spanish translation and a suggested reply.
   */
  HINT_DELAY_MS: 8000,

  /** The mascot only suggests a practice topic after this many student messages. */
  MIN_TURNS_BEFORE_SUGGEST: 2,

  /** Text-to-speech rates for the two speed options. */
  SPEECH_RATES: Object.freeze({ slow: 0.75, normal: 1 }),

  /** Language used for speech recognition and for picking the TTS voice. */
  SPEECH_LANG: 'en-US',

  /** Spanish voice for Kiko's corrections (falls back to any Spanish voice). */
  SPEECH_LANG_ES: 'es-MX',

  /** Kiko reads his corrections aloud (Spanish explanation + the corrected English sentence). */
  SPEAK_CORRECTIONS: true,

  /**
   * Speech recognition stops after this much silence once the student has
   * started talking. Beginners pause to think, so it can't be too short, but every
   * millisecond here is added to Kiko's response time.
   * The student can always tap the (red) mic button to send sooner.
   */
  SPEECH_SILENCE_MS: 1800,

  /** Hard limit for one spoken message. */
  SPEECH_MAX_MS: 60000,

  /** Only the last N messages are sent to the model, to keep requests small. */
  MAX_HISTORY_MESSAGES: 16,

  /** How many past session summaries are kept in localStorage. */
  MAX_SAVED_SESSIONS: 50,

  /** localStorage keys. Prefixed so they never collide with other apps on localhost. */
  STORAGE_KEYS: Object.freeze({
    settings: 'accento.settings',
    apiKey: 'accento.apiKey',
    sessions: 'accento.sessions',
    lastWakeUp: 'accento.lastWakeUp',
  }),
});
