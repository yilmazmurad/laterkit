import { getNativeFetchLater } from "./env.js";

/**
 * Returns whether the current environment exposes a native `fetchLater`
 * function. Safe to call during SSR or in Node, where `window` is undefined.
 */
export function isFetchLaterSupported(): boolean {
  try {
    return getNativeFetchLater() !== undefined;
  } catch {
    return false;
  }
}
