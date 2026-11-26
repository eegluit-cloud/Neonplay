import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

// ──────────────────────────────────────────────
// API-Football v3 response types
// ──────────────────────────────────────────────

export interface AfFixture {
  fixture: {
    id: number;
    date: string;         // ISO-8601
    timestamp: number;
    status: {
      short: string;      // NS | 1H | HT | 2H | FT | AET | PEN | PST | CANC
      elapsed: number | null;
    };
  };
  league: {
    id: number;
    name: string;
    country: string;
    season: number;
  };
  teams: {
    home: { id: number; name: string; logo: string };
    away: { id: number; name: string; logo: string };
  };
  goals: { home: number | null; away: number | null };
}

export interface AfOddValue {
  value: string;  // e.g. "Over 2.5" | "Yes" | "Home" | "Draw" | "Away"
  odd: string;    // decimal string e.g. "1.72"
}

export interface AfBet {
  id: number;
  name: string;
  values: AfOddValue[];
}

export interface AfOdds {
  fixture: { id: number };
  bookmakers: Array<{
    id: number;
    name: string;
    bets: AfBet[];
  }>;
}

export interface AfEvent {
  time: { elapsed: number; extra: number | null };
  team: { id: number; name: string };
  player: { id: number | null; name: string | null };
  assist: { id: number | null; name: string | null };
  type: string;    // Goal | Card | Subst | Var
  detail: string;  // Normal Goal | Own Goal | Penalty | Yellow Card | Red Card | etc.
  comments: string | null;
}

export interface AfStartingPlayer {
  player: { id: number; name: string; number: number; pos: string; grid: string | null };
}

export interface AfLineup {
  team: { id: number; name: string };
  formation: string | null;
  coach: { id: number; name: string };
  startXI: AfStartingPlayer[];
  substitutes: AfStartingPlayer[];
}

export interface AfPrediction {
  predictions: {
    winner: { id: number | null; name: string | null; comment: string | null } | null;
    win_or_draw: boolean;
    under_over: string | null;   // "+2.5" or "-2.5"
    goals: { home: string | null; away: string | null };
    advice: string | null;
    percent: { home: string; draw: string; away: string }; // "45%" "25%" "30%"
  };
  teams: {
    home: { id: number; name: string };
    away: { id: number; name: string };
  };
}

export interface AfUsage {
  current: number;
  limit: number;
}

// ──────────────────────────────────────────────
// Bookmaker IDs we prefer (in priority order)
// Bet365=6, William Hill=8, Bwin=4, 1xBet=11
// ──────────────────────────────────────────────
export const PREFERRED_BOOKMAKER_IDS = [6, 8, 4, 11];

// API-Football bet IDs → internal market types
export const AF_BET_ID_MAP: Record<number, string> = {
  // ── Result ──────────────────────────────────
  1:  '1x2',               // Match Winner
  3:  '1x2_h2',            // Second Half Winner
  7:  'htft',              // HT/FT Double
  12: 'double_chance',     // Double Chance
  13: '1x2_h1',            // First Half Winner
  // ── Goals ──────────────────────────────────
  5:  'over_under',        // Goals Over/Under
  6:  'over_under_h1',     // Goals Over/Under — 1st Half
  26: 'over_under_h2',     // Goals Over/Under — 2nd Half
  8:  'btts',              // Both Teams Score
  34: 'btts_h1',           // BTTS — 1st Half
  35: 'btts_h2',           // BTTS — 2nd Half
  16: 'team_total_home',   // Total Goals — Home Team
  17: 'team_total_away',   // Total Goals — Away Team
  // ── Handicap ───────────────────────────────
  4:  'handicap',          // Asian Handicap
  // ── Correct Score ──────────────────────────
  10: 'correct_score',     // Exact Score
  31: 'correct_score_h1',  // Correct Score — 1st Half
  62: 'correct_score_h2',  // Correct Score — 2nd Half
  // ── Corners ────────────────────────────────
  45: 'corners_over_under',      // Corners Over/Under
  55: 'corners_1x2',             // Corners 1x2
  57: 'corners_home_over_under', // Home Corners Over/Under
  58: 'corners_away_over_under', // Away Corners Over/Under
  77: 'corners_over_under_h1',   // Total Corners — 1st Half
  127:'corners_over_under_h2',   // Total Corners — 2nd Half
  56: 'corners_handicap',        // Corners Asian Handicap
  // ── Yellow Cards ───────────────────────────
  80: 'cards_over_under',        // Cards Over/Under
  82: 'cards_home_over_under',   // Home Team Total Cards
  83: 'cards_away_over_under',   // Away Team Total Cards
  153:'cards_over_under',        // Yellow Over/Under (same bucket as 80)
  155:'cards_over_under_h1',     // Yellow Over/Under — 1st Half
  150:'cards_home_over_under',   // Home Yellow Cards (same bucket as 82)
  151:'cards_away_over_under',   // Away Yellow Cards (same bucket as 83)
  // ── Shots on Target ────────────────────────
  87: 'shots_on_target_over_under',           // Total Shots on Goal
  88: 'shots_on_target_home_over_under',      // Home Shots on Goal
  89: 'shots_on_target_away_over_under',      // Away Shots on Goal
  // ── Offsides ───────────────────────────────
  164:'offsides_over_under',     // Offsides Total
  // ── Player Markets ─────────────────────────
  92: 'player_to_score',         // Anytime Goalscorer
  93: 'player_first_goal',       // First Goalscorer
  94: 'player_last_goal',        // Last Goalscorer
};

