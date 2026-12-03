/**
 * Accento — the mascot (an original SVG monster).
 *
 * All animation lives in CSS (see "Mascot" in styles.css). This module only
 * builds the SVG and switches its mood class:
 *   sleeping · idle · listening · thinking · speaking · happy
 */

const MOODS = ['sleeping', 'idle', 'listening', 'thinking', 'speaking', 'happy'];

const SVG = `
<svg class="mascot__svg" viewBox="0 0 200 200" role="img" aria-hidden="true" focusable="false">
  <defs>
    <radialGradient id="mascot-body" cx="40%" cy="30%" r="75%">
      <stop offset="0%" stop-color="#8b7bff"/>
      <stop offset="60%" stop-color="#5b4be6"/>
      <stop offset="100%" stop-color="#3f2fc0"/>
    </radialGradient>
    <linearGradient id="mascot-horn" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#ffb347"/>
      <stop offset="100%" stop-color="#f97316"/>
    </linearGradient>
  </defs>

  <ellipse class="mascot__shadow" cx="100" cy="190" rx="52" ry="7"/>

  <g class="mascot__body">
    <!-- horns -->
    <path class="mascot__horn mascot__horn--l" d="M62 52 Q52 22 70 14 Q74 34 82 44 Z" fill="url(#mascot-horn)"/>
    <path class="mascot__horn mascot__horn--r" d="M138 52 Q148 22 130 14 Q126 34 118 44 Z" fill="url(#mascot-horn)"/>

    <!-- arms -->
    <ellipse class="mascot__arm mascot__arm--l" cx="30" cy="128" rx="12" ry="20" fill="#4b3bd6"/>
    <ellipse class="mascot__arm mascot__arm--r" cx="170" cy="128" rx="12" ry="20" fill="#4b3bd6"/>

    <!-- feet -->
    <ellipse cx="74" cy="180" rx="18" ry="9" fill="#3f2fc0"/>
    <ellipse cx="126" cy="180" rx="18" ry="9" fill="#3f2fc0"/>

    <!-- body -->
    <path d="M100 36 C150 36 176 74 176 118 C176 160 146 182 100 182 C54 182 24 160 24 118 C24 74 50 36 100 36 Z" fill="url(#mascot-body)"/>
    <ellipse cx="100" cy="146" rx="46" ry="28" fill="#a99bff" opacity=".45"/>
    <!-- spots -->
    <circle cx="150" cy="92" r="6" fill="#ffffff" opacity=".18"/>
    <circle cx="158" cy="108" r="3.5" fill="#ffffff" opacity=".18"/>
    <circle cx="44" cy="100" r="4.5" fill="#ffffff" opacity=".18"/>

    <!-- eyes -->
    <g class="mascot__eyes">
      <g class="mascot__eye">
        <ellipse cx="76" cy="96" rx="19" ry="21" fill="#fff"/>
        <g class="mascot__pupil"><circle cx="78" cy="99" r="9.5" fill="#1e1b2e"/><circle cx="81" cy="95" r="3" fill="#fff"/></g>
      </g>
      <g class="mascot__eye">
        <ellipse cx="124" cy="96" rx="19" ry="21" fill="#fff"/>
        <g class="mascot__pupil"><circle cx="122" cy="99" r="9.5" fill="#1e1b2e"/><circle cx="125" cy="95" r="3" fill="#fff"/></g>
      </g>
    </g>
    <!-- happy eyes (^ ^) -->
    <g class="mascot__eyes-happy" fill="none" stroke="#1e1b2e" stroke-width="6" stroke-linecap="round">
      <path d="M62 100 Q76 84 90 100"/>
      <path d="M110 100 Q124 84 138 100"/>
    </g>

    <!-- sleeping eyes (closed) -->
    <g class="mascot__eyes-closed" fill="none" stroke="#1e1b2e" stroke-width="5" stroke-linecap="round">
      <path d="M62 98 Q76 110 90 98"/>
      <path d="M110 98 Q124 110 138 98"/>
    </g>

    <!-- cheeks -->
    <ellipse class="mascot__cheek" cx="54" cy="124" rx="10" ry="6" fill="#ff7aa8" opacity=".55"/>
    <ellipse class="mascot__cheek" cx="146" cy="124" rx="10" ry="6" fill="#ff7aa8" opacity=".55"/>

    <!-- mouth -->
    <path class="mascot__smile" d="M86 128 Q100 142 114 128" fill="none" stroke="#1e1b2e" stroke-width="5" stroke-linecap="round"/>
    <g class="mascot__mouth-open">
      <ellipse cx="100" cy="134" rx="13" ry="10" fill="#2a1747"/>
      <ellipse cx="100" cy="139" rx="8" ry="4" fill="#ff7aa8"/>
      <path d="M93 125 L96 130 L99 125 Z" fill="#fff"/>
    </g>

    <!-- Zzz while sleeping -->
    <g class="mascot__zzz" fill="#8b7bff" font-family="system-ui, sans-serif" font-weight="800">
      <text class="mascot__z mascot__z--1" x="150" y="52" font-size="18">z</text>
      <text class="mascot__z mascot__z--2" x="164" y="34" font-size="24">z</text>
      <text class="mascot__z mascot__z--3" x="180" y="12" font-size="30">Z</text>
    </g>

    <!-- thinking dots -->
    <g class="mascot__think" fill="#c7bfff">
      <circle cx="160" cy="44" r="4"/><circle cx="172" cy="30" r="6"/><circle cx="186" cy="12" r="8"/>
    </g>
  </g>
</svg>`;

/**
 * Renders the mascot into `container`.
 * @param {HTMLElement} container
 */
export function createMascot(container) {
  container.classList.add('mascot');
  container.innerHTML = SVG; // static markup, no user content
  let happyTimer;
  let mood = 'sleeping';

  const apply = (m) => {
    for (const name of MOODS) container.classList.toggle(`mascot--${name}`, name === m);
  };

  apply(mood);

  return {
    /** @param {'sleeping'|'idle'|'listening'|'thinking'|'speaking'} next */
    setMood(next) {
      mood = MOODS.includes(next) ? next : 'idle';
      if (!happyTimer) apply(mood);
    },
    /** Short celebration (e.g. when a topic starts), then back to the current mood. */
    celebrate(ms = 1400) {
      clearTimeout(happyTimer);
      apply('happy');
      happyTimer = setTimeout(() => { happyTimer = null; apply(mood); }, ms);
    },
  };
}
