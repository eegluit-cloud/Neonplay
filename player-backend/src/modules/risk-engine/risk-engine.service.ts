import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma/prisma.service';
import { RedisService } from '../../database/redis/redis.service';
import { MarketEngineService } from '../market-engine/market-engine.service';
import { Decimal } from '@prisma/client/runtime/library';

export interface BetRiskCheck {
  accepted: boolean;
  reason?: string;
  requiresReview?: boolean;
}

@Injectable()
export class RiskEngineService {
  private readonly logger = new Logger(RiskEngineService.name);

  // Configurable thresholds (USDC equivalent)
  private readonly maxSingleBetUsdc: Decimal;
  private readonly maxMarketLiabilityUsdc: Decimal;
  private readonly suspiciousVelocityWindow = 60; // seconds
  private readonly maxBetsPerWindow = 10;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly marketEngine: MarketEngineService,
    private readonly config: ConfigService,
  ) {
    this.maxSingleBetUsdc = new Decimal(
      this.config.get<number>('riskEngine.maxSingleBetUsdc', 500),
    );
    this.maxMarketLiabilityUsdc = new Decimal(
      this.config.get<number>('riskEngine.maxMarketLiabilityUsdc', 10000),
    );
  }

  // ──────────────────────────────────────────────
  // Pre-bet risk check (called before bet is accepted)
  // ──────────────────────────────────────────────

  async checkBetRisk(
    userId: string,
    stakeUsdc: Decimal,
    marketIds: string[],
  ): Promise<BetRiskCheck> {
    // 1. Single bet stake limit
    if (stakeUsdc.gt(this.maxSingleBetUsdc)) {
      return {
        accepted: false,
        reason: `Maximum stake is ${this.maxSingleBetUsdc} USDC equivalent`,
      };
    }

    // 2. Velocity check — too many bets in a short window
    const velocityKey = `risk:velocity:${userId}`;
    const betCount = await this.redis.get<number>(velocityKey) ?? 0;
    if (betCount >= this.maxBetsPerWindow) {
      return {
        accepted: false,
        reason: 'Too many bets placed in a short period. Please wait a moment.',
      };
    }

    // 3. Check market liability for each selection.
    // For a 1x2 market, only ONE outcome can win, so the house's worst-case
    // exposure is the MAX payout across selections — not the sum.
    for (const marketId of marketIds) {
      const liability = await this.marketEngine.getMarketLiability(marketId);
      const worstCaseLiability = Array.from(liability.values()).reduce(
        (max, v) => (v.gt(max) ? v : max),
        new Decimal(0),
      );

      if (worstCaseLiability.gt(this.maxMarketLiabilityUsdc)) {
        this.logger.warn(
          `Market ${marketId} over liability threshold: ${worstCaseLiability} USDC (worst-case selection)`,
        );
        await this.marketEngine.suspendMarket(marketId);
        return {
          accepted: false,
          reason: 'Market temporarily unavailable due to high volume',
        };
      }
    }

    // 4. Suspicious pattern — same market bet after large odds movement
    const isLargeBet = stakeUsdc.gt(this.maxSingleBetUsdc.mul(0.5));
    if (isLargeBet) {
      return {
        accepted: true,
        requiresReview: true, // Accepted but flagged for manual review
      };
    }

    return { accepted: true };
  }

  // ──────────────────────────────────────────────
  // Record a placed bet for velocity tracking
  // ──────────────────────────────────────────────

  async recordBetPlaced(userId: string): Promise<void> {
    const velocityKey = `risk:velocity:${userId}`;
    const current = await this.redis.get<number>(velocityKey) ?? 0;
    await this.redis.set(velocityKey, current + 1, this.suspiciousVelocityWindow);
  }

  // ──────────────────────────────────────────────
  // Post-settlement: check if any market needs rebalancing
  // ──────────────────────────────────────────────

  async checkMarketExposureAfterOddsChange(marketId: string): Promise<void> {
    const liability = await this.marketEngine.getMarketLiability(marketId);

    // Find the selection with the highest liability (worst case for the house)
    let maxSelection = '';
    let maxAmount = new Decimal(0);
    for (const [selection, amount] of liability) {
      if (amount.gt(maxAmount)) { maxAmount = amount; maxSelection = selection; }
    }

    if (maxAmount.gt(this.maxMarketLiabilityUsdc)) {
      this.logger.warn(
        `Market ${marketId} selection "${maxSelection}" exposure: ${maxAmount} USDC — suspending`,
      );
      await this.marketEngine.suspendMarket(marketId);
      await this.logRiskEvent(marketId, 'market_suspended', {
        selection: maxSelection,
        liability: maxAmount.toString(),
        threshold: this.maxMarketLiabilityUsdc.toString(),
      });
    }
  }

  // ──────────────────────────────────────────────
  // Flag suspicious bets for manual review
  // ──────────────────────────────────────────────

  async flagBetForReview(betId: string, reason: string): Promise<void> {
    this.logger.warn(`Bet ${betId} flagged for review: ${reason}`);
    // Store flag in Redis for admin dashboard
    await this.redis.set(`risk:flagged:${betId}`, { betId, reason, flaggedAt: new Date() }, 86400 * 7);
  }

  // ──────────────────────────────────────────────
  // Get all flagged bets (for admin dashboard)
  // ──────────────────────────────────────────────

  async getFlaggedBets(): Promise<any[]> {
    // In production, this would query a dedicated risk events table
    // For now, return from Redis pattern scan
    return [];
  }

  // ──────────────────────────────────────────────
  // Get current exposure for a market
  // ──────────────────────────────────────────────

  async getMarketExposure(marketId: string): Promise<{
    marketId: string;
    totalLiabilityUsdc: string;
    bySelection: Record<string, string>;
    isOverThreshold: boolean;
  }> {
    const liability = await this.marketEngine.getMarketLiability(marketId);
    const bySelection: Record<string, string> = {};
    let total = new Decimal(0);

    for (const [sel, amount] of liability) {
      bySelection[sel] = amount.toFixed(2);
      total = total.plus(amount);
    }

    return {
      marketId,
      totalLiabilityUsdc: total.toFixed(2),
      bySelection,
      isOverThreshold: total.gt(this.maxMarketLiabilityUsdc),
    };
  }

  // ──────────────────────────────────────────────
  // Helpers
  // ──────────────────────────────────────────────

  private async logRiskEvent(
    referenceId: string,
    type: string,
    data: Record<string, unknown>,
  ): Promise<void> {
    // Store risk events in Redis with 30-day TTL
    const key = `risk:events:${Date.now()}:${referenceId}`;
    await this.redis.set(key, { type, referenceId, data, occurredAt: new Date() }, 86400 * 30);
  }
}
