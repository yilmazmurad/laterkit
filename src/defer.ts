import { getNativeFetchLater, hasWindow } from "./env.js";
import { sendImmediately } from "./send.js";
import type { DeferredFetchHandle, DeferredFetchInit } from "./types.js";

interface ScheduleOptions {
  forceFallback?: boolean;
}

function mergeSignals(
  userSignal: AbortSignal | undefined,
  controller: AbortController,
): void {
  if (!userSignal) {
    return;
  }
  if (userSignal.aborted) {
    controller.abort(userSignal.reason);
    return;
  }
  userSignal.addEventListener(
    "abort",
    () => {
      controller.abort(userSignal.reason);
    },
    { once: true },
  );
}

function createNativeHandle(
  input: RequestInfo | URL,
  init: DeferredFetchInit | undefined,
  nativeFetchLater: NonNullable<ReturnType<typeof getNativeFetchLater>>,
): DeferredFetchHandle {
  let currentInput = input;
  let currentInit = init;
  let controller = new AbortController();
  let result: FetchLaterResult | undefined;
  let aborted = false;
  let activated = false;

  const register = (): void => {
    controller = new AbortController();
    mergeSignals(currentInit?.signal ?? undefined, controller);
    if (controller.signal.aborted) {
      aborted = true;
      result = undefined;
      return;
    }

    const deferredInit: DeferredRequestInit = {
      ...currentInit,
      signal: controller.signal,
    };

    result = nativeFetchLater(currentInput, deferredInit);
  };

  register();

  const handle: DeferredFetchHandle = {
    get activated() {
      if (activated) {
        return true;
      }
      if (result?.activated) {
        activated = true;
        return true;
      }
      return false;
    },
    abort() {
      if (handle.activated) {
        return;
      }
      aborted = true;
      controller.abort();
    },
    update(nextInput, nextInit) {
      if (aborted && !handle.activated) {
        return;
      }
      if (!handle.activated) {
        controller.abort();
      }
      aborted = false;
      activated = false;
      currentInput = nextInput;
      currentInit = nextInit;
      register();
    },
  };

  return handle;
}

function createFallbackHandle(
  input: RequestInfo | URL,
  init: DeferredFetchInit | undefined,
): DeferredFetchHandle {
  let currentInput = input;
  let currentInit = init;
  let activated = false;
  let aborted = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let userAbortCleanup: (() => void) | undefined;

  const cleanupListeners = (): void => {
    if (!hasWindow()) {
      return;
    }
    window.removeEventListener("pagehide", onPageHide);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
    userAbortCleanup?.();
    userAbortCleanup = undefined;
  };

  const send = (): void => {
    if (aborted || activated) {
      return;
    }
    activated = true;
    cleanupListeners();
    const sendInit: {
      method?: string;
      headers?: HeadersInit;
      body?: BodyInit | null;
      credentials?: RequestCredentials;
      mode?: RequestMode;
    } = {};
    if (currentInit?.method !== undefined) {
      sendInit.method = currentInit.method;
    }
    if (currentInit?.headers !== undefined) {
      sendInit.headers = currentInit.headers;
    }
    if (currentInit?.body !== undefined) {
      sendInit.body = currentInit.body;
    }
    if (currentInit?.credentials !== undefined) {
      sendInit.credentials = currentInit.credentials;
    }
    if (currentInit?.mode !== undefined) {
      sendInit.mode = currentInit.mode;
    }
    void sendImmediately(currentInput, sendInit);
  };

  const onPageHide = (): void => {
    send();
  };

  const onVisibilityChange = (): void => {
    if (document.visibilityState === "hidden") {
      send();
    }
  };

  const arm = (): void => {
    cleanupListeners();
    if (aborted || activated) {
      return;
    }

    const activateAfter = currentInit?.activateAfter;
    if (typeof activateAfter === "number") {
      if (activateAfter < 0) {
        throw new RangeError("activateAfter must be a non-negative number");
      }
      timer = setTimeout(() => {
        send();
      }, activateAfter);
    }

    if (hasWindow()) {
      window.addEventListener("pagehide", onPageHide);
      document.addEventListener("visibilitychange", onVisibilityChange);
    }

    const userSignal = currentInit?.signal ?? undefined;
    if (userSignal) {
      if (userSignal.aborted) {
        aborted = true;
        cleanupListeners();
        return;
      }
      const onUserAbort = (): void => {
        handle.abort();
      };
      userSignal.addEventListener("abort", onUserAbort, { once: true });
      userAbortCleanup = () => {
        userSignal.removeEventListener("abort", onUserAbort);
      };
    }
  };

  const handle: DeferredFetchHandle = {
    get activated() {
      return activated;
    },
    abort() {
      if (activated) {
        return;
      }
      aborted = true;
      cleanupListeners();
    },
    update(nextInput, nextInit) {
      if (aborted && !activated) {
        return;
      }
      currentInput = nextInput;
      currentInit = nextInit;
      activated = false;
      aborted = false;
      arm();
    },
  };

  arm();
  return handle;
}

function createNoopHandle(): DeferredFetchHandle {
  let aborted = false;
  return {
    get activated() {
      return false;
    },
    abort() {
      aborted = true;
    },
    update() {
      if (aborted) {
        return;
      }
    },
  };
}

/**
 * Schedule a deferred request. Uses native `fetchLater` when available;
 * otherwise waits for `pagehide`, `visibilitychange` → hidden, or
 * `activateAfter`, then sends with keepalive `fetch` / `sendBeacon`.
 */
export function deferFetch(
  input: RequestInfo | URL,
  init?: DeferredFetchInit,
): DeferredFetchHandle {
  return scheduleDeferredFetch(input, init);
}

export function scheduleDeferredFetch(
  input: RequestInfo | URL,
  init?: DeferredFetchInit,
  options: ScheduleOptions = {},
): DeferredFetchHandle {
  if (typeof init?.activateAfter === "number" && init.activateAfter < 0) {
    throw new RangeError("activateAfter must be a non-negative number");
  }

  if (!hasWindow() && getNativeFetchLater() === undefined) {
    return createNoopHandle();
  }

  const nativeFetchLater = options.forceFallback
    ? undefined
    : getNativeFetchLater();

  if (nativeFetchLater) {
    return createNativeHandle(input, init, nativeFetchLater);
  }

  return createFallbackHandle(input, init);
}
