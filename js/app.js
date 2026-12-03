/**
 * Accento — main app: conversation flow with the mascot, topic panel and UI events.
 *
 * Conversation modes:
 *   free      open chat; the mascot may suggest a category (Sí / No)
 *   category  a category is active; the panel shows its subtopics
 *   subtopic  focused practice on one subtopic
 *
 * Mic states (data-mic on #composer): idle · listening · thinking · speaking
 */
import { CONFIG } from './config.js';
import { CATEGORIES, getCategory, getSubtopic } from './curriculum.js';
import { GREETING, EXIT_LINE, buildSystemPrompt } from './prompts.js';
import {
  listen, stopListening, isRecognitionSupported, SpeechError,
  speak, stopSpeaking, wordRanges,
} from './speech.js';
import { tutorReply, summarize, AIError } from './gemini.js';
import { createMascot } from './mascot.js';
import { loadSettings, saveSettings, getApiKey, setApiKey, saveSession } from './storage.js';

/* ---------- DOM ---------- */

const $ = (sel) => document.querySelector(sel);

const dom = {
  workspace: $('#workspace'),
  summary: $('#summary'),
  speechBanner: $('#speech-banner'),
  finishBtn: $('#finish-btn'),
  topicChip: $('#topic-chip'),
  freeChatBtn: $('#free-chat-btn'),
  speedToggle: $('#speed-toggle'),
  bubble: $('#bubble'),
  bubbleText: $('#bubble-text'),
  bubbleHelp: $('#bubble-help'),
  bubbleHint: $('#bubble-hint'),
  hintEs: $('#hint-es'),
  hintSuggestion: $('#hint-suggestion'),
  hintSuggestionText: $('#hint-suggestion-text'),
  log: $('#log'),
  composer: $('#composer'),
  status: $('#status'),
  quickReplies: $('#quick-replies'),
  startRow: $('#start-row'),
  inputChoice: $('#input-choice'),
  keyboardBtn: $('#keyboard-btn'),
  micBtn: $('#mic-btn'),
  micLabel: $('#mic-label'),
  textForm: $('#text-form'),
  textInput: $('#text-input'),
  textMicBtn: $('#text-mic-btn'),
  sendBtn: $('#send-btn'),
  panel: $('#topic-panel'),
  panelInner: $('#topic-panel-inner'),
  summaryTopics: $('#summary-topics'),
  summaryContent: $('#summary-content'),
  settingsDialog: $('#settings-dialog'),
  settingsForm: $('#settings-form'),
  settingsNotice: $('#settings-notice'),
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

const SPEAKER_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10v4h4l5 5V5L7 10H3Zm13.5 2A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4ZM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6Z"/></svg>';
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
  /** Category the mascot just suggested and is waiting for a yes/no on. */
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
  NO_WORKER: 'Falta la URL del Worker. Agrégala en Configuración.',
  INVALID_KEY: 'La API key no es válida o no tiene permiso. Revísala en Configuración.',
  RATE_LIMIT: 'Llegaste al límite de uso gratuito por ahora. Espera un minuto e inténtalo otra vez.',
  MODEL_NOT_FOUND: 'El modelo de IA configurado no está disponible. Revisa GEMINI_MODEL en js/config.js.',
  NETWORK: 'No hay conexión. Revisa tu internet e inténtalo otra vez.',
  OVERLOADED: 'Gemini está muy ocupado en este momento. Espera unos segundos y toca Reintentar.',
  SERVER: 'El servicio de IA tuvo un problema. Inténtalo otra vez en un momento.',
  BAD_REQUEST: 'Gemini rechazó la petición.',
  BLOCKED: 'La IA no pudo responder a ese mensaje. Intenta decirlo de otra forma.',
  BAD_RESPONSE: 'La IA respondió algo inesperado. Inténtalo otra vez.',
  // Speech
  NO_MIC: 'No encontramos un micrófono. Conecta uno o escribe tu respuesta.',
  PERMISSION_DENIED: 'Necesitamos permiso para usar el micrófono. Actívalo desde el candado de la barra de direcciones, o escribe tu respuesta.',
  NO_SPEECH: 'No te escuché. Toca Hablar e inténtalo otra vez.',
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

/* ---------- Mic state & composer ---------- */

const STATUS_TEXT = {
  idle: () => '',
  listening: () => `${CONFIG.MASCOT_NAME} te escucha… toca Terminar cuando acabes`,
  thinking: () => `${CONFIG.MASCOT_NAME} está pensando…`,
  speaking: () => `${CONFIG.MASCOT_NAME} está hablando… toca Hablar para interrumpir`,
};

function setMic(mic) {
  state.mic = mic;
  dom.composer.dataset.mic = mic;
  mascot.setMood(mic);
  renderComposer();
}

function renderComposer() {
  const { mic, started } = state;
  const voice = state.settings.inputMode === 'voice';
  const canListen = isRecognitionSupported();

  dom.status.textContent = started ? STATUS_TEXT[mic]() : '';
  dom.startRow.hidden = started;
  dom.inputChoice.hidden = !started || !voice;
  dom.textForm.hidden = !started || voice;

  dom.micBtn.disabled = !canListen || mic === 'thinking';
  dom.micLabel.textContent = !canListen ? 'No disponible' : mic === 'listening' ? 'Terminar' : 'Hablar';
  dom.micBtn.setAttribute('aria-label', !canListen
    ? 'Hablar no está disponible en este navegador'
    : mic === 'listening' ? 'Terminar de hablar' : 'Hablar');
  dom.keyboardBtn.disabled = mic === 'listening' || mic === 'thinking';
  dom.sendBtn.disabled = mic === 'thinking';
  dom.textMicBtn.disabled = !canListen || mic === 'thinking';
  dom.finishBtn.hidden = !started;
  renderQuickReplies();
}

function renderQuickReplies() {
  const chips = [];
  if (state.started) {
    const busy = state.mic === 'thinking' || state.mic === 'listening';
    const suggested = getCategory(state.pendingSuggestion);
    if (suggested) {
      chips.push(
        el('button', {
          class: 'chip chip--yes', type: 'button', disabled: busy, onclick: acceptSuggestion,
          text: `Sí, practicar ${suggested.emoji} ${suggested.titleEs}`,
        }),
        el('button', { class: 'chip', type: 'button', text: 'No, sigamos platicando', disabled: busy, onclick: declineSuggestion }),
      );
    }
    chips.push(el('button', {
      class: 'chip', type: 'button', text: '🆘 Ayuda', disabled: busy,
      onclick: () => sendStudentMessage('Help! No sé qué decir.'),
    }));
  }
  dom.quickReplies.replaceChildren(...chips);
}

function setInputMode(mode) {
  state.settings = saveSettings({ inputMode: mode });
  renderComposer();
  if (mode === 'text') dom.textInput.focus();
}

function stopAll() {
  cancelHint();
  stopListening();
  stopSpeaking();
  setMic('idle');
}

/* ---------- Speech bubble, karaoke and hints ---------- */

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
  dom.bubble.querySelector('.bubble__replay').hidden = !state.started;

  dom.bubbleHelp.textContent = reply.help_es;
  dom.bubbleHelp.hidden = !reply.help_es;

  dom.hintEs.textContent = reply.say_es;
  dom.hintEs.hidden = !reply.say_es;
  dom.hintSuggestionText.textContent = reply.suggested_reply ? `“${reply.suggested_reply}”` : '';
  dom.hintSuggestion.hidden = !reply.suggested_reply;
  dom.bubbleHint.hidden = true;

  // Restart the pop-in animation.
  dom.bubble.classList.remove('bubble--empty');
  dom.bubble.style.animation = 'none';
  void dom.bubble.offsetWidth;
  dom.bubble.style.animation = '';
}

