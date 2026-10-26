/**
 * Small vertical control stack beside the details card (like the reference): zoom in / out, reset
 * the view, and a legend that explains the colours in the 3D view (with the graphics setting).
 */
import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { House, Info, Minus, Plus } from 'lucide-react';
import { PIECE_TYPES } from '@/types/factory';
import { useTwinStore } from '@/store/useTwinStore';
import { moldPhaseColor, moldPhaseLabel, pieceColor, statusColor } from '@/lib/theme';
import { cameraRequest, sceneHooks } from '@/scene/registry';
import { effectiveLevel, useQuality, type GraphicsMode } from '@/scene/quality';
import { Segmented } from './primitives';

const GRAPHICS_MODES: readonly GraphicsMode[] = ['auto', 'high', 'low'];
const GRAPHICS_LABEL: Record<GraphicsMode, string> = { auto: 'Auto', high: 'High', low: 'Low' };

/** Auto / High / Low. Auto lowers sharpness, then shadows, when frames get slow. */
function GraphicsSetting() {
  const mode = useQuality((s) => s.mode);
  const level = useQuality(effectiveLevel);
  const setMode = useQuality((s) => s.setMode);
  return (
    <div className="ui-graphics-row">
      <span className="ui-section-title">Graphics</span>
      <Segmented small options={GRAPHICS_MODES} value={mode} onChange={setMode} render={(m) => GRAPHICS_LABEL[m]} />
      {mode === 'auto' && <small className="ui-muted">now {level}</small>}
    </div>
  );
}

const STATUS_WORDS: { label: string; color: string; text: string }[] = [
  { label: 'Working', color: statusColor.busy, text: 'crews busy' },
  { label: 'Waiting', color: statusColor.warn, text: 'needs a mold, crane or concrete' },
  { label: 'Blocked / Down', color: statusColor.bad, text: 'cannot move on / broken' },
  { label: 'Idle / Off shift', color: statusColor.off, text: 'nothing to do / no crew' },
];

export function SceneControls() {
  const factory = useTwinStore((s) => s.factory);
  const [legend, setLegend] = useState(false);
  const ask = (patch: Partial<typeof cameraRequest>) => {
    Object.assign(cameraRequest, patch);
    sceneHooks.invalidate();
  };

  useEffect(() => {
    if (!legend) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setLegend(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [legend]);

  return (
    <div className="ui-scene-controls" data-occlude="right">
      <div className="ui-ctrl-stack card">
        <button type="button" title="Zoom in" aria-label="Zoom in" onClick={() => ask({ zoom: 1.35 })}>
          <Plus size={15} />
        </button>
        <button type="button" title="Zoom out" aria-label="Zoom out" onClick={() => ask({ zoom: 1 / 1.35 })}>
          <Minus size={15} />
        </button>
        <button type="button" title="Reset view (Home)" aria-label="Reset view" onClick={() => ask({ home: true })}>
          <House size={15} />
        </button>
        <button
          type="button"
          title="Legend and graphics"
          aria-label="Legend"
          aria-expanded={legend}
          className={clsx(legend && 'is-on')}
          onClick={() => setLegend((v) => !v)}
        >
          <Info size={15} />
        </button>
      </div>
      {legend && (
        <div className="ui-legend-card card" role="dialog" aria-label="Legend">
          <span className="ui-section-title">Pieces</span>
          <ul>
            {PIECE_TYPES.map((t) => (
              <li key={t}>
                <i className="ui-swatch" style={{ background: pieceColor[t] }} />
                {factory.pieceTypes[t].label}
              </li>
            ))}
            <li>
              <i className="ui-swatch is-cage" />
              Rebar cage (no concrete yet)
            </li>
          </ul>
          <span className="ui-section-title">Molds</span>
          <ul>
            {(Object.keys(moldPhaseColor) as (keyof typeof moldPhaseColor)[]).map((k) => (
              <li key={k}>
                <i className="ui-swatch" style={{ background: moldPhaseColor[k] }} />
                {moldPhaseLabel[k]}
              </li>
            ))}
          </ul>
          <span className="ui-section-title">Step labels</span>
          <ul>
            {STATUS_WORDS.map((w) => (
              <li key={w.label}>
                <i className="ui-swatch is-round" style={{ background: w.color }} />
                <b>{w.label}</b>
                <small>{w.text}</small>
              </li>
            ))}
          </ul>
          <p className="ui-muted">Zoom in to see progress rings on curing pieces. Sample data.</p>
          <GraphicsSetting />
        </div>
      )}
    </div>
  );
}
