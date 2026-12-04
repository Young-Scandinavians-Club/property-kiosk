import { useCallback, useEffect, useState } from 'react';

import { getQueueCounts, subscribeQueue, type QueueCounts } from '@/lib/checkInQueue';

/** Live count of signed records that have not reached the server yet. */
export function useQueueCounts(): QueueCounts {
  const [counts, setCounts] = useState<QueueCounts>({ pending: 0, failed: 0 });
  const refresh = useCallback(() => {
    getQueueCounts().then(setCounts, () => undefined);
  }, []);

  useEffect(() => {
    refresh();
    return subscribeQueue(refresh);
  }, [refresh]);

  return counts;
}
