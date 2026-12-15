/**
 * Minimal HTTP client for the ubill API (https://ubill.ge/api-docs).
 * Base URL: https://api.ubill.dev/v1
 * Auth: most endpoints take the company key in a `key` header; a few legacy
 * GET endpoints (e.g. /sms/balance) take it as a `key` query parameter.
 */

export type Query = Record<string, string | number | boolean | undefined>;

export class UbillError extends Error {
  constructor(
    message: string,
    public httpStatus: number,
    public body: unknown,
  ) {
    super(message);
  }
}

export class UbillClient {
  constructor(
    private apiKey: string,
    private baseUrl = "https://api.ubill.dev",
    private timeoutMs = 95_000, // Cloudflare cuts off at 100s (HTTP 524)
  ) {}

  async request(
    method: "GET" | "POST",
    path: string,
    opts: { query?: Query; body?: unknown; keyInQuery?: boolean } = {},
  ): Promise<unknown> {
    const url = new URL(`/v1${path}`, this.baseUrl);
    for (const [k, v] of Object.entries(opts.query ?? {})) {
      if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
    }
    if (opts.keyInQuery) url.searchParams.set("key", this.apiKey);

    const headers: Record<string, string> = { Accept: "application/json" };
    if (!opts.keyInQuery) headers.key = this.apiKey;
    if (opts.body !== undefined) headers["Content-Type"] = "application/json";

    let res: Response;
    try {
      res = await fetch(url, {
        method,
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (e) {
      const cause = (e as { cause?: { message?: string } }).cause?.message;
      throw new Error(`Could not reach ${url.origin}: ${cause ?? (e as Error).message}`);
    }

    const text = await res.text();
    let data: unknown = text;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      /* non-JSON body, keep as text */
    }

    if (!res.ok) {
      const hint = HTTP_HINTS[res.status] ?? "";
      throw new UbillError(
        `ubill HTTP ${res.status}${hint ? ` (${hint})` : ""}`,
        res.status,
        data,
      );
    }

    // ubill returns statusID 0 on success; anything else is an API-level error.
    if (data && typeof data === "object" && "statusID" in data) {
      const sid = Number((data as { statusID: unknown }).statusID);
      if (!Number.isNaN(sid) && sid !== 0) {
        throw new UbillError(
          `ubill statusID ${sid}: ${(data as { message?: string }).message ?? "error"}`,
          res.status,
          data,
        );
      }
    }
    return data;
  }
}

const HTTP_HINTS: Record<number, string> = {
  401: "invalid API key or missing permission for this endpoint",
  403: "your IP is not on the ubill allow-list",
  404: "not found",
  415: "Content-Type must be application/json",
  429: "rate limit exceeded, retry later",
  524: "Cloudflare 100s timeout, try a smaller batch",
};
