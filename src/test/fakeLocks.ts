/** jsdom has no Web Locks. As much of them as is used: one holder per name, the rest in a queue. */
export function fakeLocks() {
  let held = false;
  const queue: Array<() => void> = [];
  const run = async (callback: (lock: object | null) => unknown) => {
    held = true;
    try {
      return await callback({});
    } finally {
      held = false;
      queue.shift()?.();
    }
  };
  return {
    request: async (_name: string, a: unknown, b?: (lock: object | null) => unknown) => {
      const callback = (b ?? a) as (lock: object | null) => unknown;
      const { ifAvailable, signal } = (b === undefined ? {} : a) as LockOptions;
      if (!held) return run(callback);
      if (ifAvailable) return callback(null);
      await new Promise<void>((resolve, reject) => {
        queue.push(resolve);
        signal?.addEventListener('abort', () => {
          const at = queue.indexOf(resolve);
          if (at < 0) return; // it has the lock already
          queue.splice(at, 1);
          reject(signal.reason as Error);
        });
      });
      return run(callback);
    },
  };
}
