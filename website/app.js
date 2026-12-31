const COVERS = [
  { file: 'cover_01.svg', title: 'Midnight Jade', artist: 'Korda Session 01' },
  { file: 'cover_02.svg', title: 'Cobalt Signal', artist: 'F. Cocconi Lab' },
  { file: 'cover_03.svg', title: 'Dieter Form', artist: 'Modular 68' },
  { file: 'cover_04.svg', title: 'Chrome Type-II', artist: 'Analog Pulse' },
  { file: 'cover_05.svg', title: 'Velvet Wave', artist: 'Sur Stereo' },
  { file: 'cover_06.svg', title: 'Solaris 808', artist: 'Norte FM' },
  { file: 'cover_07.svg', title: 'Amber Static', artist: 'Nocturne FM' },
  { file: 'cover_08.svg', title: 'Arctic Mono', artist: 'Nordic Room' },
  { file: 'cover_09.svg', title: 'Crimson Groove', artist: 'Vinilo 33' },
  { file: 'cover_10.svg', title: 'Deep Horizon', artist: 'Orbital 9' },
  { file: 'cover_11.svg', title: 'Emerald Dub', artist: 'Korda Lab' },
  { file: 'cover_12.svg', title: 'Obsidian Gold', artist: 'Studio Zero' },
];

// 1. Cursor-reactive glitter highlight
const glitterEls = Array.from(document.querySelectorAll('[data-glitter]'));
window.addEventListener('pointermove', (e) => {
  for (const el of glitterEls) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    el.style.setProperty('--mx', `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}%`);
    el.style.setProperty('--my', `${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`);
  }
});

// 2. Scroll reveal sections
const observer = new IntersectionObserver(
  (entries) => {
    entries.forEach((en) => {
      if (en.isIntersecting) en.target.classList.add('visible');
    });
  },
  { threshold: 0.14 },
);
document.querySelectorAll('.reveal').forEach((el) => observer.observe(el));

// 2b. Hero MP3 Startup Boot-Zoom Sequence (re-playable)
const heroBootEl = document.getElementById('heroBootOverlay');
const heroOledTop = document.getElementById('heroOledTop');
let bootTimers = [];
function playHeroBootZoom() {
  if (!heroBootEl) return;
  bootTimers.forEach((t) => clearTimeout(t));
  bootTimers = [];
  heroBootEl.classList.remove('hidden', 'zoom', 'running');
  void heroBootEl.offsetWidth;
  heroBootEl.classList.add('running');
  bootTimers.push(setTimeout(() => heroBootEl.classList.add('zoom'), 1050));
  bootTimers.push(setTimeout(() => heroBootEl.classList.add('hidden'), 1560));
}
if (heroBootEl) {
  playHeroBootZoom();
  heroBootEl.addEventListener('click', () => {
    heroBootEl.classList.add('zoom');
    setTimeout(() => heroBootEl.classList.add('hidden'), 480);
  });
}
if (heroOledTop) {
  heroOledTop.addEventListener('click', playHeroBootZoom);
}

// 3. Hero Dual 3D Cover Carousel (Viewport + Inside KORDA MP3 Screen)
const flowEl = document.getElementById('flow');
const innerEl = document.getElementById('innerStage');
const innerTitle = document.getElementById('innerTitle');
const innerArtist = document.getElementById('innerArtist');

if (flowEl && innerEl) {
  const outerCards = COVERS.map((c) => {
    const d = document.createElement('div');
    d.className = 'flow-card';
    d.innerHTML = `<img src="./assets/covers/${c.file}" alt="${c.title}" />`;
    flowEl.appendChild(d);
    return d;
  });

  const innerCards = COVERS.map((c) => {
    const d = document.createElement('div');
    d.className = 'inner-card';
    d.innerHTML = `<img src="./assets/covers/${c.file}" alt="${c.title}" />`;
    innerEl.appendChild(d);
    return d;
  });

  let idx = 0;
  const layout = () => {
    const n = COVERS.length;
    const spread = window.innerWidth <= 520 ? 116 : 158;
    COVERS.forEach((c, i) => {
      let d = i - idx;
      if (d > n / 2) d -= n;
      if (d < -n / 2) d += n;
      const absD = Math.abs(d);

      outerCards[i].style.opacity = absD > 4 ? '0' : String(Math.max(0.18, 0.92 - absD * 0.16));
      outerCards[i].style.transform = `translate(-50%, -50%) translate3d(${d * spread}px, 0, ${-absD * 80 - (absD < 1.1 ? 180 : 0)}px) rotateY(${Math.max(-52, Math.min(52, -d * 24))}deg)`;

      innerCards[i].style.opacity = absD > 2 ? '0' : String(d === 0 ? 1 : 0.48);
      innerCards[i].style.zIndex = String(10 - Math.round(absD));
      innerCards[i].style.transform = `translateX(${d * 58}px) scale(${d === 0 ? 1 : Math.max(0.68, 0.86 - absD * 0.08)}) rotateY(${Math.max(-35, Math.min(35, -d * 20))}deg)`;
    });
    if (innerTitle) innerTitle.textContent = COVERS[idx].title;
    if (innerArtist) innerArtist.textContent = COVERS[idx].artist;
  };
  layout();
  window.addEventListener('resize', layout, { passive: true });
  setInterval(() => {
    idx = (idx + 1) % COVERS.length;
    layout();
  }, 2400);
}

