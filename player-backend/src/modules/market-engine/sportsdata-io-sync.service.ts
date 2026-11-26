import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { Decimal } from '@prisma/client/runtime/library';
import { PrismaService } from '../../database/prisma/prisma.service';
import {
  SportsDataIoService,
  SdGame,
  SdPregameOdd,
  SdAlternateOdd,
  SdBettingMarket,
  SdOutcome,
  SD_BET_TYPE_MAP,
  SD_PERIOD_SUFFIX,
  americanToDecimal,
} from './sportsdata-io.service';

// ──────────────────────────────────────────────
// Fuzzy string similarity (Dice coefficient)
// Shared logic with api-football-sync — duplicated to avoid coupling.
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

function normName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(fc|sc|cf|ac|af|sp|ec|se|cr|ad|atletico|atletica|athletic|city|united|rovers|wanderers|town)\b/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function teamNamesMatch(a: string, b: string, threshold = 0.6): boolean {
  if (!a || !b) return false;
  const na = normName(a);
  const nb = normName(b);
  if (na === nb) return true;
  if (na.includes(nb) || nb.includes(na)) return true;
  return diceSimilarity(na, nb) >= threshold;
}

// ──────────────────────────────────────────────
// Market display names
// ──────────────────────────────────────────────

const MARKET_DISPLAY: Record<string, string> = {
  '1x2':                              'Match Result',
  '1x2_h1':                           '1st Half Result',
  '1x2_h2':                           '2nd Half Result',
  'over_under':                       'Total Goals',
  'over_under_h1':                    'Total Goals — 1st Half',
  'over_under_h2':                    'Total Goals — 2nd Half',
  'handicap':                         'Asian Handicap',
  'btts':                             'Both Teams to Score',
  'btts_both_halves':                 'BTTS in Both Halves',
  'goals_odd_even':                   'Goals Odd/Even',
  'corners_over_under':               'Total Corners',
  'corners_over_under_h1':            'Corners — 1st Half',
  'corners_over_under_h2':            'Corners — 2nd Half',
  'corners_1x2':                      'Corners Winner',
  'shots_on_target_over_under':       'Shots on Target',
  'shots_on_target_over_under_h1':    'Shots on Target — 1st Half',
  'shots_over_under':                 'Total Shots',
  'offsides_over_under':              'Total Offsides',
  'fouls_over_under':                 'Total Fouls',
  'first_team_score':                 'First Team to Score',
  'player_to_score':                  'Anytime Goalscorer',
  'player_first_goal':                'First Goalscorer',
  'player_last_goal':                 'Last Goalscorer',
};

function marketDisplayName(type: string, line: Decimal | null): string {
  const base = MARKET_DISPLAY[type] ?? type;
  return line ? `${base} ${line}` : base;
}

const OU_INTERNAL_TYPES = new Set([
  'over_under', 'over_under_h1', 'over_under_h2',
  'corners_over_under', 'corners_over_under_h1', 'corners_over_under_h2',
  'shots_on_target_over_under', 'shots_on_target_over_under_h1',
  'shots_over_under',
  'offsides_over_under',
  'fouls_over_under',
  'handicap',
]);

const PLAYER_INTERNAL_TYPES = new Set([
  'player_to_score', 'player_first_goal', 'player_last_goal',
]);

// ──────────────────────────────────────────────
// SportsDataIO competition ID → league slug hints
// Used as preferred search order; fallback is name matching.
// Adjust these to match the league slugs in your DB.
// ──────────────────────────────────────────────

const SD_COMPETITION_SLUGS: Record<number, string[]> = {
  1:  ['premier-league', 'epl', 'england-premier-league'],
  2:  ['bundesliga', 'germany-bundesliga'],
  3:  ['champions-league', 'ucl', 'uefa-champions-league'],
  4:  ['la-liga', 'spain-la-liga'],
  5:  ['argentina-liga', 'superliga-argentina'],
  6:  ['serie-a', 'italy-serie-a'],
  7:  ['mls', 'major-league-soccer'],
  8:  ['mls', 'major-league-soccer'],
  13: ['ligue-1', 'france-ligue-1'],
  15: ['brasileirao', 'brazil-serie-a'],
  20: ['copa-libertadores'],
};

// ──────────────────────────────────────────────
// Outcome parsing helpers
// ──────────────────────────────────────────────

function normaliseSelection(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '');
}

