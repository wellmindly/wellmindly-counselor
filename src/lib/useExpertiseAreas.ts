import { useEffect, useState } from 'react';
import { api } from '../api';
import { EXPERTISE_AREAS, readExpertiseAreas, type ExpertiseArea } from '../utils/expertise';

/**
 * The fixed list of areas from the server (public route), with the bundled copy until it
 * arrives or if it cannot be loaded. Errors are not shown: the bundled list is the same list.
 */
export function useExpertiseAreas(): readonly ExpertiseArea[] {
  const [areas, setAreas] = useState<readonly ExpertiseArea[]>(EXPERTISE_AREAS);
  useEffect(() => {
    let active = true;
    api
      .get('/counselors/expertise-areas')
      .then((res) => {
        const list = readExpertiseAreas(res.data);
        if (active && list) setAreas(list);
      })
      .catch(() => {
        /* keep the bundled list */
      });
    return () => {
      active = false;
    };
  }, []);
  return areas;
}
