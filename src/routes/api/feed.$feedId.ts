import { createFileRoute } from "@tanstack/react-router";
import { getFeedById } from "~/server/catalog.server";
import {
  sanitizeHeaderToken,
  validateSafeHttpsUrl,
} from "~/server/security.server";

async function proxyFeedRequest(
  request: Request,
  feedId: string,
  method: "GET" | "HEAD",
): Promise<Response> {
  const feed = getFeedById(feedId);
  if (!feed) {
    return Response.json(
      { error: `Unknown feed '${feedId}'` },
      { status: 404 },
    );
  }

  const safety = validateSafeHttpsUrl(feed.upstreamUrl, {
    strictAllowlist: !feed.isCustom,
  });
  if (!safety.ok) {
    return Response.json({ error: safety.reason }, { status: 403 });
  }

  const upstreamHeaders = new Headers();
  const rangeHeader = sanitizeHeaderToken(request.headers.get("range"));
  if (rangeHeader && /^bytes=\d*-\d*(,\s*\d*-\d*)*$/i.test(rangeHeader)) {
    upstreamHeaders.set("Range", rangeHeader);
  }

  let upstream: Response;
  try {
    upstream = await fetch(safety.url.toString(), {
      method,
      headers: upstreamHeaders,
      redirect: "follow",
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    return Response.json(
      {
        error:
          err instanceof Error
            ? `Upstream timeout or network error: ${err.message}`
            : "Upstream stream unreachable",
        feedId: feed.id,
      },
      { status: 504 },
    );
  }

  if (!upstream.ok && upstream.status !== 206) {
    return Response.json(
      {
        error: `Upstream video host returned HTTP ${upstream.status}`,
        feedId: feed.id,
      },
      { status: 502 },
    );
  }

  const headers = new Headers();
  const upstreamType = upstream.headers.get("content-type") ?? "";
  const resolvedContentType =
    upstreamType && !upstreamType.includes("octet-stream")
      ? upstreamType
      : feed.upstreamUrl.endsWith(".m3u8")
        ? "application/vnd.apple.mpegurl"
        : "video/mp4";
  headers.set("Content-Type", resolvedContentType);
  const contentLength = upstream.headers.get("content-length");
  if (contentLength) headers.set("Content-Length", contentLength);
  const contentRange = upstream.headers.get("content-range");
  if (contentRange) headers.set("Content-Range", contentRange);
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cache-Control", "public, max-age=3600");
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  headers.set("Access-Control-Expose-Headers", "Content-Length, Content-Range, Accept-Ranges");
  headers.set("Cross-Origin-Resource-Policy", "cross-origin");
  headers.set("X-Content-Type-Options", "nosniff");

  // Stream directly without buffering in Worker memory
  return new Response(method === "HEAD" ? null : upstream.body, {
    status: upstream.status,
    headers,
  });
}

export const Route = createFileRoute("/api/feed/$feedId")({
  server: {
    handlers: {
      GET: async ({ request, params }) =>
        proxyFeedRequest(request, params.feedId, "GET"),
      HEAD: async ({ request, params }) =>
        proxyFeedRequest(request, params.feedId, "HEAD"),
      OPTIONS: async () =>
        new Response(null, {
          status: 204,
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
            "Access-Control-Allow-Headers": "Range",
            "Access-Control-Max-Age": "86400",
          },
        }),
    },
  },
});
