import { expect, it } from 'vitest';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { stepNames } from './stepNames';

it('calls a step by its label, by its component, or by the start of its id', () => {
  const manifests = [{ componentId: 'slack.post', displayName: 'Post Message' } as ComponentManifestDTO];
  const slack = (id: string, label?: string) => ({ id, data: { componentId: 'slack.post', label } });
  const nameOf = stepNames([slack('aaaaaaaa-1', ' Tell the team '), slack('bbbbbbbb-1'), { id: 'cccccccc-1', data: { componentId: 'gone' } }], manifests);
  expect(['aaaaaaaa-1', 'bbbbbbbb-1', 'cccccccc-1', 'dddddddd-1'].map(nameOf)).toEqual(['Tell the team', 'Post Message', 'cccccccc', 'dddddddd']);
  const same = stepNames([slack('aaaaaaaa-1'), slack('bbbbbbbb-1')], manifests);
  expect(same('bbbbbbbb-1')).toBe('Post Message (bbbbbbbb)');
});
