import { useEffect, useState } from 'react';
import { onServerClockChange, serverNow } from './serverClock';

/**
 * Current time in ms on the server's clock (lib/serverClock.ts), refreshed on an interval and as
 * soon as the offset changes, so join windows and "ended" states stay true.
 */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => serverNow());
  useEffect(() => {
    const tick = () => setNow(serverNow());
    const id = window.setInterval(tick, intervalMs);
    const unsubscribe = onServerClockChange(tick);
    return () => {
      window.clearInterval(id);
      unsubscribe();
    };
  }, [intervalMs]);
  return now;
}
