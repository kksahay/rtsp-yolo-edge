/// <reference types="vite/client" />

declare module "cloudflare:workers" {
  export interface CloudflareEnv {
    AI?: {
      run: (model: string, input: Record<string, unknown>) => Promise<unknown>;
    };
    APP_ENV?: string;
  }
  export const env: CloudflareEnv;
}
