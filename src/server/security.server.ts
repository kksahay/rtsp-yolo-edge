export const ALLOWED_UPSTREAM_HOSTS = new Set<string>([
  "raw.githubusercontent.com",
  "github.com",
  "objects.githubusercontent.com",
]);

const PRIVATE_IP_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^169\.254\./,
  /^0\.0\.0\.0$/,
  /^\[?::1\]?$/,
  /^\[?fc/i,
  /^\[?fd/i,
  /^\[?fe80/i,
  /\.local$/i,
  /\.internal$/i,
];

export function isPrivateOrUnsafeHost(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase();
  if (!normalized) return true;
  return PRIVATE_IP_PATTERNS.some((pattern) => pattern.test(normalized));
}

export function validateSafeHttpsUrl(
  rawUrl: string,
  options?: { strictAllowlist?: boolean },
): { ok: true; url: URL } | { ok: false; reason: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, reason: "Invalid URL syntax" };
  }

  if (parsed.protocol !== "https:") {
    return { ok: false, reason: "Only HTTPS URLs are permitted for edge fetching" };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: "Embedded credentials in URLs are not permitted" };
  }

  if (isPrivateOrUnsafeHost(parsed.hostname)) {
    return { ok: false, reason: "Private, loopback, or link-local hosts are blocked (SSRF protection)" };
  }

  if (options?.strictAllowlist && !ALLOWED_UPSTREAM_HOSTS.has(parsed.hostname.toLowerCase())) {
    return {
      ok: false,
      reason: `Host '${parsed.hostname}' is outside the allowed upstream video proxy allowlist`,
    };
  }

  return { ok: true, url: parsed };
}

export function sanitizeHeaderToken(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 128) return null;
  if (/[\r\n]/.test(trimmed)) return null;
  return trimmed;
}
