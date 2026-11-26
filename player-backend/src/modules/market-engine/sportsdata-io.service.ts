import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

// ──────────────────────────────────────────────
// SportsDataIO Soccer v4 response types
// ──────────────────────────────────────────────

export interface SdGame {
  GameId: number;
  RoundId: number | null;
  Season: number;
  Day: string;        // ISO-8601
  DateTime: string;   // ISO-8601
  Status: string;     // Scheduled | InProgress | Final | Canceled | Postponed
  AwayTeamId: number;
  HomeTeamId: number;
  AwayTeamName: string | null;
  HomeTeamName: string | null;
  AwayTeamScore: number | null;
  HomeTeamScore: number | null;
  TotalScore: number | null;
  PregameOdds: SdPregameOdd[];
  LiveOdds: SdPregameOdd[];
  AlternateMarketPregameOdds: SdAlternateOdd[];
}

/** Standard moneyline / spread / total odds (one row per sportsbook) */
export interface SdPregameOdd {
  GameOddId: number;
  SportsbookId: number;
  HomeMoneyLine: number | null;   // American format
  AwayMoneyLine: number | null;
  DrawMoneyLine: number | null;
  PointSpreadHome: number | null; // e.g. -1.5
  PointSpreadAway: number | null;
  PointSpreadHomePayout: number | null;
  PointSpreadAwayPayout: number | null;
  OverUnder: number | null;       // line e.g. 2.5
  OverPayout: number | null;
  UnderPayout: number | null;
  HomeTeamScore: number | null;
  AwayTeamScore: number | null;
  IsInPlay: boolean;
  Created: string;
  Updated: string;
}

/** Specialty / alternate market odds (corners, cards, BTTS, player props, etc.) */
export interface SdAlternateOdd {
  AlternateBetId: number;
  SportsbookId: number;
  BetTypeId: number;    // see SD_BET_TYPE_MAP
  PeriodId: number;     // 1=FullMatch, 3=1H, 4=2H
  Name: string;         // e.g. "Total Corners Over/Under 9.5"
  IsAvailable: boolean;
  Value: number | null; // line for O/U / handicap
  HomeOrOverPayout: number | null;   // American
  AwayOrUnderPayout: number | null;
  DrawPayout: number | null;
  TeamId: number | null;
  PlayerId: number | null;
  PlayerName: string | null;
}

/** BettingMarket response — richer than GameOdds, has full outcome list */
export interface SdBettingMarket {
  BettingMarketId: number;
  BettingEventId: number;
  BetTypeId: number;
  BettingMarketTypeId: number;
  BettingPeriodTypeId: number;
  HomeTeamName: string;
  AwayTeamName: string;
  TeamId: number | null;
  PlayerId: number | null;
  PlayerName: string | null;
  Available: boolean;
  Name: string;
  Created: string;
  Updated: string;
  Outcomes: SdOutcome[];
}

export interface SdOutcome {
  BettingOutcomeId: number;
  BettingMarketId: number;
  BettingOutcomeTypeId: number;
  Name: string;           // "Home" | "Away" | "Draw" | "Over" | "Under" | "Yes" | "No" | player name
  IsAvailable: boolean;
  OddsDecimal: number | null;
  OddsAmerican: number | null;
  Value: number | null;   // line for O/U markets
  Participant: string | null;
}

// ──────────────────────────────────────────────
// Bet type ID → internal market type
// PeriodId modifiers applied in sync service
// ──────────────────────────────────────────────
export const SD_BET_TYPE_MAP: Record<number, string> = {
  // ── Result ──────────────────────────────────
  1:  '1x2',              // Moneyline (3-Way)
  48: '1x2_h1',           // 1st Half Winner
  49: '1x2_h2',           // 2nd Half Winner
  20: 'first_team_score', // First Team to Score
  // ── Goals ───────────────────────────────────
  3:  'over_under',       // Total Goals
  7:  'over_under',       // Asian Total (line-based)
  12: 'btts',             // Both Teams To Score
  13: 'goals_odd_even',   // Total Goals Odd/Even
  15: 'btts_both_halves', // Goal in Both Halves
  // ── Handicap ────────────────────────────────
  8:  'handicap',         // Asian Handicap
  39: 'handicap',         // Spread
  // ── Correct Score ───────────────────────────
  // (not in SD standard endpoints; comes via BettingMarkets)
  // ── Corners ─────────────────────────────────
  16: 'corners_over_under',   // Total Corners
  17: 'corners_1x2',          // Most Corners
  // ── Shots ───────────────────────────────────
  43: 'shots_on_target_over_under', // Total Shots On Target
  50: 'shots_over_under',           // Total Shots
  41: 'shots_on_target_over_under', // Moneyline Shots On Target (treat same)
  42: 'shots_on_target_over_under', // Spread Shots On Target (treat same)
  // ── Offsides ────────────────────────────────
  22: 'offsides_over_under', // Total Offside
  34: 'offsides_over_under', // Spread Offside (treat same)
  35: 'offsides_over_under', // Moneyline Offside (treat same)
  // ── Fouls ───────────────────────────────────
  18: 'fouls_over_under',    // Total Fouls
  // ── Player Markets ──────────────────────────
  6:  'player_to_score',     // To Score a Goal
  29: 'player_first_goal',   // To Score The First Goal
  30: 'player_last_goal',    // To Score The Last Goal
  9:  'player_to_score',     // To score at least 2 goals (same bucket)
  19: 'player_to_score',     // Score and Give Assist (same bucket)
};

