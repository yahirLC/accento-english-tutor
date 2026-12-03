/**
 * Accento — main app: conversation flow with Kiko, the topic panel, the menu and UI events.
 *
 * Screen phases (data-phase on #scene):
 *   asleep   the app just opened: Kiko sleeps in a close-up, only the mic and keyboard show
 *   awake    the conversation is on: logo, Kiko's last line, your last line, input
 *
 * Conversation modes:
 *   free      open chat; Kiko may invite you to practise a category (answer yes/no)
 *   category  a category is active; the panel shows its subtopics
 *   subtopic  focused practice on one subtopic
 *
 * Mic states (data-mic on #controls): idle · listening · thinking · speaking
 */
import { CONFIG } from './config.js';
import { CATEGORIES, getCategory, getSubtopic } from './curriculum.js';
import { GREETING, WAKE_UP_LINES, EXIT_LINE, buildSystemPrompt } from './prompts.js';
import {
  listen, stopListening, isRecognitionSupported, SpeechError,
  speak, stopSpeaking, wordRanges,
} from './speech.js';
import { tutorReply, summarize, AIError } from './gemini.js';
import { createMascot } from './mascot.js';
import {
  loadSettings, saveSettings, getApiKey, setApiKey, saveSession, getLastWakeUp, setLastWakeUp,
} from './storage.js';

/* ---------- DOM ---------- */

const $ = (sel) => document.querySelector(sel);

const dom = {
  workspace: $('#workspace'),
  scene: $('#scene'),
  summary: $('#summary'),
  speechBanner: $('#speech-banner'),
  bubble: $('#bubble'),
  bubbleText: $('#bubble-text'),
  bubbleEs: $('#bubble-es'),
  bubbleHelp: $('#bubble-help'),
  suggestion: $('#suggestion'),
  youSaid: $('#you-said'),
  correction: $('#correction'),
  correctionEs: $('#correction-es'),
  correctionEn: $('#correction-en'),
  controls: $('#controls'),
  inputChoice: $('#input-choice'),
  keyboardBtn: $('#keyboard-btn'),
  micBtn: $('#mic-btn'),
  textForm: $('#text-form'),
  textInput: $('#text-input'),
  textMicBtn: $('#text-mic-btn'),
  sendBtn: $('#send-btn'),
  panel: $('#topic-panel'),
  panelInner: $('#topic-panel-inner'),
  menu: $('#menu'),
  menuToggle: $('#menu-toggle'),
  menuList: $('#menu-list'),
  summaryTopics: $('#summary-topics'),
  summaryContent: $('#summary-content'),
  restartBtn: $('#restart-btn'),
  settingsDialog: $('#settings-dialog'),
  settingsForm: $('#settings-form'),
  settingsNotice: $('#settings-notice'),
  settingsCancel: $('#settings-cancel'),
  toast: $('#toast'),
};

/** Tiny DOM builder. Text always goes through textContent, so AI output can't inject HTML. */
function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'text') node.textContent = value;
    else if (key === 'class') node.className = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value);
  }
  for (const child of [].concat(children)) if (child) node.append(child);
  return node;
}

const BACK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.4 5.4 14 4l-8 8 8 8 1.4-1.4L8.8 12z"/></svg>';
const CLOSE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z"/></svg>';

const iconButton = (svg, props) => {
  const button = el('button', { class: 'icon-btn', type: 'button', ...props });
  button.innerHTML = svg; // static icon markup
  return button;
};

const mascot = createMascot($('#mascot'));

/* ---------- State ---------- */

const state = {
  started: false,
  /** @type {'free'|'category'|'subtopic'} */
  mode: 'free',
  categoryId: null,
  subtopicId: null,
  /** @type {import('./gemini.js').Message[]} */
  messages: [],
  /** Category Kiko just invited the student to practise, waiting for a yes/no. */
  pendingSuggestion: null,
  /** Categories the student said no to (never suggested again this session). */
  declined: new Set(),
  /** Topics visited this session, for the summary and saved history. */
  visited: [],
  /** idle | listening | thinking | speaking */
  mic: 'idle',
  /** Incremented on every new conversation so late API replies from an old one are ignored. */
  conversationId: 0,
  /** Reply currently shown in the speech bubble. */
  bubbleReply: null,
  /** The student's last line shown on screen (restored if listening fails). */
  lastSaid: '',
  /** Resends the last message after a failed send (tap on your line). */
  retry: null,
  /** Resolves when the reply being streamed has fully arrived. */
  pendingReply: null,
  /** 'categories' (browse all) or 'subtopics' (active category). */
  panelView: 'subtopics',
  hintTimer: null,
  settings: loadSettings(),
};

const visibleStudentTurns = () => state.messages.filter((m) => m.role === 'student' && !m.hidden).length;
const currentCategory = () => getCategory(state.categoryId);
const currentSubtopic = () => getSubtopic(state.categoryId, state.subtopicId);

/* ---------- Friendly error messages ---------- */

