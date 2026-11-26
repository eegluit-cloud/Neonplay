import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma/prisma.service';
import { RedisService } from '../../database/redis/redis.service';
import { Decimal } from '@prisma/client/runtime/library';

// Market type mapping: Odds API key → internal type
export const MARKET_TYPE_MAP: Record<string, string> = {
  h2h:              '1x2',
  h2h_q1:           '1x2_h1',
  h2h_q2:           '1x2_h2',
  totals:           'over_under',
  totals_q1:        'over_under_h1',
  totals_q2:        'over_under_h2',
  spreads:          'handicap',
  spreads_q1:       'handicap_h1',
  btts:             'btts',
  draw_no_bet:      'draw_no_bet',
  // alternate_totals, team_totals, alternate_spreads are multi-line and handled separately
};

// Which normaliser to use per API market key
export function normaliseSelection(
  marketKey: string,
  outcomeName: string,
  homeTeam: string,
  awayTeam: string,
  point?: number,
): string {
  if (marketKey === 'h2h' || marketKey === 'h2h_q1' || marketKey === 'h2h_q2') {
    return normaliseH2hSelection(outcomeName, homeTeam, awayTeam);
  }
  if (marketKey === 'totals' || marketKey === 'totals_q1' || marketKey === 'totals_q2') {
    return normaliseTotalsSelection(outcomeName);
  }
  if (marketKey === 'btts') {
    return outcomeName.toLowerCase(); // 'yes' | 'no'
  }
  // spreads / spreads_q1
  return normaliseSpreadsSelection(outcomeName, homeTeam);
}

// Selection name normalisation for h2h markets
export function normaliseH2hSelection(name: string, homeTeam: string, awayTeam: string): string {
  if (name === 'Draw') return 'draw';
  if (name === homeTeam) return 'home';
  if (name === awayTeam) return 'away';
  return name.toLowerCase().replace(/\s+/g, '_');
}

// Selection name normalisation for totals markets
export function normaliseTotalsSelection(name: string): string {
  return name.toLowerCase(); // 'over' | 'under'
}

// Selection name normalisation for spreads markets
export function normaliseSpreadsSelection(name: string, homeTeam: string): string {
  return name === homeTeam ? 'home' : 'away';
}

// Slugify a string
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

@Injectable()
export class MarketEngineService {
  private readonly logger = new Logger(MarketEngineService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  // ──────────────────────────────────────────────
  // Market / Odds state management
  // ──────────────────────────────────────────────

  async suspendMarket(marketId: string): Promise<void> {
    await this.prisma.market.update({
      where: { id: marketId },
      data: { isSuspended: true },
    });
    this.logger.warn(`Market ${marketId} suspended`);
  }

  async openMarket(marketId: string): Promise<void> {
    await this.prisma.market.update({
      where: { id: marketId },
      data: { isSuspended: false },
    });
    this.logger.log(`Market ${marketId} opened`);
  }

  async suspendMatchMarkets(matchId: string): Promise<void> {
    await this.prisma.market.updateMany({
      where: { matchId },
      data: { isSuspended: true },
    });
    await this.clearMatchCache(matchId);
    this.logger.warn(`All markets for match ${matchId} suspended`);
  }

  async openMatchMarkets(matchId: string): Promise<void> {
    await this.prisma.market.updateMany({
      where: { matchId, isActive: true },
      data: { isSuspended: false },
    });
    await this.clearMatchCache(matchId);
  }

  async updateOdd(oddId: string, newValue: Decimal): Promise<void> {
    await this.prisma.odd.update({
      where: { id: oddId },
      data: { value: newValue },
    });
  }

  // ──────────────────────────────────────────────
  // Exposure / liability
  // ──────────────────────────────────────────────

  /**
   * Returns total potential payout per selection for a market.
   * Used by the Risk Engine to detect over-exposure.
   */
  async getMarketLiability(marketId: string): Promise<Map<string, Decimal>> {
    const selections = await this.prisma.betSelection.groupBy({
      by: ['selection'],
      where: {
        marketId,
        status: 'pending',
        bet: { status: 'pending' },
      },
      _sum: { oddsAtPlacement: true },
    });

    // Also need the stakes to calculate liability properly
    const pending = await this.prisma.betSelection.findMany({
      where: { marketId, status: 'pending' },
      include: { bet: { select: { stake: true } } },
    });

    const liabilityMap = new Map<string, Decimal>();

    for (const sel of pending) {
      const current = liabilityMap.get(sel.selection) ?? new Decimal(0);
      const potentialPayout = new Decimal(sel.bet.stake).mul(sel.oddsAtPlacement);
      liabilityMap.set(sel.selection, current.plus(potentialPayout));
    }

    return liabilityMap;
  }

  // ──────────────────────────────────────────────
  // Cache helpers
  // ──────────────────────────────────────────────

  async clearMatchCache(matchId: string): Promise<void> {
    await Promise.all([
      this.redis.del(`sports:match:${matchId}`),
      this.redis.del('sports:live-matches'),
      this.redis.del('sports:featured-matches'),
      this.redis.del('sports:all'),
    ]);
  }
}
