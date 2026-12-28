import { render, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  useBeaconQueue,
  useDeferredFetch,
  useFetchLaterSupport,
} from "../src/react.js";
import {
  installFetchLaterMock,
  jsonResponse,
  uninstallFetchLater,
} from "./helpers.js";

describe("laterkit/react", () => {
  afterEach(() => {
    uninstallFetchLater();
  });

  it("useFetchLaterSupport is false when native fetchLater is missing", () => {
    uninstallFetchLater();
    const { result } = renderHook(() => useFetchLaterSupport());
    expect(result.current).toBe(false);
  });

  it("useFetchLaterSupport is true when native fetchLater exists", () => {
    installFetchLaterMock();
    const { result } = renderHook(() => useFetchLaterSupport());
    expect(result.current).toBe(true);
  });

  it("useBeaconQueue keeps a stable queue and flushes on unmount", async () => {
    installFetchLaterMock();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse()),
    );

    const { result, unmount } = renderHook(() =>
      useBeaconQueue<{ id: number }>({ endpoint: "/collect" }),
    );

    const first = result.current;
    result.current.enqueue({ id: 1 });
    expect(result.current).toBe(first);
    expect(result.current.size).toBe(1);

    unmount();
    await vi.waitFor(() => {
      expect(fetch).toHaveBeenCalledTimes(1);
    });
  });

  it("useDeferredFetch registers on mount and aborts on unmount", () => {
    const mock = installFetchLaterMock();
    const { unmount } = renderHook(() =>
      useDeferredFetch("/collect", { method: "POST", body: "x" }, []),
    );

    expect(mock.calls).toHaveLength(1);
    unmount();
    expect(mock.calls[0]?.aborted).toBe(true);
  });

  it("useDeferredFetch works with the default empty dependency list", () => {
    const mock = installFetchLaterMock();
    renderHook(() => useDeferredFetch("/collect", { method: "POST", body: "x" }));
    expect(mock.calls).toHaveLength(1);
  });

  it("useBeaconQueue accepts the full option set", () => {
    installFetchLaterMock();
    const { result } = renderHook(() =>
      useBeaconQueue<{ id: number }>({
        endpoint: "/collect",
        method: "POST",
        headers: { "X-A": "1" },
        activateAfter: 1000,
        maxBatchBytes: 2048,
        maxEvents: 10,
        serialize: (events) => JSON.stringify(events),
        onFlush: () => undefined,
        onError: () => undefined,
      }),
    );
    result.current.enqueue({ id: 1 });
    expect(result.current.size).toBe(1);
  });

  it("useDeferredFetch re-registers when deps change", () => {
    const mock = installFetchLaterMock();
    const { rerender } = renderHook(
      ({ body }) =>
        useDeferredFetch("/collect", { method: "POST", body }, [body]),
      { initialProps: { body: "one" } },
    );

    rerender({ body: "two" });
    expect(mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(mock.calls[0]?.aborted).toBe(true);
    expect(mock.calls.at(-1)?.init?.body).toBe("two");
  });
});

describe("react SSR render", () => {
  it("renders hooks without accessing a missing window implementation", () => {
    function Probe() {
      const supported = useFetchLaterSupport();
      const queue = useBeaconQueue({ endpoint: "/collect" });
      return (
        <span>
          {String(supported)}:{queue.size}
        </span>
      );
    }

    const { container } = render(<Probe />);
    expect(container.textContent).toBe("false:0");
  });
});
