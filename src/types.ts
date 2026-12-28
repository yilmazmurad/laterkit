/** Options for a deferred fetch. Extends `RequestInit` with `activateAfter`. */
export interface DeferredRequestInit extends RequestInit {
  activateAfter?: number;
}

/** Result object returned by native `fetchLater()`. */
export interface FetchLaterResult {
  readonly activated: boolean;
}

export interface DeferredFetchInit extends RequestInit {
  /** Milliseconds to wait before the browser (or fallback timer) sends the request. */
  activateAfter?: number;
}

/**
 * Handle returned by {@link deferFetch}. Mirrors `FetchLaterResult.activated`
 * and adds abort/update so native and fallback paths share one API.
 */
export interface DeferredFetchHandle {
  readonly activated: boolean;
  abort(): void;
  update(input: RequestInfo | URL, init?: DeferredFetchInit): void;
}

export type BeaconSerializer<T> = (events: readonly T[]) => string;

export interface BeaconQueueOptions<T> {
  endpoint: string;
  method?: string;
  headers?: HeadersInit;
  activateAfter?: number;
  /**
   * Soft cap for a serialized batch body. Defaults to 60 KiB so a pending
   * request stays under the 64 KiB per-origin deferred-fetch quota.
   */
  maxBatchBytes?: number;
  maxEvents?: number;
  serialize?: BeaconSerializer<T>;
  onFlush?: (events: readonly T[]) => void;
  onError?: (error: unknown) => void;
}

export interface BeaconQueue<T> {
  enqueue(event: T): void;
  flush(): Promise<void>;
  readonly size: number;
  readonly bytes: number;
  dispose(): void;
}

export const DEFAULT_MAX_BATCH_BYTES = 60 * 1024;
