/**
 * PLACEHOLDER HUD overlay. Owned by agent C (src/ui), who will replace it.
 * The overlay root ignores pointer events; each card re-enables them so the 3D scene stays clickable.
 */
import { useTwinStore, SPEEDS } from '@/store/useTwinStore';
import { formatDayClock } from '@/lib/time';

export default function Hud() {
  const kpis = useTwinStore((s) => s.snapshot.kpis);
  const t = useTwinStore((s) => s.snapshot.t);
  const bottleneck = useTwinStore((s) => s.snapshot.bottleneck);
  const factory = useTwinStore((s) => s.factory);
  const selection = useTwinStore((s) => s.selection);
  const playing = useTwinStore((s) => s.playing);
  const speed = useTwinStore((s) => s.speed);
  const { togglePlay, setSpeed } = useTwinStore.getState();
  const bn = bottleneck && factory.stations.find((s) => s.id === bottleneck.stationId);

  return (
    <div className="hud">
      <div className="card" style={{ position: 'absolute', top: 16, left: 16, padding: 16, minWidth: 280 }}>
        <div style={{ fontWeight: 700 }}>
          {factory.name} <span className="pill">Sample data</span>
        </div>
        <div style={{ color: 'var(--text-muted)', marginTop: 4 }}>{formatDayClock(t)}</div>
        <div style={{ marginTop: 8 }}>
          Finished today: <b>{kpis.finishedToday}</b> / {kpis.targetPerDay} · On time: <b>{kpis.onTimePct.toFixed(0)}%</b> · WIP:{' '}
          <b>{kpis.wip}</b>
        </div>
        {bn && (
          <div style={{ marginTop: 6 }}>
            Bottleneck: <b>{bn.name}</b> — {bottleneck!.reason}
          </div>
        )}
        <div style={{ marginTop: 8, display: 'flex', gap: 6 }}>
          <button onClick={togglePlay}>{playing ? 'Pause' : 'Play'}</button>
          {SPEEDS.map((s) => (
            <button key={s} onClick={() => setSpeed(s)} style={{ fontWeight: s === speed ? 700 : 400 }}>
              {s}×
            </button>
          ))}
        </div>
        {selection && (
          <div style={{ marginTop: 8, color: 'var(--text-muted)' }}>
            Selected: {selection.kind} {selection.id}
          </div>
        )}
      </div>
    </div>
  );
}
