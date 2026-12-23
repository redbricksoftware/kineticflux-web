import { describe, expect, it } from 'vitest';
import type { FlowDiagnosis } from '@kineticflux/shared-dto/flow-diagnosis/flowDiagnosis.entity';
import { FlowDiagnosisStatusENUM } from '@kineticflux/shared-dto/enums/flowDiagnosis.enum';
import { diagnosesRefetchInterval } from '../useFlowDiagnoses';

const end = new Date('2026-08-03T12:00:00.000Z');
const run = { flowRunId: 'r-2', finishedAt: end };
const soon = end.getTime() + 20_000;
const of = (flowRunId: string, status: FlowDiagnosisStatusENUM) => [{ flowRunId, status }] as FlowDiagnosis[];

describe('diagnosesRefetchInterval (web-040-08)', () => {
  it('asks again until the diagnosis of this run is final', () => {
    expect(diagnosesRefetchInterval([], run, soon)).toBe(5_000);
    expect(diagnosesRefetchInterval(of('r-1', FlowDiagnosisStatusENUM.COMPLETED), run, soon)).toBe(5_000);
    expect(diagnosesRefetchInterval(of('r-2', FlowDiagnosisStatusENUM.RUNNING), run, soon)).toBe(5_000);
    expect(diagnosesRefetchInterval(of('r-2', FlowDiagnosisStatusENUM.COMPLETED), run, soon)).toBe(false);
    expect(diagnosesRefetchInterval(of('r-2', FlowDiagnosisStatusENUM.FAILED), run, soon)).toBe(false);
  });

  it('gives up after some minutes, and asks nothing for no run or an old one', () => {
    expect(diagnosesRefetchInterval([], run, end.getTime() + 181_000)).toBe(false);
    expect(diagnosesRefetchInterval([], undefined, soon)).toBe(false);
    expect(diagnosesRefetchInterval([], { flowRunId: 'r-2', finishedAt: null }, soon)).toBe(false);
  });
});