function highlightWord(charIndex) {
  let current = null;
  for (const span of dom.bubbleText.querySelectorAll('.word')) {
    const start = Number(span.dataset.start);
    const isCurrent = charIndex >= 0 && start <= charIndex && charIndex < start + span.textContent.length;
    span.classList.toggle('is-current', isCurrent);
    if (isCurrent) current = span;
  }
  return current;
}

function scheduleHint() {
  cancelHint();
  const reply = state.bubbleReply;
  if (!state.started || !reply || (!reply.say_es && !reply.suggested_reply)) return;
  state.hintTimer = setTimeout(() => { dom.bubbleHint.hidden = false; }, CONFIG.HINT_DELAY_MS);
}

function cancelHint() {
  clearTimeout(state.hintTimer);
  state.hintTimer = null;
}

/** Reads a tutor reply aloud; highlights words if it's the one in the bubble. */
async function speakReply(reply) {
  cancelHint();
  stopListening();
  setMic('speaking');
  const karaoke = reply === state.bubbleReply;
  await speak(reply.say, {
    speed: state.settings.speed,
    onWord: karaoke ? (charIndex) => highlightWord(charIndex) : undefined,
  });
  if (state.mic === 'speaking') {
    setMic('idle');
    scheduleHint();
  }
}

/* ---------- History log ---------- */

function scrollLog() {
  dom.log.scrollTop = dom.log.scrollHeight;
}

function addTutorToLog(reply) {
  const replay = el('button', {
    class: 'msg__replay', type: 'button', 'aria-label': 'Escuchar otra vez', title: 'Escuchar otra vez',
    onclick: () => speakReply(reply),
  });
  replay.innerHTML = SPEAKER_ICON;
  dom.log.append(el('li', { class: 'msg msg--tutor' },
    el('div', { class: 'msg__bubble', lang: 'en' }, [el('span', { text: reply.say }), replay])));
  scrollLog();
}

