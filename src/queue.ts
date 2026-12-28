import { isQuotaExceededError, utf8ByteLength } from "./env.js";
import { scheduleDeferredFetch } from "./defer.js";
import { sendImmediately } from "./send.js";
import { jsonArraySerializer } from "./serialize.js";
import {
  DEFAULT_MAX_BATCH_BYTES,
  type BeaconQueue,
  type BeaconQueueOptions,
  type DeferredFetchHandle,
} from "./types.js";

function withJsonContentType(headers?: HeadersInit): HeadersInit {
  const merged = new Headers(headers);
  if (!merged.has("Content-Type")) {
    merged.set("Content-Type", "application/json");
  }
  return merged;
}

export function createBeaconQueue<T>(
  options: BeaconQueueOptions<T>,
): BeaconQueue<T> {
  const method = options.method ?? "POST";
  const headers = withJsonContentType(options.headers);
  const serialize = options.serialize ?? jsonArraySerializer<T>;
  const maxBatchBytes = options.maxBatchBytes ?? DEFAULT_MAX_BATCH_BYTES;
  const maxEvents = options.maxEvents;

  let events: T[] = [];
  let pending: DeferredFetchHandle | null = null;
  let disposed = false;
  let forceFallback = false;
  let flushing: Promise<void> | null = null;

  const serializedBody = (): string => serialize(events);

  const currentBytes = (): number => utf8ByteLength(serializedBody());

  const reconcileActivated = (): void => {
    if (pending?.activated) {
      events = [];
      pending = null;
    }
  };

  const abortPending = (): void => {
    pending?.abort();
    pending = null;
  };

  const schedulePending = (): void => {
    abortPending();
    if (events.length === 0 || disposed) {
      return;
    }

    const body = serializedBody();
    const init = {
      method,
      headers,
      body,
      ...(options.activateAfter !== undefined
        ? { activateAfter: options.activateAfter }
        : {}),
    };

    try {
      pending = scheduleDeferredFetch(options.endpoint, init, {
        forceFallback,
      });
    } catch (error) {
      if (isQuotaExceededError(error)) {
        forceFallback = true;
        options.onError?.(error);
        void flushInternal().catch(() => undefined);
        return;
      }
      options.onError?.(error);
      try {
        pending = scheduleDeferredFetch(options.endpoint, init, {
          forceFallback: true,
        });
      } catch (fallbackError) {
        options.onError?.(fallbackError);
      }
    }
  };

  const flushInternal = async (): Promise<void> => {
    reconcileActivated();
    if (events.length === 0) {
      return;
    }

    const batch = events;
    const body = serialize(batch);
    abortPending();
    events = [];

    try {
      await sendImmediately(options.endpoint, {
        method,
        headers,
        body,
      });
      options.onFlush?.(batch);
    } catch (error) {
      options.onError?.(error);
      throw error;
    }
  };

  const flush = async (): Promise<void> => {
    if (flushing) {
      await flushing;
    }
    flushing = flushInternal().finally(() => {
      flushing = null;
    });
    await flushing;
  };

  const wouldExceed = (nextEvents: T[]): boolean => {
    if (maxEvents !== undefined && nextEvents.length > maxEvents) {
      return true;
    }
    return utf8ByteLength(serialize(nextEvents)) > maxBatchBytes;
  };

  return {
    enqueue(event: T): void {
      if (disposed) {
        throw new Error("laterkit: cannot enqueue on a disposed BeaconQueue");
      }

      reconcileActivated();

      const nextEvents = [...events, event];
      if (events.length > 0 && wouldExceed(nextEvents)) {
        void flush().catch(() => undefined);
      }

      events.push(event);

      if (wouldExceed(events) && events.length === 1) {
        void flush().catch(() => undefined);
        return;
      }

      schedulePending();
    },

    flush,

    get size() {
      reconcileActivated();
      return events.length;
    },

    get bytes() {
      reconcileActivated();
      return events.length === 0 ? 0 : currentBytes();
    },

    dispose(): void {
      if (disposed) {
        return;
      }
      disposed = true;
      void flushInternal().catch(() => undefined);
    },
  };
}
