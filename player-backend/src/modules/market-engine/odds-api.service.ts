import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

// ──────────────────────────────────────────────
// The Odds API v4 response types
// ──────────────────────────────────────────────

export interface OddsApiSport {
  key: string;
  group: string;
  title: string;
  description: string;
  active: boolean;
  has_outrights: boolean;
}

export interface OddsApiOutcome {
  name: string;
  price: number;
  point?: number; // for totals (O/U line) and spreads (handicap)
  description?: string; // for team_totals: "Home Team" | "Away Team"
}

export interface OddsApiMarket {
  key: string; // h2h | spreads | totals | outrights
  last_update: string;
  outcomes: OddsApiOutcome[];
}

export interface OddsApiBookmaker {
  key: string;
  title: string;
  last_update: string;
  markets: OddsApiMarket[];
}

export interface OddsApiEvent {
  id: string;
  sport_key: string;
  sport_title: string;
  commence_time: string;
  home_team: string;
  away_team: string;
  bookmakers: OddsApiBookmaker[];
}

export interface OddsApiScore {
  name: string;
  score: string;
}

export interface OddsApiScoreEvent {
  id: string;
  sport_key: string;
  sport_title: string;
  commence_time: string;
  completed: boolean;
  home_team: string;
  away_team: string;
  scores: OddsApiScore[] | null;
  last_update: string | null;
}

export interface OddsApiUsage {
  requestsRemaining: number;
  requestsUsed: number;
  requestsLast: number;
}

// ──────────────────────────────────────────────
// Service
// ──────────────────────────────────────────────

@Injectable()
export class OddsApiService {
  private readonly logger = new Logger(OddsApiService.name);
  private readonly baseUrl: string;
  private readonly apiKey: string;

  /** Last known remaining quota — updated after every API call. */
  public quotaRemaining = Infinity;

  constructor(private readonly config: ConfigService) {
    this.baseUrl = this.config.get<string>('oddsApi.baseUrl', 'https://api.the-odds-api.com');
    this.apiKey = this.config.get<string>('oddsApi.key', '');
  }

  // ──────────────────────────────────────────────
  // Core fetch helper — logs quota usage
  // ──────────────────────────────────────────────

  private async fetch<T>(path: string, params: Record<string, string> = {}): Promise<{ data: T; usage: OddsApiUsage }> {
    const qs = new URLSearchParams({ apiKey: this.apiKey, ...params });
    const url = `${this.baseUrl}${path}?${qs}`;

    const res = await globalThis.fetch(url);

    const usage: OddsApiUsage = {
      requestsRemaining: parseInt(res.headers.get('x-requests-remaining') || '0', 10),
      requestsUsed: parseInt(res.headers.get('x-requests-used') || '0', 10),
      requestsLast: parseInt(res.headers.get('x-requests-last') || '0', 10),
    };

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Odds API error ${res.status}: ${body}`);
    }

    const data = (await res.json()) as T;

    this.quotaRemaining = usage.requestsRemaining;

    this.logger.debug(
      `[OddsAPI] ${path} → cost=${usage.requestsLast} remaining=${usage.requestsRemaining}`,
    );

    return { data, usage };
  }

  // ──────────────────────────────────────────────
  // Endpoints
  // ──────────────────────────────────────────────

  /** Returns all sports from The Odds API. Free — no quota cost. */
  async getSports(all = false): Promise<OddsApiSport[]> {
    const params: Record<string, string> = {};
    if (all) params.all = 'true';
    const { data } = await this.fetch<OddsApiSport[]>('/v4/sports/', params);
    return data;
  }

  /**
   * Returns upcoming + live events with odds for a given sport.
   * Pass `bookmakers` (e.g. 'betfair_ex_eu') OR `regions` — not both.
   * Quota cost = 1 per bookmaker × number of markets.
   */
  async getOdds(
    sportKey: string,
    opts: { regions?: string; markets?: string; bookmakers?: string } = {},
  ): Promise<OddsApiEvent[]> {
    const markets = opts.markets ?? 'h2h';
    const params: Record<string, string> = { markets, oddsFormat: 'decimal', dateFormat: 'iso' };

    const bookmakers = opts.bookmakers ?? this.config.get<string>('oddsApi.bookmakers', '');
    if (bookmakers) {
      params.bookmakers = bookmakers;
    } else {
      params.regions = opts.regions ?? this.config.get<string>('oddsApi.regions', 'us');
    }

    const { data } = await this.fetch<OddsApiEvent[]>(
      `/v4/sports/${sportKey}/odds/`,
      params,
    );

    return data;
  }

  /**
   * Returns odds for a filtered list of events within a sport.
   * Uses the eventIds query param to avoid fetching the full sport catalogue.
   * Quota cost = 1 per bookmaker × number of markets (same as getOdds but smaller response).
   */
  async getOddsForEvents(
    sportKey: string,
    eventIds: string[],
    opts: { regions?: string; markets?: string; bookmakers?: string } = {},
  ): Promise<OddsApiEvent[]> {
    const markets = opts.markets ?? 'h2h';
    const params: Record<string, string> = {
      markets,
      oddsFormat: 'decimal',
      dateFormat: 'iso',
      eventIds: eventIds.join(','),
    };

    const bookmakers = opts.bookmakers ?? this.config.get<string>('oddsApi.bookmakers', '');
    if (bookmakers) {
      params.bookmakers = bookmakers;
    } else {
      params.regions = opts.regions ?? this.config.get<string>('oddsApi.regions', 'us');
    }

    const { data } = await this.fetch<OddsApiEvent[]>(
      `/v4/sports/${sportKey}/odds/`,
      params,
    );

    return data;
  }

  /**
   * Returns odds for a single event — required for additional market types
   * (btts, draw_no_bet, alternate_totals, team_totals, alternate_spreads)
   * that are not available on the per-sport endpoint.
   * Quota cost = 1 per bookmaker × number of markets.
   */
  async getEventOdds(
    sportKey: string,
    eventId: string,
    opts: { regions?: string; markets?: string; bookmakers?: string } = {},
  ): Promise<OddsApiEvent> {
    const markets = opts.markets ?? 'h2h';
    const params: Record<string, string> = { markets, oddsFormat: 'decimal', dateFormat: 'iso' };

    const bookmakers = opts.bookmakers ?? this.config.get<string>('oddsApi.bookmakers', '');
    if (bookmakers) {
      params.bookmakers = bookmakers;
    } else {
      params.regions = opts.regions ?? this.config.get<string>('oddsApi.regions', 'us');
    }

    const { data } = await this.fetch<OddsApiEvent>(
      `/v4/sports/${sportKey}/events/${eventId}/odds/`,
      params,
    );

    return data;
  }

  /**
   * Returns live + recently completed scores.
   * daysFrom=1 includes games completed in the last 24 h.
   * Quota cost = 2 if daysFrom set, else 1.
   */
  async getScores(sportKey: string, daysFrom = 1): Promise<OddsApiScoreEvent[]> {
    const { data } = await this.fetch<OddsApiScoreEvent[]>(
      `/v4/sports/${sportKey}/scores/`,
      { daysFrom: String(daysFrom), dateFormat: 'iso' },
    );
    return data;
  }
}
