# Accento 🎙️

**Accento** is a voice-based AI English tutor for Spanish speakers at CEFR level **A1–A2**.
The student picks a real-life situation, speaks English into the microphone, and has a short
conversation with an AI character: a waiter, an interviewer, a shop assistant… When the conversation
ends, Accento shows personal feedback: grammar corrections explained in Spanish, new vocabulary,
more natural ways to say things, and a message of encouragement.

> La interfaz está en español y la conversación en inglés.

<!-- Screenshots: add images to docs/ and uncomment
![Scenario picker](docs/home.png) ![Conversation](docs/chat.png) ![Summary](docs/summary.png)
-->

## Features

- 5 scenarios: *Ordering food*, *Job interview*, *Introducing yourself*, *Asking for directions*, *Shopping*.
- **Speech to text** with the browser's Web Speech API (`en-US`), showing what it hears live.
- **Text to speech** with an English voice, a slow/normal speed toggle, and a replay button on every tutor message.
- A tutor tuned for beginners: short sentences, one question at a time, and no interruptions to correct mistakes.
- **Help in Spanish**: if the student writes in Spanish or taps *Ayuda*, the tutor explains briefly in Spanish (shown, not spoken) and encourages them to try again in English.
- **End-of-session summary** generated as structured JSON and validated before it is shown.
- Mobile-first chat UI with a large microphone button that shows its state: *listening*, *thinking* or *speaking*.
- Friendly error handling: no microphone, permission denied, unsupported browser (with a typing fallback), invalid API key, rate limit reached, network errors.
- 100% free stack, with no frameworks and no build step.

## Tech stack

| Part | Technology |
|---|---|
| Frontend | HTML + CSS + vanilla JavaScript (ES modules) |
| Speech to text | Web Speech API `SpeechRecognition` (Chrome, Edge) |
| Text to speech | `speechSynthesis` |
| AI | Google Gemini API, Flash model on the free tier (structured JSON output) |
| Hosting | GitHub Pages (frontend) + Cloudflare Worker (API proxy, phase 2) |

## Project structure

```
accento/
├── index.html          # App shell: home, chat and summary views + settings dialog
├── css/styles.css      # Mobile-first styles
├── js/
│   ├── config.js       # ⚙️ Single place for the model name, URLs and storage keys
│   ├── app.js          # State, views and UI events
│   ├── speech.js       # SpeechRecognition + speechSynthesis wrappers
│   ├── gemini.js       # AI client: local key or Worker transport, JSON validation
│   ├── scenarios.js    # Scenarios and prompts (add new scenarios here)
│   └── storage.js      # localStorage: settings, API key, session history
└── worker/             # Cloudflare Worker proxy (phase 2)
```

## Run locally

`SpeechRecognition` only works on a **secure origin** (`https://` or `localhost`). Opening
`index.html` directly as a `file://` page will not work. Start any static server from the project folder:

```bash
# Option A — Node.js
npx serve -l 5173 .

# Option B — Python 3
python -m http.server 5173
```

Then open **http://localhost:5173** in **Chrome or Edge**.

1. Get a free API key at [Google AI Studio](https://aistudio.google.com/apikey).
2. In Accento, open ⚙️ **Configuración**, choose **Mi propia API key (local)** and paste the key.
   It is stored only in your browser's `localStorage` and is never committed to the repo.
3. Pick a scenario, allow microphone access, and start talking.

> **Tip:** to test from your phone, use the deployed HTTPS version, or a tunnel such as
> `npx localtunnel --port 5173`, because phones cannot reach `localhost` on your computer.

## Configuration

Everything configurable lives in [`js/config.js`](js/config.js):

| Constant | Purpose |
|---|---|
| `GEMINI_MODEL` | Gemini model ID. Defaults to the current free-tier Flash model. Change it here if Google releases a new one. |
| `DEFAULT_BACKEND` | `'local'` (API key in the browser) or `'worker'` (Cloudflare proxy). |
| `DEFAULT_WORKER_URL` | Worker URL used when no URL is set in the settings panel. |
| `SPEECH_RATES` | TTS rates for the *slow* and *normal* speeds. |

### Adding a scenario

Append an object to `SCENARIOS` in [`js/scenarios.js`](js/scenarios.js) with its `id`, `title`,
`titleEs`, `emoji`, `level`, `role`, `setting`, `goals` and `opener`. The shared tutor rules
(`TUTOR_RULES`) are applied automatically.

## How the AI works

- **Conversation.** Each request sends the scenario's system prompt plus the conversation history.
  Gemini replies with JSON `{ "say": "...", "help_es": "..." }`. Only `say` is read aloud by the English voice.
  `help_es` appears as a Spanish hint below the message.
- **Summary.** When the student taps **Terminar**, the transcript goes to a separate "teacher" prompt
  with a `responseSchema`. `validateSummary()` in `gemini.js` checks the structure, drops malformed items
  and removes "corrections" that are identical to the original sentence before anything is rendered.

## Deployment

_Coming in phase 2: GitHub Pages for the frontend and a Cloudflare Worker that keeps the Gemini key as a secret._

## Roadmap

The v1 design already prepares for these features:

- **Pronunciation practice.** `listen()` already returns every recognition alternative with its confidence,
  so a new mode can compare them word by word with a target phrase and highlight the words that were not recognized.
- **Frequent-mistakes history.** Every finished session is saved in `localStorage` (`accento.sessions`)
  with its structured summary, so grouping recurring mistakes is just a new view on top of `storage.js`.
- **Teacher mode.** Scenarios are plain data with stable `id`s, and `?scenario=<id>` already opens a scenario
  directly, so a teacher can share assignment links. Adding custom scenarios from a backend only requires
  loading them into `SCENARIOS`.

## Browser support

| Browser | Voice input | Voice output |
|---|---|---|
| Chrome (desktop & Android) | ✅ | ✅ |
| Edge | ✅ | ✅ |
| Safari | ⚠️ partial | ✅ |
| Firefox | ❌ (typing fallback) | ✅ |
