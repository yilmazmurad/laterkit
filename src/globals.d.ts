/**
 * Ambient types for the Fetch Later API.
 * TypeScript's DOM lib does not ship these yet because the API is Chromium-only.
 */
interface DeferredRequestInit extends RequestInit {
  activateAfter?: number;
}

interface FetchLaterResult {
  readonly activated: boolean;
}

interface Window {
  fetchLater?(
    input: RequestInfo | URL,
    init?: DeferredRequestInit,
  ): FetchLaterResult;
}

declare function fetchLater(
  input: RequestInfo | URL,
  init?: DeferredRequestInit,
): FetchLaterResult;
