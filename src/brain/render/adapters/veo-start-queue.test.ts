import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import {
  resetVeoStartQueuesForTests,
  veoStartQueueKey,
  withVeoStartSlot,
} from "./veo-start-queue";

describe("withVeoStartSlot", () => {
  afterEach(() => {
    resetVeoStartQueuesForTests();
    delete process.env.MM_VEO_MIN_START_GAP_MS;
  });

  it("does not count a second function as a start until the gap elapses", async () => {
    process.env.MM_VEO_MIN_START_GAP_MS = "40";
    resetVeoStartQueuesForTests();
    const key = veoStartQueueKey("test-key", "gemini-omni-1.1-flash");
    let now = 1_000;
    const sleeps: number[] = [];
    const order: string[] = [];

    const first = withVeoStartSlot(
      key,
      async () => {
        order.push("a");
        return "a";
      },
      {
        nowMs: () => now,
        sleep: async (ms) => {
          sleeps.push(ms);
          now += ms;
        },
      }
    );
    const second = withVeoStartSlot(
      key,
      async () => {
        order.push("b");
        return "b";
      },
      {
        nowMs: () => now,
        sleep: async (ms) => {
          sleeps.push(ms);
          now += ms;
        },
      }
    );

    const [a, b] = await Promise.all([first, second]);
    assert.equal(a, "a");
    assert.equal(b, "b");
    assert.deepEqual(order, ["a", "b"]);
    assert.ok(sleeps.some((ms) => ms >= 40));
  });
});
