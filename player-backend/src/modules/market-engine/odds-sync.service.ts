import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { Decimal } from '@prisma/client/runtime/library';
import { PrismaService } from '../../database/prisma/prisma.service';
import { OddsApiService, OddsApiEvent, OddsApiBookmaker } from './odds-api.service';
import {
  MarketEngineService,
  MARKET_TYPE_MAP,
  normaliseSelection,
  normaliseH2hSelection,
  slugify,
} from './market-engine.service';
import { SportsGateway } from '../../websockets/gateways/sports.gateway';

@Injectable()
export class OddsSyncService implements OnModuleInit {
  private readonly logger = new Logger(OddsSyncService.name);
  private readonly oddsMargin: number;
  private readonly bookmakers: string;
  private readonly liveBookmakers: string;
  private isSyncing = false;
  private isSyncingLive = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly oddsApi: OddsApiService,
    private readonly marketEngine: MarketEngineService,
    private readonly config: ConfigService,
    private readonly sportsGateway: SportsGateway,
  ) {
    this.oddsMargin = this.config.get<number>('oddsApi.oddsMargin', 0.93);
    this.bookmakers = this.config.get<string>('oddsApi.bookmakers', 'betfair_ex_eu');
    // For live sync, use a single bookmaker to minimise quota burn
    this.liveBookmakers = this.config.get<string>('oddsApi.liveBookmakers', 'betfair_ex_eu');
  }

  async onModuleInit() {
    this.logger.log('OddsSyncService initialised — running initial sync');
    await this.syncAll();
    // Also seed featured immediately in case no live matches exist yet
    await this.refreshFeaturedMatches();
  }

  @Cron(CronExpression.EVERY_30_MINUTES)
  async syncAll() {
    if (this.isSyncing) {
      this.logger.warn('Sync already in progress — skipping');
      return;
    }

    this.isSyncing = true;
    try {
      const sports = await this.oddsApi.getSports();
      const activeSports = sports.filter(
        (s) => s.active && !s.has_outrights && s.key.startsWith('soccer_'),
      );

      this.logger.log(`Syncing ${activeSports.length} football sports from The Odds API (bookmakers: ${this.bookmakers})`);

      for (const sport of activeSports) {
        try {
          await this.syncSport(sport.key, sport.title, sport.group);
        } catch (err) {
          this.logger.error(`Failed to sync sport ${sport.key}: ${err}`);
        }
      }

      // After all sports synced, refresh featured flags
      await this.refreshFeaturedMatches();
    } catch (err) {
      this.logger.error(`Odds sync failed: ${err}`);
    } finally {
      this.isSyncing = false;
    }
  }

  // ──────────────────────────────────────────────
  // Live odds sync — runs every 5 seconds
  // Only fires when live matches exist; fetches h2h only (1 quota unit per sport).
  // Backs off automatically when quota drops below the low-quota threshold.
  // ──────────────────────────────────────────────

  @Cron('*/5 * * * * *')
  async syncLiveOdds() {
    if (this.isSyncingLive || this.isSyncing) return;

    // Back off if quota is critically low — preserve credits for the 30-min pre-game sync
    const quotaFloor = this.config.get<number>('oddsApi.liveQuotaFloor', 20);
    if (this.oddsApi.quotaRemaining < quotaFloor) {
      this.logger.warn(`[LiveOdds] Skipping — quota critically low (${this.oddsApi.quotaRemaining} remaining)`);
      return;
    }

    this.isSyncingLive = true;

    try {
      const liveMatches = await this.prisma.match.findMany({
        where: { status: 'live', externalMatchId: { not: null } },
        select: {
          id: true,
          externalMatchId: true,
          homeTeam: { select: { name: true } },
          awayTeam: { select: { name: true } },
          sport: { select: { slug: true } },
        },
      });

      if (liveMatches.length === 0) return;

      // Group by sport slug — one API call per sport, not per match
      const bySport = new Map<string, typeof liveMatches>();
      for (const m of liveMatches) {
        const slug = m.sport.slug;
        if (!bySport.has(slug)) bySport.set(slug, []);
        bySport.get(slug)!.push(m);
      }

      this.logger.debug(`[LiveOdds] Syncing ${liveMatches.length} live match(es) across ${bySport.size} sport(s)`);

      for (const [sportSlug, matches] of bySport) {
        const eventIds = matches.map((m) => m.externalMatchId!);

        let events: OddsApiEvent[];
        try {
          events = await this.oddsApi.getOddsForEvents(sportSlug, eventIds, {
            bookmakers: this.liveBookmakers,
            markets: 'h2h', // h2h only for live — 1 quota unit per request
          });
        } catch (err) {
          this.logger.warn(`[LiveOdds] Failed to fetch ${sportSlug}: ${err}`);
          continue;
        }

        for (const event of events) {
          const match = matches.find((m) => m.externalMatchId === event.id);
          if (!match) continue;
          await this.updateLiveEventOdds(match.id, event, match.homeTeam.name, match.awayTeam.name);
        }
      }
    } catch (err) {
      this.logger.error(`[LiveOdds] Sync error: ${err}`);
    } finally {
      this.isSyncingLive = false;
    }
  }

  // Updates odds for a single live event and emits WebSocket events for changes
  private async updateLiveEventOdds(
    matchId: string,
    event: OddsApiEvent,
    homeTeam: string,
    awayTeam: string,
  ) {
    const avgOdds = this.averageOdds(event.bookmakers, homeTeam, awayTeam);
    const changedMarkets: Array<{ type: string; odds: Record<string, number> }> = [];

    for (const [marketKey, outcomes] of avgOdds) {
      const internalType = MARKET_TYPE_MAP[marketKey];
      if (!internalType) continue;

      const market = await this.prisma.market.findFirst({
        where: { matchId, type: internalType, isActive: true },
        include: { odds: true },
      });

      if (!market) continue;

      const oddsChanged: Record<string, number> = {};

      for (const outcome of outcomes) {
        const existing = market.odds.find((o) => o.selection === outcome.selection);
        if (!existing) continue;

        // Only write to DB if value actually changed (avoids unnecessary writes)
        if (!existing.value.equals(outcome.value)) {
          await this.prisma.odd.update({
            where: { id: existing.id },
            data: { value: outcome.value },
          });
          oddsChanged[outcome.selection] = outcome.value.toNumber();
        }
      }

      if (Object.keys(oddsChanged).length > 0) {
        changedMarkets.push({ type: internalType, odds: oddsChanged });
      }
    }

    if (changedMarkets.length > 0) {
      // Invalidate Redis cache so next fetch returns fresh odds
      await this.marketEngine.clearMatchCache(matchId);

      // Emit WebSocket event to any clients watching this match
      this.sportsGateway.emitOddsUpdate(matchId, { markets: changedMarkets });

      this.logger.debug(`[LiveOdds] Match ${matchId}: updated ${changedMarkets.length} market(s)`);
    }

    // Odds history snapshot — throttled to every 5 min during live
    await this.writeOddsSnapshot(matchId, 'live', avgOdds);
  }

  /**
   * Mark up to 10 matches as featured: live matches first, then soonest upcoming.
   * Clears old featured flags before setting new ones.
   */
  private async refreshFeaturedMatches() {
    // Clear existing featured flags
    await this.prisma.match.updateMany({
      where: { isFeatured: true },
      data: { isFeatured: false },
    });

    // Pick live matches first (up to 5)
    const liveMatches = await this.prisma.match.findMany({
      where: { status: 'live' },
      orderBy: { startedAt: 'desc' },
      take: 5,
      select: { id: true },
    });

    // Fill remaining slots from soonest upcoming (up to 10 total)
    const remaining = 10 - liveMatches.length;
    const upcomingMatches = remaining > 0
      ? await this.prisma.match.findMany({
          where: {
            status: 'upcoming',
            scheduledAt: { gte: new Date() },
          },
          orderBy: { scheduledAt: 'asc' },
          take: remaining,
          select: { id: true },
        })
      : [];

    const featuredIds = [
      ...liveMatches.map((m) => m.id),
      ...upcomingMatches.map((m) => m.id),
    ];

    if (featuredIds.length > 0) {
      await this.prisma.match.updateMany({
        where: { id: { in: featuredIds } },
        data: { isFeatured: true },
      });
      this.logger.log(`Marked ${featuredIds.length} featured matches (${liveMatches.length} live, ${upcomingMatches.length} upcoming)`);
    }
  }

  // ──────────────────────────────────────────────
  // Sport-level sync
  // ──────────────────────────────────────────────

  private async syncSport(sportKey: string, sportTitle: string, group: string) {
    // 1. Upsert Sport
    const sport = await this.prisma.sport.upsert({
      where: { slug: sportKey },
      create: {
        slug: sportKey,
        name: sportTitle,
        iconKey: this.deriveIconKey(group, sportKey),
        isActive: true,
        sortOrder: 0,
      },
      update: {
        name: sportTitle,
        isActive: true,
      },
    });

    // 2. Upsert League derived from the sport key (e.g. soccer_epl → "English Premier League")
    const leagueSlug = sportKey;
    const leagueName = this.deriveLeagueName(sportKey, sportTitle);
    const leagueCountry = this.deriveLeagueCountry(sportKey);
    const league = await this.prisma.league.upsert({
      where: { slug: leagueSlug },
      create: {
        slug: leagueSlug,
        name: leagueName,
        country: leagueCountry,
        sportId: sport.id,
        isActive: true,
        sortOrder: 0,
      },
      update: {
        name: leagueName,
        country: leagueCountry,
        isActive: true,
      },
    });

    // 3. Fetch events with odds from Betfair exchange only
    let events: OddsApiEvent[];
    try {
      events = await this.oddsApi.getOdds(sportKey, {
        bookmakers: this.bookmakers,
        markets: 'h2h,totals,spreads',
      });
    } catch (err) {
      this.logger.warn(`No odds for ${sportKey}: ${err}`);
      return;
    }

    if (!events.length) return;

    this.logger.log(`  ${sportKey}: ${events.length} events`);

    for (const event of events) {
      await this.syncEvent(event, sport.id, league.id);
    }
  }

  // ──────────────────────────────────────────────
  // Event-level sync
  // ──────────────────────────────────────────────

  private async syncEvent(event: OddsApiEvent, sportId: string, leagueId: string) {
    // 1. Upsert Teams
    const homeTeam = await this.upsertTeam(event.home_team, sportId);
    const awayTeam = await this.upsertTeam(event.away_team, sportId);

    // 2. Determine match status
    const now = new Date();
    const commenceTime = new Date(event.commence_time);
    let status = 'upcoming';
    if (commenceTime <= now) {
      status = 'live'; // will be corrected by ScoreSyncService
    }

    // 3. Upsert Match
    const match = await this.prisma.match.upsert({
      where: { externalMatchId: event.id } as any,
      create: {
        externalMatchId: event.id,
        sportId,
        leagueId,
        homeTeamId: homeTeam.id,
        awayTeamId: awayTeam.id,
        scheduledAt: commenceTime,
        status,
      },
      update: {
        scheduledAt: commenceTime,
        // Don't override status if already finished/cancelled
      },
    });

    // Skip odds update for finished/cancelled matches
    if (['finished', 'cancelled', 'postponed'].includes(match.status)) {
      return;
    }

    // 4. Average odds across bookmakers and upsert markets/odds
    const avgOdds = this.averageOdds(event.bookmakers, event.home_team, event.away_team);

    for (const [marketKey, outcomes] of avgOdds) {
      const internalType = MARKET_TYPE_MAP[marketKey];
      if (!internalType) continue;

      await this.upsertMarketAndOdds(match.id, internalType, marketKey, outcomes);
    }

    // 5. Fetch additional markets (btts, draw_no_bet, alternate_totals, team_totals, alternate_spreads)
    //    for all upcoming matches — covers EPL/Bundesliga/etc. which API-Football odds don't support
    const isUpcoming = commenceTime > new Date();
    if (isUpcoming) {
      await this.syncAdditionalMarketsForEvent(
        match.id, event.id, event.sport_key, event.home_team, event.away_team,
      );
    }

    // 6. Write odds snapshot for history chart (throttled)
    await this.writeOddsSnapshot(match.id, match.status, avgOdds);
  }

  // ──────────────────────────────────────────────
  // Odds history snapshot (captured from already-fetched data — no extra API cost)
  // ──────────────────────────────────────────────

  private async writeOddsSnapshot(
    matchId: string,
    matchStatus: string,
    avgOdds: Map<string, { selection: string; value: Decimal; line?: Decimal }[]>,
  ): Promise<void> {
    const h2h = avgOdds.get('h2h');
    if (!h2h) return;

    const homeOdds = h2h.find((o) => o.selection === 'home')?.value;
    const awayOdds = h2h.find((o) => o.selection === 'away')?.value;
    const drawOdds = h2h.find((o) => o.selection === 'draw')?.value ?? null;

    if (!homeOdds || !awayOdds) return;

    // Throttle: 1 snapshot per hour pre-game, per 5 min when live
    const intervalMs = matchStatus === 'live' ? 5 * 60 * 1000 : 60 * 60 * 1000;
    const cutoff = new Date(Date.now() - intervalMs);

    const recent = await this.prisma.oddsSnapshot.findFirst({
      where: { matchId, snapshotAt: { gte: cutoff } },
      select: { id: true },
    });

    if (recent) return;

    await this.prisma.oddsSnapshot.create({
      data: { matchId, snapshotAt: new Date(), homeOdds, drawOdds, awayOdds },
    });
  }

  // ──────────────────────────────────────────────
  // Odds averaging across bookmakers
  // ──────────────────────────────────────────────

  private averageOdds(
    bookmakers: OddsApiBookmaker[],
    homeTeam: string,
    awayTeam: string,
  ): Map<string, { selection: string; value: Decimal; line?: Decimal }[]> {
    // Accumulate sum + count per market key + selection
    const acc = new Map<string, Map<string, { sum: number; count: number; line?: number }>>();

    for (const bk of bookmakers) {
      for (const market of bk.markets) {
        if (!MARKET_TYPE_MAP[market.key]) continue;

        if (!acc.has(market.key)) acc.set(market.key, new Map());
        const mkt = acc.get(market.key)!;

        for (const outcome of market.outcomes) {
          const sel = normaliseSelection(market.key, outcome.name, homeTeam, awayTeam, outcome.point);

          const existing = mkt.get(sel) ?? { sum: 0, count: 0, line: outcome.point };
          existing.sum += outcome.price;
          existing.count += 1;
          if (outcome.point !== undefined) existing.line = outcome.point;
          mkt.set(sel, existing);
        }
      }
    }

    // Build result with averaged + margined odds
    const result = new Map<string, { selection: string; value: Decimal; line?: Decimal }[]>();

    for (const [marketKey, selections] of acc) {
      const outcomes: { selection: string; value: Decimal; line?: Decimal }[] = [];

      for (const [sel, { sum, count, line }] of selections) {
        const avg = sum / count;
        const withMargin = new Decimal(avg * this.oddsMargin).toDecimalPlaces(2);
        // Minimum odds of 1.01
        const final = withMargin.lt(1.01) ? new Decimal('1.01') : withMargin;
        outcomes.push({
          selection: sel,
          value: final,
          line: line !== undefined ? new Decimal(line) : undefined,
        });
      }

      result.set(marketKey, outcomes);
    }

    return result;
  }

  // ──────────────────────────────────────────────
  // DB upsert helpers
  // ──────────────────────────────────────────────

  private async upsertTeam(name: string, sportId: string) {
    const slug = slugify(name);
    return this.prisma.team.upsert({
      where: { slug },
      create: { slug, name, sportId },
      update: { name },
    });
  }

  private async upsertMarketAndOdds(
    matchId: string,
    internalType: string,
    apiKey: string,
    outcomes: { selection: string; value: Decimal; line?: Decimal }[],
  ) {
    // Use line from the first outcome (they share a line within a market)
    const line = outcomes.find((o) => o.line)?.line ?? null;
    const marketName = this.marketDisplayName(internalType, line);

    // Find existing active market of this type for the match
    let market = await this.prisma.market.findFirst({
      where: { matchId, type: internalType, isActive: true },
    });

    if (!market) {
      market = await this.prisma.market.create({
        data: {
          matchId,
          type: internalType,
          name: marketName,
          line,
          isActive: true,
          isSuspended: false,
        },
      });
    } else {
      // Update line/name if changed
      await this.prisma.market.update({
        where: { id: market.id },
        data: { name: marketName, line, isSuspended: false },
      });
    }

    // Upsert odds per selection
    for (const outcome of outcomes) {
      const existing = await this.prisma.odd.findFirst({
        where: { marketId: market.id, selection: outcome.selection },
      });

      if (!existing) {
        await this.prisma.odd.create({
          data: {
            marketId: market.id,
            selection: outcome.selection,
            value: outcome.value,
            isActive: true,
          },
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
  // Additional markets (per-event endpoint)
  // ──────────────────────────────────────────────

  private async syncAdditionalMarketsForEvent(
    matchId: string,
    externalEventId: string,
    sportKey: string,
    homeTeam: string,
    awayTeam: string,
  ): Promise<void> {
    let eventData: OddsApiEvent;
    try {
      eventData = await this.oddsApi.getEventOdds(sportKey, externalEventId, {
        bookmakers: this.bookmakers,
        markets: 'btts,draw_no_bet,alternate_totals,team_totals,alternate_spreads',
      });
    } catch (err) {
      this.logger.warn(`No additional markets for ${externalEventId}: ${err}`);
      return;
    }

    const markets = this.groupAdditionalOdds(eventData.bookmakers, homeTeam, awayTeam);
    for (const { internalType, line, outcomes } of markets) {
      await this.upsertMarketAndOddsByLine(matchId, internalType, line, outcomes);
    }
  }

  private groupAdditionalOdds(
    bookmakers: OddsApiBookmaker[],
    homeTeam: string,
    awayTeam: string,
  ): Array<{ internalType: string; line: Decimal | null; outcomes: { selection: string; value: Decimal }[] }> {
    const acc = new Map<string, { internalType: string; lineNum: number | null; selections: Map<string, { sum: number; count: number }> }>();

    for (const bk of bookmakers) {
      for (const market of bk.markets) {
        for (const outcome of market.outcomes) {
          let internalType: string;
          let lineNum: number | null = null;
          let selection: string;

          switch (market.key) {
            case 'btts':
              internalType = 'btts';
              selection = outcome.name.toLowerCase(); // 'yes' | 'no'
              break;
            case 'draw_no_bet':
              internalType = 'draw_no_bet';
              selection = normaliseH2hSelection(outcome.name, homeTeam, awayTeam); // 'home' | 'away'
              break;
            case 'alternate_totals':
              internalType = 'over_under';
              lineNum = outcome.point ?? null;
              selection = outcome.name.toLowerCase(); // 'over' | 'under'
              break;
            case 'team_totals': {
              const desc = (outcome.description ?? '').toLowerCase();
              internalType = desc.includes('home') ? 'team_total_home' : 'team_total_away';
              lineNum = outcome.point ?? null;
              selection = outcome.name.toLowerCase(); // 'over' | 'under'
              break;
            }
            case 'alternate_spreads':
              internalType = 'handicap';
              // Normalize to home team's point (negative = home is favourite)
              selection = outcome.name === homeTeam ? 'home' : 'away';
              lineNum = selection === 'home'
                ? (outcome.point ?? 0)
                : -(outcome.point ?? 0);
              break;
            default:
              continue;
          }

          const key = `${internalType}::${lineNum ?? 'null'}`;
          if (!acc.has(key)) acc.set(key, { internalType, lineNum, selections: new Map() });
          const entry = acc.get(key)!;
          const selEntry = entry.selections.get(selection) ?? { sum: 0, count: 0 };
          selEntry.sum += outcome.price;
          selEntry.count += 1;
          entry.selections.set(selection, selEntry);
        }
      }
    }

    const result: Array<{ internalType: string; line: Decimal | null; outcomes: { selection: string; value: Decimal }[] }> = [];

    for (const { internalType, lineNum, selections } of acc.values()) {
      const outcomes: { selection: string; value: Decimal }[] = [];
      for (const [sel, { sum, count }] of selections) {
        const avg = sum / count;
        const withMargin = new Decimal(avg * this.oddsMargin).toDecimalPlaces(2);
        const final = withMargin.lt(1.01) ? new Decimal('1.01') : withMargin;
        outcomes.push({ selection: sel, value: final });
      }
      if (outcomes.length > 0) {
        result.push({ internalType, line: lineNum !== null ? new Decimal(lineNum) : null, outcomes });
      }
    }

    return result;
  }

  private async upsertMarketAndOddsByLine(
    matchId: string,
    internalType: string,
    line: Decimal | null,
    outcomes: { selection: string; value: Decimal }[],
  ): Promise<void> {
    const marketName = this.marketDisplayName(internalType, line);

    let market = await this.prisma.market.findFirst({
      where: { matchId, type: internalType, line: line as any, isActive: true },
    });

    if (!market) {
      market = await this.prisma.market.create({
        data: { matchId, type: internalType, name: marketName, line, isActive: true, isSuspended: false },
      });
    } else {
      await this.prisma.market.update({
        where: { id: market.id },
        data: { name: marketName, isSuspended: false },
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
  // Helpers
  // ──────────────────────────────────────────────

  private marketDisplayName(type: string, line: Decimal | null): string {
    switch (type) {
      case '1x2':              return 'Match Result';
      case '1x2_h1':           return '1st Half - Match Result';
      case '1x2_h2':           return '2nd Half - Match Result';
      case 'over_under':       return line ? `Over/Under ${line}` : 'Over/Under';
      case 'over_under_h1':    return line ? `1st Half Over/Under ${line}` : '1st Half Over/Under';
      case 'over_under_h2':    return line ? `2nd Half Over/Under ${line}` : '2nd Half Over/Under';
      case 'handicap':         return line ? `Asian Handicap ${line}` : 'Asian Handicap';
      case 'handicap_h1':      return line ? `1st Half Handicap ${line}` : '1st Half Handicap';
      case 'btts':             return 'Both Teams to Score';
      case 'draw_no_bet':      return 'Draw No Bet';
      case 'team_total_home':  return line ? `Home Over/Under ${line}` : 'Home Over/Under';
      case 'team_total_away':  return line ? `Away Over/Under ${line}` : 'Away Over/Under';
      default:                 return type;
    }
  }

  private deriveLeagueName(sportKey: string, fallback: string): string {
    const map: Record<string, string> = {
      soccer_epl: 'English Premier League',
      soccer_england_league1: 'English League One',
      soccer_england_league2: 'English League Two',
      soccer_efl_champ: 'English Championship',
      soccer_spain_la_liga: 'La Liga',
      soccer_spain_segunda_division: 'La Liga 2',
      soccer_germany_bundesliga: 'Bundesliga',
      soccer_germany_bundesliga2: '2. Bundesliga',
      soccer_italy_serie_a: 'Serie A',
      soccer_italy_serie_b: 'Serie B',
      soccer_france_ligue_one: 'Ligue 1',
      soccer_france_ligue_two: 'Ligue 2',
      soccer_netherlands_eredivisie: 'Eredivisie',
      soccer_portugal_primeira_liga: 'Primeira Liga',
      soccer_turkey_super_league: 'Süper Lig',
      soccer_usa_mls: 'MLS',
      soccer_brazil_campeonato: 'Brasileirão',
      soccer_mexico_ligamx: 'Liga MX',
      soccer_argentina_primera_division: 'Argentine Primera División',
      soccer_uefa_champs_league: 'UEFA Champions League',
      soccer_uefa_europa_league: 'UEFA Europa League',
      soccer_conmebol_copa_libertadores: 'Copa Libertadores',
      soccer_fifa_world_cup: 'FIFA World Cup',
      basketball_nba: 'NBA',
      basketball_ncaab: 'NCAA Basketball',
      basketball_euroleague: 'EuroLeague',
      americanfootball_nfl: 'NFL',
      americanfootball_ncaaf: 'NCAA Football',
      baseball_mlb: 'MLB',
      icehockey_nhl: 'NHL',
      tennis_atp_french_open: 'French Open',
      tennis_atp_wimbledon: 'Wimbledon',
      tennis_atp_us_open: 'US Open',
      tennis_atp_aus_open: 'Australian Open',
      mma_ufc: 'UFC',
      boxing_boxing: 'Boxing',
      cricket_ipl: 'IPL',
      cricket_international_t20: 'International T20',
      rugby_union_world_cup: 'Rugby World Cup',
      rugby_union: 'Rugby Union',
      golf_masters_tournament_winner: 'The Masters',
      golf_pga_championship: 'PGA Championship',
    };
    return map[sportKey] || fallback;
  }

  private deriveLeagueCountry(sportKey: string): string {
    if (sportKey.includes('england') || sportKey === 'soccer_epl' || sportKey === 'soccer_efl_champ') return 'England';
    if (sportKey.includes('spain') || sportKey.includes('la_liga')) return 'Spain';
    if (sportKey.includes('germany') || sportKey.includes('bundesliga')) return 'Germany';
    if (sportKey.includes('italy') || sportKey.includes('serie_a') || sportKey.includes('serie_b')) return 'Italy';
    if (sportKey.includes('france') || sportKey.includes('ligue')) return 'France';
    if (sportKey.includes('netherlands') || sportKey.includes('eredivisie')) return 'Netherlands';
    if (sportKey.includes('portugal')) return 'Portugal';
    if (sportKey.includes('turkey')) return 'Turkey';
    if (sportKey.includes('usa') || sportKey.includes('nfl') || sportKey.includes('nba') || sportKey.includes('mlb') || sportKey.includes('nhl') || sportKey.includes('ncaa')) return 'USA';
    if (sportKey.includes('brazil')) return 'Brazil';
    if (sportKey.includes('mexico')) return 'Mexico';
    if (sportKey.includes('argentina')) return 'Argentina';
    if (sportKey.includes('uefa') || sportKey.includes('champs_league') || sportKey.includes('europa')) return 'Europe';
    if (sportKey.includes('fifa') || sportKey.includes('world_cup')) return 'International';
    if (sportKey.includes('cricket_ipl')) return 'India';
    if (sportKey.includes('cricket')) return 'International';
    return '';
  }

  private deriveIconKey(group: string, sportKey: string): string {
    const g = group.toLowerCase();
    if (g.includes('football') || sportKey.includes('football')) return 'football';
    if (g.includes('soccer') || sportKey.includes('soccer')) return 'soccer';
    if (g.includes('basketball') || sportKey.includes('basketball')) return 'basketball';
    if (g.includes('baseball') || sportKey.includes('baseball')) return 'baseball';
    if (g.includes('hockey') || sportKey.includes('hockey')) return 'hockey';
    if (g.includes('tennis') || sportKey.includes('tennis')) return 'tennis';
    if (g.includes('mma') || sportKey.includes('mma')) return 'mma';
    if (g.includes('boxing') || sportKey.includes('boxing')) return 'boxing';
    if (g.includes('cricket') || sportKey.includes('cricket')) return 'cricket';
    if (g.includes('rugby') || sportKey.includes('rugby')) return 'rugby';
    return 'sports';
  }
}
