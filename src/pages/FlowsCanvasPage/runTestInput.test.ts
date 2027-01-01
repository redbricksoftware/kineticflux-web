import { describe, expect, it } from 'vitest';
import { ComponentKindENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { buildTriggerRunInputs, extractWebhookBodyJson, findFlowTriggers } from './runTestInput';

const manifest = (displayName: string, webhookSignature?: boolean) =>
  ({ displayName, kind: ComponentKindENUM.TRIGGER, webhookSignature, outputs: [] }) as unknown as ComponentManifestDTO;

const manifests = new Map([
  ['generic.webhook_trigger', manifest('Webhook', true)],
  ['github.github_webhook_trigger', manifest('GitHub Webhook', true)],
  ['generic.manual_trigger', manifest('Manual')],
  ['generic.schedule_trigger', manifest('Schedule')],
]);

const inputsFor = (componentId: string, value: unknown) => {
  const [trigger] = findFlowTriggers([{ id: 't1', data: { componentId } }], manifests);
  return buildTriggerRunInputs(trigger!, value);
};

describe('test data reaches the trigger in the field that it reads', () => {
  it('a webhook gets it as the body', () => {
    expect(inputsFor('generic.webhook_trigger', { a: 1 })).toEqual({ t1: { body: { a: 1 }, headers: {}, query: {} } });
  });

  it("a vendor's trigger gets the event as text in data", () => {
    expect(inputsFor('github.github_webhook_trigger', { action: 'opened' })).toEqual({ t1: { data: '{"action":"opened"}' } });
  });

  it('excludes manual trigger because it does not consume test data', () => {
    expect(findFlowTriggers([{ id: 't1', data: { componentId: 'generic.manual_trigger' } }], manifests)).toEqual([]);
  });

  it('another trigger gets its own fields', () => {
    expect(inputsFor('generic.schedule_trigger', { a: 1 })).toEqual({ t1: { a: 1 } });
  });
});

describe('extractWebhookBodyJson', () => {
  it('extracts pretty-printed JSON from webhook output body', () => {
    expect(extractWebhookBodyJson({ body: { dueDate: '2026-01-01' }, headers: {}, query: {} })).toBe(
      JSON.stringify({ dueDate: '2026-01-01' }, null, 2),
    );
  });

  it('returns null when output has no body', () => {
    expect(extractWebhookBodyJson(null)).toBeNull();
    expect(extractWebhookBodyJson({})).toBeNull();
    expect(extractWebhookBodyJson({ headers: {} })).toBeNull();
  });

  it('preserves falsy non-undefined body values such as null or empty string', () => {
    expect(extractWebhookBodyJson({ body: null })).toBe('null');
    expect(extractWebhookBodyJson({ body: [] })).toBe('[]');
  });
});
