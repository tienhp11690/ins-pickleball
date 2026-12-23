// Original Pickleball SVG illustrations, consistent UI icons, loaders, and empty states.

export const ICONS = {
  calendar: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="ui-icon"><rect x="3" y="4" width="18" height="18" rx="4"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`,
  clock: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="ui-icon"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>`,
  pin: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="ui-icon"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>`,
  map: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="ui-icon"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/></svg>`,
  paddle: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="ui-icon"><rect x="5" y="2.5" width="12" height="13" rx="5.5"/><path d="M11 15.5v6"/><path d="M9 21.5h4"/><circle cx="18.5" cy="16.5" r="3" fill="currentColor" fill-opacity="0.2"/></svg>`,
  wallet: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="ui-icon"><path d="M20 7H5a2 2 0 0 1 0-4h13v4Z"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2"/><circle cx="16.5" cy="14.5" r="1.2" fill="currentColor"/></svg>`,
  plusCircle: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="ui-icon"><circle cx="12" cy="12" r="9"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>`,
  user: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="ui-icon"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`,
  users: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="ui-icon"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
  switchUser: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="ui-icon"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>`,
  shield: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="ui-icon"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
  settings: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="ui-icon"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
  share: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="ui-icon"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>`,
  check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="ui-icon"><polyline points="20 6 9 17 4 12"/></svg>`,
  sparkle: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="ui-icon"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/></svg>`,
  edit: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="ui-icon"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>`,
  note: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="ui-icon"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>`,
  arrowLeft: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="ui-icon"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>`,
  compass: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="ui-icon"><circle cx="12" cy="12" r="9"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>`,
  male: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" class="ui-icon gender-svg"><circle cx="10" cy="14" r="5.5"/><path d="M14.2 9.8 20 4"/><path d="M15 4h5v5"/></svg>`,
  female: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" class="ui-icon gender-svg"><circle cx="12" cy="9" r="5.5"/><path d="M12 14.5V21"/><path d="M9 18h6"/></svg>`,
  genderOther: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="ui-icon gender-svg"><circle cx="12" cy="12" r="5"/><path d="M12 2v5"/><path d="M12 17v5"/></svg>`,
  menu: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" class="ui-icon"><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/></svg>`,
  info: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="ui-icon"><circle cx="12" cy="12" r="9"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`,
  history: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="ui-icon"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><polyline points="12 7 12 12 15 14"/></svg>`,
};

export function renderBrandLogoSvg() {
  return `
    <svg viewBox="0 0 40 40" width="26" height="26" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="6" y="4" width="19" height="22" rx="9" fill="#FFFFFF" transform="rotate(-14 15 15)"/>
      <rect x="17" y="23" width="5" height="12" rx="2.5" fill="#FED7AA" transform="rotate(-14 19 29)"/>
      <circle cx="29" cy="14" r="7.5" fill="#FDE047" stroke="#FFFFFF" stroke-width="2"/>
      <circle cx="27" cy="12" r="1.2" fill="#0F766E"/>
      <circle cx="31.5" cy="12.5" r="1.2" fill="#0F766E"/>
      <circle cx="29" cy="16.5" r="1.2" fill="#0F766E"/>
    </svg>
  `;
}

export function renderHeroPickleballArt() {
  return `
    <div class="hero-art" aria-hidden="true">
      <svg viewBox="0 0 180 140" width="164" height="128" xmlns="http://www.w3.org/2000/svg">
        <!-- Soft court circle glow -->
        <circle cx="96" cy="72" r="56" fill="rgba(255,255,255,0.16)"/>
        <circle cx="96" cy="72" r="42" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="2" stroke-dasharray="5 5"/>
        <!-- Coral paddle -->
        <g class="anim-paddle-sway">
          <rect x="44" y="18" width="58" height="68" rx="26" fill="#FF6B4A" stroke="#FFFFFF" stroke-width="4" transform="rotate(-18 73 52)"/>
          <path d="M53 42 Q76 32 95 47" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="3.5" stroke-linecap="round"/>
          <rect x="78" y="80" width="14" height="36" rx="7" fill="#FFF7ED" stroke="#FFFFFF" stroke-width="2.5" transform="rotate(-18 85 98)"/>
          <rect x="79" y="92" width="14" height="12" rx="3" fill="#0EA5E9" transform="rotate(-18 86 98)"/>
        </g>
        <!-- Bouncing perforated pickleball -->
        <g class="anim-ball-float">
          <circle cx="132" cy="48" r="22" fill="#FDE047" stroke="#FFFFFF" stroke-width="3.5"/>
          <circle cx="124" cy="40" r="2.7" fill="#CA8A04"/>
          <circle cx="138" cy="39" r="2.7" fill="#CA8A04"/>
          <circle cx="132" cy="48" r="2.7" fill="#CA8A04"/>
          <circle cx="123" cy="54" r="2.7" fill="#CA8A04"/>
          <circle cx="140" cy="55" r="2.7" fill="#CA8A04"/>
          <path d="M119 36 Q126 30 135 32" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" opacity="0.8"/>
        </g>
        <!-- Tiny playful sparkles -->
        <circle cx="32" cy="36" r="4" fill="#FDE047" opacity="0.9"/>
        <circle cx="158" cy="86" r="3.5" fill="#FFFFFF" opacity="0.85"/>
        <circle cx="116" cy="108" r="3" fill="#FED7AA" opacity="0.9"/>
      </svg>
    </div>
  `;
}

