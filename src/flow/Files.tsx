/**
 * An element's files, as in Finder: drop anything in, large previews, space for a big look. The type
 * is guessed from the file and can be changed; the checklist shows what the passport still needs.
 */
import { useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Download, ExternalLink, FileText, Plus, UploadCloud, X } from 'lucide-react';
import type { DocKind, ElementDoc } from '@/grafik/model';

/** What the passport holds. An assumption until the plant confirms it. */
export const SLOTS: { kind: DocKind; name: string; later?: string }[] = [
  { kind: 'photo', name: 'ფოტო ჩასხმამდე' },
  { kind: 'measure', name: 'გაზომვები' },
  { kind: 'rebar', name: 'არმატურის სერტიფიკატი' },
  { kind: 'concrete', name: 'ბეტონის პროტოკოლი' },
  { kind: 'cube3', name: 'კუბი, 3 დღე', later: '3 დღეში' },
  { kind: 'cube28', name: 'კუბი, 28 დღე', later: '28 დღეში' },
];
const ALL_KINDS: { kind: DocKind; name: string }[] = [...SLOTS, { kind: 'passport', name: 'პასპორტი' }, { kind: 'other', name: 'სხვა' }];
export const kindName = (k: DocKind) => ALL_KINDS.find((x) => x.kind === k)?.name ?? 'სხვა';
export const guessKind = (f: Pick<File, 'name' | 'type'>): DocKind => {
  const n = f.name.toLowerCase();
  if (/cube|კუბ/.test(n)) return /28/.test(n) ? 'cube28' : 'cube3';
  if (/cert|სერტ/.test(n)) return 'rebar';
  if (/protocol|პროტოკ/.test(n)) return 'concrete';
  if (/meas|გაზომ/.test(n)) return 'measure';
  if (/passport|პასპორტ/.test(n)) return 'passport';
  return f.type.startsWith('image/') ? 'photo' : 'other';
};
const url = (d: Pick<ElementDoc, 'file'>) => `api/company/grafik/files/${d.file}`;
const isImage = (d: ElementDoc) => /^image\/(jpeg|png|webp|gif)$/.test(d.type);
const canOpen = (d: ElementDoc) => isImage(d) || d.type === 'application/pdf';
const ext = (name: string) => /\.(\w{1,5})$/.exec(name)?.[1]?.toUpperCase() ?? 'ფაილი';
const Thumb = ({ d }: { d: ElementDoc }) => (isImage(d) ? <img src={url(d)} alt="" loading="lazy" /> : <div className="page"><b>{ext(d.name)}</b><i /><i /><i style={{ width: '62%' }} /><div className="tbl"><i /><i /><i /><i /><i /><i /></div><i style={{ width: '40%' }} /></div>);

export interface Shown extends ElementDoc {
  /** On how many of the open elements. */
  on: number;
}

