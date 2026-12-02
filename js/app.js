/**
 * Accento — main app: state, views and UI events.
 *
 * Views:  home (scenario picker) → chat → summary
 * Mic states (data-state on #composer): idle · listening · thinking · speaking
 */
import { SCENARIOS, getScenario } from './scenarios.js';
import {
  listen, stopListening, isRecognitionSupported, SpeechError,
  speak, stopSpeaking,
} from './speech.js';
import { tutorReply, summarize, AIError } from './gemini.js';
import { loadSettings, saveSettings, getApiKey, setApiKey, saveSession } from './storage.js';

/* ---------- DOM ---------- */

const $ = (sel) => document.querySelector(sel);

const dom = {
  views: { home: $('#view-home'), chat: $('#view-chat'), summary: $('#view-summary') },
  scenarioList: $('#scenario-list'),
  speechBanner: $('#speech-banner'),
  chatTitle: $('#chat-title'),
  chatSubtitle: $('#chat-subtitle'),
  speedToggle: $('#speed-toggle'),
  messages: $('#messages'),
  composer: $('#composer'),
  status: $('#status'),
  micBtn: $('#mic-btn'),
  textForm: $('#text-form'),
  textInput: $('#text-input'),
  summaryContent: $('#summary-content'),
  settingsDialog: $('#settings-dialog'),
  settingsForm: $('#settings-form'),
  settingsNotice: $('#settings-notice'),
  toast: $('#toast'),
};

/**
 * Tiny DOM builder. Text is always set with textContent, so model output
 * can never inject HTML.
 */
function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'text') node.textContent = value;
    else if (key === 'class') node.className = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value);
  }
  for (const child of [].concat(children)) if (child) node.append(child);
  return node;
}

const SPEAKER_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10v4h4l5 5V5L7 10H3Zm13.5 2A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4ZM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6Z"/></svg>';

/* ---------- State ---------- */

const state = {
  /** @type {object|null} */
  scenario: null,
  /** @type {{role:'tutor'|'student', text:string, help?:string}[]} */
  messages: [],
  /** idle | listening | thinking | speaking */
  mic: 'idle',
  /** Incremented on every new conversation so late API replies from an old one are ignored. */
  conversationId: 0,
  settings: loadSettings(),
};

const hasStudentMessages = () => state.messages.some((m) => m.role === 'student');

/* ---------- Friendly error messages ---------- */

