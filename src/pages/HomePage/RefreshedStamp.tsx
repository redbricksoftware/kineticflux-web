import { useEffect, useState } from 'react';

/**
 * Self-contained "Refreshed Ns ago" stamp. Lives in its own component so its
 * per-second state updates don't re-render the dashboard grid and disrupt
 * Recharts entrance animations.
 */
export function RefreshedStamp() {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const startedAt = Date.now();
    const id = window.setInterval(() => {
      setSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  return <span className="text-xs text-muted-fg">Refreshed {seconds}s ago</span>;
}