// 4. Optional Live Synth Audio Demo in Hero
const heroAudioBtn = document.getElementById('heroAudioBtn');
let actx = null;
let playingDemo = false;
let chordInt = null;
const CHORDS = [
  [130.81, 196.0, 246.94, 329.63],
  [146.83, 220.0, 261.63, 349.23],
  [164.81, 246.94, 293.66, 392.0],
];
let cIdx = 0;

const playChord = () => {
  if (!actx || !playingDemo) return;
  const now = actx.currentTime;
  const freqs = CHORDS[cIdx % CHORDS.length];
  cIdx++;
  freqs.forEach((f, i) => {
    const osc = actx.createOscillator();
    osc.type = i === 0 ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(f, now);
    const g = actx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.06, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 1.45);
    osc.connect(g);
    g.connect(actx.destination);
    osc.start(now);
    osc.stop(now + 1.5);
  });
};

if (heroAudioBtn) {
  heroAudioBtn.addEventListener('click', async () => {
    if (!actx) actx = new AudioContext();
    if (actx.state === 'suspended') await actx.resume();
    playingDemo = !playingDemo;
    if (playingDemo) {
      heroAudioBtn.innerHTML = '&#10074;&#10074; Pausar Synth Demo';
      playChord();
      chordInt = setInterval(playChord, 1500);
    } else {
      heroAudioBtn.innerHTML = '&#9654; Probar Synth Demo';
      clearInterval(chordInt);
    }
  });
}

// 5. Sticky 3D Scroll Hardware Tour (Responsive Mobile + Desktop)
const tourEl = document.getElementById('tour');
const tourMp3 = document.getElementById('tourMp3');
const tourTitle = document.getElementById('tourScreenTitle');
const tourMenu = document.getElementById('tourModeMenu');
const tourRemix = document.getElementById('tourModeRemix');
const tourMenuRows = Array.from(document.querySelectorAll('#tourModeMenu .tm-row'));
const tourWheelTicks = document.querySelector('#tourWheel .wheel-ticks');
const tourSteps = Array.from(document.querySelectorAll('#tourSteps span'));
const lineA = document.getElementById('lineA');
const lineB = document.getElementById('lineB');
const lineC = document.getElementById('lineC');
const dotA = document.getElementById('dotA');
const dotB = document.getElementById('dotB');
const dotC = document.getElementById('dotC');
const callA = document.getElementById('calloutA');
const callB = document.getElementById('calloutB');
const callC = document.getElementById('calloutC');

