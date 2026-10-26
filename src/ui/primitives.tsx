/** Small building blocks shared by the HUD panels. */
import type { ReactNode } from 'react';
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

/** Status tag: a coloured square dot and the word, on a faint tint of the same colour. */
export function Tag({ spec, className }: { spec: PillSpec; className?: string }) {
  return (
    <span className={clsx('ui-tag', className)} style={{ color: spec.color, background: tint(spec.color, 0.12) }}>
      <i style={{ background: spec.color }} />
      {spec.label}
    </span>
  );
}

/** Thin progress bar, value 0..1. */
export function Bar({ value, color, className }: { value: number; color?: string; className?: string }) {
  const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return (
    <span className={clsx('ui-bar', className)}>
      <span style={{ width: `${v * 100}%`, background: color }} />
    </span>
  );
}

/** Label / value line in a details panel. */
export function KV({ k, children }: { k: ReactNode; children: ReactNode }) {
  return (
    <div className="ui-kv">
      <span className="ui-kv-k">{k}</span>
      <span className="ui-kv-v">{children}</span>
    </div>
  );
}

/** Clickable reference to another object; selecting it opens its details. */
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
      <X size={15} />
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
  label,
}: {
  options: readonly T[];
  value: T;
  onChange(v: T): void;
  render?: (o: T) => ReactNode;
  label?: string;
}) {
  return (
    <span className="ui-seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o)}
          type="button"
          role="radio"
          aria-checked={o === value}
          className={clsx(o === value && 'is-on')}
          onClick={() => onChange(o)}
        >
          {render(o)}
        </button>
      ))}
    </span>
  );
}

/** Small uppercase heading with a rule, used to split panels into sections. */
export function SectionHead({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="ui-sec-head">
      <span>{children}</span>
      {aside && <span className="ui-sec-aside">{aside}</span>}
    </div>
  );
}

/** Gantry crane glyph in lucide style (lucide has no crane icon). */
export function CraneIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 5h18" />
      <path d="M5 5v15" />
      <path d="M19 5v15" />
      <path d="M3 20h4M17 20h4" />
      <path d="M12 5v6" />
      <path d="M10 11h4v2a2 2 0 0 1-4 0" />
    </svg>
  );
}

/** The product mark: the cross-section of a hollow-core slab, on a safety-orange square. */
export function Mark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 26 26" aria-hidden className="ui-mark">
      <rect width="26" height="26" rx="3" fill="var(--orange)" />
      <path d="M4 9h18l-1 8H5z" fill="var(--ink)" />
      {[8.2, 13, 17.8].map((x) => (
        <circle key={x} cx={x} cy="13" r="1.9" fill="var(--orange)" />
      ))}
    </svg>
  );
}
