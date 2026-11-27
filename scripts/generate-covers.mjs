import fs from 'node:fs';
import path from 'node:path';

export const COVER_SPECS = [
  { file: 'cover_01.svg', title: 'Midnight Jade', artist: 'Korda Session 01', a: '#072227', b: '#2be8b0', c: '#38bdf8', motif: 'rings' },
  { file: 'cover_02.svg', title: 'Cobalt Signal', artist: 'F. Cocconi Lab', a: '#08112e', b: '#38bdf8', c: '#818cf8', motif: 'horizon' },
  { file: 'cover_03.svg', title: 'Dieter Form', artist: 'Modular 68', a: '#ece9e2', b: '#ff5722', c: '#17191d', motif: 'bauhaus' },
  { file: 'cover_04.svg', title: 'Chrome Type-II', artist: 'Analog Pulse', a: '#1c120d', b: '#f5a655', c: '#ff6b4a', motif: 'reels' },
  { file: 'cover_05.svg', title: 'Velvet Wave', artist: 'Sur Stereo', a: '#210a1e', b: '#f472b6', c: '#38bdf8', motif: 'wave' },
  { file: 'cover_06.svg', title: 'Solaris 808', artist: 'Norte FM', a: '#0b1812', b: '#34d399', c: '#facc15', motif: 'prism' },
  { file: 'cover_07.svg', title: 'Amber Static', artist: 'Cinta Roja', a: '#1f1108', b: '#fb923c', c: '#fef08a', motif: 'rings' },
  { file: 'cover_08.svg', title: 'Arctic Mono', artist: 'Nordic Room', a: '#0f172a', b: '#e2e8f0', c: '#38bdf8', motif: 'bauhaus' },
  { file: 'cover_09.svg', title: 'Crimson Groove', artist: 'Vinilo 33', a: '#290710', b: '#fb7185', c: '#f59e0b', motif: 'reels' },
  { file: 'cover_10.svg', title: 'Deep Horizon', artist: 'Orbital 9', a: '#050b1f', b: '#22d3ee', c: '#a78bfa', motif: 'horizon' },
  { file: 'cover_11.svg', title: 'Emerald Dub', artist: 'Korda Tape', a: '#062119', b: '#10b981', c: '#a7f3d0', motif: 'wave' },
  { file: 'cover_12.svg', title: 'Obsidian Gold', artist: 'Studio Zero', a: '#0d0d11', b: '#fbbf24', c: '#f4f4f5', motif: 'prism' },
];

function renderCoverSvg(s, idx) {
  const num = String(idx + 1).padStart(2, '0');
  let artwork = '';
  if (s.motif === 'rings') {
    artwork = `
      <circle cx="200" cy="185" r="118" fill="none" stroke="${s.b}" stroke-width="3" stroke-opacity="0.7"/>
      <circle cx="200" cy="185" r="82" fill="none" stroke="${s.c}" stroke-width="2.5" stroke-opacity="0.8"/>
      <circle cx="200" cy="185" r="46" fill="url(#orb)" />
      <circle cx="200" cy="185" r="14" fill="${s.a}" />
    `;
  } else if (s.motif === 'horizon') {
    artwork = `
      <circle cx="200" cy="150" r="78" fill="url(#orb)"/>
      <rect x="40" y="185" width="320" height="3" fill="${s.a}"/>
      <rect x="40" y="200" width="320" height="4" fill="${s.a}"/>
      <rect x="40" y="218" width="320" height="5" fill="${s.a}"/>
      <path d="M20 260 L120 205 L200 245 L295 190 L380 260 Z" fill="${s.c}" fill-opacity="0.45"/>
    `;
  } else if (s.motif === 'bauhaus') {
    const fg = s.a === '#ece9e2' ? '#17191d' : '#eef4ff';
    artwork = `
      <rect x="64" y="64" width="136" height="136" rx="18" fill="${s.b}"/>
      <circle cx="244" cy="144" r="76" fill="${s.c}" fill-opacity="0.9"/>
      <circle cx="244" cy="144" r="24" fill="${s.a}"/>
      <line x1="64" y1="252" x2="336" y2="252" stroke="${fg}" stroke-width="5"/>
      <circle cx="96" cy="252" r="10" fill="${s.b}"/>
    `;
  } else if (s.motif === 'reels') {
    artwork = `
      <rect x="52" y="100" width="296" height="168" rx="22" fill="${s.c}" fill-opacity="0.16" stroke="${s.b}" stroke-width="3"/>
      <circle cx="135" cy="184" r="46" fill="${s.a}" stroke="${s.b}" stroke-width="4"/>
      <circle cx="265" cy="184" r="46" fill="${s.a}" stroke="${s.c}" stroke-width="4"/>
      <circle cx="135" cy="184" r="14" fill="${s.b}"/>
      <circle cx="265" cy="184" r="14" fill="${s.c}"/>
      <line x1="135" y1="138" x2="265" y2="138" stroke="${s.b}" stroke-width="2" stroke-opacity="0.6"/>
    `;
  } else if (s.motif === 'wave') {
    artwork = `
      <path d="M0 190 Q100 100 200 185 T400 185 L400 400 L0 400 Z" fill="${s.b}" fill-opacity="0.26"/>
      <path d="M0 220 Q110 130 210 210 T400 200" fill="none" stroke="${s.b}" stroke-width="4"/>
      <path d="M0 245 Q120 165 220 235 T400 225" fill="none" stroke="${s.c}" stroke-width="3"/>
      <circle cx="290" cy="108" r="34" fill="url(#orb)"/>
    `;
  } else {
    artwork = `
      <polygon points="200,62 322,262 78,262" fill="none" stroke="${s.b}" stroke-width="4"/>
      <polygon points="200,98 288,244 112,244" fill="url(#orb)" fill-opacity="0.82"/>
      <line x1="30" y1="196" x2="200" y2="156" stroke="#ffffff" stroke-width="3" stroke-opacity="0.8"/>
      <line x1="200" y1="156" x2="375" y2="130" stroke="${s.b}" stroke-width="3"/>
      <line x1="200" y1="164" x2="375" y2="184" stroke="${s.c}" stroke-width="3"/>
    `;
  }

  const labelColor = s.a === '#ece9e2' ? '#17191d' : '#f4f7ff';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${s.a}"/>
      <stop offset="100%" stop-color="${s.c}" stop-opacity="0.28"/>
    </linearGradient>
    <linearGradient id="orb" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${s.b}"/>
      <stop offset="100%" stop-color="${s.c}"/>
    </linearGradient>
  </defs>
  <rect width="400" height="400" fill="${s.a}"/>
  <rect width="400" height="400" fill="url(#bg)"/>
  ${artwork}
  <text x="28" y="344" fill="${labelColor}" font-family="sans-serif" font-weight="800" font-size="22">${s.title}</text>
  <text x="28" y="370" fill="${labelColor}" fill-opacity="0.68" font-family="monospace" font-size="13">KORDA // TAPE ${num}</text>
</svg>`;
}

const dirs = [
  path.resolve('public/assets/covers'),
  path.resolve('website/assets/covers'),
];
for (const d of dirs) fs.mkdirSync(d, { recursive: true });

COVER_SPECS.forEach((spec, idx) => {
  const svg = renderCoverSvg(spec, idx);
  for (const d of dirs) {
    fs.writeFileSync(path.join(d, spec.file), svg, 'utf8');
  }
});

console.log(`Generated ${COVER_SPECS.length} original KORDA SVG covers in public/ and website/.`);
