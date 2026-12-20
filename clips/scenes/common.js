// Společné prvky klipů: rámeček, zrnitost papíru, vinětace, pomocné funkce.
window.CLIP = {
  W: 1280,
  H: 720,
  ink: '#3a2414',
  // deterministická „náhoda“, aby se snímky renderovaly pokaždé stejně
  rand(seed) {
    const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  },
  frame() {
    // zlatý pruh, červená a modrá linka, zlatá linka uvnitř – jako ve stávajících klipech
    return `
      <rect x="0" y="0" width="1280" height="720" fill="none" stroke="#1d130c" stroke-width="28"/>
      <rect x="10" y="10" width="1260" height="700" fill="none" stroke="#d8b04a" stroke-width="7"/>
      <rect x="15.5" y="15.5" width="1249" height="689" fill="none" stroke="#b33a2c" stroke-width="2"/>
      <rect x="18.5" y="18.5" width="1243" height="683" fill="none" stroke="#3d5fa8" stroke-width="2"/>
      <rect x="21.5" y="21.5" width="1237" height="677" fill="none" stroke="#d8b04a" stroke-width="1.5"/>`;
  },
  defs() {
    return `
      <filter id="grain" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3" result="n"/>
        <feColorMatrix type="matrix" values="0 0 0 0 0.35  0 0 0 0 0.25  0 0 0 0 0.15  0 0 0 0.05 0"/>
      </filter>
      <radialGradient id="vignette" cx="50%" cy="55%" r="75%">
        <stop offset="55%" stop-color="#000" stop-opacity="0"/>
        <stop offset="100%" stop-color="#000" stop-opacity="0.65"/>
      </radialGradient>`;
  },
  overlays() {
    return `<rect width="1280" height="720" fill="url(#vignette)"/><rect width="1280" height="720" filter="url(#grain)"/>`;
  },
};

