import type { KordaSkin } from './skins';

export interface DynamicTone {
  accent: string;
  accentAlt: string;
  onAccent: string;
  vuGlow: string;
  tintSurface: string;
}

const CURATED_HUES: number[] = [162, 200, 262, 338, 28, 190, 285, 45];
const toneCache = new Map<string, DynamicTone>();

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  h /= 6;
  return [h * 360, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = l - c / 2;
  let rn = 0;
  let gn = 0;
  let bn = 0;
  if (hn < 60) {
    rn = c;
    gn = x;
  } else if (hn < 120) {
    rn = x;
    gn = c;
  } else if (hn < 180) {
    gn = c;
    bn = x;
  } else if (hn < 240) {
    gn = x;
    bn = c;
  } else if (hn < 300) {
    rn = x;
    bn = c;
  } else {
    rn = c;
    bn = x;
  }
  return [
    Math.round((rn + m) * 255),
    Math.round((gn + m) * 255),
    Math.round((bn + m) * 255),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const h = (n: number) => clamp(n, 0, 255).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

function relativeLuminance(r: number, g: number, b: number): number {
  const ch = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}

function buildToneFromHue(hue: number, rawSat = 0.74, rawLight = 0.64): DynamicTone {
  const h = ((Math.round(hue) % 360) + 360) % 360;
  const s = clamp(rawSat, 0.62, 0.9);
  const l = clamp(rawLight, 0.58, 0.72);
  const altH = (h + 28) % 360;

  const [r, g, b] = hslToRgb(h, s, l);
  const [ar, ag, ab] = hslToRgb(altH, clamp(s * 0.96, 0.6, 0.9), clamp(l + 0.03, 0.58, 0.75));
  const lum = relativeLuminance(r, g, b);

  return {
    accent: rgbToHex(r, g, b),
    accentAlt: rgbToHex(ar, ag, ab),
    onAccent: lum > 0.36 ? '#041019' : '#ffffff',
    vuGlow: `hsla(${h}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%, 0.30)`,
    tintSurface: `hsla(${h}, 38%, 14%, 0.84)`,
  };
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function deriveFallbackTone(seed: string): DynamicTone {
  const idx = hashSeed(seed) % CURATED_HUES.length;
  return buildToneFromHue(CURATED_HUES[idx], 0.76, 0.64);
}

function extractToneFromImageData(data: Uint8ClampedArray): DynamicTone | null {
  let bestScore = -1;
  let bestHue = 162;
  let bestSat = 0.72;
  let bestLight = 0.64;

  // Weighted hue buckets (12-degree resolution) so dominant pleasing hues win over stray pixels
  const buckets = new Float64Array(30);
  const bucketSat = new Float64Array(30);
  const bucketLight = new Float64Array(30);
  const bucketWeight = new Float64Array(30);

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 180) continue;
    const [h, s, l] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
    if (l < 0.14 || l > 0.9 || s < 0.18) continue;

    const score = s * (1 - Math.abs(l - 0.52));
    if (score <= 0.08) continue;

    const bIdx = Math.floor(((h % 360) + 360) % 360 / 12) % 30;
    buckets[bIdx] += score;
    bucketSat[bIdx] += s * score;
    bucketLight[bIdx] += l * score;
    bucketWeight[bIdx] += score;
  }

  for (let i = 0; i < 30; i++) {
    if (buckets[i] > bestScore && bucketWeight[i] > 0) {
      bestScore = buckets[i];
      bestHue = i * 12 + 6;
      bestSat = bucketSat[i] / bucketWeight[i];
      bestLight = bucketLight[i] / bucketWeight[i];
    }
  }

  if (bestScore <= 0) return null;
  return buildToneFromHue(bestHue, bestSat * 1.1, Math.max(0.6, bestLight));
}

export async function extractDynamicTone(artworkUrl?: string, seedId?: string): Promise<DynamicTone | null> {
  if (!artworkUrl || !artworkUrl.trim()) return null;
  const cacheKey = `${artworkUrl}|${seedId ?? ''}`;
  const cached = toneCache.get(cacheKey);
  if (cached) return cached;

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    const fb = deriveFallbackTone(seedId || artworkUrl);
    toneCache.set(cacheKey, fb);
    return fb;
  }

  const tone = await new Promise<DynamicTone>((resolve) => {
    let settled = false;
    const finish = (res: DynamicTone) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(res);
    };

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';

    const timer = window.setTimeout(() => {
      finish(deriveFallbackTone(seedId || artworkUrl));
    }, 2500);

    img.onload = () => {
      try {
        const size = 24;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          finish(deriveFallbackTone(seedId || artworkUrl));
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const imageData = ctx.getImageData(0, 0, size, size).data;
        const extracted = extractToneFromImageData(imageData);
        finish(extracted ?? deriveFallbackTone(seedId || artworkUrl));
      } catch {
        // CORS taint or decode error -> fall back cleanly to deterministic palette
        finish(deriveFallbackTone(seedId || artworkUrl));
      }
    };

    img.onerror = () => {
      finish(deriveFallbackTone(seedId || artworkUrl));
    };

    img.src = artworkUrl;
  });

  if (toneCache.size > 120) {
    const firstKey = toneCache.keys().next().value;
    if (firstKey) toneCache.delete(firstKey);
  }
  toneCache.set(cacheKey, tone);
  return tone;
}

export function applyDynamicToneToSkin(baseSkin: KordaSkin, tone: DynamicTone | null, enabled: boolean): KordaSkin {
  if (!enabled || !tone) return baseSkin;
  return {
    ...baseSkin,
    accent: tone.accent,
    accentAlt: tone.accentAlt,
    onAccent: tone.onAccent,
    vuGlow: tone.vuGlow,
    bodyBorder: baseSkin.isLightBody ? baseSkin.bodyBorder : tone.vuGlow,
    wheelRim: baseSkin.isLightBody ? baseSkin.wheelRim : tone.vuGlow,
  };
}

export function computeEffectiveSkin(baseSkin: KordaSkin, tone: DynamicTone | null, dynamicAccent?: boolean): KordaSkin {
  return applyDynamicToneToSkin(baseSkin, tone, dynamicAccent !== false);
}
