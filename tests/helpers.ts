import { vi } from "vitest";

export interface MockLaterCall {
  input: RequestInfo | URL;
  init?: DeferredRequestInit;
  result: { activated: boolean };
  aborted: boolean;
}

export function installFetchLaterMock(): {
  calls: MockLaterCall[];
  activateAll: () => void;
} {
  const calls: MockLaterCall[] = [];

  const fetchLater = (
    input: RequestInfo | URL,
    init?: DeferredRequestInit,
  ): FetchLaterResult => {
    const result = { activated: false };
    const call: MockLaterCall = {
      input,
      result,
      aborted: false,
      ...(init !== undefined ? { init } : {}),
    };
    calls.push(call);

    init?.signal?.addEventListener("abort", () => {
      call.aborted = true;
    });

    return result;
  };

  vi.stubGlobal("fetchLater", fetchLater);
  Object.defineProperty(window, "fetchLater", {
    configurable: true,
    writable: true,
    value: fetchLater,
  });

  return {
    calls,
    activateAll() {
      for (const call of calls) {
        if (!call.aborted) {
          call.result.activated = true;
        }
      }
    },
  };
}

export function uninstallFetchLater(): void {
  vi.stubGlobal("fetchLater", undefined);
  Reflect.deleteProperty(window, "fetchLater");
  Reflect.deleteProperty(globalThis, "fetchLater");
}

export function jsonResponse(): Response {
  return new Response(null, { status: 204 });
}