const ERROR_MESSAGES = {
  // AI
  NO_KEY: 'Para platicar con Kiko, agrega tu API key de Gemini.',
  NO_WORKER: 'Falta la URL del Worker. Agrégala en Ajustes.',
  INVALID_KEY: 'La API key no es válida o no tiene permiso. Revísala en Ajustes.',
  RATE_LIMIT: 'Llegaste al límite de uso gratuito por ahora. Espera un minuto e inténtalo otra vez.',
  MODEL_NOT_FOUND: 'El modelo de IA configurado no está disponible. Revisa GEMINI_CHAT_MODEL y GEMINI_SUMMARY_MODEL en js/config.js.',
  NETWORK: 'No hay conexión. Revisa tu internet e inténtalo otra vez.',
  OVERLOADED: 'Gemini está muy ocupado en este momento. Espera unos segundos y toca tu frase para reintentar.',
  SERVER: 'El servicio de IA tuvo un problema. Inténtalo otra vez en un momento.',
  BAD_REQUEST: 'Gemini rechazó la petición.',
  BLOCKED: 'La IA no pudo responder a ese mensaje. Intenta decirlo de otra forma.',
  BAD_RESPONSE: 'La IA respondió algo inesperado. Inténtalo otra vez.',
  // Speech
  NO_MIC: 'No encontramos un micrófono. Conecta uno o escribe tu respuesta.',
  PERMISSION_DENIED: 'Necesitamos permiso para usar el micrófono. Actívalo desde el candado de la barra de direcciones, o escribe tu respuesta.',
  NO_SPEECH: 'No te escuché. Toca el micrófono e inténtalo otra vez.',
  SPEECH_NETWORK: 'El reconocimiento de voz necesita internet. Revisa tu conexión o escribe tu respuesta.',
  UNKNOWN: 'Hubo un problema con el micrófono. Puedes escribir tu respuesta.',
};

function handleError(err) {
  console.error(err);
  if (err instanceof SpeechError) {
    if (err.code === 'ABORTED') return;
    const key = err.code === 'NETWORK' ? 'SPEECH_NETWORK' : err.code;
    showToast(ERROR_MESSAGES[key] || ERROR_MESSAGES.UNKNOWN);
    if (['NO_MIC', 'PERMISSION_DENIED', 'UNKNOWN', 'NETWORK'].includes(err.code)) setInputMode('text');
    return;
  }
  if (err instanceof AIError) {
    const message = ERROR_MESSAGES[err.code] || ERROR_MESSAGES.SERVER;
    // For unexpected API errors, show the technical detail too: it makes bugs easy to report.
    const detail = ['BAD_REQUEST', 'SERVER', 'BAD_RESPONSE'].includes(err.code) && err.message !== err.code
      ? ` (${err.message.slice(0, 160)})`
      : '';
    showToast(message + detail, detail ? 9000 : 5000);
    if (['NO_KEY', 'NO_WORKER', 'INVALID_KEY'].includes(err.code)) openSettings(ERROR_MESSAGES[err.code]);
    return;
  }
  showToast('Algo salió mal. Inténtalo otra vez.');
}

let toastTimer;
function showToast(message, ms = 5000) {
  dom.toast.textContent = message;
  dom.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { dom.toast.hidden = true; }, ms);
}

/* ---------- Mic state & controls ---------- */

function setMic(mic) {
  state.mic = mic;
  dom.controls.dataset.mic = mic;
  mascot.setMood(state.started ? mic : 'sleeping');
  renderControls();
}

/** Before Kiko wakes up: mic + keyboard. Then: mic + keyboard (voice) or the text field (text). */
function renderControls() {
  const { mic, started } = state;
  const text = started && state.settings.inputMode === 'text';
  const canListen = isRecognitionSupported();

  dom.inputChoice.hidden = text;
  dom.textForm.hidden = !text;

  dom.micBtn.disabled = !canListen || mic === 'thinking';
  dom.micBtn.setAttribute('aria-label', !canListen
    ? 'Hablar no está disponible en este navegador'
    : mic === 'listening' ? 'Terminar de hablar' : 'Hablar');
  dom.keyboardBtn.disabled = mic === 'listening' || mic === 'thinking';
  dom.sendBtn.disabled = mic === 'thinking';
  dom.textMicBtn.disabled = !canListen || mic === 'thinking';
}

function setInputMode(mode) {
  state.settings = saveSettings({ inputMode: mode });
  renderControls();
  if (mode === 'text') dom.textInput.focus();
}

function stopAll() {
  cancelHint();
  stopListening();
  stopSpeaking();
  setMic('idle');
}

/* ---------- Kiko's line: bubble, karaoke and hints ---------- */

function renderBubble(reply) {
  state.bubbleReply = reply;
  const text = reply.say;
  let cursor = 0;
  const nodes = [];
  for (const { start, end } of wordRanges(text)) {
    if (start > cursor) nodes.push(document.createTextNode(text.slice(cursor, start)));
    nodes.push(el('span', { class: 'word', 'data-start': start, text: text.slice(start, end) }));
    cursor = end;
  }
  dom.bubbleText.replaceChildren(...nodes);

  dom.bubbleHelp.textContent = reply.help_es;
  dom.bubbleHelp.hidden = !reply.help_es;
  hideHint();
  dom.bubble.hidden = false;

  // Restart the pop-in animation.
  dom.bubble.style.animation = 'none';
  void dom.bubble.offsetWidth;
  dom.bubble.style.animation = '';
}