// PeriodId → type suffix for OU/1x2 markets
export const SD_PERIOD_SUFFIX: Record<number, string> = {
  1: '',       // 90 min + stoppage = full match (no suffix)
  2: '',       // Full game including ET
  3: '_h1',   // 1st half
  4: '_h2',   // 2nd half
};

// American odds → decimal odds
export function americanToDecimal(american: number): number {
  if (american > 0) return +(1 + american / 100).toFixed(4);
  return +(1 - 100 / american).toFixed(4);
}

@Injectable()
export class SportsDataIoService {
  private readonly logger = new Logger(SportsDataIoService.name);
  private readonly baseUrl = 'https://api.sportsdata.io/v4/soccer';
  private readonly apiKey: string;

  constructor(private readonly config: ConfigService) {
    this.apiKey = this.config.get<string>('sportsDataIo.key', '');
  }

  private get headers(): Record<string, string> {
    return { 'Ocp-Apim-Subscription-Key': this.apiKey };
  }

  private async fetch<T>(path: string): Promise<T | null> {
    if (!this.apiKey) {
      this.logger.warn('SPORTSDATA_IO_KEY not set — skipping request');
      return null;
    }

    const url = `${this.baseUrl}${path}`;
    const res = await globalThis.fetch(url, { headers: this.headers });

    if (res.status === 401) {
      const body = await res.json() as any;
      if (body?.Code === 401) {
        this.logger.debug(`SportsDataIO: not authorized for ${path}`);
        return null; // Competition not in plan — skip silently
      }
    }

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`SportsDataIO ${res.status} ${path}: ${text}`);
    }

    return res.json() as Promise<T>;
  }

  /** Fetch games with odds for a specific competition and date (YYYY-MM-DD). */
  async getGameOddsByDate(competitionId: number, date: string): Promise<SdGame[]> {
    const result = await this.fetch<SdGame[]>(`/odds/json/GameOddsByDate/${competitionId}/${date}`);
    return result ?? [];
  }

  /** Fetch all pre-game betting markets for a specific game (richer than GameOdds). */
  async getBettingMarketsByGameId(competitionId: number, gameId: number): Promise<SdBettingMarket[]> {
    const result = await this.fetch<SdBettingMarket[]>(
      `/odds/json/BettingMarketsByGameID/${competitionId}/${gameId}`,
    );
    return result ?? [];
  }

  /** Fetch player props (goalscorer etc.) for a specific game. */
  async getPlayerPropsByGameId(competitionId: number, gameId: number): Promise<SdBettingMarket[]> {
    const result = await this.fetch<SdBettingMarket[]>(
      `/odds/json/BettingPlayerPropsByGameID/${competitionId}/${gameId}`,
    );
    return result ?? [];
  }

  /** Fetch the season schedule to resolve team names / game IDs. */
  async getSchedule(competitionId: number, season: number): Promise<any[]> {
    const result = await this.fetch<any[]>(`/scores/json/Schedule/${competitionId}/${season}`);
    return result ?? [];
  }

  /** Probe which competition IDs we can access (200 vs 401). */
  async getAccessibleCompetitions(candidates: number[]): Promise<number[]> {
    const accessible: number[] = [];
    for (const id of candidates) {
      const today = new Date().toISOString().split('T')[0];
      try {
        const result = await this.fetch<SdGame[]>(`/odds/json/GameOddsByDate/${id}/${today}`);
        if (result !== null) accessible.push(id);
      } catch {
        // skip
      }
    }
    return accessible;
  }
}
