import { classifyPgError } from "@/db/pg-errors";

/**
 * Pacific calendar day + configurable Veo daily submission budget.
 * Count submissions (generateVideos starts), not polls.
 *
 * When DATABASE_URL is set, prefer Postgres. If the table is missing or the
 * store is unavailable: memory in non-prod (atom-store pattern), fail-closed
 * in production. A thrown insert must never become an unclassified 502.
 */

export const VEO_DAILY_SUBMISSION_BUDGET_DEFAULT = 10;

export class VeoDailyBudgetExceededError extends Error {
  readonly snapshot: VeoBudgetSnapshot;
  readonly reason: "budget_exceeded" | "budget_store_unavailable";

  constructor(
    snapshot: VeoBudgetSnapshot,
    reason: "budget_exceeded" | "budget_store_unavailable" = "budget_exceeded"
  ) {
    const limit = snapshot.budgetLimit;
    super(
      reason === "budget_store_unavailable"
        ? "Veo daily submission budget store is unavailable"
        : `Veo daily submission budget reached (${snapshot.budgetUsed}/${limit} on ${snapshot.budgetDay} Pacific)`
    );
    this.name = "VeoDailyBudgetExceededError";
    this.snapshot = snapshot;
    this.reason = reason;
  }
}

export function pacificDay(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;
  return `${year}-${month}-${day}`;
}

export function resolveVeoDailySubmissionBudget(): number {
  const raw = Number(process.env.MM_VEO_DAILY_SUBMISSION_BUDGET);
  if (Number.isFinite(raw) && raw >= 0) return Math.floor(raw);
  return VEO_DAILY_SUBMISSION_BUDGET_DEFAULT;
}

export type VeoBudgetSnapshot = {
  budgetLimit: number;
  budgetUsed: number;
  budgetDay: string;
};

export type VeoBudgetReserveResult =
  | { ok: true; snapshot: VeoBudgetSnapshot; reservationId: string }
  | {
      ok: false;
      reason: "budget_exceeded" | "budget_store_unavailable";
      snapshot: VeoBudgetSnapshot;
    };

export type VeoSubmissionBudgetStore = {
  reserve(input: {
    day: string;
    limit: number;
    scope: string;
  }): Promise<VeoBudgetReserveResult>;
  release(input: { day: string; scope: string; reservationId: string }): Promise<void>;
  peek(input: { day: string; scope: string; limit: number }): Promise<VeoBudgetSnapshot>;
};

let memoryCounts = new Map<string, number>();
let injectedStore: VeoSubmissionBudgetStore | undefined;
let postgresBudgetStoreDisabled = false;

function memoryKey(scope: string, day: string): string {
  return `${scope}:${day}`;
}

const memoryStore: VeoSubmissionBudgetStore = {
  async reserve(input) {
    const key = memoryKey(input.scope, input.day);
    const used = memoryCounts.get(key) ?? 0;
    if (used >= input.limit) {
      return {
        ok: false,
        reason: "budget_exceeded",
        snapshot: {
          budgetLimit: input.limit,
          budgetUsed: used,
          budgetDay: input.day,
        },
      };
    }
    const next = used + 1;
    memoryCounts.set(key, next);
    return {
      ok: true,
      snapshot: {
        budgetLimit: input.limit,
        budgetUsed: next,
        budgetDay: input.day,
      },
      reservationId: `${key}:${next}`,
    };
  },
  async release(input) {
    const key = memoryKey(input.scope, input.day);
    const used = memoryCounts.get(key) ?? 0;
    memoryCounts.set(key, Math.max(0, used - 1));
  },
  async peek(input) {
    const key = memoryKey(input.scope, input.day);
    return {
      budgetLimit: input.limit,
      budgetUsed: memoryCounts.get(key) ?? 0,
      budgetDay: input.day,
    };
  },
};

export function setVeoSubmissionBudgetStoreForTests(
  store: VeoSubmissionBudgetStore | undefined
): void {
  injectedStore = store;
}

export function resetVeoSubmissionBudgetMemoryForTests(): void {
  memoryCounts = new Map();
  postgresBudgetStoreDisabled = false;
}

function snapshotFromInput(input: {
  day: string;
  limit: number;
}): VeoBudgetSnapshot {
  return {
    budgetLimit: input.limit,
    budgetUsed: 0,
    budgetDay: input.day,
  };
}

function disablePostgresBudgetStore(err: unknown): void {
  if (postgresBudgetStoreDisabled) return;
  postgresBudgetStoreDisabled = true;
  const classified = classifyPgError(err);
  console.warn(
    `[veo-budget] store failed (${classified.code ?? classified.reason}); ${
      isProduction() ? "fail-closed" : "falling back to memory"
    }`
  );
}

/**
 * Catch Drizzle/Neon throws (missing `veo_submissions_daily`, connection)
 * so they do not leak as provider 502s.
 */
