const COVERS = [
  { file: 'cover_01.svg', title: 'Midnight Jade', artist: 'Korda Session 01' },
  { file: 'cover_02.svg', title: 'Cobalt Signal', artist: 'F. Cocconi Lab' },
  { file: 'cover_03.svg', title: 'Dieter Form', artist: 'Modular 68' },
  { file: 'cover_04.svg', title: 'Chrome Type-II', artist: 'Analog Pulse' },
  { file: 'cover_05.svg', title: 'Velvet Wave', artist: 'Sur Stereo' },
  { file: 'cover_06.svg', title: 'Solaris 808', artist: 'Norte FM' },
  { file: 'cover_07.svg', title: 'Amber Static', artist: 'Cinta Roja' },
  { file: 'cover_08.svg', title: 'Arctic Mono', artist: 'Nordic Room' },
  { file: 'cover_09.svg', title: 'Crimson Groove', artist: 'Vinilo 33' },
  { file: 'cover_10.svg', title: 'Deep Horizon', artist: 'Orbital 9' },
  { file: 'cover_11.svg', title: 'Emerald Dub', artist: 'Korda Tape' },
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
    COVERS.forEach((c, i) => {
      let d = i - idx;
      if (d > n / 2) d -= n;
      if (d < -n / 2) d += n;
      const absD = Math.abs(d);

      outerCards[i].style.opacity = absD > 4 ? '0' : String(Math.max(0.18, 0.92 - absD * 0.16));
      outerCards[i].style.transform = `translate(-50%, -50%) translate3d(${d * 158}px, 0, ${-absD * 80 - (absD < 1.1 ? 180 : 0)}px) rotateY(${Math.max(-52, Math.min(52, -d * 24))}deg)`;

      innerCards[i].style.opacity = absD > 2 ? '0' : String(d === 0 ? 1 : 0.48);
      innerCards[i].style.zIndex = String(10 - Math.round(absD));
      innerCards[i].style.transform = `translateX(${d * 58}px) scale(${d === 0 ? 1 : Math.max(0.68, 0.86 - absD * 0.08)}) rotateY(${Math.max(-35, Math.min(35, -d * 20))}deg)`;
    });
    if (innerTitle) innerTitle.textContent = COVERS[idx].title;
    if (innerArtist) innerArtist.textContent = COVERS[idx].artist;
  };
  layout();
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

// 5. Sticky 3D Scroll Hardware Tour
const tourEl = document.getElementById('tour');
const tourMp3 = document.getElementById('tourMp3');
const tourTitle = document.getElementById('tourScreenTitle');
const tourMenu = document.getElementById('tourModeMenu');
const tourTape = document.getElementById('tourModeTape');
const lineA = document.getElementById('lineA');
const lineB = document.getElementById('lineB');
const lineC = document.getElementById('lineC');
const dotA = document.getElementById('dotA');
const dotB = document.getElementById('dotB');
const dotC = document.getElementById('dotC');
const callA = document.getElementById('calloutA');
const callB = document.getElementById('calloutB');
const callC = document.getElementById('calloutC');

const onScrollTour = () => {
  if (!tourEl || !tourMp3) return;
  const r = tourEl.getBoundingClientRect();
  const total = Math.max(1, tourEl.offsetHeight - window.innerHeight);
  const p = Math.max(0, Math.min(1, -r.top / total));

  const scale = 0.88 + Math.sin(p * Math.PI) * 0.14;
  const ry = (p - 0.5) * 20;
  tourMp3.style.transform = `scale(${scale.toFixed(3)}) perspective(900px) rotateY(${ry.toFixed(2)}deg)`;

  const pA = Math.max(0, Math.min(1, (p - 0.10) / 0.22));
  const pB = Math.max(0, Math.min(1, (p - 0.36) / 0.22));
  const pC = Math.max(0, Math.min(1, (p - 0.64) / 0.22));

  if (lineA) lineA.style.strokeDashoffset = String(420 * (1 - pA));
  if (dotA) dotA.style.opacity = String(pA > 0.05 ? 1 : 0);
  if (callA) callA.classList.toggle('show', pA > 0.55);

  if (lineB) lineB.style.strokeDashoffset = String(420 * (1 - pB));
  if (dotB) dotB.style.opacity = String(pB > 0.05 ? 1 : 0);
  if (callB) callB.classList.toggle('show', pB > 0.55);

  if (lineC) lineC.style.strokeDashoffset = String(420 * (1 - pC));
  if (dotC) dotC.style.opacity = String(pC > 0.05 ? 1 : 0);
  if (callC) callC.classList.toggle('show', pC > 0.55);

  const inTape = p > 0.6;
  if (tourMenu) tourMenu.classList.toggle('active', !inTape);
  if (tourTape) tourTape.classList.toggle('active', inTape);
  if (tourTitle) tourTitle.textContent = inTape ? 'Estudio Cassette' : 'KORDA MP3';
};
window.addEventListener('scroll', onScrollTour, { passive: true });
onScrollTour();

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
  'Estudio Cassette & VU',
  'Tu Sintonía (Radar)',
  'Carátulas 3D',
  'Trueno · Radio Gratis',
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

// 7. Live Stereo VU Needles Animation in Feature Card
const vuL = document.getElementById('vuL');
const vuR = document.getElementById('vuR');
let tv = 0;
setInterval(() => {
  tv += 0.16;
  const l = -24 + (Math.sin(tv * 1.9) * 0.5 + 0.5) * 42 + Math.sin(tv * 5.3) * 8;
  const r = -24 + (Math.cos(tv * 1.7) * 0.5 + 0.5) * 40 + Math.cos(tv * 4.9) * 9;
  if (vuL) vuL.style.transform = `rotate(${l.toFixed(1)}deg)`;
  if (vuR) vuR.style.transform = `rotate(${r.toFixed(1)}deg)`;
}, 110);
