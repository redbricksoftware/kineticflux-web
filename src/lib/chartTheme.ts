import { curveMonotoneX } from 'd3-shape';
import { d3Curve } from '@tanstack/charts/d3/shape';

/** Smooth curve that never overshoots the data, shared by the area charts. */
export const monotoneCurve = d3Curve(curveMonotoneX);

export const CHART_GRID = { strokeDasharray: '3 3', strokeOpacity: 0.08 } as const;
export const CHART_TICK_FONT_SIZE = 11;
