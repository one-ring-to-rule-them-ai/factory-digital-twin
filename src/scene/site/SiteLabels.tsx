/**
 * Floating paper tags on the site, like the plant's step labels: the crane (what it is doing, or
 * what it waits for), the laydown (pieces delivered, waiting to be lifted) and the gate (deliveries
 * unloading now). Clicking the crane or laydown tag opens the crane card.
 */
import { useMemo, useRef } from 'react';
import { Html } from '@react-three/drei';
import clsx from 'clsx';
import { useShallow } from 'zustand/react/shallow';
import { useTwinStore } from '@/store/useTwinStore';
import type { Selection } from '@/types/factory';
import { onScreenPosition } from '../labelPos';
import { useIsMobile } from '@/lib/device';
import '../scene.css';
import type { SiteModel } from './siteModel';

function Tag({ at, sel, children, className }: { at: [number, number, number]; sel?: Selection; children: React.ReactNode; className?: string }) {
  const select = useTwinStore((s) => s.select);
  const setHover = useTwinStore((s) => s.setHover);
  const selected = useTwinStore((s) => !!sel && s.selection?.kind === sel.kind && s.selection.id === sel.id);
  const mobile = useIsMobile();
  const box = useRef<HTMLDivElement>(null);
  const place = useMemo(() => onScreenPosition(() => box.current, undefined, 60), []);
  return (
    <Html position={at} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }} calculatePosition={mobile ? place : undefined}>
      <div
        ref={box}
        className={clsx('tw-label tw-yard tw-site', selected && 'tw-selected', className)}
        onClick={(e) => {
          e.stopPropagation();
          if (sel) select(sel);
        }}
        onPointerDown={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
        onPointerEnter={(e) => e.pointerType !== 'touch' && sel && setHover(sel)}
        onPointerLeave={(e) => e.pointerType !== 'touch' && setHover(null)}
      >
        {children}
      </div>
    </Html>
  );
}

export default function SiteLabels({ model }: { model: SiteModel }) {
  const id = model.def.id;
  const L = model.layout;
  const v = useTwinStore(
    useShallow((s) => {
      const site = s.snapshot.sites?.[id];
      const lift = site?.lift;
      return {
        crane: site?.crane.status ?? 'idle',
        lifting: lift ? model.def.pieces[lift.index]!.mark : '',
        waiting: site?.waiting?.factory ? 'factory' : site?.waiting ? 'supplier' : '',
        laydown: site?.counts.laydown ?? 0,
        trucks: site?.deliveries.length ?? 0,
        truckName: site?.deliveries[0]?.name ?? '',
      };
    }),
  );
  const mobile = useIsMobile();
  const crane = { kind: 'siteCrane', id } as const;
  const ld = L.laydown;
  const craneText =
    v.crane === 'lifting'
      ? `Lifting ${v.lifting}`
      : v.crane === 'waiting'
        ? v.waiting === 'factory'
          ? 'Waiting for the factory'
          : 'Waiting for steel'
        : v.crane === 'offShift'
          ? 'Off shift'
          : 'Idle';
  const ldAt: [number, number, number] = L.side === 's' ? [ld.x, 1.5, ld.z + ld.d / 2 - 1] : [ld.x + ld.w / 2 - 1, 1.5, ld.z + ld.d / 2 - 3];
  return (
    <group>
      <Tag at={[L.crane.x, L.crane.height + 3, L.crane.z]} sel={crane} className={clsx(v.crane === 'waiting' && (v.waiting === 'factory' ? 'tw-alert-critical' : 'tw-alert-warn'))}>
        <span className="tw-name">Crane</span>
        <span className="tw-status" style={{ color: v.crane === 'waiting' ? (v.waiting === 'factory' ? 'var(--red)' : 'var(--ochre)') : v.crane === 'lifting' ? 'var(--orange)' : undefined }}>
          {craneText}
        </span>
      </Tag>
      <Tag at={ldAt} sel={crane}>
        <span className="tw-name">Laydown</span>
        <span className="tw-q">{v.laydown}</span>
      </Tag>
      {v.trucks > 0 && !mobile && (
        <Tag at={[L.unload.x, 4.6, L.unload.z]}>
          <span className="tw-name">Unloading</span>
          <span className="tw-q" style={{ color: 'var(--steel, #5d7a96)' }}>
            {v.truckName}
            {v.trucks > 1 ? ` +${v.trucks - 1}` : ''}
          </span>
        </Tag>
      )}
    </group>
  );
}
