import { describe, expect, it, vi } from 'vitest';
import { usePlayerQueue } from '../player-queue';
import type { MediaFile } from '@renderer/types/media';

function track(id: string): MediaFile {
  return { id, path: `D:/music/${id}.mp3`, name: id } as MediaFile;
}

function setup() {
  const enrich = vi.fn();
  const queue = usePlayerQueue(enrich);
  return { queue, enrich };
}

describe('player queue', () => {
  it('adds, inserts and enriches tracks', () => {
    const { queue, enrich } = setup();
    const first = track('a');
    const second = track('b');

    queue.addToQueue(first);
    queue.addToQueueMultiple([second]);
    queue.insertInQueue(2, track('c'));

    expect(queue.queueLength.value).toBe(3);
    expect(enrich).toHaveBeenCalledTimes(3);
    expect(queue.displayQueue.value.map((item) => item.id)).toEqual(['a', 'b', 'c']);
  });

  it('puts play-next tracks at the front of pending and inserts by displayed index', () => {
    const { queue, enrich } = setup();
    queue.pendingQueue.value = [track('p1')];
    queue.addToQueueMultiple([track('a'), track('b')]);

    queue.addToPendingQueue(track('p0'));
    expect(queue.pendingQueue.value.map((item) => item.id)).toEqual(['p0', 'p1']);

    queue.insertInQueue(2, track('mid'));
    queue.insertInQueue(0, track('first'));
    expect(queue.displayQueue.value.map((item) => item.id)).toEqual([
      'first',
      'p0',
      'p1',
      'mid',
      'a',
      'b'
    ]);
    expect(enrich).toHaveBeenCalledTimes(5);
  });

  it('removes entries from pending and regular queues', () => {
    const { queue } = setup();
    queue.pendingQueue.value = [track('p1'), track('p2')];
    queue.addToQueueMultiple([track('a'), track('b')]);

    queue.removeFromQueue(0);
    expect(queue.pendingQueue.value.map((item) => item.id)).toEqual(['p2']);

    queue.removeFromQueue(1);
    expect(queue.queue.value.map((item) => item.id)).toEqual(['b']);

    queue.clearQueue();
    expect(queue.queueLength.value).toBe(0);
  });

  it('enriches pending tracks only when there are any', () => {
    const { queue, enrich } = setup();
    queue.enrichPendingQueue();
    expect(enrich).not.toHaveBeenCalled();

    queue.pendingQueue.value = [track('p1')];
    queue.enrichPendingQueue();
    expect(enrich).toHaveBeenCalledTimes(1);
  });

  it('removes matching paths from both queues', () => {
    const { queue } = setup();
    queue.pendingQueue.value = [track('a'), track('b')];
    queue.addToQueueMultiple([track('a'), track('c')]);

    queue.removeFromQueueByPath(track('a').path);

    expect(queue.pendingQueue.value.map((item) => item.id)).toEqual(['b']);
    expect(queue.queue.value.map((item) => item.id)).toEqual(['c']);
  });

  it('reorders within pending, within the queue and across both', () => {
    const { queue } = setup();
    queue.pendingQueue.value = [track('p1'), track('p2')];
    queue.addToQueueMultiple([track('a'), track('b')]);

    // w obrębie pending
    queue.reorderQueue(0, 1);
    expect(queue.pendingQueue.value.map((item) => item.id)).toEqual(['p2', 'p1']);

    // w obrębie queue (indeksy przesunięte o długość pending)
    queue.reorderQueue(2, 3);
    expect(queue.queue.value.map((item) => item.id)).toEqual(['b', 'a']);

    // z pending do queue
    queue.reorderQueue(0, 3);
    expect(queue.pendingQueue.value.map((item) => item.id)).toEqual(['p1']);
    expect(queue.queue.value.map((item) => item.id)).toEqual(['b', 'a', 'p2']);

    // z queue do pending
    queue.reorderQueue(3, 0);
    expect(queue.pendingQueue.value.map((item) => item.id)).toEqual(['p2', 'p1']);
    expect(queue.queue.value.map((item) => item.id)).toEqual(['b', 'a']);
  });

  it('ignores invalid reorders and toggles visibility', () => {
    const { queue } = setup();
    queue.addToQueue(track('a'));

    queue.reorderQueue(-1, 0);
    queue.reorderQueue(0, 5);
    queue.reorderQueue(0, 0);
    expect(queue.queue.value.map((item) => item.id)).toEqual(['a']);

    queue.toggleQueue();
    expect(queue.queueVisible.value).toBe(true);
    queue.toggleQueue();
    expect(queue.queueVisible.value).toBe(false);
  });
});
