# Accento 🎙️

**Accento** is a voice-based AI English tutor for Spanish speakers at CEFR level **A1–A2**.
The student just starts chatting in English with **Kiko**, a friendly little monster. There is no
fixed topic. When the conversation touches a subject from the A1–A2 curriculum (food, family, travel…),
Kiko invites the student to practice it. If they say yes, a panel with that category's subtopics
opens and Kiko switches to focused practice, often as a role-play. When the session ends, Accento shows
personal feedback: grammar corrections explained in Spanish, new vocabulary, more natural ways to say
things, and a message of encouragement.

> La interfaz está en español y la conversación en inglés.

<!-- Screenshots: add images to docs/ and uncomment
![Kiko](docs/kiko.png) ![Topic panel](docs/panel.png) ![Summary](docs/summary.png)
-->

## Features

- **A minimal, mascot-first screen.** The app opens on a close-up of Kiko sleeping; the camera pulls in and
  only a mic button and a keyboard button fade in. The first tap wakes Kiko up, the camera pulls back and the
  Accento logo fades in, and Kiko says a random funny just-woke-up line that teaches a new word
  (12 lines in `js/prompts.js`, never the same twice in a row). Only the last line Kiko said and the last line you said are on screen, no chat log.
- **One menu** in the bottom-left corner: help, slow/normal voice, topics, back to free chat, finish and see
  the summary, and settings.
- **Kiko, an animated SVG mascot** with moods for sleeping, idle, listening, thinking, speaking and happy.
- **Free conversation with topic detection.** Kiko invites the student to practise a category and the student just answers yes or no, by voice or typing. Categories the student declines are not suggested again.
- **22 categories and ~100 subtopics** mapped from the A1–A2 curriculum ([docs/curriculum-a1-a2.md](docs/curriculum-a1-a2.md)).
  The topic panel slides in on the right on desktop and opens as a bottom sheet on mobile.
- **Corrections while you talk, explained in Spanish.** When your last line has a real mistake, Kiko shows
  a short note under it ("¿Intentaste decir 'sleep'? 'Speak' es hablar.", "Mejor usa 'went'…") with the
  corrected sentence. He says the note in Spanish, the corrected sentence slowly in English, and then
  carries on the conversation. Tap the sentence to hear it again. Preset button phrases are never corrected,
  and spoken lines are judged knowing they come from speech recognition. `SPEAK_CORRECTIONS` in
  `js/config.js` turns the spoken part off.
- **Speech bubble with word highlighting.** The word being spoken is underlined, karaoke style.
- **Help when the student is stuck.** After 8 seconds without an answer, the Spanish translation appears under Kiko's line and a suggested reply appears as a separate pill. Tapping the suggestion reads it aloud. Tapping Kiko's line replays it.
- **Two input modes, writing or speaking**, with two round buttons. The app remembers the last mode used. A line that failed to send can be tapped to retry.
- **Speech to text** with the Web Speech API (`en-US`), showing what it hears live. **Text to speech** with slow and normal speeds.
- **Help in Spanish**: if the student writes in Spanish or taps *Ayuda*, Kiko explains briefly in Spanish (shown, not spoken).
- **End-of-session summary** generated as structured JSON and validated before it is shown.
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
├── index.html          # App shell: logo, Kiko and the last lines, mic/keyboard, menu, topic panel, summary, settings
├── css/styles.css      # Mobile-first styles and mascot animations
├── docs/
│   └── curriculum-a1-a2.md  # A1–A2 curriculum map (source for curriculum.js)
├── js/
│   ├── config.js       # ⚙️ Model name, URLs, mascot name, hint delay, storage keys
│   ├── app.js          # Conversation flow, topic panel and UI events
│   ├── curriculum.js   # 22 categories and their subtopics, as data
│   ├── prompts.js      # System prompts per mode (free / category / subtopic) + summary prompt
│   ├── mascot.js       # Kiko: SVG and mood switching
│   ├── speech.js       # SpeechRecognition + speechSynthesis with word timing
│   ├── gemini.js       # AI client: local key or Worker transport, JSON validation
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
2. Tap the mic (or the keyboard) to wake Kiko up. If no key is saved yet, **Ajustes** opens:
   choose **Mi propia API key (local)** and paste the key. You can reopen it from the menu (bottom left).
   The key is stored only in your browser's `localStorage` and is never committed to the repo.
3. Allow microphone access and talk with Kiko, or type instead.