export function renderPickleballLoader(text = 'Đang tải dữ liệu sân chơi...') {
  return `
    <div class="pb-loader-card" role="status" aria-live="polite">
      <div class="pb-bounce-stage" aria-hidden="true">
        <div class="pb-bounce-ball">
          <svg viewBox="0 0 48 48" width="42" height="42" xmlns="http://www.w3.org/2000/svg">
            <circle cx="24" cy="24" r="21" fill="#FDE047" stroke="#15803D" stroke-width="2.5"/>
            <circle cx="17" cy="16" r="2.6" fill="#B45309"/>
            <circle cx="30" cy="15" r="2.6" fill="#B45309"/>
            <circle cx="24" cy="24" r="2.6" fill="#B45309"/>
            <circle cx="16" cy="30" r="2.6" fill="#B45309"/>
            <circle cx="32" cy="30" r="2.6" fill="#B45309"/>
          </svg>
        </div>
        <div class="pb-bounce-shadow"></div>
      </div>
      <p class="pb-loader-text">${text}</p>
    </div>
  `;
}

export function renderEmptyCourtState({ title, subtitle = '', actionHtml = '' }) {
  return `
    <div class="card empty-state pb-empty-state">
      <div class="pb-empty-art" aria-hidden="true">
        <svg viewBox="0 0 140 96" width="128" height="88" xmlns="http://www.w3.org/2000/svg">
          <rect x="10" y="54" width="120" height="32" rx="10" fill="#DCFCE7" stroke="#86EFAC" stroke-width="2"/>
          <line x1="70" y1="54" x2="70" y2="86" stroke="#FFFFFF" stroke-width="3"/>
          <line x1="16" y1="70" x2="124" y2="70" stroke="#FFFFFF" stroke-width="2.5"/>
          <rect x="67" y="34" width="6" height="36" rx="3" fill="#0F766E"/>
          <line x1="28" y1="42" x2="112" y2="42" stroke="#15803D" stroke-width="2.5" stroke-dasharray="4 3"/>
          <g class="anim-ball-float">
            <circle cx="96" cy="26" r="14" fill="#FDE047" stroke="#F97316" stroke-width="2.5"/>
            <circle cx="92" cy="22" r="1.8" fill="#B45309"/>
            <circle cx="100" cy="23" r="1.8" fill="#B45309"/>
            <circle cx="96" cy="30" r="1.8" fill="#B45309"/>
          </g>
        </svg>
      </div>
      <h3>${title}</h3>
      ${subtitle ? `<p class="text-sm text-muted">${subtitle}</p>` : ''}
      ${actionHtml ? `<div class="mt-12">${actionHtml}</div>` : ''}
    </div>
  `;
}

export function triggerJoinCelebration() {
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return;
  }
  const layer = document.createElement('div');
  layer.className = 'celebration-layer';
  layer.setAttribute('aria-hidden', 'true');

  const colors = ['#16A34A', '#FF6B4A', '#FACC15', '#0EA5E9', '#34D399'];
  for (let i = 0; i < 16; i++) {
    const dot = document.createElement('span');
    dot.className = 'celebration-confetti';
    const angle = (Math.PI * 2 * i) / 16 + (Math.random() - 0.5) * 0.25;
    const dist = 55 + Math.random() * 65;
    dot.style.setProperty('--dx', `${Math.round(Math.cos(angle) * dist)}px`);
    dot.style.setProperty('--dy', `${Math.round(Math.sin(angle) * dist - 28)}px`);
    dot.style.background = colors[i % colors.length];
    dot.style.animationDelay = `${Math.round(Math.random() * 90)}ms`;
    layer.appendChild(dot);
  }
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 850);
}
