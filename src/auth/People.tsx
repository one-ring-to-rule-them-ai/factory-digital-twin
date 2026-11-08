/**
 * The owner's list of people: add someone with a job title and an access role (and a site manager's projects), copy their
 * sign-in link to send, give a new link (the old one stops working), or turn someone off.
 */
import { useEffect, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import { loginLink, people, ROLE_NAME, useMe, type Person, type Role } from './useMe';

export default function People({ projects, onClose }: { projects: { id: string; name: string }[]; onClose: () => void }) {
  const me = useMe((x) => x.me);
  const [list, setList] = useState<Person[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [role, setRole] = useState<Role>('site');
  const [mine, setMine] = useState<string[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
  const load = () => people.list().then(setList, (e: Error) => setError(e.message));
  useEffect(() => void load(), []);
  const run = async (f: () => Promise<unknown>) => {
    setError(null);
    try {
      await f();
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const copy = async (p: Person) => {
    await navigator.clipboard?.writeText(loginLink(p)).catch(() => undefined);
    setCopied(p.id);
    window.setTimeout(() => setCopied(null), 2000);
  };
  const projectNames = (ids: string[]) => (ids.length ? ids.map((id) => projects.find((x) => x.id === id)?.name ?? id).join(', ') : 'ყველა პროექტი');
  return (
    <div className="pop people">
      <div className="phead"><h1>ხალხი</h1><button type="button" className="icon" aria-label="დახურვა" onClick={onClose}><X size={16} /></button></div>
      <p className="lead">თითოეულს აქვს პირადი ბმული. გაუგზავნეთ, და ის შევა თავის სამუშაოზე.</p>
      <div className="plist">
        {list?.map((p) => (
          <div key={p.id} className={`person${p.active ? '' : ' off'}`}>
            <div><b>{p.name}{p.id === me?.id ? ' (თქვენ)' : ''}</b><small>{p.title ? `${p.title} · ` : ''}{ROLE_NAME[p.role]}{p.role === 'site' ? ` · ${projectNames(p.projects)}` : ''}{p.active ? '' : ' · გამორთულია'}</small></div>
            {p.active && <input readOnly className="link" aria-label={`${p.name}: ბმული`} value={loginLink(p)} onFocus={(e) => e.target.select()} />}
            <div className="dacts">
              {p.active && <button type="button" className="ghost sm" onClick={() => void copy(p)}>{copied === p.id ? <><Check size={13} /> დაკოპირდა</> : <><Copy size={13} /> ბმულის კოპირება</>}</button>}
              {p.active && <button type="button" className="quiet sm" onClick={() => void run(() => people.change(p.id, { renew: true }))}>ახალი ბმული</button>}
              {p.id !== me?.id && <button type="button" className="quiet sm" onClick={() => void run(() => people.change(p.id, { active: !p.active }))}>{p.active ? 'გამორთვა' : 'ჩართვა'}</button>}
            </div>
          </div>
        ))}
      </div>
      <form className="padd" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void run(async () => { await people.add({ name: name.trim(), role, title: title.trim(), projects: role === 'site' ? mine : [] }); setName(''); setTitle(''); setMine([]); }); }}>
        <div className="slabel">ახალი ადამიანი</div>
        <input className="inp" aria-label="სახელი" placeholder="სახელი" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="inp" aria-label="თანამდებობა" placeholder="თანამდებობა (მაგ. დამფუძნებელი, პროექტის მენეჯერი)" value={title} onChange={(e) => setTitle(e.target.value)} />
        <div className="slabel">წვდომა</div>
        <div className="seg">{(['factory', 'site', 'ceo'] as const).map((r) => <button key={r} type="button" className={role === r ? 'on' : ''} onClick={() => setRole(r)}>{ROLE_NAME[r]}</button>)}</div>
        {role === 'site' && projects.length > 0 && (
          <div className="checks">
            {projects.map((x) => <label key={x.id}><input type="checkbox" checked={mine.includes(x.id)} onChange={(e) => setMine(e.target.checked ? [...mine, x.id] : mine.filter((y) => y !== x.id))} />{x.name}</label>)}
            <small className="fine">არცერთი: ყველა პროექტი. რასაც თვითონ დაამატებს, მისი იქნება.</small>
          </div>
        )}
        <button type="submit" className="primary" disabled={!name.trim()}>დამატება</button>
      </form>
      {error && <p className="err">{error}</p>}
    </div>
  );
}
