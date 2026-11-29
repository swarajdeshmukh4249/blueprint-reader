import React, { useEffect, useRef, useState } from 'react';
import { Check, Crosshair, RotateCcw } from 'lucide-react';
import { CalibrationManager } from '../../calibration/CalibrationManager.ts';

const UNITS = ['m', 'mm', 'ft', 'in'];

function Step({ n, title, done, active, children }) {
  return (
    <li className={`relative pl-10 ${active || done ? '' : 'opacity-55'}`}>
      <span
        className={`absolute left-0 top-0 grid h-7 w-7 place-items-center rounded-full border text-xs ${
          done ? 'border-accent bg-accent text-paper' : active ? 'border-accent text-accent' : 'border-ink/20 text-ink/50'
        }`}
        aria-hidden="true"
      >
        {done ? <Check className="h-3.5 w-3.5" /> : n}
      </span>
      <p className="font-display text-[15px] leading-7">{title}</p>
      <div className="mt-2">{children}</div>
    </li>
  );
}

/**
 * Two-point scale calibration. With an image it shows a large preview to click
 * on; for DXF/PDF/IFC (hidePreview) the clicks happen in the viewer beside it
 * and this renders only the step-by-step inspector.
 */
export default function ScaleCalibrationPanel({
  imageUrl,
  onScaleApplied,
  hidePreview = false,
  calibrationStatus = 'manual_required',
  autoCalibration,
}) {
  const [state, setState] = useState(CalibrationManager.getState());
  const [inputValue, setInputValue] = useState('');
  const [imageSize, setImageSize] = useState(null);
  const [appliedCalibration, setAppliedCalibration] = useState(null);
  const imageRef = useRef(null);

  useEffect(() => {
    CalibrationManager.reset();
    setState({ ...CalibrationManager.getState() });
    setInputValue('');
    setImageSize(null);
    setAppliedCalibration(null);

    // Points can also be picked inside the DXF/PDF viewers, so stay in sync with the manager.
    const unsubscribe = CalibrationManager.subscribe((next) => setState({ ...next }));
    return () => unsubscribe?.();
  }, [imageUrl]);

  const handleImageClick = (event) => {
    if (!state.scaleMode || !imageRef.current) return;
    const rect = imageRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    CalibrationManager.addPoint({
      x: (event.clientX - rect.left) * (imageRef.current.naturalWidth / rect.width),
      y: (event.clientY - rect.top) * (imageRef.current.naturalHeight / rect.height),
      space: 'image',
    });
  };

  const pixelDistance =
    state.pointA && state.pointB
      ? Math.sqrt(
          (state.pointB.x - state.pointA.x) ** 2 +
            (state.pointB.y - state.pointA.y) ** 2 +
            ((state.pointB.z || 0) - (state.pointA.z || 0)) ** 2,
        )
      : null;

  const apply = async () => {
    const value = parseFloat(inputValue);
    if (!value || value <= 0) return;
    CalibrationManager.setRealWorldDistance(value, state.unit);
    const current = CalibrationManager.getState();
    if (!current.pointA || !current.pointB || !current.scaleFactor) return;
    const calibration = {
      point_a: current.pointA,
      point_b: current.pointB,
      real_world_distance: value,
      unit: current.unit,
      pixel_distance: pixelDistance,
      scale_factor: current.scaleFactor,
    };
    await onScaleApplied?.(calibration);
    setAppliedCalibration(calibration);
    CalibrationManager.disable();
  };

  const startOver = () => {
    CalibrationManager.reset();
    setInputValue('');
    setAppliedCalibration(null);
  };

  const pickAgain = () => {
    CalibrationManager.reselectPoints();
    CalibrationManager.enable();
    setAppliedCalibration(null);
  };

  const hasBoth = Boolean(state.pointA && state.pointB);
  // DXF points are in drawing units; images and PDFs are in pixels.
  const unitLabel = state.pointA?.space === 'dxf' ? 'units' : 'px';
  const measuring = state.scaleMode && !hasBoth;
  const prompt = !state.scaleMode
    ? null
    : !state.pointA
      ? 'Click the first end of a dimension you know'
      : !state.pointB
        ? 'Now click the other end'
        : null;
  const value = parseFloat(inputValue);
  const canApply = hasBoth && value > 0;

  const inspector = (
    <aside className="studio-panel p-5 xl:sticky xl:top-6">
      <div className="flex items-center justify-between gap-3">
        <p className="studio-kicker">Calibrate scale</p>
        <span
          className={`rounded-full border px-2.5 py-0.5 text-[11px] ${
            calibrationStatus === 'auto_calibrated'
              ? 'border-accent/40 text-accent'
              : 'border-amber-500/40 text-amber-600 dark:text-amber-300'
          }`}
        >
          {calibrationStatus === 'auto_calibrated' ? 'Auto-detected' : 'Manual'}
        </span>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-ink/60">
        {calibrationStatus === 'auto_calibrated'
          ? `${autoCalibration?.scale_ratio || 'A scale'} was detected${
              autoCalibration?.mm_per_pixel ? ` (${autoCalibration.mm_per_pixel.toFixed(3)} mm/px)` : ''
            }. Measure a known dimension to confirm or override it.`
          : 'No reliable scale was found on this drawing. Measure one dimension you know, like an overall wall length.'}
      </p>

      <ol className="mt-6 space-y-6">
        <Step n={1} title="Pick a known dimension" done={hasBoth} active={!hasBoth}>
          {!state.scaleMode && !hasBoth ? (
            <button
              type="button"
              onClick={() => CalibrationManager.enable()}
              className="studio-btn studio-btn--primary h-9 !text-[11px]"
            >
              <Crosshair className="h-3.5 w-3.5" /> Start measuring
            </button>
          ) : (
            <div className="space-y-2 text-sm">
              <div className="flex items-center gap-4">
                <span className="flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-full ${state.pointA ? 'bg-emerald-500' : 'border border-ink/30'}`} />{' '}
                  Point A
                </span>
                <span className="flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-full ${state.pointB ? 'bg-accent' : 'border border-ink/30'}`} />{' '}
                  Point B
                </span>
                {pixelDistance && (
                  <span className="ml-auto tabular-nums text-ink/60">
                    {pixelDistance.toFixed(1)} {unitLabel}
                  </span>
                )}
              </div>
              {measuring && <p className="text-xs text-accent">{prompt}</p>}
              {hasBoth && (
                <button
                  type="button"
                  onClick={pickAgain}
                  className="text-xs text-ink/60 underline-offset-4 hover:text-accent hover:underline"
                >
                  Pick the points again
                </button>
              )}
            </div>
          )}
        </Step>

        <Step n={2} title="Enter its real length" done={hasBoth && value > 0} active={hasBoth}>
          <div className="flex gap-2">
            <input
              type="number"
              min="0"
              step="any"
              inputMode="decimal"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder="e.g. 14"
              disabled={!hasBoth}
              aria-label="Real-world length"
              className="h-10 min-w-0 flex-1 rounded-xl border border-ink/15 bg-transparent px-3 text-sm tabular-nums text-ink placeholder:text-ink/35 focus:border-accent focus:outline-none disabled:opacity-50"
            />
            <select
              value={state.unit}
              onChange={(e) => CalibrationManager.setRealWorldDistance(Number(inputValue) || 0, e.target.value)}
              aria-label="Unit"
              className="h-10 rounded-xl border border-ink/15 bg-paper-2 px-3 text-sm text-ink focus:border-accent focus:outline-none"
            >
              {UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
        </Step>

        <Step n={3} title="Apply the scale" done={Boolean(appliedCalibration)} active={canApply}>
          <button
            type="button"
            onClick={apply}
            disabled={!canApply}
            className="studio-btn studio-btn--primary h-10 w-full justify-center disabled:cursor-not-allowed disabled:opacity-40"
          >
            Apply scale
          </button>
        </Step>
      </ol>

      {appliedCalibration && (
        <div className="mt-6 rounded-xl border border-accent/30 bg-accent/[0.07] p-4">
          <p className="studio-kicker !text-accent">Scale applied</p>
          <p className="mt-2 font-display text-2xl tabular-nums">
            1 {unitLabel === 'px' ? 'px' : 'unit'} = {appliedCalibration.scale_factor.toPrecision(3)} {appliedCalibration.unit}
          </p>
          <p className="mt-1 text-xs text-ink/60">
            {appliedCalibration.real_world_distance} {appliedCalibration.unit} across{' '}
            {appliedCalibration.pixel_distance.toFixed(1)} {unitLabel}
          </p>
        </div>
      )}

      {(hasBoth || appliedCalibration) && (
        <button
          type="button"
          onClick={startOver}
          className="mt-5 inline-flex items-center gap-1.5 text-xs text-ink/55 hover:text-accent"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Start over
        </button>
      )}
    </aside>
  );

  if (hidePreview) return inspector;

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <section className="studio-panel relative overflow-hidden p-4">
        {prompt && (
          <div className="pointer-events-none absolute left-1/2 top-4 z-10 -translate-x-1/2 rounded-full bg-ink px-4 py-1.5 text-xs text-paper shadow-lg">
            {prompt}
          </div>
        )}
        <div className="grid min-h-[420px] place-items-center rounded-xl bg-ink/[0.04] p-4">
          {imageUrl ? (
            <div className="relative inline-block">
              <img
                ref={imageRef}
                src={imageUrl}
                alt="Drawing to calibrate"
                onLoad={() =>
                  setImageSize({
                    width: imageRef.current?.naturalWidth || 0,
                    height: imageRef.current?.naturalHeight || 0,
                  })
                }
                onClick={handleImageClick}
                className={`block max-h-[calc(100dvh-260px)] max-w-full bg-white shadow-[0_18px_50px_-24px_rgba(0,0,0,0.45)] ${
                  measuring ? 'cursor-crosshair' : ''
                }`}
              />
              {imageSize && (
                <div className="pointer-events-none absolute inset-0">
                  {hasBoth && (
                    <svg
                      className="absolute inset-0 h-full w-full"
                      viewBox={`0 0 ${imageSize.width} ${imageSize.height}`}
                      preserveAspectRatio="none"
                      aria-label="Measured distance"
                    >
                      <line
                        x1={state.pointA.x}
                        y1={state.pointA.y}
                        x2={state.pointB.x}
                        y2={state.pointB.y}
                        stroke="hsl(var(--accent))"
                        strokeWidth={Math.max(imageSize.width, imageSize.height) / 400}
                        strokeDasharray="10 6"
                      />
                    </svg>
                  )}
                  {[state.pointA, state.pointB].filter(Boolean).map((point, index) => (
                    <div
                      key={`${point.x}-${point.y}-${index}`}
                      className="absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1"
                      style={{ left: `${(point.x / imageSize.width) * 100}%`, top: `${(point.y / imageSize.height) * 100}%` }}
                    >
                      <span
                        className={`h-3.5 w-3.5 rounded-full border-2 border-white shadow ${
                          index === 0 ? 'bg-emerald-500' : 'bg-accent'
                        }`}
                      />
                      <span className="rounded bg-ink px-1 text-[10px] font-medium text-paper">{index === 0 ? 'A' : 'B'}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="text-sm text-ink/50">No preview available for this file.</p>
          )}
        </div>
      </section>
      {inspector}
    </div>
  );
}
