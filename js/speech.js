/**
 * Accento — browser speech (Web Speech API).
 *
 *   listen()  speech → text   (SpeechRecognition, Chrome / Edge)
 *   speak()   text → speech   (speechSynthesis)
 *
 * listen() resolves with every recognition alternative and its confidence,
 * not just the best transcript. The future pronunciation-practice mode can
 * compare those words against a target phrase without changing this module.
 */
import { CONFIG } from './config.js';

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition || null;

export const isRecognitionSupported = () => Boolean(Recognition);
export const isSynthesisSupported = () => 'speechSynthesis' in window;

/**
 * Error codes: NO_MIC · PERMISSION_DENIED · NO_SPEECH · NETWORK · ABORTED · UNSUPPORTED · UNKNOWN
 */
export class SpeechError extends Error {
  constructor(code, message) {
    super(message || code);
    this.name = 'SpeechError';
    this.code = code;
  }
}

const RECOGNITION_ERRORS = {
  'audio-capture': 'NO_MIC',
  'not-allowed': 'PERMISSION_DENIED',
  'service-not-allowed': 'PERMISSION_DENIED',
  'no-speech': 'NO_SPEECH',
  network: 'NETWORK',
  aborted: 'ABORTED',
};

/* ---------- Speech → text ---------- */

/** The listening session in progress (null when not listening). */
let activeSession = null;

const joinText = (...parts) => parts.map((p) => p.trim()).filter(Boolean).join(' ');

/**
 * Some browsers (notably Chrome on Android) repeat the whole sentence in each
 * new final result instead of only the new words. Merge without duplicating.
 */
function mergeFinal(previous, next) {
  const a = previous.trim();
  const b = next.trim();
  if (!a) return b;
  if (b.toLowerCase().startsWith(a.toLowerCase())) return b;
  if (a.toLowerCase().endsWith(b.toLowerCase())) return a;
  return joinText(a, b);
}

/**
 * Listens until the student finishes speaking.
 *
 * Uses continuous recognition so short pauses don't cut the sentence. It ends when:
 *   - the student taps "Terminar" (stopListening), or
 *   - there has been SPEECH_SILENCE_MS of silence after they started talking, or
 *   - SPEECH_MAX_MS have passed.
 * If the browser closes the session on its own mid-sentence, it is restarted
 * transparently and the text heard so far is kept.
 *
 * @param {{ onInterim?: (text: string) => void }} [options] receives the live transcript
 * @returns {Promise<{ transcript: string, confidence: number, alternatives: {transcript:string, confidence:number}[] }>}
 */
export function listen({ onInterim } = {}) {
  if (!Recognition) return Promise.reject(new SpeechError('UNSUPPORTED'));
  stopListening();

  return new Promise((resolve, reject) => {
    const startedAt = Date.now();
    let committed = '';      // final text from previous (restarted) recognition sessions
    let sessionFinal = '';   // final text from the current session
    let interim = '';
    let lastAlternatives = [];
    let confidences = [];
    let error = null;
    let finished = false;
    let silenceTimer = null;
    let maxTimer = null;
    let rec = null;

    const heard = () => joinText(committed, sessionFinal, interim);

    const session = {
      /** Ends listening and settles the promise with what was heard. */
      finish() {
        if (finished) return;
        finished = true;
        clearTimeout(silenceTimer);
        clearTimeout(maxTimer);
        try { rec?.stop(); } catch { /* already stopped */ }
        settle();
      },
    };
    activeSession = session;

    function settle() {
      if (activeSession === session) activeSession = null;
      const transcript = heard();
      if (transcript) {
        const confidence = confidences.length ? confidences.reduce((a, b) => a + b, 0) / confidences.length : 0;
        // Alternatives: the full transcript first, then the browser's options for the last phrase.
        resolve({ transcript, confidence, alternatives: [{ transcript, confidence }, ...lastAlternatives] });
      } else {
        reject(error || new SpeechError('NO_SPEECH'));
      }
    }

    function armSilenceTimer() {
      clearTimeout(silenceTimer);
      silenceTimer = setTimeout(() => session.finish(), CONFIG.SPEECH_SILENCE_MS);
    }

    function startRecognition() {
      rec = new Recognition();
      rec.lang = CONFIG.SPEECH_LANG;
      rec.interimResults = true;
      rec.continuous = true;
      rec.maxAlternatives = 3;
      sessionFinal = '';
      interim = '';

      rec.onresult = (event) => {
        // Rebuild this session's text from the full result list every time:
        // robust against browsers that revise or repeat earlier results.
        let finals = '';
        let pending = '';
        for (let i = 0; i < event.results.length; i++) {
          const result = event.results[i];
          if (result.isFinal) {
            finals = mergeFinal(finals, result[0].transcript);
            if (i >= event.resultIndex) {
              if (result[0].confidence) confidences.push(result[0].confidence);
              lastAlternatives = Array.from(result, (alt) => ({ transcript: alt.transcript.trim(), confidence: alt.confidence }));
            }
          } else {
            pending += result[0].transcript;
          }
        }
        sessionFinal = finals;
        interim = pending;
        const text = heard();
        if (text) {
          onInterim?.(text);
          armSilenceTimer(); // the student is still talking: wait for a real pause
        }
      };

      rec.onerror = (event) => {
        // "no-speech" after the student already said something is just a pause.
        if (event.error === 'no-speech' && heard()) return;
        error = new SpeechError(RECOGNITION_ERRORS[event.error] || 'UNKNOWN', event.error);
      };

      rec.onend = () => {
        if (finished) return;
        // Keep what this session recognized (including words still marked as interim).
        committed = joinText(committed, sessionFinal, interim);
        sessionFinal = '';
        interim = '';
        // The browser closed the session by itself. Restart if the student may still be talking.
        const canRestart = !error && heard() && Date.now() - startedAt < CONFIG.SPEECH_MAX_MS;
        if (canRestart) {
          try {
            startRecognition();
            return;
          } catch { /* fall through and finish */ }
        }
        session.finish();
      };

      rec.start();
    }

    maxTimer = setTimeout(() => session.finish(), CONFIG.SPEECH_MAX_MS);
    try {
      startRecognition();
    } catch (err) {
      error = new SpeechError('UNKNOWN', err.message);
      session.finish();
    }
  });
}

