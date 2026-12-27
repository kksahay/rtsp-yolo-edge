import { createFileRoute } from "@tanstack/react-router";
import { getAllFeeds, isWorkersAiAvailable } from "~/server/catalog.server";

export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: async () => {
        const workersAiBound = await isWorkersAiAvailable();
        return Response.json(
          {
            status: "ok",
            service: "rtsp-yolo-edge",
            runtime: "cloudflare-workers",
            framework: "tanstack-start",
            workersAiBound,
            catalogCount: getAllFeeds().length,
            timestampIso: new Date().toISOString(),
          },
          {
            headers: {
              "Cache-Control": "no-store",
              "X-Content-Type-Options": "nosniff",
            },
          },
        );
      },
    },
  },
});
