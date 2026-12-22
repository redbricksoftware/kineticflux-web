import { defineChart } from '@tanstack/charts';
import { pie, polar, radialArc } from '@tanstack/charts/polar';
import { tooltip } from '@tanstack/charts/tooltip';

export interface HealthSlice {
  label: string;
  value: number;
  color: string;
}

export function buildConnectorHealthDefinition(slices: HealthSlice[]) {
  const visible = slices.filter((s) => s.value > 0);
  return defineChart({
    marks: [
      polar({
        marks: [
          radialArc(pie(visible, { value: 'value', gapAngle: visible.length > 1 ? Math.PI / 90 : 0 }), {
            id: 'health',
            innerRadius: 45,
            outerRadius: 70,
            color: 'label',
            key: 'label',
          }),
        ],
        scales: { angle: null, radius: null },
      }),
    ],
    scales: { x: null, y: null },
    color: { domain: visible.map((s) => s.label), range: visible.map((s) => s.color) },
    tooltip: { use: tooltip, format: ({ datum }) => `${datum.label}: ${datum.value.toLocaleString()}` },
  });
}
