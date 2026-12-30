import React, { memo, useEffect, useRef } from 'react';
import { ChevronRight, MoreHorizontal, Trash2 } from 'lucide-react';
import type { KordaSkin } from '../theme/skins';
import { scrollChildIntoViewFast } from '../utils/fastScroll';

export interface Mp3Row {
  key: string;
  trackId?: string;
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
  activeTrackId?: string;
  isPlaying?: boolean;
  emptyText?: string;
  headerSlot?: React.ReactNode;
}

const RowEqOverlay: React.FC<{ color: string; playing: boolean; overArt: boolean }> = ({
  color,
  playing,
  overArt,
}) => (
  <span
    style={{
      position: overArt ? 'absolute' : 'relative',
      inset: overArt ? 0 : undefined,
      borderRadius: overArt ? 7 : undefined,
      background: overArt ? 'rgba(5, 8, 17, 0.56)' : 'transparent',
      display: 'flex',
      alignItems: 'flex-end',
      justifyContent: 'center',
      gap: 2,
      paddingBottom: overArt ? 9 : 0,
      height: overArt ? undefined : 12,
      flexShrink: 0,
      pointerEvents: 'none',
    }}
  >
    {[0, 1, 2].map((i) => (
      <span
        key={i}
        className={playing ? `korda-eq-bar-${i + 1}` : undefined}
        style={{
          width: 2.5,
          height: playing ? (overArt ? 14 : 11) : 4 + (i % 2) * 3,
          borderRadius: 99,
          background: color,
          transformOrigin: 'bottom',
        }}
      />
    ))}
  </span>
);

interface MemoRowProps {
  row: Mp3Row;
  idx: number;
  focused: boolean;
  isTrackActive: boolean;
  isPlaying: boolean;
  accent: string;
  screenInk: string;
  screenMuted: string;
  setRowRef: (idx: number, el: HTMLDivElement | null) => void;
  onRowClick: (idx: number, row: Mp3Row) => void;
}

const Mp3ListRow = memo<MemoRowProps>(
  ({ row, idx, focused, isTrackActive, isPlaying, accent, screenInk, screenMuted, setRowRef, onRowClick }) => (
    <div
      ref={(el) => setRowRef(idx, el)}
      onClick={() => onRowClick(idx, row)}
      className="korda-pressable"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '9px 11px',
        borderRadius: 13,
        background: focused
          ? `${accent}24`
          : isTrackActive
            ? `${accent}14`
            : 'rgba(255,255,255,0.015)',
        border: `1px solid ${focused ? `${accent}88` : isTrackActive ? `${accent}44` : 'transparent'}`,
        cursor: 'pointer',
        contain: 'layout style',
      }}
    >
      {row.artworkUrl && (
        <div style={{ position: 'relative', width: 34, height: 34, flexShrink: 0 }}>
          <img
            src={row.artworkUrl}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
            style={{
              width: 34,
              height: 34,
              borderRadius: row.roundArt ? '50%' : 8,
              objectFit: 'cover',
              display: 'block',
            }}
          />
          {isTrackActive && <RowEqOverlay color={accent} playing={isPlaying} overArt />}
        </div>
      )}
      {!row.artworkUrl && isTrackActive && (
        <RowEqOverlay color={accent} playing={isPlaying} overArt={false} />
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontSize: 13.5,
            fontWeight: focused || isTrackActive ? 800 : 600,
            color: isTrackActive ? accent : screenInk,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {row.label}
        </div>
        {row.sub && (
          <div
            style={{
              fontSize: 11,
              color: focused ? accent : screenMuted,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {row.sub}
          </div>
        )}
      </div>
      {row.trailing && (
        <span
          style={{
            fontFamily: "'JetBrainsMono', monospace",
            fontSize: 10.5,
            color: focused || isTrackActive ? accent : screenMuted,
            flexShrink: 0,
          }}
        >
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
            color: focused ? accent : screenMuted,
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
            color: screenMuted,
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
      {row.chevron && <ChevronRight size={15} color={focused ? accent : screenMuted} />}
    </div>
  ),
  (prev, next) =>
    prev.focused === next.focused &&
    prev.isTrackActive === next.isTrackActive &&
    (!next.isTrackActive || prev.isPlaying === next.isPlaying) &&
    prev.accent === next.accent &&
    prev.screenInk === next.screenInk &&
    prev.screenMuted === next.screenMuted &&
    prev.row.key === next.row.key &&
    prev.row.label === next.row.label &&
    prev.row.sub === next.row.sub &&
    prev.row.trailing === next.row.trailing &&
    prev.row.artworkUrl === next.row.artworkUrl,
);

const Mp3ListScreenInner: React.FC<Mp3ListScreenProps> = ({
  rows,
  cursor,
  onCursorChange,
  skin,
  activeTrackId,
  isPlaying = false,
  emptyText = 'Lista vacía',
  headerSlot,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Array<HTMLDivElement | null>>([]);
  const lastClickIdxRef = useRef<number | null>(null);
  const onCursorChangeRef = useRef(onCursorChange);
  onCursorChangeRef.current = onCursorChange;
  const activeIdx = Math.max(0, Math.min(rows.length - 1, cursor));

  const setRowRef = useRef((idx: number, el: HTMLDivElement | null) => {
    rowRefs.current[idx] = el;
  }).current;

  const handleRowClick = useRef((idx: number, row: Mp3Row) => {
    lastClickIdxRef.current = idx;
    onCursorChangeRef.current(idx);
    row.onSelect();
  }).current;

  useEffect(() => {
    if (lastClickIdxRef.current === activeIdx) {
      lastClickIdxRef.current = null;
      return;
    }
    lastClickIdxRef.current = null;
    scrollChildIntoViewFast(scrollRef.current, rowRefs.current[activeIdx], 44);
  }, [activeIdx]);

  return (
    <div
      ref={scrollRef}
      className="studio-scroll studio-scroll-y"
      style={{
        flex: 1,
        overflowY: 'auto',
        padding: '8px 10px 12px',
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
      }}
    >
      {headerSlot}
      {rows.length === 0 ? (
        <div
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            textAlign: 'center',
            color: skin.screenMuted,
            fontSize: 13,
          }}
        >
          {emptyText}
        </div>
      ) : (
        rows.map((row, idx) => (
          <Mp3ListRow
            key={row.key}
            row={row}
            idx={idx}
            focused={idx === activeIdx}
            isTrackActive={Boolean(activeTrackId && row.trackId && row.trackId === activeTrackId)}
            isPlaying={isPlaying}
            accent={skin.accent}
            screenInk={skin.screenInk}
            screenMuted={skin.screenMuted}
            setRowRef={setRowRef}
            onRowClick={handleRowClick}
          />
        ))
      )}
    </div>
  );
};

export const Mp3ListScreen = memo(Mp3ListScreenInner);