@Injectable()
export class ApiFootballService {
  private readonly logger = new Logger(ApiFootballService.name);
  private readonly baseUrl = 'https://v3.football.api-sports.io';
  private readonly apiKey: string;

  constructor(private readonly config: ConfigService) {
    this.apiKey = this.config.get<string>('apiFootball.key', '');
  }

  // ──────────────────────────────────────────────
  // Core fetch helper
  // ──────────────────────────────────────────────

  private async fetch<T>(path: string, params: Record<string, string> = {}): Promise<T[]> {
    if (!this.apiKey) {
      this.logger.warn('API_FOOTBALL_KEY not set — skipping request');
      return [];
    }

    const qs = new URLSearchParams(params).toString();
    const url = `${this.baseUrl}${path}${qs ? `?${qs}` : ''}`;

    const res = await globalThis.fetch(url, {
      headers: {
        'x-apisports-key': this.apiKey,
      },
    });

    const remaining = res.headers.get('x-ratelimit-requests-remaining');
    if (remaining !== null) {
      this.logger.debug(`[API-Football] ${path} → remaining quota: ${remaining}`);
      if (parseInt(remaining, 10) < 10) {
        this.logger.warn(`API-Football quota nearly exhausted (${remaining} left)`);
      }
    }

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`API-Football ${res.status}: ${body}`);
    }

    const json = (await res.json()) as { response: T[]; errors: any };

    if (json.errors && Object.keys(json.errors).length > 0) {
      throw new Error(`API-Football error: ${JSON.stringify(json.errors)}`);
    }

    return json.response;
  }

  // ──────────────────────────────────────────────
  // Endpoints
  // ──────────────────────────────────────────────

  /** Fetch fixtures. Use league+season or date range. */
  async getFixtures(params: {
    league?: number;
    season?: number;
    from?: string;   // YYYY-MM-DD
    to?: string;     // YYYY-MM-DD
    date?: string;   // YYYY-MM-DD (single day)
    status?: string; // NS | 1H | HT | 2H | FT
    timezone?: string;
  }): Promise<AfFixture[]> {
    const p: Record<string, string> = {};
    if (params.league)   p.league   = String(params.league);
    if (params.season)   p.season   = String(params.season);
    if (params.from)     p.from     = params.from;
    if (params.to)       p.to       = params.to;
    if (params.date)     p.date     = params.date;
    if (params.status)   p.status   = params.status;
    if (params.timezone) p.timezone = params.timezone;

    return this.fetch<AfFixture>('/fixtures', p);
  }

  /** Fetch pre-match odds for a single fixture. */
  async getOdds(fixtureId: number, bookmakerId?: number): Promise<AfOdds[]> {
    const p: Record<string, string> = { fixture: String(fixtureId) };
    if (bookmakerId !== undefined) p.bookmaker = String(bookmakerId);
    return this.fetch<AfOdds>('/odds', p);
  }

  /** Fetch timeline events (goals, cards, subs) for a fixture. */
  async getEvents(fixtureId: number): Promise<AfEvent[]> {
    return this.fetch<AfEvent>('/fixtures/events', { fixture: String(fixtureId) });
  }

  /** Fetch starting lineups and substitutes for a fixture. */
  async getLineups(fixtureId: number): Promise<AfLineup[]> {
    return this.fetch<AfLineup>('/fixtures/lineups', { fixture: String(fixtureId) });
  }

  /** Fetch AI-generated match prediction. */
  async getPredictions(fixtureId: number): Promise<AfPrediction[]> {
    return this.fetch<AfPrediction>('/predictions', { fixture: String(fixtureId) });
  }

  /** Fetch active leagues (for league ID lookup / entity resolution). */
  async getLeagues(params: { current?: boolean; country?: string; season?: number } = {}): Promise<any[]> {
    const p: Record<string, string> = {};
    if (params.current !== undefined) p.current = params.current ? 'true' : 'false';
    if (params.country) p.country = params.country;
    if (params.season)  p.season  = String(params.season);
    return this.fetch<any>('/leagues', p);
  }

  /**
   * Fetch all fixtures that currently have odds available.
   * Returns {league:{id,season}, fixture:{id,date,timestamp}} entries.
   * Works on the free plan — does not require season/fixture access.
   */
  async getOddsMapping(): Promise<Array<{ league: { id: number; season: number }; fixture: { id: number; date: string; timestamp: number } }>> {
    return this.fetch('/odds/mapping');
  }
}
