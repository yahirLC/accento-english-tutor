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

let activeRecognition = null;

/**
 * Listens for one utterance.
 * @param {{ onInterim?: (text: string) => void }} [options]
 * @returns {Promise<{ transcript: string, confidence: number, alternatives: {transcript:string, confidence:number}[] }>}
 */
export function listen({ onInterim } = {}) {
  if (!Recognition) return Promise.reject(new SpeechError('UNSUPPORTED'));
  stopListening();

  return new Promise((resolve, reject) => {
    const rec = new Recognition();
    rec.lang = CONFIG.SPEECH_LANG;
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 3;
    activeRecognition = rec;

    let finalResult = null;
    let error = null;
    let lastInterim = '';

    rec.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          finalResult = {
            transcript: result[0].transcript.trim(),
            confidence: result[0].confidence,
            alternatives: Array.from(result, (alt) => ({ transcript: alt.transcript.trim(), confidence: alt.confidence })),
          };
        } else {
          interim += result[0].transcript;
        }
      }
      if (interim) {
        lastInterim = interim.trim();
        onInterim?.(lastInterim);
      }
    };

    rec.onerror = (event) => {
      error = new SpeechError(RECOGNITION_ERRORS[event.error] || 'UNKNOWN', event.error);
    };

    rec.onend = () => {
      if (activeRecognition === rec) activeRecognition = null;
      // If the user stopped manually mid-sentence, keep what we heard so far.
      if (!finalResult && lastInterim) {
        finalResult = { transcript: lastInterim, confidence: 0, alternatives: [{ transcript: lastInterim, confidence: 0 }] };
      }
      if (finalResult?.transcript) resolve(finalResult);
      else reject(error || new SpeechError('NO_SPEECH'));
    };

    try {
      rec.start();
    } catch (err) {
      activeRecognition = null;
      reject(new SpeechError('UNKNOWN', err.message));
    }
  });
}

/** Stops listening; the pending listen() promise settles with whatever was heard. */
export function stopListening() {
  activeRecognition?.stop();
}

export const isListening = () => Boolean(activeRecognition);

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

/** Picks the most natural-sounding English voice available. */
function pickVoice() {
  if (!voices.length) refreshVoices();
  const english = voices.filter((v) => /^en[-_]/i.test(v.lang));
  if (!english.length) return null;
  const score = (v) =>
    (v.lang.replace('_', '-') === CONFIG.SPEECH_LANG ? 4 : 0) +
    (/natural|neural|online/i.test(v.name) ? 3 : 0) +
    (/google/i.test(v.name) ? 2 : 0) +
    (v.localService ? 0 : 1);
  return english.sort((a, b) => score(b) - score(a))[0];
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
 * Reads text aloud in English. Resolves when it finishes (or is cancelled).
 * @param {string} text
 * @param {{ speed?: 'slow'|'normal', onWord?: (charIndex: number, charLength: number) => void }} [options]
 *   onWord is called for each word as it is spoken, and with (-1, 0) at the end.
 */
export function speak(text, { speed = 'normal', onWord } = {}) {
  if (!isSynthesisSupported() || !text) return Promise.resolve();
  stopSpeaking();

  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(text);
    const voice = pickVoice();
    const rate = CONFIG.SPEECH_RATES[speed] ?? 1;
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang || CONFIG.SPEECH_LANG;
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
