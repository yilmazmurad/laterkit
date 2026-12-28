import {
  useEffect,
  useState,
  useSyncExternalStore,
  type DependencyList,
} from "react";
import { deferFetch } from "./defer.js";
import { createBeaconQueue } from "./queue.js";
import { isFetchLaterSupported } from "./support.js";
import type {
  BeaconQueue,
  BeaconQueueOptions,
  DeferredFetchHandle,
  DeferredFetchInit,
} from "./types.js";

function subscribeToNothing(): () => void {
  return () => undefined;
}

function createSsrQueue<T>(): BeaconQueue<T> {
  const events: T[] = [];
  return {
    enqueue(event: T) {
      events.push(event);
    },
    async flush() {
      events.length = 0;
    },
    get size() {
      return events.length;
    },
    get bytes() {
      return 0;
    },
    dispose() {
      events.length = 0;
    },
  };
}

function createClientQueue<T>(options: BeaconQueueOptions<T>): BeaconQueue<T> {
  return createBeaconQueue<T>({
    endpoint: options.endpoint,
    ...(options.method !== undefined ? { method: options.method } : {}),
    ...(options.headers !== undefined ? { headers: options.headers } : {}),
    ...(options.activateAfter !== undefined
      ? { activateAfter: options.activateAfter }
      : {}),
    ...(options.maxBatchBytes !== undefined
      ? { maxBatchBytes: options.maxBatchBytes }
      : {}),
    ...(options.maxEvents !== undefined ? { maxEvents: options.maxEvents } : {}),
    ...(options.serialize !== undefined ? { serialize: options.serialize } : {}),
    ...(options.onFlush !== undefined ? { onFlush: options.onFlush } : {}),
    ...(options.onError !== undefined ? { onError: options.onError } : {}),
  });
}

/**
 * Keep a stable {@link BeaconQueue} for the lifetime of the component.
 * Queued events are flushed on unmount so they are not dropped.
 */
export function useBeaconQueue<T>(
  options: BeaconQueueOptions<T>,
): BeaconQueue<T> {
  const [queue] = useState(() => {
    if (typeof window === "undefined") {
      return createSsrQueue<T>();
    }
    return createClientQueue(options);
  });

  useEffect(() => {
    return () => {
      queue.dispose();
    };
  }, [queue]);

  return queue;
}

/**
 * Register a deferred fetch for the lifetime of the effect defined by `deps`.
 * The pending request is aborted when dependencies change or the component unmounts.
 */
export function useDeferredFetch(
  url: RequestInfo | URL,
  init?: DeferredFetchInit,
  deps: DependencyList = [],
): DeferredFetchHandle | null {
  const [handle, setHandle] = useState<DeferredFetchHandle | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const next = deferFetch(url, init);
    // The handle is created by an external browser API and must be stored after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- deferred fetch handle is external state
    setHandle(next);
    return () => {
      next.abort();
      setHandle(null);
    };
    // The caller owns the dependency list, matching useEffect semantics.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return handle;
}

/** SSR-safe subscription to native `fetchLater` support. */
export function useFetchLaterSupport(): boolean {
  return useSyncExternalStore(
    subscribeToNothing,
    isFetchLaterSupported,
    () => false,
  );
}
