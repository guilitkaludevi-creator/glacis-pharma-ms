/* Résilience & observabilité client — Glacis Pharma (Vidéos 11.19.42 & 11.23.52) */

export interface MetricSnapshot {
  requests: number;
  retries: number;
  errors: number;
  lastLatencyMs: number;
  lastOkAt: string | null;
  lastError: string | null;
}

const metrics: MetricSnapshot = {
  requests: 0,
  retries: 0,
  errors: 0,
  lastLatencyMs: 0,
  lastOkAt: null,
  lastError: null,
};

export function structuredLog(
  level: "info" | "warn" | "error",
  event: string,
  details?: Record<string, unknown>
): void {
  const payload = {
    ts: new Date().toISOString(),
    level,
    app: "glacis-pharma",
    event,
    ...(details ?? {}),
  };
  const fn =
    level === "error"
      ? console.error
      : level === "warn"
        ? console.warn
        : console.info;
  fn("[GlacisLog]", JSON.stringify(payload));
}

export function createIdempotencyKey(prefix = "op"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function withRetryBackoff<T>(
  fn: () => Promise<T>,
  label: string,
  retries = 3
): Promise<T> {
  let lastError: unknown;
  metrics.requests += 1;
  for (let attempt = 1; attempt <= retries; attempt++) {
    const started = Date.now();
    try {
      const result = await fn();
      metrics.lastLatencyMs = Date.now() - started;
      metrics.lastOkAt = new Date().toISOString();
      return result;
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        metrics.retries += 1;
        const delayMs =
          Math.pow(2, attempt - 1) * 450 + Math.floor(Math.random() * 250);
        structuredLog("warn", "retry_backoff", {
          label,
          attempt,
          retries,
          delayMs,
          error: err instanceof Error ? err.message : String(err),
        });
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }
  metrics.errors += 1;
  metrics.lastError =
    lastError instanceof Error ? lastError.message : String(lastError);
  structuredLog("error", "operation_failed", {
    label,
    error: metrics.lastError,
  });
  throw lastError;
}

export function getResilienceMetrics(): MetricSnapshot {
  return { ...metrics };
}

export function safeExternalUrl(url: string | null | undefined): string {
  if (!url || typeof url !== "string") return "#";
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : "#";
}
