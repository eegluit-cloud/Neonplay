import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { Decimal } from '@prisma/client/runtime/library';
import { PrismaService } from '../../database/prisma/prisma.service';
import {
  ApiFootballService,
  AfFixture,
  AfOdds,
  AfEvent,
  AfLineup,
  AfPrediction,
  AF_BET_ID_MAP,
  PREFERRED_BOOKMAKER_IDS,
} from './api-football.service';

// ──────────────────────────────────────────────
// Fuzzy string similarity (Dice coefficient)
// Avoids external deps; good enough for team names.
// ──────────────────────────────────────────────

function bigrams(s: string): Set<string> {
  const set = new Set<string>();
  for (let i = 0; i < s.length - 1; i++) set.add(s.slice(i, i + 2));
  return set;
}

function diceSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const bgA = bigrams(a);
  const bgB = bigrams(b);
  let intersection = 0;
  for (const bg of bgA) { if (bgB.has(bg)) intersection++; }
  return (2 * intersection) / (bgA.size + bgB.size);
}

/** Normalize team name for comparison: lowercase, strip common suffixes/prefixes. */
function normName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(fc|sc|cf|ac|af|sp|ec|se|cr|ad|atletico|atletica|athletic)\b/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function teamNamesMatch(a: string, b: string, threshold = 0.6): boolean {
  const na = normName(a);
  const nb = normName(b);
  if (na === nb) return true;
  if (na.includes(nb) || nb.includes(na)) return true;
  return diceSimilarity(na, nb) >= threshold;
}

// ──────────────────────────────────────────────
// Market type → display name
// ──────────────────────────────────────────────

const MARKET_DISPLAY: Record<string, string> = {
  '1x2':                         'Match Result',
  '1x2_h1':                      '1st Half Result',
  '1x2_h2':                      '2nd Half Result',
  'htft':                        'Halftime / Fulltime',
  'double_chance':               'Double Chance',
  'btts':                        'Both Teams to Score',
  'btts_h1':                     'BTTS — 1st Half',
  'btts_h2':                     'BTTS — 2nd Half',
  'over_under':                  'Total Goals',
  'over_under_h1':               'Total Goals — 1st Half',
  'over_under_h2':               'Total Goals — 2nd Half',
  'team_total_home':             'Home Team Goals',
  'team_total_away':             'Away Team Goals',
  'handicap':                    'Asian Handicap',
  'correct_score':               'Correct Score',
  'correct_score_h1':            'Correct Score — 1st Half',
  'correct_score_h2':            'Correct Score — 2nd Half',
  'corners_over_under':          'Total Corners',
  'corners_over_under_h1':       'Corners — 1st Half',
  'corners_over_under_h2':       'Corners — 2nd Half',
  'corners_1x2':                 'Corners Winner',
  'corners_handicap':            'Corner Handicap',
  'corners_home_over_under':     'Home Team Corners',
  'corners_away_over_under':     'Away Team Corners',
  'cards_over_under':            'Total Cards',
  'cards_over_under_h1':         'Cards — 1st Half',
  'cards_home_over_under':       'Home Team Cards',
  'cards_away_over_under':       'Away Team Cards',
  'shots_on_target_over_under':           'Shots on Target',
  'shots_on_target_home_over_under':      'Home Shots on Target',
  'shots_on_target_away_over_under':      'Away Shots on Target',
  'offsides_over_under':         'Total Offsides',
  'player_to_score':             'Anytime Goalscorer',
  'player_first_goal':           'First Goalscorer',
  'player_last_goal':            'Last Goalscorer',
};

function marketDisplayName(type: string, line: Decimal | null): string {
  const base = MARKET_DISPLAY[type] ?? type;
  return line ? `${base} ${line}` : base;
}