function addStudentToLog(text, extraClass = '') {
  const li = el('li', { class: `msg msg--student ${extraClass}`.trim() },
    el('div', { class: 'msg__bubble', lang: 'en', text }));
  dom.log.append(li);
  scrollLog();
  return li;
}

/* ---------- Conversation ---------- */

function resetConversation() {
  stopAll();
  state.conversationId++;
  Object.assign(state, {
    started: false, mode: 'free', categoryId: null, subtopicId: null, messages: [],
    pendingSuggestion: null, declined: new Set(), visited: [], bubbleReply: null,
  });
  dom.log.replaceChildren();
  closePanel();
  renderTopicChip();
}

/** Shows a tutor turn: bubble, log, voice. */
function showTutorTurn(reply) {
  state.messages.push({ role: 'tutor', reply });
  renderBubble(reply);
  addTutorToLog(reply);
  renderQuickReplies();
  speakReply(reply);
}

function startConversation() {
  resetConversation();
  state.started = true;
  dom.summary.hidden = true;
  dom.workspace.hidden = false;
  setMic('idle');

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
  // The greeting is fixed: no API call needed to start.
  showTutorTurn(GREETING);
}

/**
 * Sends a student message and handles the mascot's reply.
 * @param {string} text
 * @param {{ hidden?: boolean, accepted?: string|null, via?: 'voice'|'text'|'button' }} [options]
 *   hidden:   app event sent to the AI but not shown (e.g. a subtopic picked in the panel)
 *   accepted: category accepted with the "Sí" button (entered even if the AI forgets to)
 *   via:      how the student produced it; the summary treats typed and spoken errors differently
 *             and ignores button phrases (they aren't the student's own English)
 */
async function sendStudentMessage(text, { hidden = false, accepted = null, via = 'button' } = {}) {
  text = text.trim();
  if (!text || !state.started || state.mic === 'thinking') return;

  const conversationId = state.conversationId;
  cancelHint();
  stopSpeaking();
  const message = { role: 'student', text, via, ...(hidden && { hidden: true }) };
  state.messages.push(message);
  const bubble = hidden ? null : addStudentToLog(text);

  setMic('thinking');
  const typing = el('li', { class: 'msg msg--tutor msg--typing', 'aria-label': `${CONFIG.MASCOT_NAME} está pensando` },
    el('div', { class: 'msg__bubble' }, [el('i'), el('i'), el('i')]));
  dom.log.append(typing);
  scrollLog();

  try {
    const reply = await tutorReply(buildSystemPrompt(promptContext()), state.messages);
    if (conversationId !== state.conversationId) return; // conversation was reset or finished
    typing.remove();
    setMic('idle');
    applyTopicChanges(reply, accepted);
    showTutorTurn(reply);
  } catch (err) {
    if (conversationId !== state.conversationId) return;
    typing.remove();
    setMic('idle');
    // Take the message out of the history and let the student resend it.
    const index = state.messages.lastIndexOf(message);
    if (index >= 0) state.messages.splice(index, 1);
    if (bubble) {
      bubble.classList.add('msg--failed');
      bubble.append(el('button', {
        class: 'btn btn--ghost btn--small', type: 'button', text: 'No se envió · Reintentar',
        onclick: () => { bubble.remove(); sendStudentMessage(text, { accepted, via }); },
      }));
    }
    handleError(err);
  }
}

