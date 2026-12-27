# RTSP YOLO Edge

Production-grade **TanStack Start** application deployed on **Cloudflare Workers** using the official **`cf` CLI** (`cloudflare.config.ts`) and **Cloudflare Workers AI** (`@cf/facebook/detr-resnet-50` + YOLO-style IoU Non-Maximum Suppression, centroid object tracking, and ROI perimeter intrusion analytics).

![RTSP YOLO Edge Preview](./public/og-image.png)

## Architecture

- **Framework**: [TanStack Start](https://tanstack.com/start) (`@tanstack/react-start` + `@tanstack/react-router`) with Vite 8 and `@cloudflare/vite-plugin` v2.
- **Deployment & CLI**: Typed [`cloudflare.config.ts`](./cloudflare.config.ts) built and deployed via Cloudflare's `cf` CLI (`cf dev`, `cf build`, `cf deploy`) with Workers Logs & Traces observability enabled.
- **Edge Object Detection (`src/server/detection.server.ts`)**:
  - Captures live video frames from the viewfinder `<video>` element and posts JPEG frames to the `detectFrameFn` TanStack Start server function.
  - Executes live object detection on **Cloudflare Workers AI (`@cf/facebook/detr-resnet-50`)** via `env.AI`.
  - Applies **class-aware YOLO Non-Maximum Suppression (NMS)** with tunable confidence and IoU thresholds, assigns **persistent centroid Track IDs (`TRK-xxx`)** across frames, and evaluates **Region of Interest (ROI) perimeter intrusions**.
- **RTSP & Intel IoT DevKit Stream Proxy (`src/routes/api/feed.$feedId.ts`)**:
  - Browsers and HTTP Workers cannot natively open raw UDP/TCP RTSP sockets; in production, RTSP cameras are bridged via MediaMTX, Cloudflare Stream (WHIP/WHEP), or HTTPS HLS/MP4 gateways.
  - Streams 7 verified reference videos from [`intel-iot-devkit/sample-videos`](https://github.com/intel-iot-devkit/sample-videos) through an SSRF-hardened, Range-enabled (`206 Partial Content`), CORS-safe Worker proxy with zero Worker-memory buffering.
  - Supports registering custom RTSP ingest descriptors + optional HTTPS bridge URLs with strict private-IP / SSRF validation.
- **Live KPI Charts & Telemetry (`src/components/KpiAnalyticsPanel.tsx`)**:
  - Real-time KPI strip (Total Detections, Active Objects, Mean Confidence, P50/P95 Edge Latency, ROI Intrusions, Workers AI Live Frames).
  - Interactive Recharts visualizations: Detections & Edge Latency Timeline, Object Class Distribution, Confidence Score Histogram, and Live Detection Event Log.

## Development & Deployment (`cf`)

```bash
# Install dependencies
npm install

# Run locally with live Cloudflare Workers AI remote binding
npm run dev       # runs: cf dev

# Typecheck & run unit + live Intel upstream integration tests
npm run typecheck # runs: tsc --noEmit
npm test          # runs: vitest run

# Build Workers output
npm run build     # runs: cf build

# Deploy to Cloudflare Workers
npm run deploy    # runs: cf deploy
```

## Security Controls

- Strict SSRF host validation blocking loopback (`127.0.0.0/8`, `localhost`, `::1`), RFC1918 private networks, and cloud metadata endpoints (`169.254.169.254`), plus explicit upstream host allowlisting for built-in streams.
- Image magic-byte verification (JPEG/PNG/WebP) and payload size capping (`1.5 MB`) on frame inference endpoints.
- Header token CRLF sanitization and `X-Content-Type-Options: nosniff`.