function resolveInternalType(betTypeId: number, periodId: number): string | null {
  const base = SD_BET_TYPE_MAP[betTypeId];
  if (!base) return null;
  const suffix = SD_PERIOD_SUFFIX[periodId] ?? '';
  // Only append suffix to result/goals/corners/shots/offsides markets
  if (['over_under', '1x2', 'corners_over_under', 'shots_on_target_over_under',
       'shots_over_under', 'offsides_over_under', 'fouls_over_under'].includes(base)) {
    return `${base}${suffix}`;
  }
  return base;
}

@Injectable()
export class SportsDataIoSyncService implements OnModuleInit {
  private readonly logger = new Logger(SportsDataIoSyncService.name);
  private isSyncing = false;
  private accessibleCompetitions: number[] = [];

  // All competition IDs to probe on startup
  private readonly CANDIDATE_COMPETITIONS = [1, 2, 3, 4, 5, 6, 7, 8, 13, 15, 20];

  constructor(
    private readonly prisma: PrismaService,
    private readonly sdApi: SportsDataIoService,
    private readonly config: ConfigService,
  ) {}

  async onModuleInit() {
    if (!this.config.get<string>('sportsDataIo.key')) return;
    setTimeout(() => this.syncAll().catch((e) => this.logger.error(`Initial SDIO sync failed: ${e}`)), 15_000);
  }

  @Cron('30 */6 * * *') // Offset by 30 min from API-Football cron
  async syncAll() {
    if (this.isSyncing) {
      this.logger.warn('SportsDataIO sync already in progress — skipping');
      return;
    }
    if (!this.config.get<string>('sportsDataIo.key')) {
      this.logger.debug('SPORTSDATA_IO_KEY not configured — skipping sync');
      return;
    }

    this.isSyncing = true;
    this.logger.log('SportsDataIO sync started');

    try {
      // Step 0: Probe accessible competitions (cache result)
      if (!this.accessibleCompetitions.length) {
        this.accessibleCompetitions = await this.sdApi.getAccessibleCompetitions(
          this.CANDIDATE_COMPETITIONS,
        );
        this.logger.log(`Accessible SDIO competitions: ${this.accessibleCompetitions.join(', ') || 'none'}`);
      }

      if (!this.accessibleCompetitions.length) {
        this.logger.warn('No accessible SportsDataIO competitions — check subscription tier');
        return;
      }

      // Step 1: Sync odds for each accessible competition
      for (const compId of this.accessibleCompetitions) {
        try {
          await this.syncCompetition(compId);
        } catch (err) {
          this.logger.warn(`SDIO competition ${compId} sync failed: ${err}`);
        }
      }
    } catch (err) {
      this.logger.error(`SportsDataIO sync failed: ${err}`);
    } finally {
      this.isSyncing = false;
      this.logger.log('SportsDataIO sync complete');
    }
  }

  // ──────────────────────────────────────────────
  // Per-competition sync
  // ──────────────────────────────────────────────

  private async syncCompetition(compId: number): Promise<void> {
    const dbLeague = await this.resolveLeague(compId);
    if (!dbLeague) {
      this.logger.debug(`SDIO comp ${compId}: no matching league in DB`);
      return;
    }

    // Fetch odds for each of the next 7 days
    const today = new Date();
    let matchesSynced = 0;

    for (let dayOffset = 0; dayOffset <= 7; dayOffset++) {
      const date = new Date(today);
      date.setDate(date.getDate() + dayOffset);
      const dateStr = date.toISOString().split('T')[0];

      let games: SdGame[];
      try {
        games = await this.sdApi.getGameOddsByDate(compId, dateStr);
      } catch (err) {
        this.logger.warn(`SDIO comp ${compId} date ${dateStr}: ${err}`);
        continue;
      }

      if (!games.length) continue;

      for (const game of games) {
        if (!['Scheduled', 'InProgress'].includes(game.Status)) continue;

        const dbMatch = await this.findDbMatch(dbLeague.id, game);
        if (!dbMatch) continue;

        await this.syncGameOdds(dbMatch.id, game);
        matchesSynced++;
      }
    }

    this.logger.log(`SDIO comp ${compId} (${dbLeague.name}): synced odds for ${matchesSynced} matches`);
  }

  // ──────────────────────────────────────────────
  // Entity resolution
  // ──────────────────────────────────────────────

  private async resolveLeague(compId: number): Promise<{ id: string; name: string } | null> {
    const slugCandidates = SD_COMPETITION_SLUGS[compId] ?? [];

    for (const slug of slugCandidates) {
      const league = await this.prisma.league.findFirst({ where: { slug } });
      if (league) return league;
    }

    return null;
  }

