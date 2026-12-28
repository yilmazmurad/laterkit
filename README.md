[English](README.md) | [Türkçe](README.tr.md)

# laterkit

Zero-dependency TypeScript toolkit for the [`fetchLater()`](https://developer.mozilla.org/en-US/docs/Web/API/Window/fetchLater) API.

## What `fetchLater` is, and the gap

Chromium ships **Fetch Later** (`window.fetchLater`, Chrome / Edge 135+). It is the standardized replacement for the abandoned PendingBeacon proposal. A deferred request stays pending until the document is discarded, enters the back/forward cache, or an optional `activateAfter` timeout elapses. The call returns a `FetchLaterResult` with a read-only `activated` flag. The response is ignored, which is the right shape for analytics and RUM beacons.

Safari and Firefox do not implement the API yet. On npm there is no maintained library for it: `pending-beacon-polyfill@0.1.0` (2022) is abandoned and targets the old API. Production code still hand-rolls `navigator.sendBeacon` plus `visibilitychange` / `pagehide` listeners.

**laterkit** fills that gap: feature detection, a typed `deferFetch` wrapper with a keepalive / `sendBeacon` fallback, a beacon queue that keeps one pending deferred request up to date, and React hooks.

## Features

- `isFetchLaterSupported()` — safe in SSR and Node
- `deferFetch(url, init?)` — native `fetchLater` when present, otherwise a lifecycle fallback
- Fallback send path: `fetch(..., { keepalive: true })`, then `navigator.sendBeacon` for POST bodies
- `createBeaconQueue(options)` — batch JSON events, abort + re-register on each enqueue, respect size limits and `QuotaExceededError`
- JSON array and NDJSON serializers
- `laterkit/react` hooks for React 18+
- ESM + type declarations, no runtime dependencies

## Installation

laterkit is installed from GitHub (it is not published to npm):

```bash
npm install github:yilmazmurad/laterkit
```

The package `prepare` script builds `dist` during install.

## Usage

### Feature detection

```ts
import { isFetchLaterSupported } from "laterkit";

if (isFetchLaterSupported()) {
  // Native deferred fetch is available.
}
```

### Deferred fetch

```ts
import { deferFetch } from "laterkit";

const handle = deferFetch("/analytics", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ event: "page_view" }),
  activateAfter: 60_000,
});

// Later, if the payload is no longer needed:
handle.abort();

// Replace a still-pending request (native fetchLater requests are immutable):
handle.update("/analytics", {
  method: "POST",
  body: JSON.stringify({ event: "page_view", engaged: true }),
});

console.log(handle.activated);
```

### Beacon queue

`fetchLater` requests cannot be mutated. The queue keeps **exactly one** pending deferred request and, on every `enqueue`, aborts the previous one and registers a new request with the full batch.

```ts
import { createBeaconQueue, ndjsonSerializer } from "laterkit";

const queue = createBeaconQueue<{ name: string; value: number }>({
  endpoint: "/analytics",
  activateAfter: 30_000,
  maxEvents: 50,
  serialize: ndjsonSerializer,
  onFlush(events) {
    console.debug("flushed", events.length);
  },
  onError(error) {
    console.error(error);
  },
});

queue.enqueue({ name: "CLS", value: 0.02 });
queue.enqueue({ name: "LCP", value: 1800 });

await queue.flush(); // send now with keepalive fetch
queue.dispose();
```

When a batch would exceed `maxBatchBytes` or `maxEvents`, the current batch is flushed immediately and a new pending batch starts. If native `fetchLater` throws `QuotaExceededError`, the queue reports the error, flushes immediately, and continues with the fallback scheduler.

After a native request reports `activated`, the next `enqueue` / `flush` / `size` read starts a fresh batch so events are not sent twice.

### React

```tsx
import { useBeaconQueue, useDeferredFetch, useFetchLaterSupport } from "laterkit/react";

function MetricsReporter() {
  const supported = useFetchLaterSupport();
  const queue = useBeaconQueue<{ name: string; value: number }>({
    endpoint: "/analytics",
    activateAfter: 15_000,
  });

  useDeferredFetch("/session", { method: "POST", body: "open" }, []);

  return (
    <button type="button" onClick={() => queue.enqueue({ name: "click", value: 1 })}>
      {supported ? "native fetchLater" : "fallback"}
    </button>
  );
}
```

`useBeaconQueue` keeps one queue for the component lifetime and flushes queued events on unmount. All hooks are SSR-safe.

### Example: batching Web Vitals-style metrics

This sketch does not depend on the `web-vitals` package. Replace `readMetric` with your own measurement callbacks.

```ts
import { createBeaconQueue } from "laterkit";

type Metric = { name: "CLS" | "INP" | "LCP"; value: number };

const vitals = createBeaconQueue<Metric>({
  endpoint: "/analytics/vitals",
  activateAfter: 60 * 60 * 1000,
  maxBatchBytes: 60 * 1024,
});

function reportMetric(metric: Metric) {
  vitals.enqueue(metric);
}

// Wire these to PerformanceObserver or a vitals library:
reportMetric({ name: "LCP", value: 2100 });
reportMetric({ name: "CLS", value: 0.01 });
reportMetric({ name: "INP", value: 120 });
```

Each update rewrites the single pending beacon so the unload payload contains the latest values, without a request per metric change.

## API reference

### `isFetchLaterSupported(): boolean`

Returns `true` only when a native `fetchLater` function exists. Returns `false` when `window` is undefined.

### `deferFetch(url, init?): DeferredFetchHandle`

| Member | Description |
| --- | --- |
| `activated` | `true` after the request has been sent |
| `abort()` | Cancels a pending native or fallback request |
| `update(url, init?)` | Aborts the pending request and schedules a new one |

`init` accepts the usual `fetch` options plus `activateAfter` (milliseconds). Negative `activateAfter` throws `RangeError`. Native `QuotaExceededError` is propagated.

Fallback activation order: `activateAfter` timer, `visibilitychange` to `hidden`, or `pagehide` — whichever happens first. The send uses keepalive `fetch`. If that is unavailable or fails, POST bodies are passed to `navigator.sendBeacon`.

In Node / SSR, `deferFetch` returns an inert handle that never sends.

### `createBeaconQueue(options): BeaconQueue`

| Option | Default | Description |
| --- | --- | --- |
| `endpoint` | — | Target URL |
| `method` | `"POST"` | HTTP method |
| `headers` | JSON content type | Request headers |
| `activateAfter` | — | Passed through to the deferred request |
| `maxBatchBytes` | `60 * 1024` | Soft body cap, under the 64 KiB per-origin quota |
| `maxEvents` | — | Optional event-count cap |
| `serialize` | JSON array | `(events) => string` |
| `onFlush` | — | Called after an immediate flush succeeds |
| `onError` | — | Called for quota and send failures |

| Method / field | Description |
| --- | --- |
| `enqueue(event)` | Append an event and refresh the pending request |
| `flush()` | Abort the pending request and send the batch now (`Promise`) |
| `size` | Number of queued events |
| `bytes` | UTF-8 size of the serialized batch |
| `dispose()` | Flush remaining events and reject further enqueue calls |

Also exported: `jsonArraySerializer`, `ndjsonSerializer`, `isQuotaExceededError`, `DEFAULT_MAX_BATCH_BYTES`.

### `laterkit/react`

| Hook | Description |
| --- | --- |
| `useBeaconQueue(options)` | Stable queue; flushed on unmount |
| `useDeferredFetch(url, init, deps)` | Deferred request tied to `deps`; aborted on change/unmount |
| `useFetchLaterSupport()` | `false` during SSR and the first client render, then the real value |

`react` is an optional peer dependency (`>=18`).

## Browser support and fallback

| Environment | Behavior |
| --- | --- |
| Chrome / Edge 135+, Opera 120+, Samsung Internet 29+ | Native `fetchLater` |
| Firefox, Safari, older Chromium | Fallback: lifecycle events + keepalive `fetch` / `sendBeacon` |
| Node / SSR | Detection returns `false`; no network I/O from `deferFetch` |

The fallback cannot match native reliability on every mobile browser, but it is the same strategy analytics libraries already use, wrapped behind the same handle API.

## Quota notes

Deferred fetches share a scarce budget (640 KiB per top-level document, 64 KiB concurrent per reporting origin). Headers and bodies both count. laterkit defaults `maxBatchBytes` to 60 KiB so a single pending queue request stays under the per-origin cap with room for headers.

Always assume `fetchLater` can throw `QuotaExceededError` (quota or Permissions Policy). The beacon queue catches that error, flushes with keepalive `fetch`, and switches subsequent pending work to the fallback path.

Keepalive `fetch` and `sendBeacon` have their own ~64 KiB payload limits; the same batch cap keeps flushes inside those limits.

## Testing

```bash
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

## License

MIT © Murat Yılmaz
