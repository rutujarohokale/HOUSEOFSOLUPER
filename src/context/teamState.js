import { createContext, useContext } from 'react';
import { SOLUPERS_DATA } from '../features/team/data/solupersData';

export const TeamContext = createContext({
  profiles: SOLUPERS_DATA,
  hasLoadedFromApi: false,
  refreshTeam: async () => SOLUPERS_DATA,
});

export function useTeam() {
  return useContext(TeamContext);
}