  private async findDbMatch(
    leagueId: string,
    game: SdGame,
  ): Promise<{ id: string } | null> {
    const kickoff = new Date(game.DateTime).getTime();
    const WINDOW_MS = 45 * 60 * 1000; // ±45 min window (SD times occasionally differ)

    const candidates = await this.prisma.match.findMany({
      where: {
        leagueId,
        status: { in: ['upcoming', 'live'] },
        scheduledAt: {
          gte: new Date(kickoff - WINDOW_MS),
          lte: new Date(kickoff + WINDOW_MS),
        },
      },
      include: {
        homeTeam: { select: { name: true } },
        awayTeam: { select: { name: true } },
      },
    });

    const homeName = game.HomeTeamName ?? '';
    const awayName = game.AwayTeamName ?? '';

    for (const m of candidates) {
      if (
        teamNamesMatch(m.homeTeam.name, homeName) &&
        teamNamesMatch(m.awayTeam.name, awayName)
      ) {
        return { id: m.id };
      }
    }

    return null;
  }

  // ──────────────────────────────────────────────
  // Odds parsing and upsert
  // ──────────────────────────────────────────────

  private async syncGameOdds(matchId: string, game: SdGame): Promise<void> {
    // Standard 1x2 / O/U / handicap from PregameOdds
    if (game.PregameOdds?.length) {
      await this.syncStandardOdds(matchId, game.PregameOdds);
    }

    // Specialty markets from AlternateMarketPregameOdds
    if (game.AlternateMarketPregameOdds?.length) {
      await this.syncAlternateOdds(matchId, game.AlternateMarketPregameOdds);
    }
  }

  private async syncStandardOdds(matchId: string, odds: SdPregameOdd[]): Promise<void> {
    // Aggregate across sportsbooks (average decimal odds)
    const moneyline = { home: [] as number[], draw: [] as number[], away: [] as number[] };
    const ou = new Map<number, { over: number[]; under: number[] }>();
    const handicap = new Map<number, { home: number[]; away: number[] }>();

    for (const o of odds) {
      if (o.HomeMoneyLine)  moneyline.home.push(americanToDecimal(o.HomeMoneyLine));
      if (o.DrawMoneyLine)  moneyline.draw.push(americanToDecimal(o.DrawMoneyLine));
      if (o.AwayMoneyLine)  moneyline.away.push(americanToDecimal(o.AwayMoneyLine));

      if (o.OverUnder !== null && o.OverPayout && o.UnderPayout) {
        if (!ou.has(o.OverUnder)) ou.set(o.OverUnder, { over: [], under: [] });
        ou.get(o.OverUnder)!.over.push(americanToDecimal(o.OverPayout));
        ou.get(o.OverUnder)!.under.push(americanToDecimal(o.UnderPayout));
      }

      if (o.PointSpreadHome !== null && o.PointSpreadHomePayout && o.PointSpreadAwayPayout) {
        const line = o.PointSpreadHome;
        if (!handicap.has(line)) handicap.set(line, { home: [], away: [] });
        handicap.get(line)!.home.push(americanToDecimal(o.PointSpreadHomePayout));
        handicap.get(line)!.away.push(americanToDecimal(o.PointSpreadAwayPayout));
      }
    }

    // 1x2
    if (moneyline.home.length > 0) {
      await this.upsertMarket(matchId, '1x2', null, [
        { selection: 'home', value: avg(moneyline.home) },
        { selection: 'draw', value: avg(moneyline.draw) },
        { selection: 'away', value: avg(moneyline.away) },
      ]);
    }

    // O/U by line
    for (const [line, { over, under }] of ou) {
      await this.upsertMarket(matchId, 'over_under', new Decimal(line), [
        { selection: 'over',  value: avg(over) },
        { selection: 'under', value: avg(under) },
      ]);
    }

    // Handicap by line
    for (const [line, { home, away }] of handicap) {
      await this.upsertMarket(matchId, 'handicap', new Decimal(line), [
        { selection: 'home', value: avg(home) },
        { selection: 'away', value: avg(away) },
      ]);
    }
  }

