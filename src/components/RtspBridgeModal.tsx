import { useState } from "react";
import { Info, X } from "lucide-react";
import type {
  FeedCategory,
  RegisterCustomFeedInput,
  VideoFeed,
} from "~/contracts/vision";

export interface RtspBridgeModalProps {
  open: boolean;
  rtspBridgeNote: string;
  onClose: () => void;
  onRegister: (input: RegisterCustomFeedInput) => Promise<VideoFeed>;
}

const CATEGORIES: FeedCategory[] = [
  "traffic",
  "pedestrian",
  "retail",
  "industrial",
  "manufacturing",
];

export function RtspBridgeModal({
  open,
  rtspBridgeNote,
  onClose,
  onRegister,
}: RtspBridgeModalProps) {
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [category, setCategory] = useState<FeedCategory>("traffic");
  const [rtspIngestUri, setRtspIngestUri] = useState(
    "rtsp://camera-gw.internal:554/live/ch1",
  );
  const [httpBridgeUrl, setHttpBridgeUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await onRegister({
        name,
        location,
        category,
        rtspIngestUri,
        httpBridgeUrl: httpBridgeUrl.trim() ? httpBridgeUrl.trim() : undefined,
      });
      setName("");
      setLocation("");
      setHttpBridgeUrl("");
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to register RTSP feed",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-canvas/80 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rtsp-modal-title"
    >
      <div className="console-panel w-full max-w-lg overflow-hidden">
        <div className="flex items-center justify-between border-b border-hairline px-5 py-3.5">
          <h2 id="rtsp-modal-title" className="text-base font-semibold text-ink">
            Connect RTSP camera bridge
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close RTSP modal"
            className="rounded p-1 text-ink-muted hover:bg-elevated hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-5">
          <div className="flex items-start gap-2.5 rounded-lg border border-hairline bg-input p-3 text-xs text-ink-secondary">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky" />
            <p className="leading-relaxed">{rtspBridgeNote}</p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="feed-name"
                className="block text-xs text-ink-secondary"
              >
                Camera name
              </label>
              <input
                id="feed-name"
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="North Gate Entrance"
                className="mt-1.5 w-full rounded border border-hairline bg-input px-3 py-2 text-sm text-ink placeholder:text-ink-muted"
              />
            </div>

            <div>
              <label
                htmlFor="feed-location"
                className="block text-xs text-ink-secondary"
              >
                Site location
              </label>
              <input
                id="feed-location"
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Building B · Dock 4"
                className="mt-1.5 w-full rounded border border-hairline bg-input px-3 py-2 text-sm text-ink placeholder:text-ink-muted"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="feed-category"
              className="block text-xs text-ink-secondary"
            >
              Monitoring profile
            </label>
            <select
              id="feed-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as FeedCategory)}
              className="mt-1.5 w-full rounded border border-hairline bg-input px-3 py-2 text-sm text-ink"
            >
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="rtsp-uri"
              className="block text-xs text-ink-secondary"
            >
              RTSP ingest URI
            </label>
            <input
              id="rtsp-uri"
              type="text"
              required
              value={rtspIngestUri}
              onChange={(e) => setRtspIngestUri(e.target.value)}
              placeholder="rtsp://edge-gateway:8554/stream1"
              className="mt-1.5 w-full rounded border border-hairline bg-input px-3 py-2 font-mono text-xs text-ink placeholder:text-ink-muted"
            />
          </div>

          <div>
            <label
              htmlFor="http-bridge"
              className="block text-xs text-ink-secondary"
            >
              HTTPS playback bridge URL (optional)
            </label>
            <input
              id="http-bridge"
              type="url"
              value={httpBridgeUrl}
              onChange={(e) => setHttpBridgeUrl(e.target.value)}
              placeholder="https://stream-bridge.example.com/live.mp4"
              className="mt-1.5 w-full rounded border border-hairline bg-input px-3 py-2 font-mono text-xs text-ink placeholder:text-ink-muted"
            />
            <p className="mt-1 text-xs text-ink-muted">
              Leave blank to validate descriptor metadata with the Intel Urban Street reference feed.
            </p>
          </div>

          {error ? (
            <div className="rounded border border-danger/50 bg-elevated px-3 py-2 text-xs text-danger">
              {error}
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="console-btn console-btn-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="console-btn console-btn-primary"
            >
              {submitting ? "Registering..." : "Register camera"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
