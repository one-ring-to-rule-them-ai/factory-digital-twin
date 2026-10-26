/**
 * The phone's bottom sheet. A drag handle, a one-line summary and the tab bar stay on top; the
 * active tab fills the rest. Three snap points: peek (summary, tabs and a glimpse of the tab),
 * half and full. Drag the top part to move it (a flick goes to the next snap), tap the handle to
 * open or close it. Only the sheet itself takes touches, so the 3D view above it stays live.
 */
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import clsx from 'clsx';
import { Ellipsis, FlaskConical, Info, ListTree, Route } from 'lucide-react';
import { useTwinStore } from '@/store/useTwinStore';
import type { SimEvent } from '@/types/factory';
import { selectionTitle } from '../lookup';
import { stamp } from '../journey';
import { levelColor } from '../StatusBar';

export type SheetTab = 'process' | 'details' | 'whatif' | 'log' | 'more';
export type Snap = 'peek' | 'half' | 'full';

export interface SnapHeights {
  peek: number;
  half: number;
  full: number;
}

const NO_EVENTS: SimEvent[] = [];

export function BottomSheet({
  tab,
  onTab,
  snap,
  onSnap,
  heights,
  onHeadHeight,
  children,
}: {
  tab: SheetTab;
  onTab(t: SheetTab): void;
  snap: Snap;
  onSnap(s: Snap): void;
  heights: SnapHeights;
  onHeadHeight(h: number): void;
  children: ReactNode;
}) {
  const sheet = useRef<HTMLElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; y0: number; h0: number; active: boolean; lastY: number; lastT: number; v: number } | null>(null);
  const swallowClick = useRef(false);
  const [dragging, setDragging] = useState(false);
  const rest = heights[snap];

  useLayoutEffect(() => {
    const el = head.current;
    if (!el) return;
    const ro = new ResizeObserver(() => onHeadHeight(el.offsetHeight));
    ro.observe(el);
    onHeadHeight(el.offsetHeight);
    return () => ro.disconnect();
  }, [onHeadHeight]);

  const setDragH = (h: number | null) => {
    if (h === null) sheet.current?.style.removeProperty('--drag-h');
    else sheet.current?.style.setProperty('--drag-h', `${h}px`);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    drag.current = { id: e.pointerId, y0: e.clientY, h0: rest, active: false, lastY: e.clientY, lastT: e.timeStamp, v: 0 };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dy = e.clientY - d.y0;
    if (!d.active) {
      if (Math.abs(dy) < 6) return;
      d.active = true;
      head.current?.setPointerCapture(e.pointerId);
      setDragging(true);
    }
    const dt = Math.max(1, e.timeStamp - d.lastT);
    d.v = 0.7 * d.v + 0.3 * ((e.clientY - d.lastY) / dt);
    d.lastY = e.clientY;
    d.lastT = e.timeStamp;
    // Past the ends it moves at a third of the finger's speed, like a native sheet.
    let h = d.h0 - dy;
    if (h > heights.full) h = heights.full + (h - heights.full) / 3;
    if (h < heights.peek) h = heights.peek - (heights.peek - h) / 3;
    setDragH(h);
  };
  const onPointerEnd = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (!d.active) return;
    swallowClick.current = true;
    setTimeout(() => (swallowClick.current = false), 0);
    const h = d.h0 - (e.clientY - d.y0);
    // Aim where the flick would carry the sheet, then take the nearest snap.
    const aim = h - d.v * 220;
    const order: Snap[] = ['peek', 'half', 'full'];
    let best: Snap = snap;
    let bestD = Infinity;
    for (const s of order) {
      const dist = Math.abs(heights[s] - aim);
      if (dist < bestD - 0.5) {
        bestD = dist;
        best = s;
      }
    }
    setDragH(null);
    setDragging(false);
    onSnap(best);
  };

  const style = {
    '--full-h': `${heights.full}px`,
    '--rest-h': `${rest}px`,
  } as CSSProperties;

  return (
    <section
      ref={sheet}
      className={clsx('m-sheet', `is-${snap}`, dragging && 'is-dragging')}
      style={style}
      aria-label="Panel"
      data-occlude-ignore=""
    >
      <div
        ref={head}
        className="m-sheet-head"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onClickCapture={(e) => {
          if (swallowClick.current) {
            e.stopPropagation();
            e.preventDefault();
          }
        }}
      >
        <button
          type="button"
          className="m-handle"
          aria-label={snap === 'peek' ? 'Open the panel' : 'Close the panel'}
          onClick={() => onSnap(snap === 'peek' ? 'half' : 'peek')}
        >
          <i />
        </button>
        <Summary
          onOpen={(t) => {
            onTab(t);
            if (snap === 'peek') onSnap('half');
          }}
        />
        <div className="m-tabs" role="tablist">
          <TabButton id="process" tab={tab} onTab={onTab} snap={snap} onSnap={onSnap} icon={<Route size={18} />} label={<PlaceTabLabel />} />
          <TabButton id="details" tab={tab} onTab={onTab} snap={snap} onSnap={onSnap} icon={<Info size={18} />} label="Details" dot={<SelectionDot />} />
          <TabButton id="whatif" tab={tab} onTab={onTab} snap={snap} onSnap={onSnap} icon={<FlaskConical size={18} />} label="What if" />
          <TabButton id="log" tab={tab} onTab={onTab} snap={snap} onSnap={onSnap} icon={<ListTree size={18} />} label="Log" />
          <TabButton id="more" tab={tab} onTab={onTab} snap={snap} onSnap={onSnap} icon={<Ellipsis size={18} />} label="More" />
        </div>
      </div>
      <div className="m-sheet-body">{children}</div>
    </section>
  );
}