function highlightWord(charIndex) {
  for (const span of dom.bubbleText.querySelectorAll('.word')) {
    const start = Number(span.dataset.start);
    span.classList.toggle('is-current', charIndex >= 0 && start <= charIndex && charIndex < start + span.textContent.length);
  }
}

/** If the student doesn't answer, show the translation and a suggested reply (no labels). */
function scheduleHint() {
  cancelHint();
  const reply = state.bubbleReply;
  if (!state.started || !reply || (!reply.say_es && !reply.suggested_reply)) return;
  state.hintTimer = setTimeout(() => {
    dom.bubbleEs.textContent = reply.say_es;
    dom.bubbleEs.hidden = !reply.say_es;
    dom.suggestion.textContent = reply.suggested_reply;
    dom.suggestion.hidden = !reply.suggested_reply;
  }, CONFIG.HINT_DELAY_MS);
}

function cancelHint() {
  clearTimeout(state.hintTimer);
  state.hintTimer = null;
}

function hideHint() {
  dom.bubbleEs.hidden = true;
  dom.suggestion.hidden = true;
}

/** Increments on every speakReply, so an interrupted sequence doesn't carry on. */
let speechToken = 0;

/**
 * Reads a tutor reply aloud, highlighting each word in the bubble.
 * withCorrection: first the correction (Spanish explanation, then the corrected
 * English sentence, slowly), then Kiko's line. Replays skip the correction.
 */
async function speakReply(reply, { withCorrection = false } = {}) {
  cancelHint();
  stopListening();
  setMic('speaking');
  const token = ++speechToken;
  const stillMine = () => token === speechToken && state.mic === 'speaking';

  if (withCorrection && CONFIG.SPEAK_CORRECTIONS && reply.correction_es) {
    dom.correction.classList.add('is-speaking');
    await speak(reply.correction_es, { lang: 'es' });
    if (stillMine() && reply.correction_en) await speak(reply.correction_en, { speed: 'slow' });
    dom.correction.classList.remove('is-speaking');
    if (!stillMine()) return;
  }

  const karaoke = reply === state.bubbleReply;
  await speak(reply.say, {
    speed: state.settings.speed,
    onWord: karaoke ? (charIndex) => highlightWord(charIndex) : undefined,
  });
  if (stillMine()) {
    setMic('idle');
    scheduleHint();
  }
}

/* ---------- Kiko's correction of your line ---------- */

function showCorrection(reply) {
  const { correction_es: es = '', correction_en: en = '' } = reply;
  dom.correctionEs.textContent = es;
  dom.correctionEs.hidden = !es;
  dom.correctionEn.textContent = en;
  dom.correctionEn.hidden = !en;
  dom.correction.hidden = !es && !en;
}

function hideCorrection() {
  dom.correction.hidden = true;
  dom.correction.classList.remove('is-speaking');
}

/* ---------- Your line ---------- */

/**
 * Shows the student's last line. Only one line is ever on screen.
 * @param {string} text
 * @param {{ interim?: boolean, failed?: boolean }} [options]
 */
function showYouSaid(text, { interim = false, failed = false } = {}) {
  dom.youSaid.className = `you-said${interim ? ' you-said--interim' : ''}${failed ? ' you-said--failed' : ''}`;
  dom.youSaid.replaceChildren(text);
  if (failed) dom.youSaid.append(el('span', { class: 'you-said__retry', lang: 'es', text: 'No se envió · toca para reintentar' }));
  dom.youSaid.setAttribute('role', failed ? 'button' : 'note');
  dom.youSaid.tabIndex = failed ? 0 : -1;
  dom.youSaid.hidden = !text;
  if (!interim && !failed) state.lastSaid = text;
}

function restoreYouSaid() {
  showYouSaid(state.lastSaid);
}

/* ---------- Waking Kiko up ---------- */

/** First tap on the mic or the keyboard: the camera pulls back, the logo fades in, Kiko greets. */
function wakeUp(mode) {
  if (state.started) return;
  state.settings = saveSettings({ inputMode: mode });
  dom.scene.dataset.phase = 'awake';
  document.body.classList.remove('is-asleep');
  startConversation({ delay: 700, greeting: randomWakeUpLine() });
  mascot.celebrate(900);
  if (mode === 'text') dom.textInput.focus();
}

/** A funny just-woke-up line, never the same as last time. */
function randomWakeUpLine() {
  const last = getLastWakeUp();
  let index;
  do {
    index = Math.floor(Math.random() * WAKE_UP_LINES.length);
  } while (WAKE_UP_LINES.length > 1 && index === last);
  setLastWakeUp(index);
  return WAKE_UP_LINES[index];
}

/* ---------- Conversation ---------- */