function promptContext() {
  return {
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
 * The Sí / No buttons only make sense if Kiko actually asked. The model sometimes
 * sets suggest_category while asking something else; in that case it's ignored.
 */
function isInvitation(say) {
  return /\?/.test(say) && /\b(practi[cs]e|study|learn|work on)\b/i.test(say);
}

function acceptSuggestion() {
  const id = state.pendingSuggestion;
  if (id) sendStudentMessage("Yes, let's practice!", { accepted: id });
}

function declineSuggestion() {
  if (state.pendingSuggestion) sendStudentMessage("No, thanks. Let's keep talking.");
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
  renderTopicChip();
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
  renderTopicChip();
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
  renderTopicChip();
  if (isMobile()) closePanel();
  sendStudentMessage(`[The student wants to chat freely about "${category.title}" without a specific subtopic. Ask an easy question about it.]`, { hidden: true });
}

function exitTopic({ silent = false } = {}) {
  Object.assign(state, { mode: 'free', categoryId: null, subtopicId: null });
  closePanel();
  renderTopicChip();
  if (!silent && state.started && state.mic !== 'thinking') {
    stopSpeaking();
    showTutorTurn(EXIT_LINE);
  }
}

function renderTopicChip() {
  const category = currentCategory();
  dom.topicChip.hidden = !category;
  dom.freeChatBtn.hidden = !category;
  if (!category) return;
  const subtopic = currentSubtopic();
  dom.topicChip.textContent = `${category.emoji} ${category.titleEs}${subtopic ? ` › ${subtopic.titleEs}` : ''}`;
  dom.topicChip.title = 'Ver los temas';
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

function browseTopics() {
  state.panelView = 'categories';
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
      el('p', { class: 'panel__question', text: 'Elige un tema o simplemente platica con Kiko.' }),
      el('ul', { class: 'topic-list' }, CATEGORIES.map((c) => el('li', {},
        el('button', {
          class: 'topic-item', type: 'button', 'aria-current': c.id === state.categoryId ? 'true' : null,
          onclick: () => {
            if (!state.started) startConversation();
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

/* ---------- Voice & text input ---------- */

async function onMicClick() {
  if (state.mic === 'listening') {
    stopListening();
    return;
  }
  if (state.mic === 'thinking' || !state.started) return;
  if (state.mic === 'speaking') stopSpeaking();
  cancelHint();

  setMic('listening');
  const interim = addStudentToLog('…', 'msg--interim');
  const interimText = interim.querySelector('.msg__bubble');

  try {
    const result = await listen({ onInterim: (t) => { interimText.textContent = t; scrollLog(); } });
    interim.remove();
    if (state.mic === 'listening') setMic('idle');
    await sendStudentMessage(result.transcript, { accepted: acceptedFromSpeech(result.transcript), via: 'voice' });
  } catch (err) {
    interim.remove();
    if (state.mic === 'listening') setMic('idle');
    handleError(err);
    scheduleHint();
  }
}

/** A clear spoken "yes" to a pending suggestion counts like the "Sí" button. */
function acceptedFromSpeech(text) {
  if (!state.pendingSuggestion) return null;
  return /^\W*(yes|yeah|yep|sure|ok(ay)?|of course|let'?s (go|do it|practice)|s[ií])\b/i.test(text)
    ? state.pendingSuggestion
    : null;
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
  dom.workspace.hidden = true;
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
  renderSpeedToggle();
  dom.settingsDialog.close();
  showToast('Configuración guardada ✓', 2500);
}

function renderSpeedToggle() {
  const slow = state.settings.speed === 'slow';
  dom.speedToggle.setAttribute('aria-pressed', String(slow));
  dom.speedToggle.title = slow ? 'Voz lenta activada' : 'Activar voz lenta';
}

/* ---------- Events ---------- */

const ACTIONS = {
  start: () => startConversation(),
  restart: () => startConversation(),
  finish: () => finishConversation(),
  replay: () => state.bubbleReply && speakReply(state.bubbleReply),
  'open-settings': () => openSettings(),
  'close-settings': () => dom.settingsDialog.close(),
  'browse-topics': () => browseTopics(),
  'exit-topic': () => { if (!busyForMenu()) exitTopic(); },
  'open-panel': () => { state.panelView = 'subtopics'; renderPanel(); openPanel(); },
  'use-keyboard': () => { cancelHint(); setInputMode('text'); },
  'use-voice': () => { setInputMode('voice'); onMicClick(); },
};

function bindEvents() {
  document.addEventListener('click', (event) => {
    const actionEl = event.target.closest('[data-action]');
    if (actionEl) ACTIONS[actionEl.dataset.action]?.(event);
  });

  dom.micBtn.addEventListener('click', onMicClick);

  dom.hintSuggestion.addEventListener('click', () => {
    const text = state.bubbleReply?.suggested_reply;
    if (!text) return;
    if (state.settings.inputMode === 'text') dom.textInput.value = text;
    speak(text, { speed: 'slow' });
  });

  dom.textInput.addEventListener('input', cancelHint);

  dom.textForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = dom.textInput.value;
    dom.textInput.value = '';
    sendStudentMessage(text, { via: 'text' });
  });

  dom.speedToggle.addEventListener('click', () => {
    state.settings = saveSettings({ speed: state.settings.speed === 'slow' ? 'normal' : 'slow' });
    renderSpeedToggle();
  });

  dom.settingsForm.addEventListener('submit', saveSettingsForm);
  dom.settingsForm.addEventListener('change', (e) => { if (e.target.name === 'backend') updateBackendFields(); });

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePanel(); });
}

/* ---------- Init ---------- */

function init() {
  renderSpeedToggle();
  bindEvents();
  if (!isRecognitionSupported()) {
    dom.speechBanner.hidden = false;
    state.settings = saveSettings({ inputMode: 'text' });
  }
  // Before starting, Kiko waves from the bubble. Speech needs a tap first (browser autoplay rules).
  renderBubble({ ...GREETING, say: `Hi! I'm ${CONFIG.MASCOT_NAME}. Let's talk in English!`, say_es: '', suggested_reply: '' });
  state.bubbleReply = null;
  setMic('idle');
}

init();
