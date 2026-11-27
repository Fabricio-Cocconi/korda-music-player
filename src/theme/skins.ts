import type { KordaSkinId } from '../../shared/kordaTypes';

export interface KordaSkin {
  id: KordaSkinId;
  label: string;
  tagline: string;
  isLightBody: boolean;
  bodyTop: string;
  bodyBottom: string;
  bodyBorder: string;
  wheelBg: string;
  wheelRim: string;
  wheelLegend: string;
  centerBg: string;
  screenBg: string;
  screenPanel: string;
  screenInk: string;
  screenMuted: string;
  accent: string;
  accentAlt: string;
  onAccent: string;
  vuGlow: string;
  vuPeak: string;
}

export const KORDA_SKINS: Record<KordaSkinId, KordaSkin> = {
  STUDIO_JADE: {
    id: 'STUDIO_JADE',
    label: 'Midnight Jade',
    tagline: 'Chasis verde abismal + halo jade eléctrico',
    isLightBody: false,
    bodyTop: '#0d2626',
    bodyBottom: '#050d14',
    bodyBorder: 'rgba(43, 232, 176, 0.28)',
    wheelBg: 'radial-gradient(circle at 32% 26%, rgba(43,232,176,0.16), rgba(5,12,20,0.88))',
    wheelRim: 'rgba(43, 232, 176, 0.34)',
    wheelLegend: '#dffcf3',
    centerBg: 'radial-gradient(circle at 35% 30%, #153639, #060f16)',
    screenBg: '#060c18',
    screenPanel: '#0b162a',
    screenInk: '#eef8ff',
    screenMuted: '#88a7c7',
    accent: '#2be8b0',
    accentAlt: '#38bdf8',
    onAccent: '#03161c',
    vuGlow: 'rgba(43, 232, 176, 0.26)',
    vuPeak: '#ff6b4a',
  },
  OBSIDIAN_PRO: {
    id: 'OBSIDIAN_PRO',
    label: 'Obsidian Pro',
    tagline: 'Titanio cepillado negro + cian técnico',
    isLightBody: false,
    bodyTop: '#1c1f27',
    bodyBottom: '#0a0b0f',
    bodyBorder: 'rgba(56, 189, 248, 0.26)',
    wheelBg: 'radial-gradient(circle at 32% 26%, rgba(255,255,255,0.12), rgba(8,10,15,0.92))',
    wheelRim: 'rgba(56, 189, 248, 0.3)',
    wheelLegend: '#e6effc',
    centerBg: 'radial-gradient(circle at 35% 30%, #242934, #0c0e13)',
    screenBg: '#070a12',
    screenPanel: '#101625',
    screenInk: '#f1f5ff',
    screenMuted: '#8b99b5',
    accent: '#38bdf8',
    accentAlt: '#a78bfa',
    onAccent: '#041423',
    vuGlow: 'rgba(56, 189, 248, 0.24)',
    vuPeak: '#f43f5e',
  },
  SILVER_CLASSIC: {
    id: 'SILVER_CLASSIC',
    label: 'Anodised Silver',
    tagline: 'Aluminio cepillado clásico + pantalla OLED',
    isLightBody: true,
    bodyTop: '#e3e7ec',
    bodyBottom: '#b4bcc7',
    bodyBorder: 'rgba(20, 26, 36, 0.22)',
    wheelBg: 'radial-gradient(circle at 30% 25%, #f5f7fa, #cfd5de)',
    wheelRim: 'rgba(18, 22, 30, 0.22)',
    wheelLegend: '#1d2430',
    centerBg: 'radial-gradient(circle at 35% 30%, #d4dae2, #9ba4b2)',
    screenBg: '#080c14',
    screenPanel: '#121926',
    screenInk: '#f3f7fc',
    screenMuted: '#8d9cb2',
    accent: '#38bdf8',
    accentAlt: '#2be8b0',
    onAccent: '#031420',
    vuGlow: 'rgba(56, 189, 248, 0.24)',
    vuPeak: '#ff5247',
  },
  COBALT_GLASS: {
    id: 'COBALT_GLASS',
    label: 'Cobalt Glass',
    tagline: 'Cristal cobalto translúcido',
    isLightBody: false,
    bodyTop: '#162b56',
    bodyBottom: '#081026',
    bodyBorder: 'rgba(96, 165, 250, 0.32)',
    wheelBg: 'radial-gradient(circle at 30% 25%, rgba(96,165,250,0.2), rgba(7,14,34,0.88))',
    wheelRim: 'rgba(96, 165, 250, 0.36)',
    wheelLegend: '#e6f0ff',
    centerBg: 'radial-gradient(circle at 35% 30%, #1e386d, #0a142d)',
    screenBg: '#060c1d',
    screenPanel: '#0e1936',
    screenInk: '#f0f6ff',
    screenMuted: '#92add9',
    accent: '#60a5fa',
    accentAlt: '#22d3ee',
    onAccent: '#04122b',
    vuGlow: 'rgba(96, 165, 250, 0.28)',
    vuPeak: '#fb7185',
  },
  CRIMSON_PULSE: {
    id: 'CRIMSON_PULSE',
    label: 'Crimson Pulse',
    tagline: 'Burdeos anodizado + coral vivo',
    isLightBody: false,
    bodyTop: '#5e1728',
    bodyBottom: '#260810',
    bodyBorder: 'rgba(255, 107, 139, 0.3)',
    wheelBg: 'radial-gradient(circle at 30% 25%, rgba(255,107,139,0.16), rgba(32,7,13,0.9))',
    wheelRim: 'rgba(255, 107, 139, 0.32)',
    wheelLegend: '#ffeaf0',
    centerBg: 'radial-gradient(circle at 35% 30%, #731d32, #310a14)',
    screenBg: '#12060a',
    screenPanel: '#220b12',
    screenInk: '#fff2f5',
    screenMuted: '#cf9aa8',
    accent: '#ff6b8b',
    accentAlt: '#fbbf24',
    onAccent: '#26050d',
    vuGlow: 'rgba(255, 107, 139, 0.28)',
    vuPeak: '#ff3b30',
  },
  AMBER_TAPE: {
    id: 'AMBER_TAPE',
    label: 'Copper Bronze',
    tagline: 'Cobre cálido + ámbar analógico',
    isLightBody: false,
    bodyTop: '#6b3e24',
    bodyBottom: '#26140b',
    bodyBorder: 'rgba(245, 166, 85, 0.32)',
    wheelBg: 'radial-gradient(circle at 30% 25%, rgba(245,166,85,0.18), rgba(28,15,9,0.9))',
    wheelRim: 'rgba(245, 166, 85, 0.34)',
    wheelLegend: '#fceddc',
    centerBg: 'radial-gradient(circle at 35% 30%, #7f4b2c, #2f180c)',
    screenBg: '#100a06',
    screenPanel: '#1d130d',
    screenInk: '#fdf3e7',
    screenMuted: '#c5a587',
    accent: '#f5a655',
    accentAlt: '#ffd29d',
    onAccent: '#211104',
    vuGlow: 'rgba(245, 166, 85, 0.32)',
    vuPeak: '#ff5247',
  },
  DIETER_LIGHT: {
    id: 'DIETER_LIGHT',
    label: 'Dieter Stone',
    tagline: 'Diseño industrial piedra + naranja señal',
    isLightBody: true,
    bodyTop: '#eae6de',
    bodyBottom: '#cfcabf',
    bodyBorder: 'rgba(20, 22, 26, 0.18)',
    wheelBg: 'radial-gradient(circle at 30% 25%, #f6f4ef, #d5d0c5)',
    wheelRim: 'rgba(20, 22, 26, 0.22)',
    wheelLegend: '#191b20',
    centerBg: 'radial-gradient(circle at 35% 30%, #e1ddd4, #b5b0a5)',
    screenBg: '#17191d',
    screenPanel: '#22252b',
    screenInk: '#f4f2ec',
    screenMuted: '#a2a7b2',
    accent: '#ff5722',
    accentAlt: '#38bdf8',
    onAccent: '#ffffff',
    vuGlow: 'rgba(255, 87, 34, 0.26)',
    vuPeak: '#ff3b30',
  },
};

export const SKIN_LIST: KordaSkin[] = Object.values(KORDA_SKINS);