// Internal types that group by line (Over/Under family)
const OU_INTERNAL_TYPES = new Set([
  'over_under', 'over_under_h1', 'over_under_h2', 'team_total_home', 'team_total_away',
  'corners_over_under', 'corners_over_under_h1', 'corners_over_under_h2',
  'corners_home_over_under', 'corners_away_over_under',
  'cards_over_under', 'cards_over_under_h1', 'cards_home_over_under', 'cards_away_over_under',
  'shots_on_target_over_under', 'shots_on_target_home_over_under', 'shots_on_target_away_over_under',
  'offsides_over_under',
]);

// Player market types — store all player selections in a single market record
const PLAYER_INTERNAL_TYPES = new Set([
  'player_to_score', 'player_first_goal', 'player_last_goal',
]);

// ──────────────────────────────────────────────
// Selection normalisation for API-Football bets
// ──────────────────────────────────────────────

function parseAfSelection(betId: number, value: string): { selection: string; line: number | null } {
  // Over/Under family: "Over 2.5" | "Under 2.5"
  const ouBetIds = new Set([5, 6, 26, 16, 17, 45, 57, 58, 77, 127, 80, 82, 83, 150, 151, 153, 155, 87, 88, 89, 164]);
  if (ouBetIds.has(betId)) {
    const parts = value.trim().split(/\s+/);
    const dir = parts[0].toLowerCase(); // "over" | "under"
    const lineNum = parts[1] ? parseFloat(parts[1]) : null;
    if (dir === 'over' || dir === 'under') return { selection: dir, line: lineNum };
    // Some bookmakers emit just a number (line) without direction — skip
    return { selection: value.toLowerCase(), line: null };
  }

  // 1x2 family: "Home" | "Draw" | "Away"
  if ([1, 3, 13, 55].includes(betId)) {
    return { selection: value.toLowerCase(), line: null };
  }

  // BTTS: "Yes" | "No"
  if ([8, 34, 35].includes(betId)) {
    return { selection: value.toLowerCase(), line: null };
  }

  // Double Chance: "Home/Draw" → "home_draw"
  if (betId === 12) {
    return { selection: value.replace(/\//g, '_').toLowerCase(), line: null };
  }

  // HT/FT: "Home/Home" → "home_home"
  if (betId === 7) {
    return { selection: value.replace(/\//g, '_').toLowerCase(), line: null };
  }

  // Correct Score: "1:0" → "1_0"
  if ([10, 31, 62].includes(betId)) {
    return { selection: value.replace(':', '_').toLowerCase(), line: null };
  }

  // Asian Handicap: "Home -1.5" | "Away +1.5"
  if ([4, 56].includes(betId)) {
    const parts = value.trim().split(/\s+/);
    const side = parts[0].toLowerCase();    // "home" | "away"
    const lineNum = parts[1] ? parseFloat(parts[1]) : null;
    return { selection: side, line: lineNum };
  }

  // Player markets: "L. Messi" → "l_messi"
  if ([92, 93, 94].includes(betId)) {
    const normalised = value.trim().toLowerCase().replace(/\./g, '').replace(/\s+/g, '_');
    return { selection: normalised, line: null };
  }

  return { selection: value.toLowerCase(), line: null };
}

@Injectable()
export class ApiFootballSyncService implements OnModuleInit {
  private readonly logger = new Logger(ApiFootballSyncService.name);
  private isSyncing = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly afApi: ApiFootballService,
    private readonly config: ConfigService,
  ) {}

  async onModuleInit() {
    // Defer initial sync by 10s to let the rest of the app boot first
    setTimeout(() => this.syncAll().catch((e) => this.logger.error(`Initial AF sync failed: ${e}`)), 10_000);
  }

  // ──────────────────────────────────────────────
  // Main cron — every 6 hours to stay within 100 req/day
  // ──────────────────────────────────────────────

  @Cron('0 */6 * * *')
  async syncAll() {
    if (this.isSyncing) {
      this.logger.warn('API-Football sync already in progress — skipping');
      return;
    }
    if (!this.config.get<string>('apiFootball.key')) {
      this.logger.debug('API_FOOTBALL_KEY not configured — skipping sync');
      return;
    }

    this.isSyncing = true;
    this.logger.log('API-Football sync started');

    try {
      // Step 1a: Resolve via /fixtures (may fail on free plan for current season)
      await this.resolveMatches();

      // Step 1b: Fallback — resolve via /odds/mapping (date-based, works on free plan)
      await this.resolveMatchesByOddsMapping();

      // Step 2: Sync additional markets for linked upcoming matches
      await this.syncAdditionalMarkets();

      // Step 3: Sync predictions for linked upcoming matches (once per match)
      await this.syncPredictions();
    } catch (err) {
      this.logger.error(`API-Football sync failed: ${err}`);
    } finally {
      this.isSyncing = false;
      this.logger.log('API-Football sync complete');
    }
  }

  // ──────────────────────────────────────────────
  // STEP 1 — Entity resolution
  // Link our DB matches to API-Football fixture IDs
  // ──────────────────────────────────────────────

  private async resolveMatches(): Promise<void> {
    // Find upcoming matches without an apiFootballId, scheduled within the next 7 days
    const unlinkedMatches = await this.prisma.match.findMany({
      where: {
        apiFootballId: null,
        status: { in: ['upcoming', 'live'] },
        scheduledAt: {
          gte: new Date(),
          lte: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
      },
      include: {
        homeTeam: { select: { name: true } },
        awayTeam: { select: { name: true } },
        league: { select: { apiFootballId: true, season: true } },
      },
      take: 50, // Cap to avoid too many sub-requests
    });

    if (!unlinkedMatches.length) {
      this.logger.debug('No unlinked matches to resolve');
      return;
    }

    this.logger.log(`Resolving ${unlinkedMatches.length} unlinked matches`);

    // Group by league to batch fixture requests
    const byLeague = new Map<string, typeof unlinkedMatches>();
    for (const m of unlinkedMatches) {
      const key = m.league.apiFootballId ? String(m.league.apiFootballId) : '__no_league_id__';
      if (!byLeague.has(key)) byLeague.set(key, []);
      byLeague.get(key)!.push(m);
    }

    for (const [leagueKey, matches] of byLeague) {
      if (leagueKey === '__no_league_id__') {
        await this.resolveMatchesByDateSearch(matches);
        continue;
      }

      const leagueId = parseInt(leagueKey, 10);
      const season = matches[0].league.season ?? new Date().getFullYear();

      let fixtures: AfFixture[];
      try {
        const fromDate = new Date();
        const toDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
        fixtures = await this.afApi.getFixtures({
          league: leagueId,
          season,
          from: fromDate.toISOString().split('T')[0],
          to: toDate.toISOString().split('T')[0],
        });
      } catch (err) {
        this.logger.warn(`Failed to fetch fixtures for league ${leagueId}: ${err}`);
        continue;
      }

      for (const match of matches) {
        const resolved = this.findMatchingFixture(match, fixtures);
        if (resolved) {
          await this.linkMatch(match.id, resolved.fixture.id, match.homeTeam.name, match.awayTeam.name, resolved);
        }
      }
    }
  }

  /** Fallback: search by date window without league filter */
  private async resolveMatchesByDateSearch(matches: any[]): Promise<void> {
    // Group by date to minimize API calls
    const byDate = new Map<string, any[]>();
    for (const m of matches) {
      const dateKey = new Date(m.scheduledAt).toISOString().split('T')[0];
      if (!byDate.has(dateKey)) byDate.set(dateKey, []);
      byDate.get(dateKey)!.push(m);
    }

    for (const [date, dayMatches] of byDate) {
      let fixtures: AfFixture[];
      try {
        fixtures = await this.afApi.getFixtures({ date });
      } catch (err) {
        this.logger.warn(`Failed to fetch fixtures for date ${date}: ${err}`);
        continue;
      }

      for (const match of dayMatches) {
        const resolved = this.findMatchingFixture(match, fixtures);
        if (resolved) {
          await this.linkMatch(match.id, resolved.fixture.id, match.homeTeam.name, match.awayTeam.name, resolved);
        }
      }
    }
  }

  /** Fuzzy-match a DB match against a list of API-Football fixtures. */
  private findMatchingFixture(
    match: { scheduledAt: Date; homeTeam: { name: string }; awayTeam: { name: string } },
    fixtures: AfFixture[],
  ): AfFixture | null {
    const kickoff = new Date(match.scheduledAt).getTime();
    const WINDOW_MS = 30 * 60 * 1000; // ±30 min

    for (const fixture of fixtures) {
      const fixtureTime = new Date(fixture.fixture.date).getTime();
      if (Math.abs(fixtureTime - kickoff) > WINDOW_MS) continue;

      if (
        teamNamesMatch(match.homeTeam.name, fixture.teams.home.name) &&
        teamNamesMatch(match.awayTeam.name, fixture.teams.away.name)
      ) {
        return fixture;
      }
    }

    return null;
  }

  private async linkMatch(
    matchId: string,
    fixtureId: number,
    homeTeamName: string,
    awayTeamName: string,
    fixture: AfFixture,
  ): Promise<void> {
    this.logger.log(
      `Linked match ${matchId} → AF fixture ${fixtureId} ` +
      `(${homeTeamName} vs ${awayTeamName} ↔ ${fixture.teams.home.name} vs ${fixture.teams.away.name})`,
    );

    await this.prisma.match.update({
      where: { id: matchId },
      data: { apiFootballId: fixtureId },
    });

    // Link teams and save their logos
    await this.tryLinkTeam(homeTeamName, fixture.teams.home.id, fixture.teams.home.logo);
    await this.tryLinkTeam(awayTeamName, fixture.teams.away.id, fixture.teams.away.logo);
  }

  private async tryLinkTeam(teamName: string, afTeamId: number, logoUrl?: string): Promise<void> {
    const slug = teamName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    try {
      await this.prisma.team.updateMany({
        where: { slug, apiFootballId: null },
        data: {
          apiFootballId: afTeamId,
          ...(logoUrl ? { logoUrl } : {}),
        },
      });
      // Also backfill logo for teams already linked but missing logo
      if (logoUrl) {
        await this.prisma.team.updateMany({
          where: { apiFootballId: afTeamId, logoUrl: null },
          data: { logoUrl },
        });
      }
    } catch {
      // Unique constraint may fire if another team already has this AF ID — safe to ignore
    }
  }

  // ──────────────────────────────────────────────
  // STEP 1b — Fallback entity resolution via /odds/mapping
  // Matches DB fixtures to AF fixture IDs by kickoff timestamp (±30 min).
  // Works on the free plan where /fixtures is restricted to old seasons.
  // ──────────────────────────────────────────────

  private async resolveMatchesByOddsMapping(): Promise<void> {
    let mapping: Awaited<ReturnType<typeof this.afApi.getOddsMapping>>;
    try {
      mapping = await this.afApi.getOddsMapping();
    } catch (err) {
      this.logger.warn(`Failed to fetch odds mapping: ${err}`);
      return;
    }

    if (!mapping.length) return;

    // Group AF fixtures by league ID
    const byLeague = new Map<number, Array<{ fixtureId: number; date: Date }>>();
    for (const entry of mapping) {
      const afLeagueId = entry.league.id;
      if (!byLeague.has(afLeagueId)) byLeague.set(afLeagueId, []);
      byLeague.get(afLeagueId)!.push({ fixtureId: entry.fixture.id, date: new Date(entry.fixture.date) });
    }

    const WINDOW_MS = 30 * 60 * 1000;

    for (const [afLeagueId, fixtures] of byLeague) {
      const dbLeague = await this.prisma.league.findFirst({ where: { apiFootballId: afLeagueId } });
      if (!dbLeague) continue;

      const unlinked = await this.prisma.match.findMany({
        where: { leagueId: dbLeague.id, apiFootballId: null, status: { in: ['upcoming', 'live'] } },
        select: { id: true, scheduledAt: true },
      });

      const usedFixtureIds = new Set<number>();

      for (const match of unlinked) {
        const matchTime = new Date(match.scheduledAt).getTime();
        const afFixture = fixtures.find(
          (f) => !usedFixtureIds.has(f.fixtureId) && Math.abs(f.date.getTime() - matchTime) <= WINDOW_MS,
        );
        if (!afFixture) continue;

        try {
          await this.prisma.match.update({ where: { id: match.id }, data: { apiFootballId: afFixture.fixtureId } });
          usedFixtureIds.add(afFixture.fixtureId);
          this.logger.log(`Linked match ${match.id} → AF fixture ${afFixture.fixtureId} (via odds mapping)`);
        } catch {
          // Unique constraint — fixture already claimed by another match; skip
        }
      }
    }
  }

  // ──────────────────────────────────────────────
  // STEP 2 — Sync additional markets
  // Fetch BTTS, Double Chance, multi-line O/U from AF /odds
  // ──────────────────────────────────────────────

  private async syncAdditionalMarkets(): Promise<void> {
    // Upcoming matches with AF IDs that are within 72h
    const matches = await this.prisma.match.findMany({
      where: {
        apiFootballId: { not: null },
        status: 'upcoming',
        scheduledAt: {
          gte: new Date(),
          lte: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7-day window
        },
      },
      select: { id: true, apiFootballId: true },
      take: 20, // Budget: 20 odds requests max per sync cycle
    });

    this.logger.log(`Syncing additional markets for ${matches.length} matches`);

    for (const match of matches) {
      try {
        await this.syncMatchMarkets(match.id, match.apiFootballId!);
      } catch (err) {
        this.logger.warn(`Market sync failed for match ${match.id}: ${err}`);
      }
    }
  }

  private async syncMatchMarkets(matchId: string, fixtureId: number): Promise<void> {
    // Try each preferred bookmaker until we get data
    let oddsData: AfOdds[] = [];
    for (const bookmakerId of PREFERRED_BOOKMAKER_IDS) {
      oddsData = await this.afApi.getOdds(fixtureId, bookmakerId);
      if (oddsData.length > 0) break;
    }

    if (!oddsData.length) {
      this.logger.debug(`No AF odds for fixture ${fixtureId}`);
      return;
    }

    const allBets = oddsData.flatMap((o) => o.bookmakers.flatMap((b) => b.bets));

    // Group by bet ID, accumulate for averaging
    const betAccumulator = new Map<number, Map<string, { sum: number; count: number; line: number | null }>>();

    for (const bet of allBets) {
      const betId = bet.id;
      if (!AF_BET_ID_MAP[betId]) continue;

      // Skip raw 1x2 — The Odds API covers this with better bookmaker depth
      if (betId === 1) continue;

      if (!betAccumulator.has(betId)) betAccumulator.set(betId, new Map());
      const selMap = betAccumulator.get(betId)!;

      for (const v of bet.values) {
        const parsed = parseAfSelection(betId, v.value);
        const key = parsed.line !== null ? `${parsed.selection}::${parsed.line}` : parsed.selection;
        const price = parseFloat(v.odd);
        if (isNaN(price) || price <= 1) continue;

        const existing = selMap.get(key) ?? { sum: 0, count: 0, line: parsed.line };
        existing.sum += price;
        existing.count += 1;
        selMap.set(key, existing);
      }
    }

    // Upsert markets and odds
    for (const [betId, selMap] of betAccumulator) {
      const internalType = AF_BET_ID_MAP[betId];

      if (OU_INTERNAL_TYPES.has(internalType)) {
        // Group by line: one Market record per line value
        const byLine = new Map<number, { selection: string; value: Decimal }[]>();
        for (const [key, { sum, count, line }] of selMap) {
          if (line === null) continue;
          const avg = new Decimal(sum / count).toDecimalPlaces(2);
          const final = avg.lt(1.01) ? new Decimal('1.01') : avg;
          if (!byLine.has(line)) byLine.set(line, []);
          byLine.get(line)!.push({ selection: key.split('::')[0], value: final });
        }
        for (const [line, outcomes] of byLine) {
          await this.upsertMarket(matchId, internalType, new Decimal(line), outcomes);
        }
      } else {
        // Single Market record (1x2, btts, double_chance, htft, correct_score, player markets…)
        const outcomes: { selection: string; value: Decimal }[] = [];
        for (const [key, { sum, count }] of selMap) {
          const avg = new Decimal(sum / count).toDecimalPlaces(2);
          const final = avg.lt(1.01) ? new Decimal('1.01') : avg;
          // Player markets use compound keys like "l_messi" — no :: separator
          const sel = PLAYER_INTERNAL_TYPES.has(internalType) ? key : key.split('::')[0];
          outcomes.push({ selection: sel, value: final });
        }
        if (outcomes.length > 0) {
          await this.upsertMarket(matchId, internalType, null, outcomes);
        }
      }
    }
  }

  private async upsertMarket(
    matchId: string,
    type: string,
    line: Decimal | null,
    outcomes: { selection: string; value: Decimal }[],
  ): Promise<void> {
    const name = marketDisplayName(type, line);

    let market = await this.prisma.market.findFirst({
      where: { matchId, type, line: line as any, source: 'api_football', isActive: true },
    });

    if (!market) {
      market = await this.prisma.market.create({
        data: { matchId, type, name, line, source: 'api_football', isActive: true, isSuspended: false },
      });
    } else {
      await this.prisma.market.update({
        where: { id: market.id },
        data: { name, isSuspended: false },
      });
    }

    for (const outcome of outcomes) {
      const existing = await this.prisma.odd.findFirst({
        where: { marketId: market.id, selection: outcome.selection },
      });

      if (!existing) {
        await this.prisma.odd.create({
          data: { marketId: market.id, selection: outcome.selection, value: outcome.value, isActive: true },
        });
      } else {
        await this.prisma.odd.update({
          where: { id: existing.id },
          data: { value: outcome.value, isActive: true },
        });
      }
    }
  }

  // ──────────────────────────────────────────────
  // STEP 3 — Sync predictions
  // ──────────────────────────────────────────────

  private async syncPredictions(): Promise<void> {
    // Only fetch predictions for matches that don't have one yet
    const matches = await this.prisma.match.findMany({
      where: {
        apiFootballId: { not: null },
        status: 'upcoming',
        scheduledAt: { gte: new Date() },
        prediction: null, // no prediction yet
      },
      select: { id: true, apiFootballId: true },
      take: 10, // Budget: 10 prediction requests max
    });

    this.logger.log(`Fetching predictions for ${matches.length} matches`);

    for (const match of matches) {
      try {
        const predictions = await this.afApi.getPredictions(match.apiFootballId!);
        if (!predictions.length) continue;

        await this.upsertPrediction(match.id, predictions[0]);
      } catch (err) {
        this.logger.warn(`Prediction sync failed for match ${match.id}: ${err}`);
      }
    }
  }

  private async upsertPrediction(matchId: string, data: AfPrediction): Promise<void> {
    const p = data.predictions;
    const pct = p.percent;

    const winPercent = pct.home ? parseInt(pct.home, 10) : null;
    const drawPercent = pct.draw ? parseInt(pct.draw, 10) : null;
    const losePercent = pct.away ? parseInt(pct.away, 10) : null;

    let winner: string | null = null;
    if (p.winner?.name) {
      winner = p.winner.name === data.teams.home.name ? 'home' : 'away';
    } else if (p.win_or_draw && !p.winner) {
      winner = 'draw';
    }

    const goalsHome = p.goals.home ? new Decimal(p.goals.home) : null;
    const goalsAway = p.goals.away ? new Decimal(p.goals.away) : null;

    await this.prisma.matchPrediction.upsert({
      where: { matchId },
      create: {
        matchId,
        winner,
        winPercent,
        drawPercent,
        losePercent,
        advice: p.advice,
        goalsHome,
        goalsAway,
      },
      update: {
        winner,
        winPercent,
        drawPercent,
        losePercent,
        advice: p.advice,
        goalsHome,
        goalsAway,
      },
    });

    this.logger.debug(`Saved prediction for match ${matchId}: ${winner ?? 'unknown'} (${winPercent}/${drawPercent}/${losePercent})`);
  }

  // ──────────────────────────────────────────────
  // Public: Sync events + lineups on demand (called by score-sync when a match goes live)
  // ──────────────────────────────────────────────

  async syncMatchEvents(matchId: string): Promise<void> {
    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      select: { apiFootballId: true, homeTeamId: true, awayTeamId: true },
    });

    if (!match?.apiFootballId) return;

    try {
      const [events, lineups] = await Promise.all([
        this.afApi.getEvents(match.apiFootballId),
        this.afApi.getLineups(match.apiFootballId),
      ]);

      await this.persistEvents(matchId, events);
      await this.persistLineups(matchId, lineups);
    } catch (err) {
      this.logger.warn(`Event/lineup sync failed for match ${matchId}: ${err}`);
    }
  }

  private async persistEvents(matchId: string, events: AfEvent[]): Promise<void> {
    if (!events.length) return;

    // Full replace strategy: delete existing, re-insert
    await this.prisma.matchEvent.deleteMany({ where: { matchId } });

    await this.prisma.matchEvent.createMany({
      data: events.map((e) => ({
        matchId,
        type: this.normaliseEventType(e.type, e.detail),
        minute: e.time.elapsed,
        extraMinute: e.time.extra,
        teamSide: 'home', // will be resolved from team ID in a real impl
        playerName: e.player.name,
        assistName: e.assist.name,
        detail: e.detail,
        comments: e.comments,
      })),
    });
  }

  private async persistLineups(matchId: string, lineups: AfLineup[]): Promise<void> {
    if (!lineups.length) return;

    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      select: {
        homeTeam: { select: { apiFootballId: true } },
        awayTeam: { select: { apiFootballId: true } },
      },
    });

    for (const lineup of lineups) {
      const teamSide = lineup.team.id === match?.homeTeam.apiFootballId ? 'home' : 'away';

      await this.prisma.matchLineup.upsert({
        where: { matchId_teamSide: { matchId, teamSide } },
        create: {
          matchId,
          teamSide,
          formation: lineup.formation,
          coach: lineup.coach.name,
          startingXI: lineup.startXI.map((p) => ({
            name: p.player.name,
            number: p.player.number,
            pos: p.player.pos,
            grid: p.player.grid,
          })),
          substitutes: lineup.substitutes.map((p) => ({
            name: p.player.name,
            number: p.player.number,
            pos: p.player.pos,
            grid: p.player.grid,
          })),
        },
        update: {
          formation: lineup.formation,
          coach: lineup.coach.name,
          startingXI: lineup.startXI.map((p) => ({
            name: p.player.name,
            number: p.player.number,
            pos: p.player.pos,
            grid: p.player.grid,
          })),
          substitutes: lineup.substitutes.map((p) => ({
            name: p.player.name,
            number: p.player.number,
            pos: p.player.pos,
            grid: p.player.grid,
          })),
        },
      });
    }
  }

  private normaliseEventType(type: string, detail: string): string {
    const t = type.toLowerCase();
    const d = detail.toLowerCase();
    if (t === 'goal') {
      if (d.includes('own')) return 'own_goal';
      if (d.includes('penalty') || d.includes('pen')) return 'penalty_goal';
      return 'goal';
    }
    if (t === 'card') {
      if (d.includes('red')) return 'red_card';
      if (d.includes('second yellow')) return 'red_card';
      return 'yellow_card';
    }
    if (t === 'subst') return 'substitution';
    if (t === 'var') return 'var';
    return t;
  }
}
