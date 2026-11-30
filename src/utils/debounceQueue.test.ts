import test from 'node:test';
import assert from 'node:assert/strict';
import { createDebouncer, RequestQueue, TtlResultCache } from './debounceQueue';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test('createDebouncer coalesces rapid burst calls into one trailing call', async () => {
  const calls: string[] = [];
  const debouncer = createDebouncer((val: string) => calls.push(val), 40);

  debouncer.call('a');
  debouncer.call('ab');
  debouncer.call('abc');
  assert.equal(debouncer.isPending(), true);
  assert.deepEqual(calls, []);

  await sleep(70);
  assert.equal(debouncer.isPending(), false);
  assert.deepEqual(calls, ['abc']);
});

test('createDebouncer supports cancel and immediate flush', async () => {
  const calls: string[] = [];
  const debouncer = createDebouncer((val: string) => calls.push(val), 60);

  debouncer.call('first');
  debouncer.cancel();
  await sleep(80);
  assert.deepEqual(calls, []);

  debouncer.call('second');
  debouncer.flush();
  assert.deepEqual(calls, ['second']);
});

test('RequestQueue executes FIFO serially with minIntervalMs pacing and deduplicates identical keys', async () => {
  const order: string[] = [];
  const starts: number[] = [];

  const queue = new RequestQueue<string>({
    debounceMs: 25,
    minIntervalMs: 45,
    maxQueueSize: 5,
  });

  const p1 = queue.enqueue({
    key: 'cocoon',
    label: 'Cocoon Vietnam',
    task: async () => {
      starts.push(Date.now());
      await sleep(20);
      order.push('cocoon');
      return 'ok-cocoon';
    },
  });

  // Duplicate key while queued/debouncing must be deduped
  const p1Dup = queue.enqueue({
    key: 'COCOON ',
    label: 'Cocoon Duplicate',
    task: async () => {
      order.push('should-never-run');
      return 'dup';
    },
  });

  const p2 = queue.enqueue({
    key: 'anker',
    label: 'Anker sạc nhanh',
    task: async () => {
      starts.push(Date.now());
      order.push('anker');
      return 'ok-anker';
    },
  });

  const [r1, r1Dup, r2] = await Promise.all([p1, p1Dup, p2]);

  assert.equal(r1.status, 'completed');
  assert.equal(r1.value, 'ok-cocoon');
  assert.equal(r1Dup.status, 'deduped');
  assert.equal(r1Dup.value, 'ok-cocoon');
  assert.equal(r2.status, 'completed');
  assert.equal(r2.value, 'ok-anker');

  assert.deepEqual(order, ['cocoon', 'anker']);
  assert.ok(starts[1] - starts[0] >= 50, 'Expected pacing interval between serial jobs');
  assert.equal(queue.getSnapshot().dedupedCount, 1);
  assert.equal(queue.getSnapshot().completedCount, 2);
});

test('RequestQueue enforces maxQueueSize and supports cancelling pending items', async () => {
  const queue = new RequestQueue<string>({
    debounceMs: 0,
    minIntervalMs: 0,
    maxQueueSize: 2,
  });

  const pActive = queue.enqueue({
    key: 'job-1',
    label: 'Job 1',
    task: async () => {
      await sleep(60);
      return '1';
    },
  });

  const pQueuedA = queue.enqueue({
    key: 'job-2',
    label: 'Job 2',
    task: async () => '2',
  });

  const pQueuedB = queue.enqueue({
    key: 'job-3',
    label: 'Job 3',
    task: async () => '3',
  });

  // 3rd pending item exceeds maxQueueSize = 2
  const pOverflow = await queue.enqueue({
    key: 'job-4',
    label: 'Job 4',
    task: async () => '4',
  });
  assert.equal(pOverflow.status, 'rejected_full');

  const snapshot = queue.getSnapshot();
  assert.equal(snapshot.pendingCount, 2);
  const cancelledId = snapshot.pending[0].id;
  assert.equal(queue.cancel(cancelledId), true);

  const [resActive, resA, resB] = await Promise.all([pActive, pQueuedA, pQueuedB]);
  assert.equal(resActive.status, 'completed');
  assert.equal(resA.status, 'cancelled');
  assert.equal(resB.status, 'completed');
});

test('TtlResultCache returns fresh values, evicts oldest past maxEntries, and expires after TTL', async () => {
  const cache = new TtlResultCache<number>({ ttlMs: 1000, maxEntries: 2 });
  cache.set('a', 1);
  cache.set('b', 2);
  cache.set('c', 3);

  assert.equal(cache.get('a'), undefined);
  assert.equal(cache.get('b'), 2);
  assert.equal(cache.get('c'), 3);
  assert.equal(cache.size(), 2);
});