let tourRaf = 0;
const renderScrollTour = () => {
  tourRaf = 0;
  if (!tourEl || !tourMp3) return;
  const isMobile = window.innerWidth <= 860;
  const r = tourEl.getBoundingClientRect();
  const total = Math.max(1, tourEl.offsetHeight - window.innerHeight);
  const p = Math.max(0, Math.min(1, -r.top / total));

  // Smooth full S-curve 3D showcase turn that sweeps cleanly and settles dead-center (0deg) on Cassette VU
  const baseScale = isMobile ? (window.innerHeight < 720 ? 0.78 : 0.86) : 0.90;
  const scale = baseScale + Math.sin(p * Math.PI) * (isMobile ? 0.06 : 0.12);
  const ry = Math.sin(p * Math.PI * 2) * (isMobile ? 16 : 20);
  const rx = Math.sin(p * Math.PI) * 5;
  tourMp3.style.transform = `perspective(1000px) rotateY(${ry.toFixed(2)}deg) rotateX(${rx.toFixed(2)}deg) scale(${scale.toFixed(3)})`;

  if (tourWheelTicks) {
    tourWheelTicks.style.transform = `rotate(${(p * 360).toFixed(1)}deg)`;
  }

  // Highlight active menu row before switching into Remix Lab
  const inRemix = p >= 0.58;
  if (!inRemix && tourMenuRows.length > 0) {
    const activeIdx = Math.min(tourMenuRows.length - 1, Math.floor((p / 0.58) * tourMenuRows.length));
    tourMenuRows.forEach((row, idx) => row.classList.toggle('active', idx === activeIdx));
  }

  // Mobile single-card step indicator (0 -> 01 Fusion, 1 -> 02 Wheel, 2 -> 03 Remix Lab)
  const mobileStep = p < 0.34 ? 0 : p < 0.64 ? 1 : 2;
  if (callA) callA.classList.toggle('mobile-active', mobileStep === 0);
  if (callB) callB.classList.toggle('mobile-active', mobileStep === 1);
  if (callC) callC.classList.toggle('mobile-active', mobileStep === 2);
  tourSteps.forEach((el, idx) => el.classList.toggle('active', idx === mobileStep));

  // Desktop SVG callout lines
  const pA = Math.max(0, Math.min(1, (p - 0.10) / 0.22));
  const pB = Math.max(0, Math.min(1, (p - 0.36) / 0.22));
  const pC = Math.max(0, Math.min(1, (p - 0.64) / 0.22));

  if (lineA) lineA.style.strokeDashoffset = String(420 * (1 - pA));
  if (dotA) dotA.style.opacity = String(pA > 0.05 ? 1 : 0);
  if (callA) callA.classList.toggle('show', !isMobile && pA > 0.55);

  if (lineB) lineB.style.strokeDashoffset = String(420 * (1 - pB));
  if (dotB) dotB.style.opacity = String(pB > 0.05 ? 1 : 0);
  if (callB) callB.classList.toggle('show', !isMobile && pB > 0.55);

  if (lineC) lineC.style.strokeDashoffset = String(420 * (1 - pC));
  if (dotC) dotC.style.opacity = String(pC > 0.05 ? 1 : 0);
  if (callC) callC.classList.toggle('show', !isMobile && pC > 0.55);

  if (tourMenu) tourMenu.classList.toggle('active', !inRemix);
  if (tourRemix) tourRemix.classList.toggle('active', inRemix);
  if (tourTitle) tourTitle.textContent = inRemix ? 'Remix Lab' : 'KORDA MP3';
};

const onScrollTour = () => {
  if (!tourRaf) tourRaf = requestAnimationFrame(renderScrollTour);
};
window.addEventListener('scroll', onScrollTour, { passive: true });
window.addEventListener('resize', onScrollTour, { passive: true });
renderScrollTour();

// 6. Interactive 7-Finish Customiser + Live Circular Wheel
const customDevice = document.getElementById('customDevice');
const finishBadge = document.getElementById('finishBadge');
const chips = Array.from(document.querySelectorAll('#finishChips .chip'));
let pauseAuto = 0;

const pickFinish = (btn) => {
  const f = btn.getAttribute('data-finish');
  if (!f || !customDevice) return;
  chips.forEach((c) => c.classList.toggle('active', c === btn));
  customDevice.className = `korda-mp3 custom-mp3 finish-${f}`;
  if (finishBadge) finishBadge.textContent = f.toUpperCase();
};

chips.forEach((btn) => {
  btn.addEventListener('click', () => {
    pauseAuto = Date.now() + 8000;
    pickFinish(btn);
  });
});

setInterval(() => {
  if (Date.now() < pauseAuto || chips.length === 0) return;
  const idx = chips.findIndex((c) => c.classList.contains('active'));
  pickFinish(chips[(idx + 1) % chips.length]);
}, 3200);

const demoRows = [
  'Remix & Slowed Lab',
  'Tocadiscos Vinilo',
  'Tu Sintonía (Radar)',
  'Carátulas 3D',
  'Ecualizador 5B',
  'Acabados & Chasis',
];
let demoCursor = 0;
const demoMenuEl = document.getElementById('demoMenu');
const demoWheelEl = document.getElementById('demoWheel');

const renderMenu = () => {
  if (!demoMenuEl) return;
  demoMenuEl.innerHTML = '';
  demoRows.forEach((label, i) => {
    const row = document.createElement('div');
    row.className = `dm-row${i === demoCursor ? ' active' : ''}`;
    row.innerHTML = `<span>${label}</span><span>&#8250;</span>`;
    row.addEventListener('click', () => {
      demoCursor = i;
      renderMenu();
    });
    demoMenuEl.appendChild(row);
  });
};
renderMenu();