// ---------- kreslicí prvky (SVG řetězce) ----------
Object.assign(window.CLIP, {
  // noční obloha s hvězdami a měsícem
  nightSky(seed = 1, moon = { x: 1060, y: 120 }) {
    let s = `<rect width="1280" height="720" fill="url(#sky)"/>`;
    for (let i = 0; i < 90; i++) {
      const x = this.rand(i * 3 + seed) * 1280, y = this.rand(i * 7 + seed) * 380;
      s += `<circle class="star" data-i="${i}" cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${(1 + this.rand(i + 99) * 1.6).toFixed(1)}" fill="#f2d27a"/>`;
    }
    if (moon) s += `<path d="M ${moon.x} ${moon.y - 42} a 42 42 0 1 0 30 72 a 34 34 0 1 1 -30 -72 z" fill="#f0c95a" stroke="${this.ink}" stroke-width="3"/>`;
    return s;
  },
  skyDefs(top = '#0c1638', bottom = '#24356b') {
    return `<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>`;
  },
  twinkle(svgEl, t) {
    svgEl.querySelectorAll('.star').forEach((s) => {
      const i = +s.dataset.i;
      s.setAttribute('opacity', (0.55 + 0.45 * Math.sin(t * (1 + this.rand(i) * 2) + i)).toFixed(2));
    });
  },
  pine(x, y, h, fill = '#16261f') {
    const w = h * 0.42;
    return `<g stroke="${this.ink}" stroke-width="2.5" fill="${fill}">
      <path d="M ${x} ${y - h} L ${x + w * 0.55} ${y - h * 0.55} L ${x - w * 0.55} ${y - h * 0.55} Z"/>
      <path d="M ${x} ${y - h * 0.75} L ${x + w * 0.8} ${y - h * 0.25} L ${x - w * 0.8} ${y - h * 0.25} Z"/>
      <path d="M ${x} ${y - h * 0.5} L ${x + w} ${y} L ${x - w} ${y} Z"/>
      <rect x="${x - 5}" y="${y}" width="10" height="${h * 0.08}" fill="#3a2414"/></g>`;
  },
  teepee(x, y, h, lit = 0.6) {
    const w = h * 0.5;
    const c = lit > 0.5 ? '#e7c98f' : '#8d7652';
    return `<g stroke="${this.ink}" stroke-width="3">
      <path d="M ${x} ${y - h} L ${x + w} ${y} L ${x - w} ${y} Z" fill="${c}"/>
      <path d="M ${x} ${y - h * 0.42} L ${x + w * 0.24} ${y} L ${x - w * 0.24} ${y} Z" fill="${lit > 0.5 ? '#fff1c8' : '#3a2a1a'}"/>
      <path d="M ${x - 8} ${y - h - 14} L ${x} ${y - h} L ${x + 10} ${y - h - 16}" fill="none"/>
      <path d="M ${x - w * 0.62} ${y - h * 0.38} L ${x + w * 0.62} ${y - h * 0.38}" stroke="#b8402e" stroke-width="4"/></g>`;
  },
  // postava v dlouhém šatu; dir = 1 doprava, -1 doleva; run = fáze běhu
  person(x, y, s = 1, { robe = '#3d5fa8', hair = '#6b3d1c', dir = 1, run = 0, arm = 0 } = {}) {
    const bob = run ? Math.abs(Math.sin(run)) * 6 : 0, sw = Math.sin(run) * 10;
    return `<g transform="translate(${x} ${y - bob}) scale(${s * dir} ${s})" stroke="${this.ink}" stroke-width="3">
      <path d="M -6 -40 L 6 -40 L ${16 + sw * 0.4} 0 L ${-16 - sw * 0.4} 0 Z" fill="${robe}"/>
      <path d="M -6 -40 L 6 -40 L 4 -12 L -4 -12 Z" fill="#00000022" stroke="none"/>
      <line x1="2" y1="-36" x2="${14 + arm * 6}" y2="${-24 - arm * 18}" stroke-width="4"/>
      <circle cx="0" cy="-50" r="9" fill="#e2b48a"/>
      <path d="M -9 -52 Q -8 -62 0 -62 Q 9 -62 9 -52 Q 6 -58 0 -58 Q -6 -58 -9 -52 Z" fill="${hair}"/>
    </g>`;
  },
  // pochodeň v ruce: pozice plamene
  torch(x, y, t, seed = 0) {
    const f = 0.8 + 0.2 * Math.sin(t * 13 + seed * 3) + 0.1 * Math.sin(t * 7.3 + seed);
    return `<line x1="${x}" y1="${y}" x2="${x - 4}" y2="${y + 26}" stroke="#4a2e18" stroke-width="5"/>
      <path d="M ${x - 8} ${y} Q ${x - 6} ${y - 18 * f} ${x + Math.sin(t * 9 + seed) * 3} ${y - 26 * f} Q ${x + 8} ${y - 14 * f} ${x + 8} ${y} Z" fill="#ff8a2a" stroke="${this.ink}" stroke-width="2"/>
      <path d="M ${x - 3} ${y} Q ${x} ${y - 12 * f} ${x + 3} ${y} Z" fill="#ffe08a"/>
      <circle cx="${x}" cy="${y - 10}" r="${(70 * f).toFixed(1)}" fill="url(#torchGlow)"/>`;
  },
  torchDefs() {
    return `<radialGradient id="torchGlow"><stop offset="0" stop-color="#ffb24a" stop-opacity=".35"/><stop offset="1" stop-color="#ffb24a" stop-opacity="0"/></radialGradient>`;
  },
  // skřet s pytlem na zádech
  goblin(x, y, s = 1, { dir = 1, walk = 0, sack = true, shaman = false } = {}) {
    const bob = Math.abs(Math.sin(walk)) * 4, step = Math.sin(walk) * 8;
    return `<g transform="translate(${x} ${y - bob}) scale(${s * dir} ${s})" stroke="${this.ink}" stroke-width="3">
      <line x1="-6" y1="-14" x2="${-10 + step}" y2="0" stroke-width="5"/><line x1="6" y1="-14" x2="${10 - step}" y2="0" stroke-width="5"/>
      <path d="M -16 -16 Q -18 -46 4 -48 Q 20 -46 18 -16 Z" fill="#5a6b2c"/>
      ${sack ? `<path d="M -40 -50 Q -46 -20 -20 -14 Q 2 -20 -6 -48 Q -22 -60 -40 -50 Z" fill="#b89b6a"/><path d="M -30 -56 l 6 -8 l 6 8" fill="none"/>` : ''}
      <circle cx="10" cy="-58" r="14" fill="#7d9440"/>
      <path d="M 20 -62 L 40 -72 L 22 -54 Z" fill="#7d9440"/><path d="M 0 -62 L -14 -76 L 2 -54 Z" fill="#7d9440"/>
      <circle cx="16" cy="-60" r="2.5" fill="#f2d24a" stroke="none"/>
      ${shaman ? `<path d="M 0 -44 q 10 10 20 0" fill="none" stroke="#efe2c4" stroke-width="4" stroke-dasharray="4 3"/>` : ''}
    </g>`;
  },
  sack(x, y, s = 1, fill = '#c9ab78') {
    return `<g transform="translate(${x} ${y}) scale(${s})" stroke="${this.ink}" stroke-width="3">
      <path d="M -26 0 Q -34 -40 -10 -52 L 10 -52 Q 34 -40 26 0 Z" fill="${fill}"/>
      <path d="M -10 -52 Q 0 -62 10 -52" fill="none"/><path d="M -12 -48 L 12 -48" stroke-width="4"/></g>`;
  },
  grass(y, seed = 5, color = '#1f3a24') {
    let g = '';
    for (let i = 0; i < 60; i++) {
      const x = this.rand(i + seed) * 1280, h = 8 + this.rand(i * 2 + seed) * 10;
      g += `<path d="M ${x.toFixed(0)} ${y} l 3 ${-h.toFixed(0)} l 3 ${h.toFixed(0)} l 3 ${-(h * 0.7).toFixed(0)} l 3 ${(h * 0.7).toFixed(0)}" stroke="${color}" stroke-width="2" fill="none"/>`;
    }
    return g;
  },
});
