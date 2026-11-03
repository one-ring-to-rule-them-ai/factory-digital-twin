/**
 * An element's drawings, as Buildable draws them (one drawing per mark), through the project's
 * Buildable share link: a small picture on the element's card, and the sheets one by one in a
 * viewer that zooms and pans. A project without a link asks for one.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import clsx from 'clsx';
import { ExternalLink, Link2, Loader2, Maximize2, Minus, Plus, X } from 'lucide-react';

const API = 'api/company/grafik';

export interface Link {
  ref: string;
  name: string;
  rev: number;
  studio: string;
}

interface Links {
  loaded: boolean;
  byRef: Record<string, Link>;
  load: () => Promise<void>;
  add: (url: string, ref: string) => Promise<void>;
}

const errorOf = async (r: Response) => {
  try {
    return ((await r.json()) as { error?: string }).error ?? `${r.status}`;
  } catch {
    return `${r.status}`;
  }
};

export const useLinks = create<Links>((set, get) => ({
  loaded: false,
  byRef: {},
  load: async () => {
    const r = await fetch(`${API}/links`);
    if (!r.ok) return;
    const list = (await r.json()) as Link[];
    set({ loaded: true, byRef: Object.fromEntries(list.map((l) => [l.ref, l])) });
  },
  add: async (url, ref) => {
    const r = await fetch(`${API}/links`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url, ref }) });
    if (!r.ok) throw new Error(await errorOf(r));
    const l = (await r.json()) as Link;
    set({ byRef: { ...get().byRef, [l.ref]: l } });
  },
}));

const SHEETS: Record<string, string> = {
  combined: 'სრული',
  formwork: 'ყალიბი',
  reinforcement: 'არმატურა',
  schedule: 'სპეციფიკაცია',
  shapes: 'ღეროების ფორმები',
  bands: 'სარტყლები',
};
const sheetName = (n: string) => {
  const [base, unit] = n.split(':');
  return `${SHEETS[base!] ?? base}${unit ? ` (${unit})` : ''}`;
};

interface Sheet {
  url: string;
  names: string[];
}

/** A sheet as a picture (an <img>: nothing in it runs), and the names of the piece's other sheets. */
function useSheet(ref: string, occ: string, name: string): { sheet: Sheet | null; error: string | null } {
  const [got, setGot] = useState<{ key: string; sheet: Sheet | null; error: string | null }>({ key: '', sheet: null, error: null });
  const key = `${ref}/${occ}/${name}`;
  useEffect(() => {
    let on = true;
    let url = '';
    void (async () => {
      try {
        const r = await fetch(`${API}/drawing/${ref}/${occ}?name=${encodeURIComponent(name)}`);
        if (!r.ok) throw new Error(await errorOf(r));
        const names = (r.headers.get('x-sheet-names') ?? name).split(',').filter(Boolean);
        url = URL.createObjectURL(await r.blob());
        if (on) setGot({ key, sheet: { url, names }, error: null });
      } catch (e) {
        if (on) setGot({ key, sheet: null, error: (e as Error).message });
      }
    })();
    return () => {
      on = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [key]);
  return got.key === key ? got : { sheet: null, error: null };
}

/** The drawing on an element's card. */
export function Drawing({ refId, occ, mark }: { refId: string | undefined; occ: string; mark: string }) {
  const links = useLinks();
  useEffect(() => {
    if (!links.loaded) void links.load();
  }, [links.loaded]);
  if (!refId) return null;
  const link = links.byRef[refId];
  return (
    <div className="gw-drawing">
      <div className="gw-sect">ნახაზი</div>
      {!links.loaded ? null : link ? <Thumb link={link} occ={occ} mark={mark} /> : <AddLink refId={refId} />}
    </div>
  );
}

function Thumb({ link, occ, mark }: { link: Link; occ: string; mark: string }) {
  const { sheet, error } = useSheet(link.ref, occ, 'formwork');
  const [open, setOpen] = useState(false);
  if (error) return <p className="gk-muted">{error}</p>;
  if (!sheet)
    return (
      <p className="gk-muted gw-drawing-wait">
        <Loader2 size={14} className="gk-spin" /> Buildable ხატავს…
      </p>
    );
  return (
    <>
      <button type="button" className="gw-drawing-thumb" onClick={() => setOpen(true)} aria-label={`${mark}: ნახაზის გახსნა`}>
        <img src={sheet.url} alt={`${mark}: ნახაზი`} />
        <span>
          <Maximize2 size={13} /> გახსნა
        </span>
      </button>
      {open && <Viewer link={link} occ={occ} mark={mark} names={sheet.names} onClose={() => setOpen(false)} />}
    </>
  );
}

function AddLink({ refId }: { refId: string }) {
  const add = useLinks((l) => l.add);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      await add(url, refId);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="gw-link"
      onSubmit={(e) => {
        e.preventDefault();
        void go();
      }}
    >
      <p className="gk-muted">ნახაზები Buildable-იდან მოვა. ჩასვით პროექტის გაზიარების ბმული.</p>
      <div className="gw-link-row">
        <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://app.buildable.to/project-v4/p/…" aria-label="Buildable-ის ბმული" />
        <button type="submit" className="ui-btn" disabled={!url.trim() || busy}>
          {busy ? <Loader2 size={14} className="gk-spin" /> : <Link2 size={14} />} დაკავშირება
        </button>
      </div>
      {error && <p className="gw-note">{error}</p>}
    </form>
  );
}

/** The sheets one by one, full screen: tabs, zoom (buttons, wheel, pinch) and pan (drag). */
function Viewer({ link, occ, mark, names, onClose }: { link: Link; occ: string; mark: string; names: string[]; onClose: () => void }) {
  const [name, setName] = useState(names.includes('formwork') ? 'formwork' : names[0]!);
  const { sheet, error } = useSheet(link.ref, occ, name);
  const [view, setView] = useState({ k: 1, x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; k: number } | null>(null);
  useEffect(() => setView({ k: 1, x: 0, y: 0 }), [name]);
  useEffect(() => {
    // Esc closes the drawing only, and keeps what is selected behind it.
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [onClose]);
  const zoom = (f: number) => setView((v) => ({ ...v, k: Math.min(12, Math.max(0.5, v.k * f)) }));
  const tabs = names.length > 1 ? names : [];
  return createPortal(
    <div className="gw-viewer" role="dialog" aria-label={`${mark}: ნახაზი`}>
      <div className="gw-viewer-bar">
        <b>{mark}</b>
        <div className="gw-viewer-tabs" role="tablist">
          {tabs.map((n) => (
            <button key={n} type="button" role="tab" aria-selected={n === name} className={clsx(n === name && 'is-on')} onClick={() => setName(n)}>
              {sheetName(n)}
            </button>
          ))}
        </div>
        <span className="gw-viewer-tools">
          <button type="button" className="ui-btn" onClick={() => zoom(1 / 1.4)} aria-label="დაშორება">
            <Minus size={15} />
          </button>
          <button type="button" className="ui-btn" onClick={() => setView({ k: 1, x: 0, y: 0 })}>
            {Math.round(view.k * 100)}%
          </button>
          <button type="button" className="ui-btn" onClick={() => zoom(1.4)} aria-label="მიახლოება">
            <Plus size={15} />
          </button>
          <a className="ui-btn" href={link.studio} target="_blank" rel="noreferrer">
            <ExternalLink size={14} /> Buildable
          </a>
          <button type="button" className="ui-btn" onClick={onClose}>
            <X size={15} /> დახურვა
          </button>
        </span>
      </div>
      <div
        className="gw-viewer-page"
        onWheel={(e) => zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15)}
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (pts.current.size === 2) {
            const [a, b] = [...pts.current.values()];
            pinch.current = { d: Math.hypot(a!.x - b!.x, a!.y - b!.y), k: view.k };
            drag.current = null;
          } else drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
        }}
        onPointerMove={(e) => {
          if (!pts.current.has(e.pointerId)) return;
          pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (pinch.current && pts.current.size === 2) {
            const [a, b] = [...pts.current.values()];
            const k = Math.min(12, Math.max(0.5, (pinch.current.k * Math.hypot(a!.x - b!.x, a!.y - b!.y)) / pinch.current.d));
            setView((v) => ({ ...v, k }));
          } else if (drag.current) {
            const d = drag.current;
            setView((v) => ({ ...v, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y }));
          }
        }}
        onPointerUp={(e) => {
          pts.current.delete(e.pointerId);
          if (pts.current.size < 2) pinch.current = null;
          drag.current = null;
        }}
        onPointerCancel={(e) => {
          pts.current.delete(e.pointerId);
          pinch.current = null;
          drag.current = null;
        }}
      >
        {error ? (
          <p className="gw-viewer-msg">{error}</p>
        ) : !sheet ? (
          <p className="gw-viewer-msg">
            <Loader2 size={16} className="gk-spin" /> Buildable ხატავს…
          </p>
        ) : (
          <img src={sheet.url} alt={`${mark}: ${sheetName(name)}`} draggable={false} style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }} />
        )}
      </div>
    </div>,
    document.body,
  );
}