export function Files({ docs, count, busy, onAdd, onRemove, onKind }: { docs: Shown[]; count: number; busy: boolean; onAdd: (files: File[]) => void; onRemove: (d: Shown) => void; onKind: (d: Shown, k: DocKind) => void }) {
  const [over, setOver] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [look, setLook] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return;
      if (e.code === 'Space' && (sel || look !== null)) {
        e.preventDefault();
        setLook(look !== null ? null : docs.findIndex((d) => d.file === sel));
      }
      if (look === null || !docs.length) return;
      // Esc closes the big view only, not the popup behind it.
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        setLook(null);
      }
      if (e.key === 'ArrowRight') setLook((look + 1) % docs.length);
      if (e.key === 'ArrowLeft') setLook((look - 1 + docs.length) % docs.length);
    };
    window.addEventListener('keydown', on, true);
    return () => window.removeEventListener('keydown', on, true);
  }, [sel, look, docs]);
  const done = SLOTS.filter((s) => docs.some((d) => d.kind === s.kind && d.on === count));
  const cur = look !== null ? docs[look] : null;
  return (
    <div
      className={`files${over ? ' over' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (e.dataTransfer.files.length) onAdd([...e.dataTransfer.files]);
      }}
    >
      <div className="fhead">
        <button type="button" className="primary sm" disabled={busy} onClick={() => input.current?.click()}><Plus size={14} />ფაილის დამატება</button>
        <span>{busy ? 'იტვირთება…' : 'ან ჩააგდეთ აქ'}</span>
        <input ref={input} hidden type="file" multiple aria-label="ფაილის დამატება" onChange={(e) => {
          if (e.target.files?.length) onAdd([...e.target.files]);
          e.target.value = '';
        }} />
      </div>
      {docs.length > 0 && (
        <div className="grid">
          {docs.map((d, i) => (
            <div key={d.file} role="button" tabIndex={0} className={`tile${sel === d.file ? ' on' : ''}`} onClick={() => setSel(d.file)} onDoubleClick={() => setLook(i)} onKeyDown={(e) => e.key === 'Enter' && setLook(i)}>
              <span className="prev"><Thumb d={d} /></span>
              <span className="nm">{d.name}</span>
              <span className="mt">{kindName(d.kind)}{count > 1 && d.on < count ? ` · ${d.on}/${count}` : ''}</span>
              <button type="button" className="rm" aria-label={`წაშლა: ${d.name}`} onClick={(e) => {
                e.stopPropagation();
                onRemove(d);
              }}><X size={12} /></button>
            </div>
          ))}
        </div>
      )}
      <div className="slots">
        <div className="slabel">პასპორტი <em>{done.length} / {SLOTS.length}</em></div>
        <div className="bar"><i style={{ width: `${(done.length / SLOTS.length) * 100}%` }} /></div>
        {SLOTS.map((s) => {
          const has = done.includes(s);
          return <div key={s.kind} className={`slot${has ? ' has' : ''}`}><span className="tick">{has && <Check size={12} strokeWidth={3} />}</span><span>{s.name}</span><small>{has ? '' : s.later ?? 'აკლია'}</small></div>;
        })}
      </div>
      {over && <div className="dropveil"><UploadCloud size={34} /><b>{count > 1 ? `დაემატება ${count} ელემენტს` : 'დაემატება ამ ელემენტს'}</b></div>}
      {cur && (
        <div className="look" role="dialog" aria-label={cur.name} onClick={() => setLook(null)}>
          <div className="lookbar" onClick={(e) => e.stopPropagation()}>
            <span><FileText size={15} /> {cur.name}</span>
            <small>{cur.who} · {(cur.size / 1024).toFixed(0)} კბ</small>
            <span className="grow" />
            <select aria-label="ფაილის ტიპი" value={cur.kind} onChange={(e) => onKind(cur, e.target.value as DocKind)}>{ALL_KINDS.map((k) => <option key={k.kind} value={k.kind}>{k.name}</option>)}</select>
            <a className="ghost dark" href={`${url(cur)}?download`} aria-label="ჩამოტვირთვა" title="ჩამოტვირთვა"><Download size={16} /></a>
            {canOpen(cur) && <a className="ghost dark" href={url(cur)} target="_blank" rel="noreferrer" aria-label="გახსნა" title="გახსნა"><ExternalLink size={16} /></a>}
            <button type="button" className="ghost dark" onClick={() => setLook(null)} aria-label="დახურვა"><X size={16} /></button>
          </div>
          <div className="stagef" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="nav" onClick={() => setLook((look! - 1 + docs.length) % docs.length)} aria-label="წინა"><ChevronLeft /></button>
            <div className="lookbig">{isImage(cur) ? <img src={url(cur)} alt={cur.name} /> : <div className="page xl"><b>{cur.name}</b><i /><i /><i style={{ width: '62%' }} /><div className="tbl"><i /><i /><i /><i /><i /><i /><i /><i /><i /></div><i /><i style={{ width: '40%' }} /></div>}</div>
            <button type="button" className="nav" onClick={() => setLook((look! + 1) % docs.length)} aria-label="შემდეგი"><ChevronRight /></button>
          </div>
          <p className="lookhint">Space: დახურვა · ისრები: შემდეგი ფაილი</p>
        </div>
      )}
    </div>
  );
}
