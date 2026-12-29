import React, { useCallback, useEffect, useState } from 'react';
import { fetchTeamProfiles } from '../api/team';
import { SOLUPERS_DATA } from '../features/team/data/solupersData';
import { TeamContext } from './teamState';

/**
 * Provides team profiles from `/api/team` with immediate static `SOLUPERS_DATA`
 * fallback while the backend is waking up or unreachable.
 */
export function TeamProvider({ children }) {
  const [profiles, setProfiles] = useState(SOLUPERS_DATA);
  const [hasLoadedFromApi, setHasLoadedFromApi] = useState(false);

  const refreshTeam = useCallback(async () => {
    try {
      const data = await fetchTeamProfiles();
      if (Array.isArray(data?.profiles) && data.profiles.length > 0) {
        setProfiles(data.profiles);
        setHasLoadedFromApi(true);
        return data.profiles;
      }
    } catch {
      // Keep fallback static SOLUPERS_DATA while Render backend wakes up or in offline/unit mode
    }
    return null;
  }, []);

  useEffect(() => {
    let active = true;
    fetchTeamProfiles()
      .then((data) => {
        if (!active) return;
        if (Array.isArray(data?.profiles) && data.profiles.length > 0) {
          setProfiles(data.profiles);
          setHasLoadedFromApi(true);
        }
      })
      .catch(() => {
        // Keep static SOLUPERS_DATA fallback while backend is waking up
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <TeamContext.Provider value={{ profiles, hasLoadedFromApi, refreshTeam }}>
      {children}
    </TeamContext.Provider>
  );
}
