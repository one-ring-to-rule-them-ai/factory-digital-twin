/**
 * Per-station overlays: a clickable floor zone that tints on hover / selection / alerts, a small
 * floating label (step, short name, status word, queue), a pulsing ring at the queue when it backs
 * up, and a pulsing red ground ring under the bottleneck.
 */
import { useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, Line } from '@react-three/drei';
import { useShallow } from 'zustand/react/shallow';
import * as THREE from 'three';
import { useTwinStore } from '@/store/useTwinStore';
import type { AlertLevel, StationDef } from '@/types/factory';
import { alertColor, palette, stationStatusColor, statusColor } from '@/lib/theme';
import { bottleneckTitle } from '@/sim/bottleneck';
import { stageShortLabel, stationPill } from '@/ui/lookup';
import { selectHandlers } from './util';
import { cameraFocus } from './registry';
import { onScreenPosition } from './labelPos';
import { useIsMobile } from '@/lib/device';
import './scene.css';

/**
 * Where the floating label sits: just above the floor at the station's front (south) edge, so it
 * reads like a painted bay sign and does not cover the work in progress.
 */
export function labelAnchor(s: StationDef): [number, number, number] {
  const fp = s.footprint;
  if (s.labelAt) return [s.labelAt.x, 1.2, s.labelAt.z];
  return [fp.x, 1.2, fp.z + fp.d / 2 - 0.6];
}

function useStationView(id: string) {
  return useTwinStore(
    useShallow((s) => {
      const st = s.snapshot.stations[id];
      const bn = s.snapshot.bottleneck;
      return {
        status: st?.status ?? 'idle',
        pill: stationPill(st, s.factory.stations.find((d) => d.id === id)?.kind).label,
        bnTitle: bn?.stationId === id ? bottleneckTitle(s.factory, bn) : '',
        queue: st?.queue.length ?? 0,
        active: st?.active.length ?? 0,
        slots: st?.slots ?? 0,
        alert: (st?.queueAlert ?? 'ok') as AlertLevel,
        bottleneck: s.snapshot.bottleneck?.stationId === id,
        selected: s.selection?.kind === 'station' && s.selection.id === id,
        hovered: s.hover?.kind === 'station' && s.hover.id === id,
      };
    }),
  );
}

const colors = {
  accent: new THREE.Color(palette.orange),
  bad: new THREE.Color(statusColor.bad),
  warn: new THREE.Color(statusColor.warn),
};

function Zone({ s }: { s: StationDef }) {
  const v = useStationView(s.id);
  const fill = useRef<THREE.MeshBasicMaterial>(null);
  const fp = s.footprint;
  const outline = useMemo(() => {
    const w = fp.w / 2 - 0.4;
    const d = fp.d / 2 - 0.4;
    return [
      [fp.x - w, 0.06, fp.z - d],
      [fp.x + w, 0.06, fp.z - d],
      [fp.x + w, 0.06, fp.z + d],
      [fp.x - w, 0.06, fp.z + d],
      [fp.x - w, 0.06, fp.z - d],
    ] as [number, number, number][];
  }, [fp]);

  useFrame(({ clock }) => {
    const m = fill.current;
    if (!m) return;
    const pulse = 0.5 + 0.5 * Math.sin(clock.elapsedTime * 4);
    let op = 0;
    if (v.selected) {
      m.color.copy(colors.accent);
      op = 0.14;
    } else if (v.hovered) {
      m.color.copy(colors.accent);
      op = 0.11;
    } else if (v.bottleneck) {
      m.color.copy(colors.bad);
      op = 0.07 + 0.1 * pulse;
    } else if (v.alert !== 'ok') {
      m.color.copy(v.alert === 'critical' ? colors.bad : colors.warn);
      op = 0.04 + 0.06 * pulse;
    }
    m.opacity = op;
  });

  const lineColor = v.selected || v.hovered ? palette.orange : v.bottleneck ? statusColor.bad : null;

  return (
    <group>
      <mesh
        rotation-x={-Math.PI / 2}
        position={[fp.x, 0.04, fp.z]}
        {...selectHandlers({ kind: 'station', id: s.id })}
      >
        <planeGeometry args={[fp.w - 0.8, fp.d - 0.8]} />
        <meshBasicMaterial ref={fill} transparent opacity={0} depthWrite={false} toneMapped={false} />
      </mesh>
      {lineColor && (
        <Line
          points={outline}
          color={lineColor}
          lineWidth={v.selected ? 2.6 : 2}
          dashed={!v.selected && !v.bottleneck}
          dashSize={1}
          gapSize={0.6}
          transparent
          opacity={0.9}
          raycast={() => null}
        />
      )}
    </group>
  );
}