const ERROR_MESSAGES = {
  // AI
  NO_KEY: 'Falta tu API key de Gemini. Agrégala en Configuración.',
  NO_WORKER: 'Falta la URL del Worker. Agrégala en Configuración.',
  INVALID_KEY: 'La API key no es válida o no tiene permiso. Revísala en Configuración.',
  RATE_LIMIT: 'Llegaste al límite de uso gratuito por ahora. Espera un minuto e inténtalo otra vez.',
  MODEL_NOT_FOUND: 'El modelo de IA configurado no está disponible. Revisa GEMINI_MODEL en js/config.js.',
  NETWORK: 'No hay conexión. Revisa tu internet e inténtalo otra vez.',
  SERVER: 'El servicio de IA tuvo un problema. Inténtalo otra vez en un momento.',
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
    if (['NO_MIC', 'PERMISSION_DENIED', 'UNKNOWN', 'NETWORK'].includes(err.code)) showTextForm(false);
    return;
  }
  if (err instanceof AIError) {
    showToast(ERROR_MESSAGES[err.code] || ERROR_MESSAGES.SERVER);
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

/* ---------- Views ---------- */

function showView(name) {
  for (const [key, view] of Object.entries(dom.views)) view.hidden = key !== name;
}

function renderScenarioList() {
  dom.scenarioList.replaceChildren(
    ...SCENARIOS.map((s) =>
      el('li', {}, el('button', { class: 'scenario-card', type: 'button', 'data-scenario': s.id }, [
        el('span', { class: 'scenario-card__emoji', 'aria-hidden': 'true', text: s.emoji }),
        el('span', { class: 'scenario-card__text' }, [
          el('span', { class: 'scenario-card__title', text: s.title }),
          el('span', { class: 'scenario-card__sub', text: s.titleEs }),
        ]),
        el('span', { class: 'badge', text: s.level }),
      ])),
    ),
  );
}

function goHome() {
  if (!dom.views.chat.hidden && hasStudentMessages()
      && !confirm('¿Salir sin ver tu resumen? Se perderá esta conversación.')) {
    return;
  }
  stopAll();
  state.conversationId++;
  showView('home');
}

/* ---------- Mic state ---------- */

const STATUS_TEXT = {
  idle: () => (isRecognitionSupported() ? 'Toca el micrófono para hablar' : 'Escribe tu respuesta en inglés'),
  listening: () => 'Escuchando… toca para terminar',
  thinking: () => 'Pensando…',
  speaking: () => 'Hablando… toca para interrumpir y responder',
};

const MIC_LABEL = {
  idle: 'Hablar',
  listening: 'Terminar de hablar',
  thinking: 'Esperando respuesta',
  speaking: 'Interrumpir y hablar',
};

function setMic(mic) {
  state.mic = mic;
  dom.composer.dataset.state = mic;
  dom.status.textContent = STATUS_TEXT[mic]();
  dom.micBtn.setAttribute('aria-label', MIC_LABEL[mic]);
  dom.micBtn.disabled = mic === 'thinking' || !isRecognitionSupported();
}

function stopAll() {
  stopListening();
  stopSpeaking();
  setMic('idle');
}

/* ---------- Conversation ---------- */

function startScenario(scenario) {
  stopAll();
  state.scenario = scenario;
  state.messages = [];
  state.conversationId++;

  dom.chatTitle.textContent = `${scenario.emoji} ${scenario.title}`;
  dom.chatSubtitle.textContent = scenario.titleEs;
  dom.messages.replaceChildren();
  showView('chat');

  const { backend, workerUrl } = state.settings;
  if (backend === 'local' && !getApiKey()) openSettings(ERROR_MESSAGES.NO_KEY);
  else if (backend === 'worker' && !workerUrl) openSettings(ERROR_MESSAGES.NO_WORKER);

  // The opener is fixed per scenario: no API call needed to start.
  addTutorMessage({ say: scenario.opener, help: '' });
}

function scrollToBottom() {
  dom.messages.scrollTop = dom.messages.scrollHeight;
}

function addTutorMessage({ say, help }) {
  state.messages.push({ role: 'tutor', text: say, help });

  const replay = el('button', {
    class: 'msg__replay', type: 'button', 'aria-label': 'Escuchar otra vez', title: 'Escuchar otra vez',
    onclick: () => speakTutor(say),
  });
  replay.innerHTML = SPEAKER_ICON; // static icon, not user content

  dom.messages.append(el('li', { class: 'msg msg--tutor' }, [
    el('div', { class: 'msg__bubble', lang: 'en' }, [el('span', { text: say }), replay]),
    help ? el('div', { class: 'msg__help', lang: 'es', text: help }) : null,
  ]));
  scrollToBottom();
  speakTutor(say);
}

function addStudentBubble(text, extraClass = '') {
  const li = el('li', { class: `msg msg--student ${extraClass}`.trim() },
    el('div', { class: 'msg__bubble', text }));
  dom.messages.append(li);
  scrollToBottom();
  return li;
}

async function speakTutor(text) {
  stopListening();
  setMic('speaking');
  await speak(text, { speed: state.settings.speed });
  if (state.mic === 'speaking') setMic('idle');
}

/** Sends the student's message and shows the tutor's reply. */
async function sendStudentMessage(text) {
  text = text.trim();
  if (!text || !state.scenario || state.mic === 'thinking') return;

  const conversationId = state.conversationId;
  stopSpeaking();
  state.messages.push({ role: 'student', text });
  const bubble = addStudentBubble(text);

  setMic('thinking');
  const typing = el('li', { class: 'msg msg--tutor msg--typing', 'aria-label': 'El tutor está escribiendo' },
    el('div', { class: 'msg__bubble' }, [el('i'), el('i'), el('i')]));
  dom.messages.append(typing);
  scrollToBottom();

  try {
    const reply = await tutorReply(state.scenario, state.messages);
    if (conversationId !== state.conversationId) return; // user left this conversation
    typing.remove();
    setMic('idle');
    addTutorMessage(reply);
  } catch (err) {
    if (conversationId !== state.conversationId) return;
    typing.remove();
    setMic('idle');
    // Take the message out of the history and let the student resend it.
    const index = state.messages.findLastIndex((m) => m.role === 'student' && m.text === text);
    if (index >= 0) state.messages.splice(index, 1);
    bubble.classList.add('msg--failed');
    bubble.append(el('button', {
      class: 'btn btn--ghost btn--small', type: 'button', text: 'No se envió · Reintentar',
      onclick: () => { bubble.remove(); sendStudentMessage(text); },
    }));
    handleError(err);
  }
}

async function onMicClick() {
  if (state.mic === 'listening') {
    stopListening();
    return;
  }
  if (state.mic === 'thinking') return;
  if (state.mic === 'speaking') stopSpeaking();

  setMic('listening');
  const interim = addStudentBubble('…', 'msg--interim');
  const interimText = interim.querySelector('.msg__bubble');

  try {
    const result = await listen({ onInterim: (t) => { interimText.textContent = t; scrollToBottom(); } });
    interim.remove();
    if (state.mic === 'listening') setMic('idle');
    await sendStudentMessage(result.transcript);
  } catch (err) {
    interim.remove();
    if (state.mic === 'listening') setMic('idle');
    handleError(err);
  }
}

function showTextForm(focus = true) {
  dom.textForm.hidden = false;
  if (focus) dom.textInput.focus();
}

/* ---------- Summary ---------- */

async function finishConversation() {
  if (!hasStudentMessages()) {
    showToast('Di al menos una frase para recibir tu resumen. 😊');
    return;
  }
  stopAll();
  const conversationId = ++state.conversationId; // ignore any pending tutor reply
  const { scenario } = state;
  const messages = [...state.messages];

  showView('summary');
  dom.summaryContent.replaceChildren(el('div', { class: 'loading' }, [
    el('div', { class: 'spinner', 'aria-hidden': 'true' }),
    el('p', { text: 'Revisando tu conversación…' }),
  ]));

  try {
    const summary = await summarize(scenario, messages);
    if (conversationId !== state.conversationId) return;
    saveSession({ scenarioId: scenario.id, date: new Date().toISOString(), messages, summary });
    renderSummary(summary);
  } catch (err) {
    if (conversationId !== state.conversationId) return;
    handleError(err);
    dom.summaryContent.replaceChildren(el('div', { class: 'summary-card' }, [
      el('p', { text: 'No pudimos generar tu resumen.' }),
      el('button', {
        class: 'btn', type: 'button', text: 'Intentar otra vez',
        onclick: () => { state.messages = messages; state.scenario = scenario; finishConversation(); },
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
    ]), 'Tus frases ya sonaron naturales.'),
  );
  dom.views.summary.scrollTop = 0;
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
  home: (e) => { e.preventDefault(); goHome(); },
  'open-settings': () => openSettings(),
  'close-settings': () => dom.settingsDialog.close(),
  finish: () => finishConversation(),
  restart: () => state.scenario && startScenario(state.scenario),
  help: () => sendStudentMessage('Help! No sé qué decir.'),
  'toggle-keyboard': () => (dom.textForm.hidden ? showTextForm() : (dom.textForm.hidden = true)),
};

function bindEvents() {
  document.addEventListener('click', (event) => {
    const actionEl = event.target.closest('[data-action]');
    if (actionEl) ACTIONS[actionEl.dataset.action]?.(event);

    const scenarioEl = event.target.closest('[data-scenario]');
    if (scenarioEl) startScenario(getScenario(scenarioEl.dataset.scenario));
  });

  dom.micBtn.addEventListener('click', onMicClick);

  dom.textForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = dom.textInput.value;
    dom.textInput.value = '';
    sendStudentMessage(text);
  });

  dom.speedToggle.addEventListener('click', () => {
    state.settings = saveSettings({ speed: state.settings.speed === 'slow' ? 'normal' : 'slow' });
    renderSpeedToggle();
  });

  dom.settingsForm.addEventListener('submit', saveSettingsForm);
  dom.settingsForm.addEventListener('change', (e) => { if (e.target.name === 'backend') updateBackendFields(); });
}

/* ---------- Init ---------- */

function init() {
  renderScenarioList();
  renderSpeedToggle();
  bindEvents();
  setMic('idle');

  if (!isRecognitionSupported()) {
    dom.speechBanner.hidden = false;
    showTextForm(false);
  }

  // Hook for the future teacher mode: ?scenario=<id> opens an assigned scenario directly.
  const assigned = getScenario(new URLSearchParams(location.search).get('scenario'));
  if (assigned) startScenario(assigned);
}

init();
