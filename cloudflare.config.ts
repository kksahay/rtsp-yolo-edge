import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "rtsp-yolo-edge",
    compatibilityDate: "2026-12-27",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint: "@tanstack/react-start/server-entry",
    env: {
      AI: bindings.ai({ dev: { remote: true } }),
      APP_ENV: bindings.text("production"),
    },
    observability: {
      enabled: true,
      headSamplingRate: 1,
      traces: {
        enabled: true,
        headSamplingRate: 1,
        persist: true,
      },
    },
  },
});
