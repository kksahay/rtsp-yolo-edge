# RTSP YOLO Edge — Strict API Contract & File Ownership Boundary

This document governs parallel development between the **Frontend UI Agent (Codex)** and the **Backend / Workers Agent (Gemini)**.

## 1. Strict File Ownership Boundary (DO NOT CROSS)

### Shared Read-Only Files (Frozen during parallel build)
- `package.json`, `tsconfig.json`, `vite.config.ts`, `cloudflare.config.ts`, `.gitignore`
- `src/router.tsx`
- `src/contracts/vision.ts`
- `CONTRACT.md`

### Frontend Owner: Codex (Low Effort)
You EXCLUSIVELY own and may create/edit:
- `src/styles/app.css`
- `src/routes/__root.tsx`
- `src/routes/index.tsx`
- `src/components/**` (all React UI components, canvas YOLO overlay, Recharts KPI dashboards, RTSP bridge modal, controls)
- `public/favicon.svg`, `public/site.webmanifest` (NOTE: `public/og-image.png` (1200x630 AI-generated), `public/favicon.png`, and `public/apple-touch-icon.png` are ALREADY generated and present in `public/` — wire them in `<head>` meta tags & links and do not delete them!)

**Codex MUST NOT modify:** `src/server/**`, `src/routes/api/**`, `src/contracts/**`, `cloudflare.config.ts`, `vite.config.ts`, `package.json`, `tests/**`.

### Backend Owner: Gemini
Exclusively owns and implements:
- `src/server/**` (`functions.ts`, `catalog.server.ts`, `detection.server.ts`, `telemetry.server.ts`, `security.server.ts`)
- `src/routes/api/**` (`feed.$feedId.ts`, `health.ts`)
- `tests/**`

---

## 2. Exported TanStack Start Server Functions (`~/server/functions`)

Import from `~/server/functions` and invoke directly in route `loader` or via `useServerFn(...)` in React components:

1. `listFeedsFn()` (`GET`)
   - Returns: `Promise<FeedCatalogResponse>`
   - Contains curated Intel IoT DevKit sample feeds (served via same-origin CORS-safe `/api/feed/:feedId` proxy) + any custom registered feeds + `workersAiBound`, `edgeModelName`, `rtspBridgeNote`, `referenceRepoUrl`.

2. `detectFrameFn({ data: DetectFrameInput })` (`POST`)
   - Input (`DetectFrameInput`):
     - `feedId: string`
     - `imageBase64: string` (JPEG data URL or raw base64 from `canvas.toDataURL('image/jpeg', 0.72)` — resize capture canvas to max ~640px wide so payloads stay fast & <100KB!)
     - `frameWidth: number`
     - `frameHeight: number`
     - `timestampSec: number`
     - `confidenceThreshold?: number` (default `0.35`)
     - `iouThreshold?: number` (default `0.45`)
     - `enabledClasses?: string[]` (optional filter; omit or empty = all classes)
     - `roiZone?: RoiZone` (optional normalized `{ id, label, xmin, ymin, xmax, ymax }`)
   - Returns: `Promise<DetectFrameResult>`
   - Runs real object detection on Cloudflare Workers AI (`@cf/facebook/detr-resnet-50`) + YOLO NMS IoU post-processing + centroid tracking IDs + ROI intrusion check + records metrics into KPI telemetry.

3. `getKpiTelemetryFn({ data?: { feedId?: string } })` (`GET`)
   - Returns: `Promise<KpiDashboardSnapshot>`
   - Provides KPI summary cards, `timeSeries`, `classDistribution`, `confidenceBuckets`, and `recentEvents` for Recharts visualizations & event logs.

4. `probeIntelFeedFn({ data: { feedId: string } })` (`POST`)
   - Returns: `Promise<ProbeFeedResult>`
   - Performs live upstream HTTP HEAD verification against the Intel IoT DevKit sample video URL and returns latency, status, byte size, and byte-range support.

5. `registerCustomFeedFn({ data: RegisterCustomFeedInput })` (`POST`)
   - Registers a custom RTSP ingest URI (plus optional HTTPS MP4/HLS/MJPEG bridge URL) with strict SSRF validation.
   - Returns: `Promise<VideoFeed>`

6. `resetTelemetryFn({ data?: { feedId?: string } })` (`POST`)
   - Resets telemetry counters and returns a fresh `Promise<KpiDashboardSnapshot>`.

## 3. HTTP Server Routes
- `GET /api/feed/:feedId` — Range-enabled, CORS-safe video stream proxy for Intel IoT DevKit MP4s (`<video src={feed.playbackUrl} crossOrigin="anonymous" />`).
- `GET /api/health` — JSON runtime health & Workers AI status.

## 4. Visual & Meta Requirements
- Palette aligned with the AI-generated `public/og-image.png`:
  - Obsidian optical canvas `#0B0D10`, panel `#12161D`, elevated `#181D26`, crisp 1px hairlines `#232A36`
  - Primary text `#F4F6F8`, muted `#9BA3B0`
  - Optical signal orange `#FF5A1F` (vehicles / primary detection accent), emerald `#22C55E` (person / live lock), sky `#38BDF8` (secondary classes), amber `#F59E0B` (ROI alerts)
- Use tabular numerals (`tabular-nums`) and crisp monospace for telemetry readouts (`FPS`, `ms`, confidence scores, bounding box coordinates).
- Complete Open Graph + Twitter Card + favicon + manifest tags in `src/routes/__root.tsx`:
  - `og:type`, `og:title`, `og:description`, `og:image` (`/og-image.png`), `og:image:width` (`1200`), `og:image:height` (`630`), `og:image:alt`, `og:site_name`
  - `twitter:card` (`summary_large_image`), `twitter:title`, `twitter:description`, `twitter:image` (`/og-image.png`)
  - `<link rel="icon" type="image/svg+xml" href="/favicon.svg">`, `<link rel="icon" type="image/png" href="/favicon.png">`, `<link rel="apple-touch-icon" href="/apple-touch-icon.png">`, `<link rel="manifest" href="/site.webmanifest">`
- Zero external unverified CDN images or broken URLs. Keep fonts clean (system/geometric + Google Fonts Inter & JetBrains Mono optional with solid fallback).
