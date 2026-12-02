import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import {
  pacificDay,
  releaseVeoDailyReservation,
  reserveVeoDailySubmission,
  resetVeoSubmissionBudgetMemoryForTests,
  resolveVeoDailySubmissionBudget,
  wrapVeoBudgetStoreWithFailover,
  type VeoSubmissionBudgetStore,
} from "./veo-submission-budget";

describe("veo-submission-budget", () => {
  afterEach(() => {
    resetVeoSubmissionBudgetMemoryForTests();
    delete process.env.MM_VEO_DAILY_SUBMISSION_BUDGET;
    delete process.env.DATABASE_URL;
  });

  it("formats a Pacific calendar day", () => {
    const day = pacificDay(new Date("2026-08-19T12:00:00.000Z"));
    assert.match(day, /^\d{4}-\d{2}-\d{2}$/);
  });

  it("reads MM_VEO_DAILY_SUBMISSION_BUDGET", () => {
    process.env.MM_VEO_DAILY_SUBMISSION_BUDGET = "7";
    assert.equal(resolveVeoDailySubmissionBudget(), 7);
  });

  it("reserves then rejects over the configured limit", async () => {
    process.env.MM_VEO_DAILY_SUBMISSION_BUDGET = "2";
    delete process.env.DATABASE_URL;
    const scope = "test-scope";
    const a = await reserveVeoDailySubmission({ scope });
    const b = await reserveVeoDailySubmission({ scope });
    const c = await reserveVeoDailySubmission({ scope });
    assert.equal(a.ok, true);
    assert.equal(b.ok, true);
    assert.equal(c.ok, false);
    if (!c.ok) assert.equal(c.reason, "budget_exceeded");
  });

  it("releases a reservation that never reached the provider", async () => {
    process.env.MM_VEO_DAILY_SUBMISSION_BUDGET = "1";
    delete process.env.DATABASE_URL;
    const scope = "release-scope";
    const reserved = await reserveVeoDailySubmission({ scope });
    assert.equal(reserved.ok, true);
    if (!reserved.ok) return;
    await releaseVeoDailyReservation({
      scope,
      day: reserved.snapshot.budgetDay,
      reservationId: reserved.reservationId,
    });
    const again = await reserveVeoDailySubmission({ scope });
    assert.equal(again.ok, true);
  });

  it("falls back to memory when the primary store throws a missing table", async () => {
    const throwing: VeoSubmissionBudgetStore = {
      async reserve() {
        const err = new Error(
          'relation "veo_submissions_daily" does not exist'
        ) as Error & { code?: string };
        err.code = "42P01";
        throw err;
      },
      async release() {},
      async peek() {
        return { budgetLimit: 2, budgetUsed: 0, budgetDay: "2026-08-19" };
      },
    };
    const wrapped = wrapVeoBudgetStoreWithFailover(throwing);
    const reserved = await wrapped.reserve({
      day: "2026-08-19",
      limit: 2,
      scope: "missing-table",
    });
    assert.equal(reserved.ok, true);
    if (reserved.ok) {
      assert.equal(reserved.snapshot.budgetUsed, 1);
    }
  });

  it("fail-closes in production when the primary store throws", async () => {
    const env = process.env as Record<string, string | undefined>;
    const previous = env.NODE_ENV;
    env.NODE_ENV = "production";
    try {
      const throwing: VeoSubmissionBudgetStore = {
        async reserve() {
          const err = new Error(
            'relation "veo_submissions_daily" does not exist'
          ) as Error & { code?: string };
          err.code = "42P01";
          throw err;
        },
        async release() {},
        async peek() {
          return { budgetLimit: 2, budgetUsed: 0, budgetDay: "2026-08-19" };
        },
      };
      const wrapped = wrapVeoBudgetStoreWithFailover(throwing);
      const reserved = await wrapped.reserve({
        day: "2026-08-19",
        limit: 2,
        scope: "prod-missing-table",
      });
      assert.equal(reserved.ok, false);
      if (!reserved.ok) {
        assert.equal(reserved.reason, "budget_store_unavailable");
      }
    } finally {
      env.NODE_ENV = previous;
    }
  });
});
