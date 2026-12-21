import React, { useEffect, useRef } from 'react';
import { ChevronRight, MoreHorizontal, Trash2 } from 'lucide-react';
import type { KordaSkin } from '../theme/skins';

export interface Mp3Row {
  key: string;
  label: string;
  sub?: string;
  trailing?: string;
  artworkUrl?: string;
  roundArt?: boolean;
  chevron?: boolean;
  onSelect: () => void;
  onMore?: () => void;
  onRemove?: () => void;
}

interface Mp3ListScreenProps {
  rows: Mp3Row[];
  cursor: number;
  onCursorChange: (idx: number) => void;
  skin: KordaSkin;
  emptyText?: string;
  headerSlot?: React.ReactNode;
}

export const Mp3ListScreen: React.FC<Mp3ListScreenProps> = ({
  rows,
  cursor,
  onCursorChange,
  skin,
  emptyText = 'Lista vacía',
  headerSlot,
}) => {
  const rowRefs = useRef<Array<HTMLDivElement | null>>([]);
  const activeIdx = Math.max(0, Math.min(rows.length - 1, cursor));

  useEffect(() => {
    const el = rowRefs.current[activeIdx];
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [activeIdx]);

  return (
    <div className="studio-scroll" style={{ flex: 1, overflowY: 'auto', padding: '8px 10px 12px', display: 'flex', flexDirection: 'column', gap: 4 }}>
      {headerSlot}
      {rows.length === 0 ? (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center', color: skin.screenMuted, fontSize: 13 }}>
          {emptyText}
        </div>
      ) : (
        rows.map((row, idx) => {
          const focused = idx === activeIdx;
          return (
            <div
              key={row.key}
              ref={(el) => {
                rowRefs.current[idx] = el;
              }}
              onClick={() => {
                onCursorChange(idx);
                row.onSelect();
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '9px 11px',
                borderRadius: 12,
                background: focused ? `${skin.accent}24` : 'transparent',
                border: `1px solid ${focused ? `${skin.accent}88` : 'transparent'}`,
                cursor: 'pointer',
                transition: 'background 100ms ease, border-color 100ms ease',
              }}
            >
              {row.artworkUrl && (
                <img
                  src={row.artworkUrl}
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: row.roundArt ? '50%' : 7,
                    objectFit: 'cover',
                    flexShrink: 0,
                  }}
                />
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 13.5,
                    fontWeight: focused ? 800 : 600,
                    color: focused ? skin.screenInk : skin.screenInk,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {row.label}
                </div>
                {row.sub && (
                  <div style={{ fontSize: 11, color: focused ? skin.accent : skin.screenMuted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {row.sub}
                  </div>
                )}
              </div>
              {row.trailing && (
                <span style={{ fontFamily: "'JetBrainsMono', monospace", fontSize: 10.5, color: focused ? skin.accent : skin.screenMuted, flexShrink: 0 }}>
                  {row.trailing}
                </span>
              )}
              {row.onMore && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    row.onMore?.();
                  }}
                  aria-label="Más opciones"
                  title="Más opciones"
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 7,
                    border: 'none',
                    background: 'rgba(255,255,255,0.06)',
                    color: focused ? skin.accent : skin.screenMuted,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  <MoreHorizontal size={14} />
                </button>
              )}
              {row.onRemove && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    row.onRemove?.();
                  }}
                  aria-label="Quitar"
                  title="Quitar"
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 7,
                    border: 'none',
                    background: 'rgba(255,255,255,0.05)',
                    color: skin.screenMuted,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  <Trash2 size={12} />
                </button>
              )}
              {row.chevron && <ChevronRight size={15} color={focused ? skin.accent : skin.screenMuted} />}
            </div>
          );
        })
      )}
    </div>
  );
};