if (demoWheelEl) {
  demoWheelEl.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      demoCursor = (demoCursor + (e.deltaY > 0 ? 1 : -1) + demoRows.length) % demoRows.length;
      renderMenu();
    },
    { passive: false },
  );

  let lastAng = null;
  let accum = 0;
  demoWheelEl.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.wheel-center')) {
      demoCursor = (demoCursor + 1) % demoRows.length;
      renderMenu();
      return;
    }
    demoWheelEl.setPointerCapture(e.pointerId);
    const r = demoWheelEl.getBoundingClientRect();
    lastAng = Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2));
    accum = 0;
  });
  demoWheelEl.addEventListener('pointermove', (e) => {
    if (lastAng === null) return;
    const r = demoWheelEl.getBoundingClientRect();
    const ang = Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2));
    let da = ang - lastAng;
    if (da > Math.PI) da -= Math.PI * 2;
    if (da < -Math.PI) da += Math.PI * 2;
    lastAng = ang;
    accum += da;
    if (Math.abs(accum) >= 0.3) {
      const step = accum > 0 ? 1 : -1;
      accum = 0;
      demoCursor = (demoCursor + step + demoRows.length) % demoRows.length;
      renderMenu();
    }
  });
  demoWheelEl.addEventListener('pointerup', () => {
    lastAng = null;
  });
}

// 7. Real App Screenshots Gallery + Lightbox
const SHOTS = [
  {
    src: './assets/screenshots/home-handheld.png',
    alt: 'Pantalla de inicio visual de Korda v1.5.1',
    orientation: 'portrait',
    tag: 'Home Studio Fusion',
    title: 'Inicio visual con hero dinámico',
    desc: 'Tarjeta Hero de reproducción activa (o portadas en abanico 3D cuando está en espera), grilla de descubrimiento, decks analógicos y mini-reproductor flotante tintado según la carátula.',
    badges: ['Color dinámico', 'Rueda 120 FPS', '0-Login'],
  },
  {
    src: './assets/screenshots/now-playing.png',
    alt: 'Pantalla Reproduciendo con Waveform Scrubber interactivo',
    orientation: 'portrait',
    tag: 'Reproducción inmersiva',
    title: 'Now Playing con Waveform Scrubber',
    desc: 'Forma de onda HiDPI en canvas con tooltip flotante al deslizar, botón Play/Pausa squircle, halo reactivo a graves, gestos táctiles para cambiar pista y vista previa de letra sincronizada.',
    badges: ['Waveform real', 'Gestos táctiles', 'SponsorBlock'],
  },
  {
    src: './assets/screenshots/remix-lab.png',
    alt: 'Remix & Slowed Lab con preset Slowed + Reverb y Bucle A-B',
    orientation: 'portrait',
    tag: 'Exclusivo · Atajo R',
    title: 'Remix & Slowed Lab en vivo',
    desc: 'Cambia velocidad (0.50×–1.75×), Pitch fijo/vivo, Reverb espacial y filtro Lo-Fi con 6 presets de un toque y Bucle A–B visual para repetir fragmentos exactos.',
    badges: ['Slowed + Reverb', 'Nightcore / 432 Hz', 'Bucle A–B'],
  },
  {
    src: './assets/screenshots/mobile-amplia.png',
    alt: 'Modo Amplia en móvil con rueda plegada y barra inferior',
    orientation: 'portrait',
    tag: 'Experiencia móvil',
    title: 'Modo Amplia con barra Liquid Glass',
    desc: 'Toca “Amplia” para plegar la rueda y aprovechar toda la pantalla del celular con navegación inferior de 4 pestañas, scroll instantáneo y mini-player flotante.',
    badges: ['Rueda plegable', 'Android WebView 120 FPS', 'Scroll fluido'],
  },
  {
    src: './assets/screenshots/desktop-split.png',
    alt: 'Vista PC Split con Panel Estudio y Espectro RTA de 24 bandas',
    orientation: 'landscape',
    tag: 'Escritorio Windows · SPLIT',
    title: 'Panel Estudio con Espectro RTA',
    desc: 'Alterna la bahía derecha entre la rueda táctil y un panel de estudio con Cola Multi-Lista, Letras sincronizadas en vivo y analizador de espectro estéreo de 24 bandas.',
    badges: ['1080×690 Split', 'Espectro RTA 24B', 'Multi-Cola'],
  },
  {
    src: './assets/screenshots/vinyl-deck.png',
    alt: 'Tocadiscos Vinilo 33 RPM girando con brazo animado',
    orientation: 'portrait',
    tag: 'Deck analógico',
    title: 'Tocadiscos Vinilo 33 RPM',
    desc: 'Disco giratorio con microsurcos especulares, etiqueta de portada en el centro, brazo animado sincronizado con Play/Pausa y visualizador de onda en tiempo real.',
    badges: ['33 RPM real', 'Brazo animado', 'Color dinámico'],
  },
];

