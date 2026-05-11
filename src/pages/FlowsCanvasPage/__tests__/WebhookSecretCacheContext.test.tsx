import { describe, expect, it } from 'vitest';
import { act, render } from '@testing-library/react';
import { useRef } from 'react';
import { useWebhookSecret, WebhookSecretCacheProvider, useWebhookSecretCache } from '../WebhookSecretCacheContext';

function Probe({ id, captured }: { id: string; captured: { value?: string } }) {
  captured.value = useWebhookSecret(id);
  return null;
}

function Mutator({ run }: { run: (api: ReturnType<typeof useWebhookSecretCache>) => void }) {
  const api = useWebhookSecretCache();
  const ran = useRef(false);
  if (!ran.current) {
    ran.current = true;
    run(api);
  }
  return null;
}

describe('WebhookSecretCacheContext', () => {
  it('returns undefined when no value set', () => {
    const captured = { value: undefined as string | undefined };
    render(
      <WebhookSecretCacheProvider>
        <Probe id="v1" captured={captured} />
      </WebhookSecretCacheProvider>,
    );
    expect(captured.value).toBeUndefined();
  });

  it('set then get returns the stored value and re-renders consumer', () => {
    const captured = { value: undefined as string | undefined };
    let cacheApi: ReturnType<typeof useWebhookSecretCache> | null = null;
    render(
      <WebhookSecretCacheProvider>
        <Mutator run={(api) => { cacheApi = api; }} />
        <Probe id="v1" captured={captured} />
      </WebhookSecretCacheProvider>,
    );
    expect(captured.value).toBeUndefined();
    act(() => { cacheApi!.set('v1', 'abc123'); });
    expect(captured.value).toBe('abc123');
  });

  it('bulkSet stores multiple entries with a single re-render', () => {
    const captureA = { value: undefined as string | undefined };
    const captureB = { value: undefined as string | undefined };
    let cacheApi: ReturnType<typeof useWebhookSecretCache> | null = null;
    render(
      <WebhookSecretCacheProvider>
        <Mutator run={(api) => { cacheApi = api; }} />
        <Probe id="a" captured={captureA} />
        <Probe id="b" captured={captureB} />
      </WebhookSecretCacheProvider>,
    );
    act(() => { cacheApi!.bulkSet({ a: 'A', b: 'B' }); });
    expect(captureA.value).toBe('A');
    expect(captureB.value).toBe('B');
  });

  it('has returns the right truthiness', () => {
    let cacheApi: ReturnType<typeof useWebhookSecretCache> | null = null;
    render(
      <WebhookSecretCacheProvider>
        <Mutator run={(api) => { cacheApi = api; }} />
      </WebhookSecretCacheProvider>,
    );
    expect(cacheApi!.has('v1')).toBe(false);
    act(() => { cacheApi!.set('v1', 'x'); });
    expect(cacheApi!.has('v1')).toBe(true);
  });

  it('unmount-remount loses all entries', () => {
    let cacheApi: ReturnType<typeof useWebhookSecretCache> | null = null;
    const captured = { value: undefined as string | undefined };
    const first = render(
      <WebhookSecretCacheProvider>
        <Mutator run={(api) => { cacheApi = api; }} />
        <Probe id="v1" captured={captured} />
      </WebhookSecretCacheProvider>,
    );
    act(() => { cacheApi!.set('v1', 'abc'); });
    expect(captured.value).toBe('abc');
    first.unmount();
    // Fresh mount -> new provider instance, fresh Map. Cannot use rerender()
    // because that targets the destroyed root.
    const captured2 = { value: undefined as string | undefined };
    render(
      <WebhookSecretCacheProvider>
        <Probe id="v1" captured={captured2} />
      </WebhookSecretCacheProvider>,
    );
    expect(captured2.value).toBeUndefined();
  });
});
