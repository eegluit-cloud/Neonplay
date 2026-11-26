import { Injectable, Logger, Inject, forwardRef } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../database/prisma/prisma.service';
import { OddsApiService } from './odds-api.service';
import { MarketEngineService } from './market-engine.service';
import { SportsService } from '../sports/sports.service';
import { SportsGateway } from '../../websockets/gateways/sports.gateway';

@Injectable()
export class ScoreSyncService {
  private readonly logger = new Logger(ScoreSyncService.name);
  private isSyncing = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly oddsApi: OddsApiService,
    private readonly marketEngine: MarketEngineService,
    private readonly sportsGateway: SportsGateway,
    @Inject(forwardRef(() => SportsService)) private readonly sportsService: SportsService,
  ) {}

  // ──────────────────────────────────────────────
  // Poll every 30 seconds
  // ──────────────────────────────────────────────

  @Cron(CronExpression.EVERY_30_SECONDS)
  async syncScores() {
    if (this.isSyncing) return;
    this.isSyncing = true;

    try {
      await this.reconcileMatchStatuses();

      const activeSportSlugs = await this.getActiveSportSlugs();
      if (!activeSportSlugs.length) return;

      for (const sportSlug of activeSportSlugs) {
        await this.syncScoresForSport(sportSlug);
      }
    } catch (err) {
      this.logger.error(`Score sync failed: ${err}`);
    } finally {
      this.isSyncing = false;
    }
  }

  // ──────────────────────────────────────────────
  // Safety net: reconcile match statuses independently of the API
  // ──────────────────────────────────────────────

  private async reconcileMatchStatuses() {
    const now = new Date();
    const staleCutoff = new Date(Date.now() - 150 * 60 * 1000);

    // 1. Kick off: upcoming matches past their scheduled time but within the stale window
    //    (for competitions the scores API doesn't cover)
    const overdueKickoff = await this.prisma.match.findMany({
      where: {
        status: 'upcoming',
        scheduledAt: { lte: now, gte: staleCutoff },
      },
      select: { id: true, scheduledAt: true },
    });

    for (const m of overdueKickoff) {
      this.logger.log(`Transitioning overdue match ${m.id} → live (kickoff was ${m.scheduledAt.toISOString()})`);
      await this.prisma.match.update({
        where: { id: m.id },
        data: { status: 'live', startedAt: m.scheduledAt },
      });
      await this.marketEngine.suspendMatchMarkets(m.id);
      await this.marketEngine.openMatchMarkets(m.id);
    }

    // 2. Stale live: matches started >150 min ago — settle with last known score
    const staleLive = await this.prisma.match.findMany({
      where: { status: 'live', startedAt: { lte: staleCutoff } },
      select: { id: true, homeScore: true, awayScore: true },
    });

    for (const m of staleLive) {
      const homeScore = m.homeScore ?? 0;
      const awayScore = m.awayScore ?? 0;
      const result = homeScore > awayScore ? 'home' : awayScore > homeScore ? 'away' : 'draw';
      this.logger.warn(`Force-finishing stale live match ${m.id} (${homeScore}-${awayScore} → ${result})`);
      await this.sportsService.updateMatchResult(m.id, { homeScore, awayScore, result });
    }

    // 3. Stale upcoming: matches >150 min past kickoff (API never returned them)
    const staleUpcoming = await this.prisma.match.findMany({
      where: { status: 'upcoming', scheduledAt: { lte: staleCutoff } },
      select: { id: true },
    });

    for (const m of staleUpcoming) {
      this.logger.warn(`Force-finishing stale upcoming match ${m.id} (no score data)`);
      await this.prisma.match.update({
        where: { id: m.id },
        data: { status: 'finished', startedAt: staleCutoff, endedAt: now },
      });
      await this.marketEngine.suspendMatchMarkets(m.id);
    }
  }

  // ──────────────────────────────────────────────
  // Per-sport score sync
  // ──────────────────────────────────────────────

  private async syncScoresForSport(sportSlug: string) {
    let scoreEvents;
    try {
      // daysFrom=1 includes games completed in the last 24 h
      scoreEvents = await this.oddsApi.getScores(sportSlug, 1);
    } catch (err) {
      this.logger.warn(`Score fetch failed for ${sportSlug}: ${err}`);
      return;
    }

    for (const scoreEvent of scoreEvents) {
      // Find corresponding match by externalMatchId
      const match = await this.prisma.match.findFirst({
        where: { externalMatchId: scoreEvent.id },
        select: { id: true, status: true, scheduledAt: true, externalMatchId: true },
      });

      if (!match) continue;

      // Skip already-finished matches
      if (['finished', 'cancelled', 'postponed'].includes(match.status)) continue;

      if (scoreEvent.completed && scoreEvent.scores && scoreEvent.scores.length >= 2) {
        // Match is complete — parse scores and settle
        await this.handleMatchCompleted(match.id, scoreEvent.home_team, scoreEvent.away_team, scoreEvent.scores);
      } else if (!scoreEvent.completed) {
        // Match is live — update score + status
        await this.handleMatchLive(match, scoreEvent.home_team, scoreEvent.scores);
      }
    }
  }

  // ──────────────────────────────────────────────
  // Match completed — determine result and settle
  // ──────────────────────────────────────────────

  private async handleMatchCompleted(
    matchId: string,
    homeTeamName: string,
    awayTeamName: string,
    scores: { name: string; score: string }[],
  ) {
    const homeEntry = scores.find((s) => s.name === homeTeamName);
    const awayEntry = scores.find((s) => s.name === awayTeamName);

    if (!homeEntry || !awayEntry) {
      this.logger.warn(`Could not parse scores for match ${matchId}`);
      return;
    }

    const homeScore = parseInt(homeEntry.score, 10);
    const awayScore = parseInt(awayEntry.score, 10);

    let result: 'home' | 'draw' | 'away';
    if (homeScore > awayScore) result = 'home';
    else if (awayScore > homeScore) result = 'away';
    else result = 'draw';

    this.logger.log(
      `Match ${matchId} completed: ${homeScore}-${awayScore} → ${result}`,
    );

    try {
      await this.sportsService.updateMatchResult(matchId, { homeScore, awayScore, result });
      this.sportsGateway.emitMatchStatusChange(matchId, {
        previousStatus: 'live',
        newStatus: 'finished',
        result,
        homeScore,
        awayScore,
      });
    } catch (err) {
      this.logger.error(`Settlement failed for match ${matchId}: ${err}`);
    }
  }

  // ──────────────────────────────────────────────
  // Match live — update scores and set live status
  // ──────────────────────────────────────────────

  private async handleMatchLive(
    match: { id: string; status: string; scheduledAt: Date; externalMatchId: string | null },
    homeTeamName: string,
    scores: { name: string; score: string }[] | null,
  ) {
    const updateData: any = {};

    // Transition upcoming → live only if the match has actually started
    if (match.status === 'upcoming' && match.scheduledAt <= new Date()) {
      updateData.status = 'live';
      updateData.startedAt = new Date();
      // Suspend markets briefly while going live (will reopen after odds refresh)
      await this.marketEngine.suspendMatchMarkets(match.id);
      this.logger.log(`Match ${match.id} is now live`);
    }

    // Update score if available
    if (scores && scores.length >= 2) {
      const homeEntry = scores.find((s) => s.name === homeTeamName);
      if (homeEntry) {
        const homeScore = parseInt(homeEntry.score, 10);
        const awayEntry = scores.find((s) => s.name !== homeTeamName);
        const awayScore = awayEntry ? parseInt(awayEntry.score, 10) : 0;

        updateData.homeScore = homeScore;
        updateData.awayScore = awayScore;
      }
    }

    if (Object.keys(updateData).length) {
      await this.prisma.match.update({
        where: { id: match.id },
        data: updateData,
      });

      if (updateData.status === 'live') {
        await this.marketEngine.openMatchMarkets(match.id);
        await this.marketEngine.clearMatchCache(match.id);
        this.sportsGateway.emitMatchStatusChange(match.id, {
          previousStatus: 'upcoming',
          newStatus: 'live',
        });
      }

      if (updateData.homeScore !== undefined) {
        this.sportsGateway.emitScoreUpdate(match.id, {
          homeScore: updateData.homeScore,
          awayScore: updateData.awayScore ?? 0,
        });
      }
    }
  }

  // ──────────────────────────────────────────────
  // Get sport slugs that have active matches
  // ──────────────────────────────────────────────

  private async getActiveSportSlugs(): Promise<string[]> {
    const results = await this.prisma.match.findMany({
      where: {
        OR: [
          // Already live
          { status: 'live' },
          // Upcoming but starting within the next 2 hours (pre-match transition window)
          {
            status: 'upcoming',
            scheduledAt: { lte: new Date(Date.now() + 2 * 60 * 60 * 1000) },
          },
        ],
      },
      distinct: ['sportId'],
      select: {
        sport: { select: { slug: true } },
      },
    });

    return results.map((r) => r.sport.slug);
  }
}
