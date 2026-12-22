import { AxiosError, type AxiosResponse } from 'axios';
import { httpStatusOf } from '@/lib/httpError';

const NAME = 'kf-refresh';
/** A message and a lock come by different ways: the lock may be there first. */
const MESSAGE_DELAY_MS = 250;

type Outcome<T> = { answer: T } | { failed: { message: string; status?: number } };

/**
 * One refresh for all tabs that want one at the same time, as they do when a
 * change of session loads them all anew. The refresh cookie works once, so of
 * two refreshes at a time one gets a 401, and svc allows only a few a minute.
 * The first tab sends it; the ones that wait for it take what it got, also its
 * failure. Without Web Locks or BroadcastChannel every tab sends its own.
 * `send` may answer undefined: it sent nothing, and the next tab has to.
 */
export async function refreshOnceAcrossTabs<T>(send: () => Promise<T>): Promise<T> {
  const locks = (navigator as { locks?: LockManager }).locks; // only on https and localhost
  if (!locks || typeof BroadcastChannel === 'undefined') return send();

  // Listens before it asks for the lock, so that it cannot miss the answer.
  const channel = new BroadcastChannel(NAME);
  const heard = new Promise<Outcome<T>>((resolve) => {
    channel.onmessage = ({ data }: MessageEvent<Outcome<T>>) => resolve(data);
  });
  const sendAndTell = async () => {
    try {
      const answer = await send();
      if (answer !== undefined) channel.postMessage({ answer } satisfies Outcome<T>);
      return answer;
    } catch (e) {
      const failed = { message: e instanceof Error ? e.message : String(e), status: httpStatusOf(e) };
      channel.postMessage({ failed } satisfies Outcome<T>);
      throw e;
    }
  };

  try {
    const first = await locks.request(NAME, { ifAvailable: true }, async (lock) => lock && { answer: await sendAndTell() });
    if (first) return first.answer;
    return await locks.request(NAME, async () => {
      const nothing = new Promise<null>((resolve) => setTimeout(() => resolve(null), MESSAGE_DELAY_MS));
      const outcome = await Promise.race([heard, nothing]);
      if (!outcome) return sendAndTell(); // the tab before was closed or left its page
      if ('answer' in outcome) return outcome.answer;
      const { message, status } = outcome.failed;
      const response = status === undefined ? undefined : ({ status } as AxiosResponse);
      throw new AxiosError(message, undefined, undefined, undefined, response);
    });
  } finally {
    channel.close();
  }
}
