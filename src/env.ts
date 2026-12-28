export function hasWindow(): boolean {
  return typeof window !== "undefined" && typeof document !== "undefined";
}

export function getNativeFetchLater():
  | ((input: RequestInfo | URL, init?: DeferredRequestInit) => FetchLaterResult)
  | undefined {
  const globalLater = (
    globalThis as typeof globalThis & {
      fetchLater?: (
        input: RequestInfo | URL,
        init?: DeferredRequestInit,
      ) => FetchLaterResult;
    }
  ).fetchLater;

  if (typeof globalLater === "function") {
    return globalLater.bind(globalThis);
  }

  if (typeof window !== "undefined" && typeof window.fetchLater === "function") {
    return window.fetchLater.bind(window);
  }

  return undefined;
}

export function isQuotaExceededError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }
  return (error as { name?: unknown }).name === "QuotaExceededError";
}

export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

export function isKeepaliveSupported(): boolean {
  try {
    if (typeof Request === "undefined") {
      return false;
    }
    return "keepalive" in Request.prototype;
  } catch {
    return false;
  }
}

export function resolveUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") {
    return input;
  }
  if (input instanceof URL) {
    return input.href;
  }
  if (typeof Request !== "undefined" && input instanceof Request) {
    return input.url;
  }
  return String(input);
}
