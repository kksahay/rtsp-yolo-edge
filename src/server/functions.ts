import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  DetectFrameInputSchema,
  ProbeFeedInputSchema,
  RegisterCustomFeedInputSchema,
  type DetectFrameResult,
  type FeedCatalogResponse,
  type KpiDashboardSnapshot,
  type ProbeFeedResult,
  type VideoFeed,
} from "~/contracts/vision";

const OptionalFeedIdSchema = z
  .object({
    feedId: z.string().min(1).max(80).optional(),
  })
  .optional();

export const listFeedsFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<FeedCatalogResponse> => {
    const { getFeedCatalog } = await import("./catalog.server");
    return getFeedCatalog();
  },
);

export const detectFrameFn = createServerFn({ method: "POST" })
  .validator(DetectFrameInputSchema)
  .handler(async ({ data }): Promise<DetectFrameResult> => {
    const { runEdgeObjectDetection } = await import("./detection.server");
    return runEdgeObjectDetection(data);
  });

export const getKpiTelemetryFn = createServerFn({ method: "GET" })
  .validator(OptionalFeedIdSchema)
  .handler(async ({ data }): Promise<KpiDashboardSnapshot> => {
    const { getKpiSnapshot } = await import("./telemetry.server");
    return getKpiSnapshot(data?.feedId);
  });

export const probeIntelFeedFn = createServerFn({ method: "POST" })
  .validator(ProbeFeedInputSchema)
  .handler(async ({ data }): Promise<ProbeFeedResult> => {
    const { probeFeedUpstream } = await import("./catalog.server");
    return probeFeedUpstream(data.feedId);
  });

export const registerCustomFeedFn = createServerFn({ method: "POST" })
  .validator(RegisterCustomFeedInputSchema)
  .handler(async ({ data }): Promise<VideoFeed> => {
    const { registerCustomFeed } = await import("./catalog.server");
    return registerCustomFeed(data);
  });

export const resetTelemetryFn = createServerFn({ method: "POST" })
  .validator(OptionalFeedIdSchema)
  .handler(async ({ data }): Promise<KpiDashboardSnapshot> => {
    const { resetTelemetry } = await import("./telemetry.server");
    return resetTelemetry(data?.feedId);
  });