> **Tip:** to test from your phone, use the deployed HTTPS version, or a tunnel such as
> `npx localtunnel --port 5173`, because phones cannot reach `localhost` on your computer.

## Configuration

Everything configurable lives in [`js/config.js`](js/config.js):

| Constant | Purpose |
|---|---|
| `GEMINI_CHAT_MODEL` | Model for the conversation. Defaults to Flash-Lite, the fastest free-tier model. |
| `GEMINI_SUMMARY_MODEL` | Model for the end-of-session summary. Defaults to Flash, where quality matters more than speed. |
| `GEMINI_STREAM` | Streams the conversation reply so Kiko starts speaking before the translation and suggestion finish. |
| `GEMINI_FALLBACK_MODELS` | Lighter free-tier models tried in order when the main one is overloaded (HTTP 503). |
| `GEMINI_RETRIES` | Retries on the same model for temporary errors (default 0: switch models right away to save quota). |
| `GEMINI_FALLBACK_STICKY_MS` | After a fallback works, keep using it this long before trying the main model again (default 10 min). |
| `GEMINI_THINKING_LEVELS` | Thinking level per model (`low` / `minimal`). Lower = faster replies and fewer tokens. |
| `MAX_HISTORY_MESSAGES` | How many recent messages are sent to the model (default 16). |
| `DEFAULT_BACKEND` | `'local'` (API key in the browser) or `'worker'` (Cloudflare proxy). |
| `DEFAULT_WORKER_URL` | Worker URL used when no URL is set in the settings panel. |
| `MASCOT_NAME` | The mascot's name, used in prompts and the UI. |
| `HINT_DELAY_MS` | How long to wait before showing the translation and suggested reply (default 8000). |
| `MIN_TURNS_BEFORE_SUGGEST` | Student messages needed before Kiko suggests a topic (default 2). |
| `SPEECH_RATES` | TTS rates for the *slow* and *normal* speeds. |

### Adding a topic

Add a category, or a subtopic inside one, in [`js/curriculum.js`](js/curriculum.js). A subtopic needs
an `id`, `title`, `titleEs`, `level` and `focus` (the language to practice). Add a `role` to turn it into
a role-play. The prompts, the topic detection and the panel pick it up automatically.

## How the AI works

- **Three modes.** In *free* mode Kiko just chats and detects topics. In *category* mode it asks what to
  study specifically. In *subtopic* mode it runs focused practice. Each mode has its own system prompt
  in [`js/prompts.js`](js/prompts.js).
- **One structured reply per turn.** Gemini returns:
  ```json
  { "say": "...", "say_es": "...", "suggested_reply": "...", "help_es": "...",
    "suggest_category": "", "enter_category": "", "enter_subtopic": "", "exit_topic": false }
  ```
  Only `say` is spoken. `say_es` and `suggested_reply` power the delayed hint at no extra API cost.
  The app validates every category and subtopic id against `curriculum.js` before acting on it,
  so the AI cannot open a topic that doesn't exist.
- **App events.** Choosing a topic in the panel sends a hidden message such as
  `[The student selected the subtopic …]`. The AI receives it, but it is never shown and never included in the summary.
- **Summary.** When the student picks **Terminar y ver resumen** in the menu, the transcript goes to a separate "teacher" prompt
  with a `responseSchema`. `validateSummary()` in `gemini.js` checks the structure, drops malformed items
  and removes "corrections" that are identical to the original sentence before anything is rendered.

## Deployment

_Coming in phase 2: GitHub Pages for the frontend and a Cloudflare Worker that keeps the Gemini key as a secret._

## Roadmap

The current design already prepares for these features:

- **Pronunciation practice.** `listen()` already returns every recognition alternative with its confidence,
  so a new mode can compare them word by word with a target phrase and highlight the words that were not recognized.
- **Frequent-mistakes history.** Every finished session is saved in `localStorage` (`accento.sessions`)
  with the topics practiced and the structured summary, so grouping recurring mistakes is just a new view on top of `storage.js`.
- **Teacher mode.** Topics are plain data with stable `id`s, and `?topic=<category>` or
  `?topic=<category>/<subtopic>` (e.g. `?topic=food-drink/restaurant`) already opens a topic directly,
  so a teacher can share assignment links.

## Browser support

| Browser | Voice input | Voice output |
|---|---|---|
| Chrome (desktop & Android) | ✅ | ✅ |
| Edge | ✅ | ✅ |
| Safari | ⚠️ partial | ✅ |
| Firefox | ❌ (typing fallback) | ✅ |