// Preload all real screenshots so Lightbox switching is instantaneous
SHOTS.forEach((s) => {
  const pre = new Image();
  pre.src = s.src;
});

let shotIdx = 0;
const galleryFrame = document.getElementById('galleryFrame');
const galleryImg = document.getElementById('galleryImg');
const galleryTag = document.getElementById('galleryTag');
const galleryTitle = document.getElementById('galleryTitle');
const galleryDesc = document.getElementById('galleryDesc');
const galleryBadges = document.getElementById('galleryBadges');
const galleryCount = document.getElementById('galleryCount');
const galleryTabs = Array.from(document.querySelectorAll('#galleryTabs .gtab'));
const galleryThumbs = Array.from(document.querySelectorAll('#galleryThumbs .gthumb'));

const renderShot = (idx) => {
  const safe = (idx + SHOTS.length) % SHOTS.length;
  shotIdx = safe;
  const s = SHOTS[safe];
  if (galleryFrame) {
    galleryFrame.className = `shot-frame ${s.orientation}`;
  }
  if (galleryImg) {
    galleryImg.src = s.src;
    galleryImg.alt = s.alt;
  }
  if (galleryTag) galleryTag.textContent = s.tag;
  if (galleryTitle) galleryTitle.textContent = s.title;
  if (galleryDesc) galleryDesc.textContent = s.desc;
  if (galleryCount) galleryCount.textContent = `${safe + 1} / ${SHOTS.length}`;
  if (galleryBadges) {
    galleryBadges.innerHTML = s.badges.map((b) => `<span>${b}</span>`).join('');
  }
  galleryTabs.forEach((b, i) => {
    const active = i === safe;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', String(active));
  });
  galleryThumbs.forEach((b, i) => b.classList.toggle('active', i === safe));
};

galleryTabs.forEach((b) => {
  b.addEventListener('click', () => renderShot(Number(b.getAttribute('data-shot') || 0)));
});
galleryThumbs.forEach((b) => {
  b.addEventListener('click', () => renderShot(Number(b.getAttribute('data-shot') || 0)));
});
document.getElementById('galleryPrev')?.addEventListener('click', () => renderShot(shotIdx - 1));
document.getElementById('galleryNext')?.addEventListener('click', () => renderShot(shotIdx + 1));

// Lightbox
const lightbox = document.getElementById('lightbox');
const lbImg = document.getElementById('lbImg');
const lbCaption = document.getElementById('lbCaption');
const openLightbox = (idx) => {
  const safe = (idx + SHOTS.length) % SHOTS.length;
  shotIdx = safe;
  const s = SHOTS[safe];
  if (!lightbox || !lbImg || !s) return;
  lbImg.src = s.src;
  lbImg.alt = s.alt;
  if (lbCaption) lbCaption.textContent = `${s.title} — ${s.tag} (${safe + 1}/${SHOTS.length})`;
  lightbox.hidden = false;
};
const closeLightbox = () => {
  if (lightbox) lightbox.hidden = true;
};
const stepLightbox = (delta) => {
  renderShot(shotIdx + delta);
  openLightbox(shotIdx);
};
galleryFrame?.addEventListener('click', () => openLightbox(shotIdx));
document.querySelectorAll('[data-open-shot]').forEach((el) => {
  el.addEventListener('click', () => openLightbox(Number(el.getAttribute('data-open-shot') || 0)));
});
document.getElementById('lbClose')?.addEventListener('click', closeLightbox);
document.getElementById('lbPrev')?.addEventListener('click', () => stepLightbox(-1));
document.getElementById('lbNext')?.addEventListener('click', () => stepLightbox(1));
lightbox?.addEventListener('click', (e) => {
  if (e.target === lightbox) closeLightbox();
});
window.addEventListener('keydown', (e) => {
  if (lightbox && !lightbox.hidden) {
    if (e.key === 'Escape') closeLightbox();
    else if (e.key === 'ArrowRight') stepLightbox(1);
    else if (e.key === 'ArrowLeft') stepLightbox(-1);
  }
});
