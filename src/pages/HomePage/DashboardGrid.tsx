import type { ReactNode } from 'react';

interface Props {
  kpiStrip: ReactNode;
  throughput: ReactNode;
  connectorHealth: ReactNode;
  connectorStatus: ReactNode;
  recentAlerts: ReactNode;
  topFlows: ReactNode;
  successHeatmap: ReactNode;
}

/**
 * CSS-grid layout matching Appendix A of the spec.
 *
 *   row 1 — KPI strip (full width)
 *   row 2 — Throughput (2 cols) | Connector health donut (1 col)
 *   row 3 — Connector status table (full width)
 *   row 4 — Recent alerts (left half) | Top flows (right half)
 *   row 5 — Execution heatmap (full width)
 *
 * The rate-limit widget is still deferred — it lands next to the heatmap
 * once runner-side instrumentation exists (see spec §11 dep on RateLimit
 * sampling). Single-column collapse under `lg`.
 */
export function DashboardGrid({ kpiStrip, throughput, connectorHealth, connectorStatus, recentAlerts, topFlows, successHeatmap }: Props) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-6">
      <div className="lg:col-span-6">{kpiStrip}</div>
      <div className="lg:col-span-4">{throughput}</div>
      <div className="lg:col-span-2">{connectorHealth}</div>
      <div className="lg:col-span-6">{connectorStatus}</div>
      <div className="lg:col-span-3">{recentAlerts}</div>
      <div className="lg:col-span-3">{topFlows}</div>
      <div className="lg:col-span-6">{successHeatmap}</div>
    </div>
  );
}
