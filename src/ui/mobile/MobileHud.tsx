/**
 * The phone and small-tablet HUD. The 3D view fills the screen; on top of it a compact top bar and
 * the key-number chips, a recentre button, and the bottom sheet with everything else (process,
 * details, What if?, log, legend). Selecting something opens the sheet on Details. The sheet tells
 * the camera (through an invisible `data-occlude` box) and the 3D labels how much it covers.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useState, type CSSProperties } from 'react';
import { LocateFixed } from 'lucide-react';
import { useTwinStore } from '@/store/useTwinStore';
import { sameSel } from '@/scene/util';
import { cameraRequest, sceneHooks } from '@/scene/registry';
import { labelInsets } from '@/scene/labelPos';
import { MobileTopBar } from './MobileTopBar';
import { BottomSheet, type SheetTab, type Snap, type SnapHeights } from './BottomSheet';
import { SheetPane } from './SheetPanes';
import { PieceTable } from '../site/PieceTable';
import AgentPanel from '@/agent/AgentPanel';
import '../styles/mobile.css';

function useViewport() {
  const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    window.addEventListener('orientationchange', on);
    return () => {
      window.removeEventListener('resize', on);
      window.removeEventListener('orientationchange', on);
    };
  }, []);
  return size;
}

/** Height of an element, kept up to date. */
function useHeight(): [number, (el: HTMLElement | null) => void] {
  const [h, setH] = useState(0);
  const [el, setEl] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!el) {
      setH(0);
      return;
    }
    const ro = new ResizeObserver(() => setH(el.getBoundingClientRect().bottom));
    ro.observe(el);
    setH(el.getBoundingClientRect().bottom);
    return () => ro.disconnect();
  }, [el]);
  return [h, setEl];
}

/** Landscape screens at least this wide carry the key numbers inside the top bar. */
const INLINE_CHIPS_W = 820;

/** Sheet width in landscape (it docks bottom-left, the 3D view stays on the right). */
const LANDSCAPE_SHEET_W = 440;

export default function MobileHud() {
  const { w, h } = useViewport();
  // The map or the plan screen covers the 3D view: only the top bar shows.
  const mapOpen = useTwinStore((s) => s.mapOpen || s.planOpen);
  const pieceTable = useTwinStore((s) => s.pieceTable);
  const landscape = w > h;
  const [tab, setTab] = useState<SheetTab>('process');
  const [snap, setSnap] = useState<Snap>('peek');
  const [headH, setHeadH] = useState(112);
  const [topBottom, barRef] = useHeight();
  const [chipsBottom, chipsRef] = useHeight();

  // Snap points (visible sheet heights, px).
  const heights = useMemo<SnapHeights>(() => {
    const full = Math.max(headH + 80, h - Math.max(topBottom, 48) - 6);
    if (landscape) return { peek: headH, half: full, full };
    const peek = Math.min(full, Math.max(headH + 64, Math.min(260, Math.round(h * 0.27))));
    const half = Math.min(full, Math.max(peek + 120, Math.round(h * 0.52)));
    return { peek, half, full };
  }, [h, headH, topBottom, landscape]);
  const visible = heights[snap];

  // Selecting something (in 3D, the list, search or the log) opens the sheet on its details.
  useEffect(() => {
    let lastTab: SheetTab = 'process';
    return useTwinStore.subscribe((s, prev) => {
      if (s.selection && !sameSel(s.selection, prev.selection)) {
        setTab((t) => {
          if (t !== 'details') lastTab = t === 'whatif' ? 'process' : t;
          return 'details';
        });
        setSnap((sn) => (sn === 'peek' ? 'half' : sn));
      } else if (!s.selection && prev.selection) {
        setTab((t) => (t === 'details' ? lastTab : t));
      }
    });
  }, []);

  // The search box needs room for its results (and the keyboard).
  const onFocusIn = useCallback((e: FocusEvent) => {
    const t = e.target as HTMLElement | null;
    if (t?.tagName === 'INPUT' && t.closest('.m-sheet')) setSnap('full');
  }, []);
  useEffect(() => {
    window.addEventListener('focusin', onFocusIn);
    // iOS Safari ignores user-scalable=no: block its page pinch-zoom gestures.
    const stop = (e: Event) => e.preventDefault();
    document.addEventListener('gesturestart', stop);
    return () => {
      window.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('gesturestart', stop);
    };
  }, [onFocusIn]);

  // Tell the 3D labels what the bars and the sheet cover.
  const sheetW = landscape ? Math.min(LANDSCAPE_SHEET_W, Math.round(w * 0.55)) : w;
  useEffect(() => {
    labelInsets.top = Math.max(topBottom, chipsBottom);
    labelInsets.bottom = landscape ? 0 : Math.min(visible, heights.half);
    labelInsets.left = landscape ? sheetW : 0;
    labelInsets.right = 0;
    sceneHooks.invalidate();
  }, [landscape, topBottom, chipsBottom, visible, heights.half, sheetW]);
  useEffect(
    () => () => {
      Object.assign(labelInsets, { top: 0, right: 0, bottom: 0, left: 0 });
    },
    [],
  );

  const style = {
    '--sheet-visible': `${visible}px`,
    '--sheet-w': `${sheetW}px`,
  } as CSSProperties;

  return (
    <div className={`hud ui-hud is-mobile ${landscape ? 'is-landscape' : 'is-portrait'}`} style={style}>
      <MobileTopBar
        inlineChips={landscape && w >= INLINE_CHIPS_W}
        barRef={barRef}
        chipsRef={chipsRef}
      />
      {/* Over the map only the top bar shows. */}
      {!mapOpen && (
        <>
          {/* What the sheet covers, for the camera framing (half at most: a full sheet does not reframe). */}
          <div
            className="m-occlude"
            aria-hidden
            data-occlude={landscape ? 'left' : 'bottom'}
            style={landscape ? { width: sheetW } : { height: Math.min(visible, heights.half) }}
          />
          {!(snap === 'full' && !landscape) && (
            <button
              type="button"
              className="m-fab"
              aria-label="Recentre the view"
              onClick={() => {
                cameraRequest.home = true;
                sceneHooks.invalidate();
              }}
            >
              <LocateFixed size={20} />
            </button>
          )}
          <BottomSheet tab={tab} onTab={setTab} snap={snap} onSnap={setSnap} heights={heights} onHeadHeight={setHeadH}>
            <SheetPane tab={tab} onTab={setTab} />
          </BottomSheet>
          {pieceTable && <PieceTable key={`table-${pieceTable}`} siteId={pieceTable} />}
        </>
      )}
      <AgentPanel />
    </div>
  );
}