function PlaceTabLabel() {
  const place = useTwinStore((s) => s.place);
  return <>{place === 'factory' ? 'Process' : 'Site'}</>;
}

function SelectionDot() {
  const has = useTwinStore((s) => s.selection !== null);
  return has ? <em className="m-tab-dot" aria-label="something is selected" /> : null;
}

function TabButton({
  id,
  tab,
  onTab,
  snap,
  onSnap,
  icon,
  label,
  dot,
}: {
  id: SheetTab;
  tab: SheetTab;
  onTab(t: SheetTab): void;
  snap: Snap;
  onSnap(s: Snap): void;
  icon: ReactNode;
  label: ReactNode;
  dot?: ReactNode;
}) {
  const on = tab === id;
  return (
    <button
      type="button"
      role="tab"
      aria-selected={on}
      className={clsx(on && 'is-on')}
      onClick={() => {
        onTab(id);
        // What if? is a form with its run button at the bottom: give it the whole sheet.
        if (id === 'whatif') onSnap('full');
        else if (snap === 'peek') onSnap('half');
      }}
    >
      <span className="m-tab-ico">
        {icon}
        {dot}
      </span>
      <span>{label}</span>
    </button>
  );
}

/** One line: what is selected, else the latest thing that happened here. */
function Summary({ onOpen }: { onOpen(t: SheetTab): void }) {
  const place = useTwinStore((s) => s.place);
  const sel = useTwinStore((s) => s.selection);
  const title = useTwinStore((s) => (s.selection ? selectionTitle(s.factory, s.snapshot, s.selection) : ''));
  const latest = useTwinStore((s) => (place === 'factory' ? s.snapshot.events : (s.snapshot.sites?.[place]?.events ?? NO_EVENTS))[0]);
  const today = useTwinStore((s) => s.snapshot.day);
  if (sel)
    return (
      <button type="button" className="m-summary is-sel" onClick={() => onOpen('details')}>
        <span className="m-summary-k">Selected</span>
        <b>{title}</b>
      </button>
    );
  if (!latest)
    return (
      <div className="m-summary">
        <span className="ui-muted">Nothing has happened yet</span>
      </div>
    );
  return (
    <button type="button" className="m-summary" onClick={() => onOpen('log')}>
      <time>{stamp(latest.t, today)}</time>
      <i style={{ background: levelColor[latest.level] }} />
      <span>{latest.text}</span>
    </button>
  );
}
