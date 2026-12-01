import { useEffect } from 'react';

const SITE_NAME = 'WellMindly Counselor';

/**
 * Sets document.title to "<page> — WellMindly Counselor" while the calling
 * component is mounted, and restores the previous title on unmount.
 */
export function usePageTitle(page: string): void {
  useEffect(() => {
    const previous = document.title;
    document.title = `${page} \u2014 ${SITE_NAME}`;
    return () => {
      document.title = previous;
    };
  }, [page]);
}
