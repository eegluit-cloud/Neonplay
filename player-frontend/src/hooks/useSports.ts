import { useState, useEffect, useCallback } from 'react';
import { sportsApi } from '../lib/api';

export interface Sport {
  id: string;
  name: string;
  slug: string;
  iconKey: string;
  isActive: boolean;
  sortOrder: number;
}

export interface League {
  id: string;
  name: string;
  slug: string;
  sportId?: string;
  sport?: Sport;
  country?: string;
  countryFlag?: string;
  logoUrl?: string;
  isActive?: boolean;
  matchCount?: number;
}

export interface Team {
  id: string;
  name: string;
  slug: string;
  leagueId: string;
  logoUrl?: string;
  abbreviation?: string;
}

export interface Odd {
  id: string;
  selection: string;
  value: string | number; // API returns string decimal e.g. "1.91"
  isActive: boolean;
}

export interface Market {
  id: string;
  name: string;
  type: string;
  line?: string | null;
  isSuspended?: boolean;
  odds: Odd[];
}

export function getLiveMinute(match: { liveMinute?: number | null; startedAt?: string | null; status: string }): number | null {
  if (match.status !== 'live') return null;
  if (match.liveMinute != null) return match.liveMinute;
  if (!match.startedAt) return null;
  const elapsed = Math.floor((Date.now() - new Date(match.startedAt).getTime()) / 60000);
  return Math.min(Math.max(elapsed, 1), 90);
}

export interface Match {
  id: string;
  leagueId?: string;
  sport?: Sport;
  league?: League;
  homeTeam: Team;
  awayTeam: Team;
  scheduledAt: string;
  startedAt?: string | null;
  status: 'upcoming' | 'live' | 'finished' | 'cancelled' | 'postponed';
  homeScore?: number | null;
  awayScore?: number | null;
  liveMinute?: number | null;
  result?: string | null;
  isFeatured?: boolean;
  markets?: Market[];
}

export interface BetSelection {
  id: string;
  selection: string;
  oddsAtPlacement: string | number;
  status: string;
  match?: Match;
}

export interface Bet {
  id: string;
  type: 'single' | 'combo';
  stake: string | number;
  currency: string;
  totalOdds: string | number;
  potentialWin: string | number;
  status: 'pending' | 'won' | 'lost' | 'void' | 'cashed_out';
  placedAt: string;
  selections: BetSelection[];
}

export const useSports = () => {
  const [sports, setSports] = useState<Sport[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchSports = async () => {
      setIsLoading(true);
      try {
        const response = await sportsApi.getSports();
        setSports(response.data);
      } catch (err: any) {
        setError(err.message || 'Failed to fetch sports');
        setSports([]);
      } finally {
        setIsLoading(false);
      }
    };

    fetchSports();
  }, []);

  return { sports, isLoading, error };
};

export const useLeagues = () => {
  const [leagues, setLeagues] = useState<League[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchLeagues = async () => {
      setIsLoading(true);
      try {
        const response = await sportsApi.getLeagues();
        const data: League[] = Array.isArray(response.data) ? response.data : [];
        setLeagues(data);
      } catch (err: any) {
        setError(err.message || 'Failed to fetch leagues');
        setLeagues([]);
      } finally {
        setIsLoading(false);
      }
    };

    fetchLeagues();
  }, []);

  return { leagues, isLoading, error };
};

export const useMatches = (params?: { leagueId?: string; leagueSlug?: string; status?: string; limit?: number; sportSlug?: string; sportCategory?: string; dateFrom?: string; dateTo?: string }) => {
  const [matches, setMatches] = useState<Match[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchMatches = useCallback(async () => {
    setIsLoading(true);
    try {
      const response = await sportsApi.getMatches(params);
      setMatches(response.data.items || response.data);
    } catch (err: any) {
      setError(err.message || 'Failed to fetch matches');
      setMatches([]);
    } finally {
      setIsLoading(false);
    }
  }, [params?.leagueId, params?.leagueSlug, params?.status, params?.limit, params?.sportSlug, params?.sportCategory, params?.dateFrom, params?.dateTo]);

  useEffect(() => {
    fetchMatches();
  }, [fetchMatches]);

  return { matches, isLoading, error, refetch: fetchMatches };
};

export const useLiveMatches = () => {
  const [matches, setMatches] = useState<Match[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchMatches = useCallback(async () => {
    setIsLoading(true);
    try {
      const response = await sportsApi.getLiveMatches();
      setMatches(response.data.items || response.data);
    } catch (err: any) {
      setError(err.message || 'Failed to fetch live matches');
      setMatches([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMatches();
    // Refresh every 30 seconds for live matches
    const interval = setInterval(fetchMatches, 30000);
    return () => clearInterval(interval);
  }, [fetchMatches]);

  return { matches, isLoading, error, refetch: fetchMatches };
};

export const useUpcomingMatches = (limit = 10) => {
  const [matches, setMatches] = useState<Match[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchMatches = async () => {
      setIsLoading(true);
      try {
        const response = await sportsApi.getUpcomingMatches(limit);
        setMatches(response.data.items || response.data);
      } catch (err: any) {
        setError(err.message || 'Failed to fetch upcoming matches');
        setMatches([]);
      } finally {
        setIsLoading(false);
      }
    };

    fetchMatches();
  }, [limit]);

  return { matches, isLoading, error };
};

export const useMyBets = () => {
  const [bets, setBets] = useState<Bet[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchBets = useCallback(async () => {
    setIsLoading(true);
    try {
      const response = await sportsApi.getMyBets();
      setBets(response.data.items || response.data);
    } catch (err: any) {
      setError(err.message || 'Failed to fetch bets');
      setBets([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBets();
  }, [fetchBets]);

  return { bets, isLoading, error, refetch: fetchBets };
};
