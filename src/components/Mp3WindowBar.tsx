import React from 'react';
import { Columns2, Minimize2, PictureInPicture2, Pin, Smartphone, Sparkles, X } from 'lucide-react';
import { useKorda } from '../state/kordaContext';

export const Mp3WindowBar: React.FC = () => {
  const { settings, skin, setWindowMode, togglePin, updateSettings } = useKorda();
  const isSplit = settings.windowMode === 'SPLIT';
  const isAndroid =
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { __KORDA_ANDROID__?: unknown }).__KORDA_ANDROID__);

  const btnStyle: React.CSSProperties = {
    WebkitAppRegion: 'no-drag',
    background: 'transparent',
    border: 'none',
    color: 'rgba(238,244,255,0.68)',
    width: 26,
    height: 24,
    borderRadius: 6,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
  } as React.CSSProperties;

  return (
    <div
      style={
        {
          minHeight: 30,
          paddingTop: isAndroid ? 'env(safe-area-inset-top, 0px)' : 0,
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingLeft: 10,
          paddingRight: 10,
          background: 'rgba(5, 8, 15, 0.94)',
          borderBottom: '1px solid rgba(255,255,255,0.07)',
          ...(isAndroid ? {} : { WebkitAppRegion: 'drag' }),
          flexShrink: 0,
          zIndex: 60,
        } as React.CSSProperties
      }
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, height: 30 }}>
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: '50%',
            background: skin.accent,
            boxShadow: `0 0 8px ${skin.accent}`,
            transition: 'background 450ms ease, box-shadow 450ms ease',
          }}
        />
        <span
          style={{
            fontFamily: "'ArchivoWordmark', sans-serif",
            fontSize: 10.5,
            letterSpacing: '0.16em',
            color: '#eef4ff',
          }}
        >
          KORDA
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 2, height: 30 }}>
        <button
          type="button"
          onClick={() => void updateSettings({ shimmer: !settings.shimmer })}
          title="Brillo metálico en carcasa"
          style={{ ...btnStyle, color: settings.shimmer ? skin.accent : btnStyle.color }}
        >
          <Sparkles size={13} />
        </button>
        {!isAndroid && (
          <button
            type="button"
            onClick={() => void setWindowMode(isSplit ? 'HANDHELD' : 'SPLIT')}
            title={isSplit ? 'Modo MP3 vertical' : 'Modo MP3 horizontal'}
            style={btnStyle}
          >
            {isSplit ? <Smartphone size={13} /> : <Columns2 size={13} />}
          </button>
        )}
        <button
          type="button"
          onClick={() => void setWindowMode('MINI')}
          title="Mini-Deck flotante (Ctrl+M)"
          style={btnStyle}
        >
          <PictureInPicture2 size={13} />
        </button>
        {!isAndroid && (
          <>
            <button
              type="button"
              onClick={() => void togglePin()}
              title="Siempre visible"
              style={{ ...btnStyle, color: settings.alwaysOnTop ? skin.accent : btnStyle.color }}
            >
              <Pin size={13} />
            </button>
            <button
              type="button"
              onClick={() => void window.korda.window.minimize()}
              title="Minimizar"
              style={btnStyle}
            >
              <Minimize2 size={12} />
            </button>
            <button
              type="button"
              onClick={() => void window.korda.window.closeToTray()}
              title="Ocultar en bandeja (sigue sonando)"
              style={btnStyle}
            >
              <X size={14} />
            </button>
          </>
        )}
      </div>
    </div>
  );
};
