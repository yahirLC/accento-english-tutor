/**
 * Accento — persistence layer (localStorage).
 *
 * All reads/writes to localStorage go through this module. Future features
 * (frequent-mistakes history, teacher mode assignments) should add their
 * own functions here instead of touching localStorage directly.
 */
import { CONFIG } from './config.js';

const { STORAGE_KEYS } = CONFIG;

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    // Storage can be full or disabled (private mode). The app keeps working without it.
    console.warn('[storage] could not save', key, err);
  }
}

/* ---------- Settings ---------- */

/**
 * @typedef {{ backend: 'local'|'worker', workerUrl: string, speed: 'slow'|'normal', inputMode: 'voice'|'text' }} Settings
 */

/** @returns {Settings} */
export function loadSettings() {
  const saved = readJSON(STORAGE_KEYS.settings, {});
  return {
    backend: saved.backend === 'worker' ? 'worker' : CONFIG.DEFAULT_BACKEND,
    workerUrl: typeof saved.workerUrl === 'string' && saved.workerUrl
      ? saved.workerUrl
      : CONFIG.DEFAULT_WORKER_URL,
    speed: saved.speed === 'slow' ? 'slow' : 'normal',
    inputMode: saved.inputMode === 'text' ? 'text' : 'voice',
  };
}

/** @param {Partial<Settings>} patch */
export function saveSettings(patch) {
  const next = { ...loadSettings(), ...patch };
  writeJSON(STORAGE_KEYS.settings, next);
  return next;
}

/* ---------- API key (local mode only) ---------- */

export function getApiKey() {
  return localStorage.getItem(STORAGE_KEYS.apiKey) || '';
}

export function setApiKey(key) {
  const clean = (key || '').trim();
  if (clean) localStorage.setItem(STORAGE_KEYS.apiKey, clean);
  else localStorage.removeItem(STORAGE_KEYS.apiKey);
}

/* ---------- Last wake-up line (so it doesn't repeat) ---------- */

export function getLastWakeUp() {
  return readJSON(STORAGE_KEYS.lastWakeUp, -1);
}

export function setLastWakeUp(index) {
  writeJSON(STORAGE_KEYS.lastWakeUp, index);
}

/* ---------- Session summaries ---------- */

/**
 * Saves a finished session. Keeping the structured summary (not just text)
 * is what will make the "frequent mistakes" history easy to build later.
 * @param {{ date: string, topics: {categoryId:string, subtopicId:string|null}[], messages: object[], summary: object }} session
 */
export function saveSession(session) {
  const sessions = readJSON(STORAGE_KEYS.sessions, []);
  sessions.unshift(session);
  writeJSON(STORAGE_KEYS.sessions, sessions.slice(0, CONFIG.MAX_SAVED_SESSIONS));
}

export function loadSessions() {
  return readJSON(STORAGE_KEYS.sessions, []);
}