export function wrapVeoBudgetStoreWithFailover(
  primary: VeoSubmissionBudgetStore
): VeoSubmissionBudgetStore {
  return {
    async reserve(input) {
      try {
        return await primary.reserve(input);
      } catch (err) {
        const classified = classifyPgError(err);
        if (classified.reason === "conflict") throw err;
        disablePostgresBudgetStore(err);
        if (isProduction()) {
          return {
            ok: false,
            reason: "budget_store_unavailable",
            snapshot: snapshotFromInput(input),
          };
        }
        return memoryStore.reserve(input);
      }
    },
    async release(input) {
      try {
        await primary.release(input);
      } catch (err) {
        const classified = classifyPgError(err);
        if (classified.reason === "conflict") throw err;
        disablePostgresBudgetStore(err);
        if (isProduction()) return;
        await memoryStore.release(input);
      }
    },
    async peek(input) {
      try {
        return await primary.peek(input);
      } catch (err) {
        const classified = classifyPgError(err);
        if (classified.reason === "conflict") throw err;
        disablePostgresBudgetStore(err);
        if (isProduction()) return snapshotFromInput(input);
        return memoryStore.peek(input);
      }
    },
  };
}

function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

function dbConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

async function postgresStore(): Promise<VeoSubmissionBudgetStore | null> {
  if (!dbConfigured()) return null;
  try {
    const { getDb } = await import("@/db");
    const { veoSubmissionsDaily } = await import("@/db/schema");
    const { and, eq, sql } = await import("drizzle-orm");
    return {
      async reserve(input) {
        const db = getDb();
        const [row] = await db
          .insert(veoSubmissionsDaily)
          .values({
            scope: input.scope,
            day: input.day,
            submissionCount: 1,
          })
          .onConflictDoUpdate({
            target: [veoSubmissionsDaily.scope, veoSubmissionsDaily.day],
            set: {
              submissionCount: sql`${veoSubmissionsDaily.submissionCount} + 1`,
              updatedAt: new Date(),
            },
          })
          .returning({
            submissionCount: veoSubmissionsDaily.submissionCount,
          });
        const used = row?.submissionCount ?? 1;
        if (used > input.limit) {
          await db
            .update(veoSubmissionsDaily)
            .set({
              submissionCount: sql`${veoSubmissionsDaily.submissionCount} - 1`,
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(veoSubmissionsDaily.scope, input.scope),
                eq(veoSubmissionsDaily.day, input.day)
              )
            );
          return {
            ok: false,
            reason: "budget_exceeded",
            snapshot: {
              budgetLimit: input.limit,
              budgetUsed: input.limit,
              budgetDay: input.day,
            },
          };
        }
        return {
          ok: true,
          snapshot: {
            budgetLimit: input.limit,
            budgetUsed: used,
            budgetDay: input.day,
          },
          reservationId: `${input.scope}:${input.day}:${used}`,
        };
      },
      async release(input) {
        const db = getDb();
        await db
          .update(veoSubmissionsDaily)
          .set({
            submissionCount: sql`GREATEST(${veoSubmissionsDaily.submissionCount} - 1, 0)`,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(veoSubmissionsDaily.scope, input.scope),
              eq(veoSubmissionsDaily.day, input.day)
            )
          );
      },
      async peek(input) {
        const db = getDb();
        const rows = await db
          .select({
            submissionCount: veoSubmissionsDaily.submissionCount,
          })
          .from(veoSubmissionsDaily)
          .where(
            and(
              eq(veoSubmissionsDaily.scope, input.scope),
              eq(veoSubmissionsDaily.day, input.day)
            )
          )
          .limit(1);
        return {
          budgetLimit: input.limit,
          budgetUsed: rows[0]?.submissionCount ?? 0,
          budgetDay: input.day,
        };
      },
    };
  } catch {
    return null;
  }
}

async function resolveStore(): Promise<VeoSubmissionBudgetStore | null> {
  if (injectedStore) return injectedStore;
  if (postgresBudgetStoreDisabled) {
    if (isProduction()) return null;
    return memoryStore;
  }
  if (dbConfigured()) {
    const pg = await postgresStore();
    if (pg) return wrapVeoBudgetStoreWithFailover(pg);
    if (isProduction()) return null;
  }
  if (isProduction()) return null;
  return memoryStore;
}

export async function reserveVeoDailySubmission(input: {
  scope: string;
}): Promise<VeoBudgetReserveResult> {
  const day = pacificDay();
  const limit = resolveVeoDailySubmissionBudget();
  const snapshotBase: VeoBudgetSnapshot = {
    budgetLimit: limit,
    budgetUsed: 0,
    budgetDay: day,
  };
  if (limit <= 0) {
    return { ok: true, snapshot: snapshotBase, reservationId: "disabled" };
  }
  const store = await resolveStore();
  if (!store) {
    return {
      ok: false,
      reason: "budget_store_unavailable",
      snapshot: snapshotBase,
    };
  }
  return store.reserve({ day, limit, scope: input.scope });
}

export async function releaseVeoDailyReservation(input: {
  scope: string;
  day: string;
  reservationId: string;
}): Promise<void> {
  if (input.reservationId === "disabled") return;
  const store = await resolveStore();
  if (!store) return;
  await store.release({
    day: input.day,
    scope: input.scope,
    reservationId: input.reservationId,
  });
}

export async function peekVeoDailyBudget(input: {
  scope: string;
}): Promise<VeoBudgetSnapshot> {
  const day = pacificDay();
  const limit = resolveVeoDailySubmissionBudget();
  const store = await resolveStore();
  if (!store) {
    return { budgetLimit: limit, budgetUsed: 0, budgetDay: day };
  }
  return store.peek({ day, limit, scope: input.scope });
}
