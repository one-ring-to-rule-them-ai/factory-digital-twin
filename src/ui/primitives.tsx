/** Small building blocks shared by the HUD cards. */
import type { CSSProperties, ReactNode } from 'react';
import clsx from 'clsx';
import { Minus, Plus, X } from 'lucide-react';
import type { Selection } from '@/types/factory';
import { useTwinStore } from '@/store/useTwinStore';
import type { PillSpec } from './lookup';

/** Colour with alpha, from a #rrggbb hex. */
export const tint = (hex: string, alpha: number) =>
  `${hex}${Math.round(alpha * 255)
    .toString(16)
    .padStart(2, '0')}`;

export function Pill({ spec, dot = false, className }: { spec: PillSpec; dot?: boolean; className?: string }) {
  return (
    <span className={clsx('ui-pill', className)} style={{ color: spec.color, background: tint(spec.color, 0.12) }}>
      {dot && <i className="ui-pill-dot" style={{ background: spec.color }} />}
      {spec.label}
    </span>
  );
}

/** Thin progress bar, value 0..1. */
export function Bar({ value, color = 'var(--accent)', className }: { value: number; color?: string; className?: string }) {
  const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return (
    <span className={clsx('ui-bar', className)}>
      <span style={{ width: `${v * 100}%`, background: color }} />
    </span>
  );
}

/** Rounded square tile holding an icon, like the reference's KPI and card icons. */
export function IconTile({
  children,
  color = 'var(--accent)',
  size = 'md',
}: {
  children: ReactNode;
  color?: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const style: CSSProperties = color.startsWith('#')
    ? { color, background: tint(color, 0.12) }
    : { color, background: 'var(--accent-soft)' };
  return (
    <span className={clsx('ui-icon-tile', `ui-icon-tile-${size}`)} style={style}>
      {children}
    </span>
  );
}

/** Label / value line in a details card. */
export function KV({ k, children }: { k: ReactNode; children: ReactNode }) {
  return (
    <div className="ui-kv">
      <span className="ui-kv-k">{k}</span>
      <span className="ui-kv-v">{children}</span>
    </div>
  );
}

/** Clickable reference to another object; selecting it navigates the details card. */
export function Link({ to, children, title }: { to: Selection; children: ReactNode; title?: string }) {
  const select = useTwinStore((s) => s.select);
  const setHover = useTwinStore((s) => s.setHover);
  return (
    <button
      type="button"
      className="ui-link"
      title={title}
      onClick={() => select(to)}
      onMouseEnter={() => setHover(to)}
      onMouseLeave={() => setHover(null)}
    >
      {children}
    </button>
  );
}

export function CloseButton({ onClick, label = 'Close' }: { onClick(): void; label?: string }) {
  return (
    <button type="button" className="ui-icon-btn" aria-label={label} title={label} onClick={onClick}>
      <X size={14} />
    </button>
  );
}

export function Stepper({
  value,
  min,
  max,
  onChange,
  base,
  step = 1,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange(v: number): void;
  /** Value in the live scenario; a change from it is highlighted. */
  base?: number;
}) {
  const changed = base !== undefined && base !== value;
  return (
    <span className={clsx('ui-stepper', changed && 'is-changed')}>
      <button type="button" aria-label="Less" disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>
        <Minus size={12} />
      </button>
      <span className="ui-stepper-v">{value}</span>
      <button type="button" aria-label="More" disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>
        <Plus size={12} />
      </button>
    </span>
  );
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange(v: boolean): void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className={clsx('ui-toggle', on && 'is-on')}
      onClick={() => onChange(!on)}
    >
      <span />
    </button>
  );
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  render = (o) => String(o),
  small,
}: {
  options: readonly T[];
  value: T;
  onChange(v: T): void;
  render?: (o: T) => ReactNode;
  small?: boolean;
}) {
  return (
    <span className={clsx('ui-seg', small && 'ui-seg-sm')}>
      {options.map((o) => (
        <button key={String(o)} type="button" className={clsx(o === value && 'is-on')} onClick={() => onChange(o)}>
          {render(o)}
        </button>
      ))}
    </span>
  );
}

/** Gantry crane glyph in lucide style (lucide has no crane icon). */
export function CraneIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 5h18" />
      <path d="M5 5v15" />
      <path d="M19 5v15" />
      <path d="M3 20h4M17 20h4" />
      <path d="M12 5v6" />
      <path d="M10 11h4v2a2 2 0 0 1-4 0" />
    </svg>
  );
}
