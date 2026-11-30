export interface Debouncer<TArgs extends unknown[]> {
  call: (...args: TArgs) => void;
  cancel: () => void;
  flush: () => void;
  isPending: () => boolean;
}

/**
 * Coalesces rapid calls within `delayMs` so only the final invocation runs.
 */
export function createDebouncer<TArgs extends unknown[]>(
  fn: (...args: TArgs) => void,
  delayMs: number
): Debouncer<TArgs> {
  const safeDelay = Math.max(0, Math.round(delayMs));
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastArgs: TArgs | null = null;

  const cancel = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    lastArgs = null;
  };

  const flush = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (lastArgs !== null) {
      const args = lastArgs;
      lastArgs = null;
      fn(...args);
    }
  };

  const call = (...args: TArgs) => {
    lastArgs = args;
    if (timer !== null) {
      clearTimeout(timer);
    }
    if (safeDelay === 0) {
      flush();
      return;
    }
    timer = setTimeout(() => {
      timer = null;
      if (lastArgs !== null) {
        const nextArgs = lastArgs;
        lastArgs = null;
        fn(...nextArgs);
      }
    }, safeDelay);
  };

  return {
    call,
    cancel,
    flush,
    isPending: () => timer !== null,
  };
}

export interface QueueItemSummary {
  id: string;
  key: string;
  label: string;
  status: 'queued' | 'running';
  enqueuedAt: number;
}

export interface QueueSnapshot {
  active: QueueItemSummary | null;
  pending: QueueItemSummary[];
  pendingCount: number;
  totalInFlight: number;
  completedCount: number;
  dedupedCount: number;
  droppedCount: number;
}

export interface EnqueueOutcome<TResult> {
  status: 'completed' | 'deduped' | 'cancelled' | 'rejected_full' | 'failed';
  id?: string;
  value?: TResult;
  error?: unknown;
}

export interface EnqueueOptions<TResult> {
  key: string;
  label: string;
  task: () => Promise<TResult>;
}

export interface RequestQueueOptions {
  debounceMs?: number;
  minIntervalMs?: number;
  maxQueueSize?: number;
  onChange?: (snapshot: QueueSnapshot) => void;
}

interface InternalQueueEntry<TResult> {
  id: string;
  key: string;
  label: string;
  enqueuedAt: number;
  task: () => Promise<TResult>;
  resolve: (outcome: EnqueueOutcome<TResult>) => void;
  promise: Promise<EnqueueOutcome<TResult>>;
  cancelled: boolean;
}

/**
 * Bounded serial FIFO execution queue with leading debounce settle,
 * in-flight key deduplication, and minimum pacing interval between jobs.
 */
export class RequestQueue<TResult = void> {
  private debounceMs: number;
  private minIntervalMs: number;
  private maxQueueSize: number;
  private onChange?: (snapshot: QueueSnapshot) => void;

  private active: InternalQueueEntry<TResult> | null = null;
  private pending: InternalQueueEntry<TResult>[] = [];
  private seq = 0;
  private lastFinishedAt = 0;
  private scheduleTimer: ReturnType<typeof setTimeout> | null = null;

  private completedCount = 0;
  private dedupedCount = 0;
  private droppedCount = 0;

  constructor(options: RequestQueueOptions = {}) {
    this.debounceMs = Math.max(0, Math.round(options.debounceMs ?? 0));
    this.minIntervalMs = Math.max(0, Math.round(options.minIntervalMs ?? 0));
    this.maxQueueSize = Math.max(1, Math.min(100, Math.round(options.maxQueueSize ?? 12)));
    this.onChange = options.onChange;
  }

  updateConfig(patch: { debounceMs?: number; minIntervalMs?: number; maxQueueSize?: number }): void {
    if (patch.debounceMs !== undefined) {
      this.debounceMs = Math.max(0, Math.round(patch.debounceMs));
    }
    if (patch.minIntervalMs !== undefined) {
      this.minIntervalMs = Math.max(0, Math.round(patch.minIntervalMs));
    }
    if (patch.maxQueueSize !== undefined) {
      this.maxQueueSize = Math.max(1, Math.min(100, Math.round(patch.maxQueueSize)));
    }
  }

  getSnapshot(): QueueSnapshot {
    const activeSummary: QueueItemSummary | null = this.active
      ? {
          id: this.active.id,
          key: this.active.key,
          label: this.active.label,
          status: 'running',
          enqueuedAt: this.active.enqueuedAt,
        }
      : null;

    const pendingSummaries: QueueItemSummary[] = this.pending.map((item) => ({
      id: item.id,
      key: item.key,
      label: item.label,
      status: 'queued',
      enqueuedAt: item.enqueuedAt,
    }));

    return {
      active: activeSummary,
      pending: pendingSummaries,
      pendingCount: pendingSummaries.length,
      totalInFlight: pendingSummaries.length + (activeSummary ? 1 : 0),
      completedCount: this.completedCount,
      dedupedCount: this.dedupedCount,
      droppedCount: this.droppedCount,
    };
  }

  private emit(): void {
    if (this.onChange) {
      this.onChange(this.getSnapshot());
    }
  }

