export type FetchRetryOptions = {
  attempts?: number;
  timeoutMs?: number;
  delaysMs?: number[];
  maxRetryAfterMs?: number;
  retryableStatuses?: number[];
  sleep?: (milliseconds: number) => Promise<void>;
};

const defaultSleep = (milliseconds: number) =>
  new Promise<void>(resolve => setTimeout(resolve, milliseconds));

/**
 * Retry only transient upstream failures. Non-retryable HTTP responses are
 * returned unchanged so callers can preserve their own error semantics.
 */
export async function fetchWithRetry(
  input: RequestInfo | URL,
  init: RequestInit = {},
  options: FetchRetryOptions = {}
): Promise<Response> {
  const attempts = Math.max(1, options.attempts ?? 3);
  const timeoutMs = options.timeoutMs ?? 8000;
  const delays = options.delaysMs?.length ? options.delaysMs : [750, 1500];
  const retryable = new Set(options.retryableStatuses ?? [429, 502, 503, 504]);
  const maxRetryAfterMs = options.maxRetryAfterMs ?? 3000;
  const sleep = options.sleep ?? defaultSleep;

  for (let attempt = 0; attempt < attempts; attempt++) {
    let response: Response;
    try {
      response = await fetch(input, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs)
      });
    } catch (error) {
      if (attempt + 1 >= attempts) throw error;
      await sleep(delays[Math.min(attempt, delays.length - 1)]);
      continue;
    }

    if (!retryable.has(response.status) || attempt + 1 >= attempts) return response;

    const retryAfter = response.headers.get("retry-after");
    const retryAfterSeconds = retryAfter === null ? Number.NaN : Number(retryAfter);
    const retryAfterDate = retryAfter ? Date.parse(retryAfter) : Number.NaN;
    const requestedDelay = Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
      ? retryAfterSeconds * 1000
      : Number.isFinite(retryAfterDate)
        ? Math.max(0, retryAfterDate - Date.now())
        : delays[Math.min(attempt, delays.length - 1)];
    const delay = Math.min(requestedDelay, maxRetryAfterMs);

    try { await response.arrayBuffer(); } catch { /* release the response before retrying */ }
    await sleep(delay);
  }

  throw new Error("Upstream request failed after all retry attempts.");
}
