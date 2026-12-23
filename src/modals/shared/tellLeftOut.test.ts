import { beforeEach, expect, it } from 'vitest';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import i18n from '@/i18n';
import { useAlertStore } from '@/stores/alertStore';
import { tellLeftOut } from './tellLeftOut';

const t = i18n.getFixedT('en', 'admin');
const manifests = new Map([['http', { componentId: 'http', displayName: 'HTTP', inputs: [{ name: 'authHeader', displayName: 'Authorization' }] } as unknown as ComponentManifestDTO]]);
const steps = [{ id: 'n1', data: { componentId: 'http', label: 'Call' } }, { id: 'n2', data: { componentId: 'http' } }];
const field = (nodeId: string, fieldName: string) => ({ nodeId, fieldName });

beforeEach(() => useAlertStore.setState({ alerts: [] }));

it('names the fields that svc left out and the maker had not asked for (svc-948-01)', () => {
  tellLeftOut({ blankedFields: [field('n1', 'authHeader'), field('n1', 'url'), field('n1', 'key'), field('n2', 'url')] }, [field('n1', 'key')], steps, manifests, t);
  expect(useAlertStore.getState().alerts).toMatchObject([{ variant: 'warning', title: 'Some more fields were left out of the template', description: 'Call: Authorization, url; HTTP: url' }]);
});

it('says nothing when all was asked for, or svc does not say', () => {
  tellLeftOut({ blankedFields: [field('n1', 'key')] }, [field('n1', 'key')], steps, manifests, t);
  tellLeftOut({ templateId: 't' }, [], steps, manifests, t);
  expect(useAlertStore.getState().alerts).toEqual([]);
});