function QueuePulse({ s }: { s: StationDef }) {
  const alert = useTwinStore((st) => st.snapshot.stations[s.id]?.queueAlert ?? 'ok');
  const ring = useRef<THREE.Mesh>(null);
  const matRef = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    if (!ring.current || !matRef.current) return;
    const t = (clock.elapsedTime * 0.8) % 1;
    ring.current.scale.setScalar(1 + t * 2.2);
    matRef.current.opacity = 0.6 * (1 - t);
  });
  if (alert === 'ok') return null;
  return (
    <mesh ref={ring} rotation-x={-Math.PI / 2} position={[s.queueAt.x, 0.08, s.queueAt.z]} raycast={() => null}>
      <ringGeometry args={[1.5, 1.85, 40]} />
      <meshBasicMaterial ref={matRef} color={alertColor[alert]} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

/** Pulsing red ring on the ground under the bottleneck station. */
function BottleneckBeacon() {
  const factory = useTwinStore((s) => s.factory);
  const id = useTwinStore((s) => s.snapshot.bottleneck?.stationId);
  const group = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const ringMat = useRef<THREE.MeshBasicMaterial>(null);
  const st = factory.stations.find((s) => s.id === id);
  useFrame(({ clock }) => {
    const t = (clock.elapsedTime * 0.6) % 1;
    if (ring.current) ring.current.scale.setScalar(0.6 + t * 1.2);
    if (ringMat.current) ringMat.current.opacity = 0.5 * (1 - t);
  });
  if (!st) return null;
  const fp = st.footprint;
  const r = Math.min(fp.w, fp.d) / 2;
  return (
    <group ref={group} position={[fp.x, 0, fp.z]}>
      <mesh ref={ring} rotation-x={-Math.PI / 2} position={[0, 0.1, 0]} raycast={() => null}>
        <ringGeometry args={[r * 0.9, r, 48]} />
        <meshBasicMaterial ref={ringMat} color={statusColor.bad} transparent depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}

/** Below this camera zoom, labels use the short step name (full name on hover / selection). */
const COMPACT_ZOOM = 7;

/** True while the camera is zoomed out far enough for compact labels. Re-renders only on change. */
function useCompact() {
  const [compact, setCompact] = useState(false);
  useFrame(({ camera }) => {
    const c = (camera as THREE.OrthographicCamera).zoom < COMPACT_ZOOM;
    if (c !== compact) setCompact(c);
  });
  return compact;
}

function Label({ s, at, compact }: { s: StationDef; at: [number, number, number]; compact: boolean }) {
  const v = useStationView(s.id);
  const mobile = useIsMobile();
  // Phones: only the step number, a full tag for the selected step and the bottleneck.
  const mini = mobile && !v.selected && !v.bottleneck;
  const short = (compact || mobile) && !v.selected && !(v.hovered && !mobile) && !v.bottleneck;
  const select = useTwinStore((st) => st.select);
  const setHover = useTwinStore((st) => st.setHover);
  const box = useRef<HTMLDivElement>(null);
  const tag = useRef<HTMLDivElement>(null);
  const place = useMemo(() => onScreenPosition(() => box.current, () => tag.current, 60), []);
  const cls = [
    'tw-label',
    v.alert !== 'ok' && `tw-alert-${v.alert}`,
    v.bottleneck && 'tw-bottleneck',
    v.selected && 'tw-selected',
    v.hovered && !mobile && 'tw-hovered',
    short && 'tw-compact',
    mini && 'tw-mini',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <Html
      position={at}
      center
      zIndexRange={[20, 0]}
      style={{ pointerEvents: 'none' }}
      calculatePosition={mobile ? place : undefined}
    >
      <div
        ref={box}
        className={cls}
        aria-label={`${s.step}. ${s.name}`}
        // The label lives in its own React root inside the canvas wrapper: stop events here so the
        // canvas does not treat them as clicks on empty space (which would clear the selection).
        onClick={(e) => {
          e.stopPropagation();
          select({ kind: 'station', id: s.id });
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          Object.assign(cameraFocus, { x: s.footprint.x, z: s.footprint.z, pending: true });
        }}
        onPointerDown={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
        onPointerEnter={(e) => e.pointerType !== 'touch' && setHover({ kind: 'station', id: s.id })}
        onPointerLeave={(e) => e.pointerType !== 'touch' && setHover(null)}
      >
        {v.bottleneck && !mobile && (
          <div className="tw-bn-tag" ref={tag}>
            Bottleneck{v.bnTitle && v.bnTitle !== s.name ? ` · ${v.bnTitle}` : ''}
          </div>
        )}
        <span
          className="tw-step"
          style={v.bottleneck || v.selected || v.status === 'working' ? undefined : { background: stationStatusColor[v.status] }}
        >
          {s.step}
        </span>
        {mini ? (
          v.queue > 0 &&
          v.alert !== 'ok' && (
            <span className="tw-mini-q" style={{ background: alertColor[v.alert] }} aria-label={`${v.queue} waiting`}>
              {v.queue}
            </span>
          )
        ) : (
          <>
            {mobile && v.bottleneck && !v.selected ? (
              // Phones: one red tag instead of a tag over the label, so it does not cover its neighbours.
              <span className="tw-name tw-bn-inline">Bottleneck{v.bnTitle && v.bnTitle !== s.name ? ` · ${v.bnTitle}` : ''}</span>
            ) : (
              <span className="tw-name">{short ? stageShortLabel[s.kind] : s.name}</span>
            )}
            {v.status !== 'working' && !(mobile && !v.selected) && <span className="tw-status">{v.pill}</span>}
            {v.queue > 0 && !(mobile && v.bottleneck && !v.selected) && (
              <span className="tw-q" style={v.alert === 'ok' ? undefined : { color: alertColor[v.alert] }} title="Pieces waiting in the queue">
                {v.queue} waiting
              </span>
            )}
          </>
        )}
      </div>
    </Html>
  );
}

export default function StationOverlays() {
  const factory = useTwinStore((s) => s.factory);
  const compact = useCompact();
  return (
    <group>
      {factory.stations.map((s) => (
        <group key={s.id}>
          <Zone s={s} />
          <QueuePulse s={s} />
          <Label s={s} at={labelAnchor(s)} compact={compact} />
        </group>
      ))}
      <YardLabel />
      <BottleneckBeacon />
    </group>
  );
}

/**
 * The stacking yard is where step 7 ends and trucks take over; it is not a numbered step. Its sign
 * shows the stock waiting for trucks; clicking it opens step 7.
 */
function YardLabel() {
  const yard = useTwinStore((s) => s.factory.layout.yard);
  const stackingId = useTwinStore((s) => s.factory.stations.find((d) => d.kind === 'stacking')?.id);
  const inYard = useTwinStore((s) => s.snapshot.kpis.inYard);
  const select = useTwinStore((s) => s.select);
  const mobile = useIsMobile();
  const box = useRef<HTMLDivElement>(null);
  const place = useMemo(() => onScreenPosition(() => box.current, undefined, 40), []);
  return (
    <Html
      position={[yard.x, 2, yard.z + yard.d / 2 - 4]}
      center
      zIndexRange={[20, 0]}
      style={{ pointerEvents: 'none' }}
      calculatePosition={mobile ? place : undefined}
    >
      <div
        ref={box}
        className="tw-label tw-yard"
        title="Finished pieces stacked in the yard, waiting for trucks"
        onClick={(e) => {
          e.stopPropagation();
          if (stackingId) select({ kind: 'station', id: stackingId });
        }}
        onPointerDown={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
      >
        <span className="tw-name">Yard</span>
        <span className="tw-q">{mobile ? inYard : `${inYard} stacked · to trucks`}</span>
      </div>
    </Html>
  );
}
