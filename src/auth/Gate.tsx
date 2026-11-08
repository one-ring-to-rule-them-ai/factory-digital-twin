/**
 * Nothing shows until someone is signed in: from their personal link, or, the first time, the owner
 * gives their name. Without a link, the page says to ask for one.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { useMe } from './useMe';
import '@/flow/flow.css';

export default function Gate({ children }: { children: ReactNode }) {
  const { ready, setup, me, error } = useMe();
  const [name, setName] = useState('');
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const token = q.get('login');
    if (token) {
      // The link is used once on this device; the address bar no longer holds it.
      q.delete('login');
      window.history.replaceState(null, '', `?${q.toString()}`);
      void useMe.getState().login(token);
    } else void useMe.getState().load();
  }, []);
  if (me) return <>{children}</>;
  return (
    <div className="fl">
      <div className="gate">
        {!ready && <Loader2 size={18} />}
        {ready && setup && (
          <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) void useMe.getState().start(name.trim()); }}>
            <h1>მოგესალმებით</h1>
            <p className="lead">ჯერ არავინ არის დამატებული. თქვენ იქნებით ხელმძღვანელი და დაამატებთ სხვებს.</p>
            <input className="inp" aria-label="სახელი" placeholder="თქვენი სახელი" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            <button type="submit" className="primary" disabled={!name.trim()}>დაწყება</button>
          </form>
        )}
        {ready && !setup && (
          <div>
            <h1>შესვლა</h1>
            <p className="lead">შესასვლელად გახსენით თქვენი პირადი ბმული. თუ არ გაქვთ, სთხოვეთ ხელმძღვანელს.</p>
          </div>
        )}
        {error && <p className="err">{error}</p>}
      </div>
    </div>
  );
}
