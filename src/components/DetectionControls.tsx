import { RotateCcw, Shield, SlidersHorizontal } from "lucide-react";

const COCO_FILTER_CLASSES = [
  "person",
  "car",
  "bicycle",
  "truck",
  "bus",
  "bottle",
  "backpack",
  "handbag",
] as const;

const CADENCE_OPTIONS: Array<{ label: string; value: number | null }> = [
  { label: "1.5s", value: 1500 },
  { label: "2.5s", value: 2500 },
  { label: "5s", value: 5000 },
  { label: "Manual", value: null },
];

export interface DetectionControlsProps {
  confidenceThreshold: number;
  onConfidenceChange: (val: number) => void;
  iouThreshold: number;
  onIouChange: (val: number) => void;
  scanIntervalMs: number | null;
  onScanIntervalChange: (val: number | null) => void;
  enabledClasses: string[];
  onToggleClass: (label: string) => void;
  onClearClasses: () => void;
  roiEnabled: boolean;
  onToggleRoi: () => void;
  onResetTelemetry: () => Promise<void>;
  isResetting: boolean;
}

export function DetectionControls({
  confidenceThreshold,
  onConfidenceChange,
  iouThreshold,
  onIouChange,
  scanIntervalMs,
  onScanIntervalChange,
  enabledClasses,
  onToggleClass,
  onClearClasses,
  roiEnabled,
  onToggleRoi,
  onResetTelemetry,
  isResetting,
}: DetectionControlsProps) {
  return (
    <section className="console-panel p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-3">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-signal" />
          <h2 className="text-sm font-semibold text-ink">
            Detection &amp; YOLO NMS parameters
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleRoi}
            className={`console-btn px-2.5 py-1 text-xs ${
              roiEnabled
                ? "console-btn-secondary border-sky/60 text-sky"
                : "console-btn-secondary"
            }`}
          >
            <Shield className="h-3.5 w-3.5" />
            <span>{roiEnabled ? "ROI perimeter on" : "ROI perimeter off"}</span>
          </button>

          <button
            type="button"
            disabled={isResetting}
            onClick={() => void onResetTelemetry()}
            className="console-btn console-btn-secondary px-2.5 py-1 text-xs"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{isResetting ? "Resetting..." : "Reset KPIs"}</span>
          </button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-3">
        {/* Confidence Threshold */}
        <div>
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="conf-slider" className="text-ink-secondary">
              Confidence threshold
            </label>
            <span className="font-mono font-medium text-ink tabular-nums">
              {(confidenceThreshold * 100).toFixed(0)}%
            </span>
          </div>
          <input
            id="conf-slider"
            type="range"
            min={0.15}
            max={0.9}
            step={0.05}
            value={confidenceThreshold}
            onChange={(e) => onConfidenceChange(Number(e.target.value))}
            className="console-range mt-2"
          />
          <p className="mt-1 text-xs text-ink-muted">
            Discards raw predictions below this score before NMS.
          </p>
        </div>

        {/* IoU NMS Threshold */}
        <div>
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="iou-slider" className="text-ink-secondary">
              NMS IoU suppression
            </label>
            <span className="font-mono font-medium text-ink tabular-nums">
              {iouThreshold.toFixed(2)}
            </span>
          </div>
          <input
            id="iou-slider"
            type="range"
            min={0.15}
            max={0.85}
            step={0.05}
            value={iouThreshold}
            onChange={(e) => onIouChange(Number(e.target.value))}
            className="console-range mt-2"
          />
          <p className="mt-1 text-xs text-ink-muted">
            Deduplicates overlapping same-class bounding boxes.
          </p>
        </div>

        {/* Scan Cadence */}
        <div>
          <span className="block text-xs text-ink-secondary">
            Edge scan cadence
          </span>
          <div className="mt-2 grid grid-cols-4 gap-1.5">
            {CADENCE_OPTIONS.map((opt) => {
              const selected = scanIntervalMs === opt.value;
              return (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => onScanIntervalChange(opt.value)}
                  className={`rounded border px-2 py-1.5 font-mono text-xs transition-colors ${
                    selected
                      ? "border-signal bg-signal text-canvas font-semibold"
                      : "border-hairline bg-canvas text-ink-secondary hover:border-hairline-strong hover:text-ink"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-xs text-ink-muted">
            Interval between edge inference frames sent to Workers AI.
          </p>
        </div>
      </div>

      {/* Class Filter Chips */}
      <div className="mt-4 border-t border-hairline pt-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-ink-secondary">Class filter:</span>
          <button
            type="button"
            onClick={onClearClasses}
            className={`rounded border px-2.5 py-1 font-mono text-xs transition-colors ${
              enabledClasses.length === 0
                ? "border-signal bg-elevated text-signal"
                : "border-hairline bg-canvas text-ink-muted hover:text-ink"
            }`}
          >
            All classes
          </button>
          {COCO_FILTER_CLASSES.map((cls) => {
            const active = enabledClasses.includes(cls);
            return (
              <button
                key={cls}
                type="button"
                onClick={() => onToggleClass(cls)}
                className={`rounded border px-2.5 py-1 font-mono text-xs transition-colors ${
                  active
                    ? "border-signal bg-elevated text-ink"
                    : "border-hairline bg-canvas text-ink-muted hover:text-ink"
                }`}
              >
                {cls}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