function resetConversation() {
  stopAll();
  state.conversationId++;
  Object.assign(state, {
    started: false, mode: 'free', categoryId: null, subtopicId: null, messages: [],
    pendingSuggestion: null, declined: new Set(), visited: [], bubbleReply: null, lastSaid: '', retry: null,
  });
  dom.bubble.hidden = true;
  hideHint();
  hideCorrection();
  showYouSaid('');
  closePanel();
  closeMenu();
}

/** Shows a tutor turn: bubble, correction (if any) + voice. */
function showTutorTurn(reply) {
  state.messages.push({ role: 'tutor', reply });
  renderBubble(reply);
  showCorrection(reply);
  speakReply(reply, { withCorrection: true });
}

/**
 * @param {{ delay?: number, greeting?: object }} [options]
 *   greeting: Kiko's first line (a random wake-up line when he's just been woken up)
 */
function startConversation({ delay = 0, greeting = GREETING } = {}) {
  resetConversation();
  state.started = true;
  dom.summary.hidden = true;
  dom.workspace.hidden = false;
  dom.menu.hidden = false;
  setMic('idle');

  const conversationId = state.conversationId;
  setTimeout(() => {
    if (conversationId !== state.conversationId) return;

    const { backend, workerUrl } = state.settings;
    if (backend === 'local' && !getApiKey()) openSettings(ERROR_MESSAGES.NO_KEY);
    else if (backend === 'worker' && !workerUrl) openSettings(ERROR_MESSAGES.NO_WORKER);

    // Teacher-mode hook: ?topic=<categoryId> or ?topic=<categoryId>/<subtopicId> opens a topic directly.
    const [catId, subId] = (new URLSearchParams(location.search).get('topic') || '').split('/');
    if (getCategory(catId)) {
      if (getSubtopic(catId, subId)) {
        enterCategory(catId);
        enterSubtopic(subId, { fromMenu: true });
      } else {
        enterCategory(catId, { fromMenu: true });
      }
      return;
    }
    // The greeting is written in advance: no API call needed to start.
    showTutorTurn(greeting);
  }, delay);
}

/**
 * Sends a student message and handles Kiko's reply.
 * @param {string} text
 * @param {{ hidden?: boolean, via?: 'voice'|'text'|'button' }} [options]
 *   hidden: app event sent to the AI but not shown (e.g. a subtopic picked in the panel)
 *   via:    how the student produced it; the summary treats typed and spoken errors differently
 *           and ignores button phrases (they aren't the student's own English)
 */
async function sendStudentMessage(text, { hidden = false, via = 'button' } = {}) {
  text = text.trim();
  if (!text || !state.started || state.mic === 'thinking') return;
  // Kiko may already be speaking while the end of his reply streams in: wait for it.
  if (state.pendingReply) await state.pendingReply;
  if (!state.started || state.mic === 'thinking') return;

  let finished;
  state.pendingReply = new Promise((resolve) => { finished = resolve; });
  try {
    await requestReply(text, { hidden, via });
  } finally {
    state.pendingReply = null;
    finished();
  }
}

async function requestReply(text, { hidden, via }) {
  const conversationId = state.conversationId;
  // A clear "yes" to Kiko's invitation enters the category even if the AI forgets to.
  const accepted = hidden ? null : acceptedFrom(text);
  // Only the student's own English gets corrected (not menu events or preset button phrases).
  const correctable = !hidden && via !== 'button';
  cancelHint();
  hideHint();
  hideCorrection();
  stopSpeaking();
  state.retry = null;
  const message = { role: 'student', text, via, ...(hidden && { hidden: true }) };
  state.messages.push(message);
  if (!hidden) showYouSaid(text);

  setMic('thinking');
  /** Kiko's line, shown and spoken as soon as it streams in (the rest of the reply comes later). */
  let early = null;
  const onSay = ({ say, correction_es, correction_en }) => {
    if (conversationId !== state.conversationId) return;
    early = {
      say, say_es: '', suggested_reply: '', help_es: '', suggest_category: '', enter_category: '', enter_subtopic: '', exit_topic: false,
      correction_es: correctable ? correction_es : '', correction_en: correctable ? correction_en : '',
    };
    setMic('idle');
    renderBubble(early);
    showCorrection(early);
    speakReply(early, { withCorrection: true });
  };

  try {
    const reply = await tutorReply(buildSystemPrompt(promptContext(via)), state.messages, { onSay });
    if (conversationId !== state.conversationId) return; // conversation was reset or finished
    if (!correctable) Object.assign(reply, { correction_es: '', correction_en: '' });
    applyTopicChanges(reply, accepted);
    if (early && early.say === reply.say) {
      // Already on screen and being spoken: fill in the translation, suggestion and help.
      const hadCorrection = Boolean(early.correction_es || early.correction_en);
      Object.assign(early, reply);
      state.messages.push({ role: 'tutor', reply: early });
      dom.bubbleHelp.textContent = early.help_es;
      dom.bubbleHelp.hidden = !early.help_es;
      if (!hadCorrection) showCorrection(early); // arrived after "say": shown, not spoken
      if (state.mic === 'idle' && !state.hintTimer && state.bubbleReply === early) scheduleHint();
    } else {
      setMic('idle');
      showTutorTurn(reply);
    }
  } catch (err) {
    if (conversationId !== state.conversationId) return;
    if (early) {
      // The stream broke after Kiko's line arrived: keep the conversation going with it.
      console.warn('[accento] reply stream ended early; keeping the line already spoken', err);
      state.messages.push({ role: 'tutor', reply: early });
      return;
    }
    setMic('idle');
    // Take the message out of the history and let the student resend it.
    const index = state.messages.lastIndexOf(message);
    if (index >= 0) state.messages.splice(index, 1);
    if (!hidden) {
      showYouSaid(text, { failed: true });
      state.retry = () => sendStudentMessage(text, { via });
    }
    handleError(err);
  }
}

