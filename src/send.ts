import { isKeepaliveSupported, resolveUrl } from "./env.js";

export interface ImmediateSendInit {
  method?: string;
  headers?: HeadersInit;
  body?: BodyInit | null;
  credentials?: RequestCredentials;
  mode?: RequestMode;
}

function headerRecord(headers?: HeadersInit): Record<string, string> {
  if (!headers) {
    return {};
  }
  if (headers instanceof Headers) {
    const record: Record<string, string> = {};
    headers.forEach((value, key) => {
      record[key] = value;
    });
    return record;
  }
  if (Array.isArray(headers)) {
    return Object.fromEntries(headers);
  }
  return { ...headers };
}

function bodyAsBeaconData(body: BodyInit | null | undefined): BodyInit | null {
  if (body === undefined || body === null) {
    return null;
  }
  return body;
}

function canUseSendBeacon(
  method: string,
  body: BodyInit | null | undefined,
): boolean {
  return (
    method.toUpperCase() === "POST" &&
    body !== undefined &&
    body !== null &&
    typeof navigator !== "undefined" &&
    typeof navigator.sendBeacon === "function"
  );
}

function sendBeaconFallback(url: string, init: ImmediateSendInit): boolean {
  const body = bodyAsBeaconData(init.body);
  if (!canUseSendBeacon(init.method ?? "GET", body) || body === null) {
    return false;
  }

  const headers = headerRecord(init.headers);
  const contentType =
    headers["content-type"] ?? headers["Content-Type"] ?? "text/plain";

  let payload: BodyInit = body;
  if (typeof body === "string") {
    payload = new Blob([body], { type: contentType });
  }

  try {
    return navigator.sendBeacon(url, payload);
  } catch {
    return false;
  }
}

/**
 * Send a request immediately, preferring `fetch` with `keepalive: true`.
 * POST bodies fall back to `navigator.sendBeacon` when keepalive is unavailable
 * or the keepalive fetch fails.
 */
export async function sendImmediately(
  input: RequestInfo | URL,
  init: ImmediateSendInit = {},
): Promise<void> {
  const url = resolveUrl(input);
  const method = (init.method ?? "GET").toUpperCase();
  const keepalive = isKeepaliveSupported();

  if (typeof fetch === "function") {
    try {
      const requestInit: RequestInit = {
        method,
        keepalive,
      };
      if (init.headers !== undefined) {
        requestInit.headers = init.headers;
      }
      if (init.body !== undefined) {
        requestInit.body = init.body;
      }
      if (init.credentials !== undefined) {
        requestInit.credentials = init.credentials;
      }
      if (init.mode !== undefined) {
        requestInit.mode = init.mode;
      }
      await fetch(url, requestInit);
      return;
    } catch (error) {
      if (sendBeaconFallback(url, { ...init, method })) {
        return;
      }
      throw error;
    }
  }

  if (sendBeaconFallback(url, { ...init, method })) {
    return;
  }

  throw new Error("laterkit: no fetch or sendBeacon implementation available");
}
