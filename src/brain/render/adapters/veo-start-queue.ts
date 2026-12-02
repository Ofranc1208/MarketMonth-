import { createHash } from "node:crypto";

export const VEO_MIN_START_GAP_MS_DEFAULT = 33_000;

export type VeoStartQueueDeps = {
  nowMs?: () => number;
  sleep?: (ms: number) => Promise<void>;
};

type QueueState = {
  tail: Promise<void>;
  lastStartMs: number;
};

const queues = new Map<string, QueueState>();

function sleepDefault(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function veoStartQueueKey(apiKey: string, model: string): string {
  const digest = createHash("sha256").update(apiKey).digest("hex").slice(0, 16);
  return `${digest}:${model.trim() || "default"}`;
}

export function resolveVeoMinStartGapMs(): number {
  const raw = Number(process.env.MM_VEO_MIN_START_GAP_MS);
  if (Number.isFinite(raw) && raw >= 0) return Math.floor(raw);
  return VEO_MIN_START_GAP_MS_DEFAULT;
}

/**
 * Serialize live `generateVideos` starts (~31–35s apart by default).
 * Polls must not use this helper.
 */
export async function withVeoStartSlot<T>(
  key: string,
  runStart: () => Promise<T>,
  deps: VeoStartQueueDeps = {}
): Promise<T> {
  const nowMs = deps.nowMs ?? Date.now;
  const sleep = deps.sleep ?? sleepDefault;
  const gapMs = resolveVeoMinStartGapMs();

  let state = queues.get(key);
  if (!state) {
    state = { tail: Promise.resolve(), lastStartMs: 0 };
    queues.set(key, state);
  }

  let release!: () => void;
  const myTurn = new Promise<void>((resolve) => {
    release = resolve;
  });
  const prev = state.tail;
  state.tail = prev.then(() => myTurn);

    await prev;
    try {
      const wait = Math.max(0, gapMs - (nowMs() - state.lastStartMs));
      if (wait > 0) await sleep(wait);
      try {
        return await runStart();
      } finally {
        state.lastStartMs = nowMs();
      }
    } finally {
      release();
    }
}

/** Test-only: reset process-local queues. */
export function resetVeoStartQueuesForTests(): void {
  queues.clear();
}