/** Stops listening; the pending listen() promise settles with whatever was heard. */
export function stopListening() {
  activeSession?.finish();
}

export const isListening = () => Boolean(activeSession);

/* ---------- Text → speech ---------- */

let voices = [];

function refreshVoices() {
  voices = isSynthesisSupported() ? speechSynthesis.getVoices() : [];
}

if (isSynthesisSupported()) {
  refreshVoices();
  // Chrome loads voices asynchronously.
  speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
}

/**
 * Picks the most natural-sounding voice available for a language.
 * @param {'en'|'es'} lang
 */
function pickVoice(lang = 'en') {
  if (!voices.length) refreshVoices();
  const preferred = lang === 'es' ? CONFIG.SPEECH_LANG_ES : CONFIG.SPEECH_LANG;
  const matching = voices.filter((v) => new RegExp(`^${lang}[-_]`, 'i').test(v.lang));
  if (!matching.length) return null;
  const score = (v) =>
    (v.lang.replace('_', '-') === preferred ? 4 : 0) +
    (/natural|neural|online/i.test(v.name) ? 3 : 0) +
    (/google/i.test(v.name) ? 2 : 0) +
    (v.localService ? 0 : 1);
  return matching.sort((a, b) => score(b) - score(a))[0];
}

/** Splits text into words with their character offsets: [{ start, end }]. */
export function wordRanges(text) {
  return Array.from(text.matchAll(/\S+/g), (m) => ({ start: m.index, end: m.index + m[0].length }));
}

/**
 * Estimated word timings, used when the voice doesn't fire `boundary` events
 * (e.g. Chrome's online "Google" voices). Roughly 13 characters per second at
 * rate 1, plus a short pause after punctuation.
 */
function estimateTimeline(text, rate) {
  const msPerChar = 75 / rate;
  let t = 0;
  return wordRanges(text).map(({ start, end }) => {
    const at = t;
    const word = text.slice(start, end);
    t += (word.length + 1) * msPerChar + (/[.,!?;:]$/.test(word) ? 250 / rate : 0);
    return { at, start, length: end - start };
  });
}

// Chrome can garbage-collect an utterance mid-speech and never fire `end`; keep a reference.
let currentUtterance = null;
let fallbackTimers = [];

function clearFallback() {
  fallbackTimers.forEach(clearTimeout);
  fallbackTimers = [];
}

/**
 * Reads text aloud (English by default). Resolves when it finishes (or is cancelled).
 * @param {string} text
 * @param {{ speed?: 'slow'|'normal', lang?: 'en'|'es', onWord?: (charIndex: number, charLength: number) => void }} [options]
 *   lang 'es' is used for Kiko's corrections, always at normal speed.
 *   onWord is called for each word as it is spoken, and with (-1, 0) at the end.
 */
export function speak(text, { speed = 'normal', lang = 'en', onWord } = {}) {
  if (!isSynthesisSupported() || !text) return Promise.resolve();
  stopSpeaking();

  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(text);
    const voice = pickVoice(lang);
    const rate = lang === 'es' ? 1 : CONFIG.SPEECH_RATES[speed] ?? 1;
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang || (lang === 'es' ? CONFIG.SPEECH_LANG_ES : CONFIG.SPEECH_LANG);
    utterance.rate = rate;
    currentUtterance = utterance;

    let realBoundaries = false;

    utterance.onstart = () => {
      if (!onWord) return;
      // Start the estimated timeline; real boundary events cancel it as soon as they arrive.
      fallbackTimers = estimateTimeline(text, rate).map(({ at, start, length }) =>
        setTimeout(() => { if (!realBoundaries) onWord(start, length); }, at));
    };

    utterance.onboundary = (event) => {
      if (!onWord || (event.name && event.name !== 'word')) return;
      if (!realBoundaries) {
        realBoundaries = true;
        clearFallback();
      }
      const length = event.charLength || (text.slice(event.charIndex).match(/^\S+/)?.[0].length ?? 0);
      onWord(event.charIndex, length);
    };

    const finish = () => {
      clearFallback();
      if (currentUtterance === utterance) currentUtterance = null;
      onWord?.(-1, 0);
      resolve();
    };
    utterance.onend = finish;
    utterance.onerror = finish; // never block the conversation on a TTS problem
    speechSynthesis.speak(utterance);
  });
}

export function stopSpeaking() {
  clearFallback();
  if (isSynthesisSupported()) speechSynthesis.cancel();
}