/** "Yes" (spoken or typed) while Kiko is inviting the student to practise a category. */
function acceptedFrom(text) {
  if (!state.pendingSuggestion) return null;
  return /^\W*(yes|yeah|yep|sure|ok(ay)?|of course|let'?s (go|do it|practi[cs]e)|s[ií])\b/i.test(text)
    ? state.pendingSuggestion
    : null;
}

function promptContext(lastVia) {
  return {
    lastVia,
    mode: state.mode,
    category: currentCategory(),
    subtopic: currentSubtopic(),
    studentTurns: visibleStudentTurns(),
    declined: [...state.declined],
    pendingSuggestion: state.pendingSuggestion,
  };
}

/**
 * Applies the topic fields of a reply. Every id is validated against the
 * curriculum, so the AI can never open a category that doesn't exist.
 */
function applyTopicChanges(reply, accepted) {
  const pending = state.pendingSuggestion;
  state.pendingSuggestion = null;

  if (reply.exit_topic && state.mode !== 'free') exitTopic({ silent: true });

  let enterId = getCategory(reply.enter_category) ? reply.enter_category : null;
  if (!enterId && accepted) enterId = accepted;
  if (enterId && enterId !== state.categoryId) enterCategory(enterId);
  else if (pending && !enterId) state.declined.add(pending);

  if (state.categoryId && getSubtopic(state.categoryId, reply.enter_subtopic) && reply.enter_subtopic !== state.subtopicId) {
    enterSubtopic(reply.enter_subtopic);
  }

  const suggestion = reply.suggest_category;
  if (state.mode === 'free' && getCategory(suggestion) && !state.declined.has(suggestion)
      && visibleStudentTurns() >= CONFIG.MIN_TURNS_BEFORE_SUGGEST
      && isInvitation(reply.say)) {
    state.pendingSuggestion = suggestion;
  }
}

/**
 * A yes only counts if Kiko actually asked. The model sometimes sets
 * suggest_category while asking something else; in that case it's ignored.
 */
function isInvitation(say) {
  return /\?/.test(say) && /\b(practi[cs]e|study|learn|work on)\b/i.test(say);
}

/* ---------- Topics ---------- */

function markVisited() {
  const last = state.visited.at(-1);
  if (last?.categoryId === state.categoryId && last?.subtopicId === state.subtopicId) return;
  // Replace a category-only entry once a subtopic of it is chosen.
  if (last?.categoryId === state.categoryId && !last.subtopicId) state.visited.pop();
  state.visited.push({ categoryId: state.categoryId, subtopicId: state.subtopicId });
}

/** While Kiko is answering, menu choices wait (they need their own API call). */
function busyForMenu() {
  if (state.mic !== 'thinking') return false;
  showToast(`Espera a que ${CONFIG.MASCOT_NAME} termine de responder.`, 2500);
  return true;
}

/**
 * @param {string} id
 * @param {{ fromMenu?: boolean }} options
 *   fromMenu: chosen in the panel → ask the AI to open the topic with a new line.
 *   Otherwise the AI already entered it in its reply, so only the UI changes.
 */
function enterCategory(id, { fromMenu = false } = {}) {
  const category = getCategory(id);
  if (!category || (fromMenu && busyForMenu())) return;
  Object.assign(state, { mode: 'category', categoryId: id, subtopicId: null, pendingSuggestion: null });
  markVisited();
  state.panelView = 'subtopics';
  renderPanel();
  openPanel();
  mascot.celebrate();
  if (fromMenu) {
    sendStudentMessage(`[The student chose the category "${category.title}" from the menu. Welcome the topic and ask what they want to study specifically.]`, { hidden: true });
  }
}

function enterSubtopic(id, { fromMenu = false } = {}) {
  const subtopic = getSubtopic(state.categoryId, id);
  if (!subtopic || (fromMenu && busyForMenu())) return;
  Object.assign(state, { mode: 'subtopic', subtopicId: id });
  markVisited();
  renderPanel();
  if (isMobile()) closePanel();
  mascot.celebrate();
  if (fromMenu) {
    sendStudentMessage(`[The student selected the subtopic "${subtopic.title}". Start this practice now with your first line.]`, { hidden: true });
  }
}

function chatFreelyInCategory() {
  const category = currentCategory();
  if (!category || busyForMenu()) return;
  Object.assign(state, { mode: 'category', subtopicId: null });
  renderPanel();
  if (isMobile()) closePanel();
  sendStudentMessage(`[The student wants to chat freely about "${category.title}" without a specific subtopic. Ask an easy question about it.]`, { hidden: true });
}

function exitTopic({ silent = false } = {}) {
  Object.assign(state, { mode: 'free', categoryId: null, subtopicId: null });
  closePanel();
  if (!silent && state.started && state.mic !== 'thinking') {
    stopSpeaking();
    showTutorTurn(EXIT_LINE);
  }
}

/* ---------- Topic panel ---------- */

const isMobile = () => !matchMedia('(min-width: 900px)').matches;

function openPanel() {
  document.body.classList.add('panel-open');
  dom.panel.setAttribute('aria-hidden', 'false');
}

function closePanel() {
  document.body.classList.remove('panel-open');
  dom.panel.setAttribute('aria-hidden', 'true');
}

/** From the menu: the active category's subtopics, or all categories. */
function browseTopics() {
  state.panelView = currentCategory() ? 'subtopics' : 'categories';
  renderPanel();
  openPanel();
}

function renderPanel() {
  const closeBtn = iconButton(CLOSE_ICON, {
    class: 'icon-btn panel__close', 'aria-label': 'Cerrar el panel', onclick: closePanel,
  });
  const category = currentCategory();

  if (state.panelView === 'categories' || !category) {
    dom.panelInner.replaceChildren(
      el('div', { class: 'panel__head' }, [el('h2', { text: '📚 Temas' }), closeBtn]),
      el('p', { class: 'panel__question', text: `Elige un tema o simplemente platica con ${CONFIG.MASCOT_NAME}.` }),
      el('ul', { class: 'topic-list' }, CATEGORIES.map((c) => el('li', {},
        el('button', {
          class: 'topic-item', type: 'button', 'aria-current': c.id === state.categoryId ? 'true' : null,
          onclick: () => {
            if (c.id === state.categoryId) { state.panelView = 'subtopics'; renderPanel(); } else enterCategory(c.id, { fromMenu: true });
          },
        }, [
          el('span', { class: 'topic-item__emoji', 'aria-hidden': 'true', text: c.emoji }),
          el('span', { class: 'topic-item__text' }, [
            el('span', { class: 'topic-item__title', text: c.titleEs }),
            el('span', { class: 'topic-item__sub', lang: 'en', text: c.title }),
          ]),
          el('span', { class: 'badge', text: c.level }),
        ])))),
    );
    return;
  }

  const back = iconButton(BACK_ICON, {
    class: 'icon-btn panel__back', 'aria-label': 'Ver todos los temas',
    onclick: () => { state.panelView = 'categories'; renderPanel(); },
  });
  dom.panelInner.replaceChildren(
    el('div', { class: 'panel__head' }, [back, el('h2', { text: `${category.emoji} ${category.titleEs}` }), closeBtn]),
    el('p', { class: 'panel__question', text: '¿Quieres estudiar algo en específico?' }),
    el('ul', { class: 'topic-list' }, category.subtopics.map((s) => el('li', {},
      el('button', {
        class: 'topic-item', type: 'button', 'aria-current': s.id === state.subtopicId ? 'true' : null,
        onclick: () => (s.id === state.subtopicId ? isMobile() && closePanel() : enterSubtopic(s.id, { fromMenu: true })),
      }, [
        el('span', { class: 'topic-item__text' }, [
          el('span', { class: 'topic-item__title', text: s.titleEs }),
          el('span', { class: 'topic-item__sub', lang: 'en', text: s.title }),
        ]),
        el('span', { class: 'badge', text: s.level }),
      ])))),
    el('div', { class: 'panel__actions' }, [
      el('button', { class: 'btn btn--ghost', type: 'button', text: '💬 Platicar libre de este tema', onclick: chatFreelyInCategory }),
      el('button', { class: 'btn btn--ghost', type: 'button', text: '↩ Volver a la plática libre', onclick: () => { if (!busyForMenu()) exitTopic(); } }),
    ]),
  );
}

/* ---------- The menu (bottom left) ---------- */

function menuItems() {
  const busy = state.mic === 'thinking' || state.mic === 'listening';
  const slow = state.settings.speed === 'slow';
  return [
    state.started && {
      icon: '🆘', label: 'Ayuda', disabled: busy,
      run: () => sendStudentMessage('Help! No sé qué decir.'),
    },
    {
      icon: slow ? '🐇' : '🐢', label: slow ? 'Voz normal' : 'Voz lenta',
      run: () => {
        state.settings = saveSettings({ speed: slow ? 'normal' : 'slow' });
        showToast(slow ? 'Voz normal 🐇' : 'Voz lenta activada 🐢', 2000);
      },
    },
    state.started && { icon: '📚', label: 'Temas', run: browseTopics },
    state.started && state.mode !== 'free' && {
      icon: '💬', label: 'Volver a plática libre',
      run: () => { if (!busyForMenu()) exitTopic(); },
    },
    state.started && { icon: '✅', label: 'Terminar y ver resumen', run: finishConversation },
    { icon: '⚙️', label: 'Ajustes', run: () => openSettings() },
  ].filter(Boolean);
}

function openMenu() {
  dom.menuList.replaceChildren(...menuItems().map((item) => el('button', {
    class: 'menu__item', type: 'button', role: 'menuitem', disabled: item.disabled,
    onclick: () => { closeMenu(); item.run(); },
  }, [
    el('span', { class: 'menu__icon', 'aria-hidden': 'true', text: item.icon }),
    el('span', { text: item.label }),
  ])));
  dom.menuList.hidden = false;
  dom.menuToggle.setAttribute('aria-expanded', 'true');
  dom.menuToggle.setAttribute('aria-label', 'Cerrar menú');
  dom.menuList.querySelector('.menu__item:not(:disabled)')?.focus();
}

function closeMenu() {
  dom.menuList.hidden = true;
  dom.menuToggle.setAttribute('aria-expanded', 'false');
  dom.menuToggle.setAttribute('aria-label', 'Abrir menú');
}

/* ---------- Voice input ---------- */

async function onMicClick() {
  if (!state.started) {
    wakeUp('voice');
    return;
  }
  if (state.mic === 'listening') {
    stopListening();
    return;
  }
  if (state.mic === 'thinking') return;
  if (state.mic === 'speaking') stopSpeaking();
  cancelHint();
  hideHint();
  hideCorrection();

  setMic('listening');
  showYouSaid('…', { interim: true });

  try {
    const result = await listen({ onInterim: (t) => showYouSaid(t || '…', { interim: true }) });
    if (state.mic === 'listening') setMic('idle');
    await sendStudentMessage(result.transcript, { via: 'voice' });
  } catch (err) {
    if (state.mic === 'listening') setMic('idle');
    restoreYouSaid();
    handleError(err);
    scheduleHint();
  }
}

/* ---------- Summary ---------- */

function topicsLabel(lang) {
  const names = state.visited.map(({ categoryId, subtopicId }) => {
    const c = getCategory(categoryId);
    const s = getSubtopic(categoryId, subtopicId);
    return lang === 'es' ? `${c.titleEs}${s ? ` › ${s.titleEs}` : ''}` : `${c.title}${s ? ` > ${s.title}` : ''}`;
  });
  return names.length ? names.join(lang === 'es' ? ' · ' : '; ') : (lang === 'es' ? 'Plática libre' : 'Free conversation');
}

async function finishConversation() {
  if (!visibleStudentTurns()) {
    showToast('Di al menos una frase para recibir tu resumen. 😊');
    return;
  }
  stopAll();
  const conversationId = ++state.conversationId; // ignore any pending reply
  const messages = [...state.messages];
  const topics = [...state.visited];
  const labelEn = topicsLabel('en');

  closePanel();
  closeMenu();
  dom.workspace.hidden = true;
  dom.menu.hidden = true;
  dom.summary.hidden = false;
  dom.summaryTopics.textContent = `Temas: ${topicsLabel('es')}`;
  dom.summaryContent.replaceChildren(el('div', { class: 'loading' }, [
    el('div', { class: 'spinner', 'aria-hidden': 'true' }),
    el('p', { text: 'Revisando tu conversación…' }),
  ]));

  try {
    const summary = await summarize(labelEn, messages);
    if (conversationId !== state.conversationId) return;
    saveSession({ date: new Date().toISOString(), topics, messages, summary });
    renderSummary(summary);
  } catch (err) {
    if (conversationId !== state.conversationId) return;
    handleError(err);
    dom.summaryContent.replaceChildren(el('div', { class: 'summary-card' }, [
      el('p', { text: 'No pudimos generar tu resumen.' }),
      el('button', {
        class: 'btn', type: 'button', text: 'Intentar otra vez',
        onclick: () => { state.messages = messages; state.visited = topics; finishConversation(); },
      }),
    ]));
  }
}

function summaryCard(title, items, renderItem, emptyText) {
  return el('section', { class: 'summary-card' }, [
    el('h2', { text: title }),
    items.length
      ? el('ul', {}, items.map((item) => el('li', {}, renderItem(item))))
      : el('p', { class: 'summary-empty', text: emptyText }),
  ]);
}

function renderSummary(summary) {
  dom.summaryContent.replaceChildren(
    el('section', { class: 'summary-card summary-card--cheer' },
      el('p', { text: `🎉 ${summary.encouragement_es}` })),

    summaryCard('✍️ Errores de gramática', summary.grammar, (g) => el('div', { class: 'fix' }, [
      el('span', { class: 'fix__said', lang: 'en', text: g.said }),
      el('span', { class: 'fix__correct', lang: 'en', text: g.correct }),
      g.explanation_es ? el('span', { class: 'fix__note', text: g.explanation_es }) : null,
    ]), '¡No encontramos errores de gramática! 👏'),

    summaryCard('📚 Vocabulario nuevo', summary.vocabulary, (v) => el('div', {}, [
      el('span', { class: 'vocab__word', lang: 'en', text: v.word }),
      el('span', { class: 'vocab__meaning', text: ` — ${v.meaning_es}` }),
      v.example ? el('span', { class: 'vocab__example', lang: 'en', text: v.example }) : null,
    ]), 'Sin vocabulario nuevo esta vez.'),

    summaryCard('🗣️ Dilo de forma más natural', summary.natural_phrases, (p) => el('div', { class: 'fix' }, [
      p.original ? el('span', { class: 'fix__note', lang: 'en', text: `Dijiste: “${p.original}”` }) : null,
      el('span', { class: 'fix__correct', lang: 'en', text: p.natural }),
      p.note_es ? el('span', { class: 'fix__note', text: p.note_es }) : null,
    ]), 'Tus frases ya sonaron naturales. 👌'),
  );
  dom.summary.scrollTop = 0;
}

/* ---------- Settings ---------- */

function openSettings(notice = '') {
  const form = dom.settingsForm;
  const { backend, workerUrl, speed } = state.settings;
  form.elements.backend.value = backend;
  form.elements.speed.value = speed;
  form.elements.apiKey.value = getApiKey();
  form.elements.workerUrl.value = workerUrl;
  dom.settingsNotice.textContent = notice;
  dom.settingsNotice.hidden = !notice;
  updateBackendFields();
  if (!dom.settingsDialog.open) dom.settingsDialog.showModal();
}

function updateBackendFields() {
  const backend = dom.settingsForm.elements.backend.value;
  for (const field of dom.settingsForm.querySelectorAll('[data-backend]')) {
    field.hidden = field.dataset.backend !== backend;
  }
}

function saveSettingsForm(event) {
  event.preventDefault();
  const form = dom.settingsForm.elements;
  setApiKey(form.apiKey.value);
  state.settings = saveSettings({
    backend: form.backend.value,
    workerUrl: form.workerUrl.value.trim(),
    speed: form.speed.value,
  });
  dom.settingsDialog.close();
  showToast('Ajustes guardados ✓', 2500);
}

/* ---------- Events ---------- */

function bindEvents() {
  dom.micBtn.addEventListener('click', onMicClick);

  dom.keyboardBtn.addEventListener('click', () => {
    if (!state.started) wakeUp('text');
    else { cancelHint(); setInputMode('text'); }
  });

  dom.textMicBtn.addEventListener('click', () => { setInputMode('voice'); onMicClick(); });

  // Tap Kiko's line to hear it again.
  const replay = () => { if (state.bubbleReply && state.mic !== 'thinking') speakReply(state.bubbleReply); };
  dom.bubble.addEventListener('click', replay);
  dom.bubble.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); replay(); }
  });

  // Tap the suggestion to hear it slowly (and, when typing, to fill the field).
  dom.suggestion.addEventListener('click', () => {
    const text = state.bubbleReply?.suggested_reply;
    if (!text) return;
    if (state.settings.inputMode === 'text') dom.textInput.value = text;
    speak(text, { speed: 'slow' });
  });

  // Tap the corrected sentence to hear it slowly (and, when typing, to fill the field and try it).
  dom.correctionEn.addEventListener('click', () => {
    const text = dom.correctionEn.textContent;
    if (!text || state.mic === 'thinking') return;
    if (state.settings.inputMode === 'text') dom.textInput.value = text;
    speak(text, { speed: 'slow' });
  });

  // Tap a line that failed to send to resend it.
  const retry = () => { if (state.retry) state.retry(); };
  dom.youSaid.addEventListener('click', retry);
  dom.youSaid.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); retry(); } });

  dom.textInput.addEventListener('input', cancelHint);

  dom.textForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = dom.textInput.value;
    if (!text.trim() || state.mic === 'thinking') return;
    dom.textInput.value = '';
    sendStudentMessage(text, { via: 'text' });
  });

  dom.menuToggle.addEventListener('click', () => (dom.menuList.hidden ? openMenu() : closeMenu()));
  document.addEventListener('click', (e) => {
    if (!dom.menuList.hidden && !dom.menu.contains(e.target)) closeMenu();
  });

  dom.restartBtn.addEventListener('click', () => startConversation());

  dom.settingsForm.addEventListener('submit', saveSettingsForm);
  dom.settingsForm.addEventListener('change', (e) => { if (e.target.name === 'backend') updateBackendFields(); });
  dom.settingsCancel.addEventListener('click', () => dom.settingsDialog.close());

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!dom.menuList.hidden) { closeMenu(); dom.menuToggle.focus(); } else closePanel();
  });
}

/* ---------- Init ---------- */

function init() {
  bindEvents();
  document.body.classList.add('is-asleep');
  if (!isRecognitionSupported()) dom.speechBanner.hidden = false;
  setMic('idle'); // Kiko sleeps until the first tap (browsers only allow speech after a tap)
}

init();
