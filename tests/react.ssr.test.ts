/**
 * @vitest-environment node
 */
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  useBeaconQueue,
  useDeferredFetch,
  useFetchLaterSupport,
} from "../src/react.js";

describe("react SSR", () => {
  it("renders hooks on the server without window", () => {
    function Probe() {
      const supported = useFetchLaterSupport();
      const queue = useBeaconQueue<{ id: number }>({
        endpoint: "/collect",
        method: "POST",
        headers: { "X-A": "1" },
        activateAfter: 10,
        maxBatchBytes: 1000,
        maxEvents: 5,
        serialize: (events) => JSON.stringify(events),
        onFlush: () => undefined,
        onError: () => undefined,
      });
      queue.enqueue({ id: 1 });
      const handle = useDeferredFetch("/collect", { method: "POST" });
      return createElement(
        "span",
        null,
        `${String(supported)}:${queue.size}:${queue.bytes}:${String(handle)}`,
      );
    }

    const html = renderToString(createElement(Probe));
    expect(html).toContain("false:1:0:null");
  });

  it("SSR queue flush and dispose clear events", async () => {
    let captured:
      | ReturnType<typeof useBeaconQueue<{ id: number }>>
      | undefined;

    function Probe() {
      captured = useBeaconQueue<{ id: number }>({ endpoint: "/collect" });
      captured.enqueue({ id: 1 });
      return createElement("span", null, String(captured.size));
    }

    renderToString(createElement(Probe));
    expect(captured?.size).toBe(1);
    await captured?.flush();
    expect(captured?.size).toBe(0);
    captured?.enqueue({ id: 2 });
    captured?.dispose();
    expect(captured?.size).toBe(0);
  });
});