  enqueue(options: EnqueueOptions<TResult>): Promise<EnqueueOutcome<TResult>> {
    const normalizedKey = options.key.trim().toLowerCase() || `anon-${Date.now()}`;

    // Deduplicate against currently running or pending identical key
    if (this.active && this.active.key === normalizedKey) {
      this.dedupedCount += 1;
      this.emit();
      return this.active.promise.then((res) => ({
        status: 'deduped',
        id: this.active?.id,
        value: res.value,
      }));
    }

    const existingPending = this.pending.find((item) => item.key === normalizedKey);
    if (existingPending) {
      this.dedupedCount += 1;
      this.emit();
      return existingPending.promise.then((res) => ({
        status: 'deduped',
        id: existingPending.id,
        value: res.value,
      }));
    }

    // Enforce bounded capacity to prevent memory exhaustion
    if (this.pending.length >= this.maxQueueSize) {
      this.droppedCount += 1;
      this.emit();
      return Promise.resolve({ status: 'rejected_full' });
    }

    this.seq += 1;
    const id = `q-${this.seq}`;
    let resolveFn!: (outcome: EnqueueOutcome<TResult>) => void;
    const promise = new Promise<EnqueueOutcome<TResult>>((resolve) => {
      resolveFn = resolve;
    });

    const entry: InternalQueueEntry<TResult> = {
      id,
      key: normalizedKey,
      label: options.label.trim().slice(0, 120) || normalizedKey,
      enqueuedAt: Date.now(),
      task: options.task,
      resolve: resolveFn,
      promise,
      cancelled: false,
    };

    this.pending.push(entry);
    this.emit();
    this.scheduleNext(this.active === null && this.pending.length === 1);

    return promise;
  }

  cancel(id: string): boolean {
    const idx = this.pending.findIndex((item) => item.id === id);
    if (idx === -1) return false;
    const [removed] = this.pending.splice(idx, 1);
    removed.cancelled = true;
    removed.resolve({ status: 'cancelled', id: removed.id });
    if (this.pending.length === 0 && this.scheduleTimer !== null) {
      clearTimeout(this.scheduleTimer);
      this.scheduleTimer = null;
    }
    this.emit();
    return true;
  }

  clearPending(): number {
    if (this.pending.length === 0) return 0;
    const items = this.pending.splice(0, this.pending.length);
    if (this.scheduleTimer !== null) {
      clearTimeout(this.scheduleTimer);
      this.scheduleTimer = null;
    }
    for (const item of items) {
      item.cancelled = true;
      item.resolve({ status: 'cancelled', id: item.id });
    }
    this.emit();
    return items.length;
  }

  private scheduleNext(applyDebounce: boolean): void {
    if (this.active !== null || this.pending.length === 0) return;

    const now = Date.now();
    const intervalRemaining =
      this.lastFinishedAt > 0
        ? Math.max(0, this.minIntervalMs - (now - this.lastFinishedAt))
        : 0;
    const waitMs = Math.max(applyDebounce ? this.debounceMs : 0, intervalRemaining);

    if (this.scheduleTimer !== null) {
      if (!applyDebounce) return;
      clearTimeout(this.scheduleTimer);
      this.scheduleTimer = null;
    }

    if (waitMs === 0) {
      void this.runNext();
      return;
    }

    this.scheduleTimer = setTimeout(() => {
      this.scheduleTimer = null;
      void this.runNext();
    }, waitMs);
  }

  private async runNext(): Promise<void> {
    if (this.active !== null || this.pending.length === 0) return;

    const next = this.pending.shift()!;
    if (next.cancelled) {
      this.scheduleNext(false);
      return;
    }

    this.active = next;
    this.emit();

    try {
      const value = await next.task();
      this.completedCount += 1;
      next.resolve({ status: 'completed', id: next.id, value });
    } catch (error) {
      next.resolve({ status: 'failed', id: next.id, error });
    } finally {
      this.lastFinishedAt = Date.now();
      this.active = null;
      this.emit();
      this.scheduleNext(false);
    }
  }
}

interface CacheRecord<V> {
  value: V;
  expiresAt: number;
}

/**
 * Bounded TTL cache used to avoid redundant upstream real-deal queries
 * within a short freshness window.
 */
export class TtlResultCache<V> {
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly store = new Map<string, CacheRecord<V>>();

  constructor(options: { ttlMs: number; maxEntries?: number }) {
    this.ttlMs = Math.max(1000, Math.round(options.ttlMs));
    this.maxEntries = Math.max(1, Math.min(500, Math.round(options.maxEntries ?? 64)));
  }

  get(key: string): V | undefined {
    const normalized = key.trim().toLowerCase();
    const record = this.store.get(normalized);
    if (!record) return undefined;
    if (Date.now() > record.expiresAt) {
      this.store.delete(normalized);
      return undefined;
    }
    return record.value;
  }

  set(key: string, value: V): void {
    const normalized = key.trim().toLowerCase();
    if (this.store.has(normalized)) {
      this.store.delete(normalized);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(normalized, {
      value,
      expiresAt: Date.now() + this.ttlMs,
    });
  }

  size(): number {
    const now = Date.now();
    for (const [k, record] of this.store.entries()) {
      if (now > record.expiresAt) {
        this.store.delete(k);
      }
    }
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
  }
}
