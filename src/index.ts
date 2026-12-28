export { isFetchLaterSupported } from "./support.js";
export { deferFetch } from "./defer.js";
export { createBeaconQueue } from "./queue.js";
export { jsonArraySerializer, ndjsonSerializer } from "./serialize.js";
export { isQuotaExceededError } from "./env.js";
export {
  DEFAULT_MAX_BATCH_BYTES,
  type BeaconQueue,
  type BeaconQueueOptions,
  type BeaconSerializer,
  type DeferredFetchHandle,
  type DeferredFetchInit,
  type DeferredRequestInit,
  type FetchLaterResult,
} from "./types.js";
