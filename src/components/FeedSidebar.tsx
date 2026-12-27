import { useState } from "react";
import {
  Activity,
  Camera,
  CheckCircle2,
  Plus,
  RefreshCw,
  XCircle,
} from "lucide-react";
import type { ProbeFeedResult, VideoFeed } from "~/contracts/vision";

export interface FeedSidebarProps {
  feeds: VideoFeed[];
  activeFeedId: string;
  onSelectFeed: (feedId: string) => void;
  onProbeFeed: (feedId: string) => Promise<ProbeFeedResult>;
  onOpenRtspModal: () => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "Live";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function FeedSidebar({
  feeds,
  activeFeedId,
  onSelectFeed,
  onProbeFeed,
  onOpenRtspModal,
}: FeedSidebarProps) {
  const [probingId, setProbingId] = useState<string | null>(null);
  const [probes, setProbes] = useState<Record<string, ProbeFeedResult>>({});

  const handleProbe = async (feedId: string) => {
    setProbingId(feedId);
    try {
      const result = await onProbeFeed(feedId);
      setProbes((prev) => ({ ...prev, [feedId]: result }));
    } finally {
      setProbingId(null);
    }
  };

  return (
    <aside className="console-panel flex flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-hairline px-4 py-3">
        <div className="flex items-center gap-2">
          <Camera className="h-4 w-4 text-signal" />
          <h2 className="text-sm font-semibold text-ink">Camera feeds</h2>
          <span className="rounded bg-elevated px-1.5 py-0.5 font-mono text-xs text-ink-muted tabular-nums">
            {feeds.length}
          </span>
        </div>
        <button
          type="button"
          onClick={onOpenRtspModal}
          className="console-btn console-btn-secondary px-2.5 py-1 text-xs"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add RTSP</span>
        </button>
      </div>

      <div className="divide-y divide-hairline overflow-y-auto max-h-[600px]">
        {feeds.map((feed) => {
          const isActive = feed.id === activeFeedId;
          const probe = probes[feed.id];
          const isProbing = probingId === feed.id;

          return (
            <div
              key={feed.id}
              className={`px-4 py-3 transition-colors ${
                isActive ? "bg-elevated" : "hover:bg-elevated/50"
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectFeed(feed.id)}
                className="w-full text-left"
              >
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`text-sm font-medium ${
                      isActive ? "text-signal" : "text-ink"
                    }`}
                  >
                    {feed.name}
                  </span>
                  <span className="shrink-0 rounded border border-hairline bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">
                    {feed.category}
                  </span>
                </div>
                <p className="mt-1 text-xs text-ink-muted line-clamp-2">
                  {feed.description}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[11px] text-ink-secondary tabular-nums">
                  <span>{feed.resolution}</span>
                  <span>{formatBytes(feed.fileSizeBytes)}</span>
                  <span className="text-ink-muted">
                    {feed.expectedClasses.slice(0, 3).join(", ")}
                  </span>
                </div>
              </button>

              <div className="mt-2.5 flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={isProbing}
                  onClick={() => void handleProbe(feed.id)}
                  className="inline-flex items-center gap-1.5 rounded border border-hairline bg-canvas px-2 py-1 font-mono text-[11px] text-ink-secondary transition-colors hover:border-hairline-strong hover:text-ink disabled:opacity-50"
                >
                  {isProbing ? (
                    <RefreshCw className="h-3 w-3 animate-spin" />
                  ) : (
                    <Activity className="h-3 w-3 text-signal" />
                  )}
                  <span>{isProbing ? "Probing..." : "Probe upstream"}</span>
                </button>

                {probe ? (
                  <span
                    className={`inline-flex items-center gap-1 font-mono text-[11px] tabular-nums ${
                      probe.reachable ? "text-live" : "text-danger"
                    }`}
                  >
                    {probe.reachable ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5" />
                    )}
                    {probe.reachable
                      ? `HTTP ${probe.httpStatus} ${probe.latencyMs}ms${probe.acceptsRanges ? " Range" : ""}`
                      : `Error ${probe.httpStatus || "net"}`}
                  </span>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