  private async syncAlternateOdds(matchId: string, alternates: SdAlternateOdd[]): Promise<void> {
    // Group by (internalType, line) → accumulate over/under/home/draw/away/yes/no payouts
    type Key = string; // `${internalType}::${line ?? 'null'}`
    const accumulator = new Map<Key, {
      internalType: string;
      line: number | null;
      selections: Map<string, number[]>;
    }>();

    for (const alt of alternates) {
      if (!alt.IsAvailable) continue;

      const internalType = resolveInternalType(alt.BetTypeId, alt.PeriodId);
      if (!internalType) continue;

      const line = alt.Value;
      const key: Key = `${internalType}::${line ?? 'null'}`;

      if (!accumulator.has(key)) {
        accumulator.set(key, { internalType, line, selections: new Map() });
      }
      const bucket = accumulator.get(key)!;

      // Determine selection name based on bet type and outcome structure
      const { homeOrOver, awayOrUnder, draw } = extractPayouts(alt);

      if (homeOrOver !== null) {
        const selName = OU_INTERNAL_TYPES.has(internalType) ? 'over' : 'home';
        push(bucket.selections, selName, homeOrOver);
      }
      if (awayOrUnder !== null) {
        const selName = OU_INTERNAL_TYPES.has(internalType) ? 'under' : 'away';
        push(bucket.selections, selName, awayOrUnder);
      }
      if (draw !== null) {
        push(bucket.selections, 'draw', draw);
      }

      // BTTS / odd-even: use "yes/no" or "odd/even" from Name
      if (['btts', 'btts_both_halves', 'goals_odd_even'].includes(internalType)) {
        const nameLower = alt.Name?.toLowerCase() ?? '';
        if (nameLower.includes('yes') || nameLower.includes('odd')) {
          if (homeOrOver !== null) push(bucket.selections, nameLower.includes('yes') ? 'yes' : 'odd', homeOrOver);
          if (awayOrUnder !== null) push(bucket.selections, nameLower.includes('yes') ? 'no' : 'even', awayOrUnder);
        }
      }

      // Corners 1x2 (Most Corners)
      if (internalType === 'corners_1x2') {
        const nameLower = alt.Name?.toLowerCase() ?? '';
        if (nameLower.includes('home'))  { if (homeOrOver !== null) push(bucket.selections, 'home', homeOrOver); }
        if (nameLower.includes('away'))  { if (homeOrOver !== null) push(bucket.selections, 'away', homeOrOver); }
        if (nameLower.includes('tie') || nameLower.includes('draw')) {
          if (homeOrOver !== null) push(bucket.selections, 'draw', homeOrOver);
        }
      }

      // Player markets — use PlayerName
      if (PLAYER_INTERNAL_TYPES.has(internalType) && alt.PlayerName && homeOrOver !== null) {
        const sel = normaliseSelection(alt.PlayerName);
        push(bucket.selections, sel, homeOrOver);
      }
    }

    // Upsert each accumulated market
    for (const { internalType, line, selections } of accumulator.values()) {
      const outcomes: { selection: string; value: Decimal }[] = [];
      for (const [sel, values] of selections) {
        outcomes.push({ selection: sel, value: avg(values) });
      }
      if (outcomes.length > 0) {
        await this.upsertMarket(
          matchId,
          internalType,
          line !== null ? new Decimal(line) : null,
          outcomes,
        );
      }
    }
  }

  // ──────────────────────────────────────────────
  // DB upsert helpers
  // ──────────────────────────────────────────────

  private async upsertMarket(
    matchId: string,
    type: string,
    line: Decimal | null,
    outcomes: { selection: string; value: Decimal }[],
  ): Promise<void> {
    if (!outcomes.length) return;

    const name = marketDisplayName(type, line);

    let market = await this.prisma.market.findFirst({
      where: { matchId, type, line: line as any, source: 'sportsdata_io', isActive: true },
    });

    if (!market) {
      market = await this.prisma.market.create({
        data: { matchId, type, name, line, source: 'sportsdata_io', isActive: true, isSuspended: false },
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
}

// ──────────────────────────────────────────────
// Pure utility functions
// ──────────────────────────────────────────────

function avg(values: number[]): Decimal {
  if (!values.length) return new Decimal('1.01');
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const d = new Decimal(mean).toDecimalPlaces(2);
  return d.lt('1.01') ? new Decimal('1.01') : d;
}

function push(map: Map<string, number[]>, key: string, value: number): void {
  if (!map.has(key)) map.set(key, []);
  map.get(key)!.push(value);
}

function extractPayouts(alt: SdAlternateOdd): {
  homeOrOver: number | null;
  awayOrUnder: number | null;
  draw: number | null;
} {
  return {
    homeOrOver: alt.HomeOrOverPayout !== null && alt.HomeOrOverPayout !== undefined
      ? americanToDecimal(alt.HomeOrOverPayout)
      : null,
    awayOrUnder: alt.AwayOrUnderPayout !== null && alt.AwayOrUnderPayout !== undefined
      ? americanToDecimal(alt.AwayOrUnderPayout)
      : null,
    draw: alt.DrawPayout !== null && alt.DrawPayout !== undefined
      ? americanToDecimal(alt.DrawPayout)
      : null,
  };
}
