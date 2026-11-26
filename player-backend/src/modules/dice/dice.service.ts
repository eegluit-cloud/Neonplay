import { Injectable, BadRequestException } from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../../database/prisma/prisma.service';
import { enforceOriginalsGameLimits } from '../../common/utils/originals-game-limits.util';
import { RedisService } from '../../database/redis/redis.service';
import { WalletService } from '../wallet/wallet.service';
import { Decimal } from '@prisma/client/runtime/library';
import { Currency } from '../../shared/types';

const HOUSE_EDGE_PERCENT = 1;
const MIN_TARGET = 1;
const MAX_TARGET = 11; // 12 is never playable — max sum of two d6 is 12, so "over 12" can never win

// Number of ways to roll each sum with two d6 (out of 36)
const SUM_WAYS: Record<number, number> = {
  2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1,
};

const CURRENCY_BALANCE_FIELDS: Record<string, string> = {
  USD: 'usdBalance',
  EUR: 'eurBalance',
  GBP: 'gbpBalance',
  CAD: 'cadBalance',
  AUD: 'audBalance',
  PHP: 'phpBalance',
  INR: 'inrBalance',
  THB: 'thbBalance',
  CNY: 'cnyBalance',
  JPY: 'jpyBalance',
  MAD: 'madBalance',
  USDC: 'usdcBalance',
  USDT: 'usdtBalance',
  BTC: 'btcBalance',
  ETH: 'ethBalance',
  SOL: 'solBalance',
  DOGE: 'dogeBalance',
};

export interface DiceBetResult {
  id: string;
  die1: number;
  die2: number;
  sum: number;
  won: boolean;
  amount: number;
  payout: number;
  multiplier: number;
  target: number;
  nonce: number;
  serverSeedHash: string;
  clientSeed: string;
}

export interface DiceSeedPublic {
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
}

@Injectable()
export class DiceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly wallet: WalletService,
  ) {}

  private generateServerSeed(): string {
    return crypto.randomBytes(32).toString('hex');
  }

  private hashServerSeed(serverSeed: string): string {
    return crypto.createHash('sha256').update(serverSeed).digest('hex');
  }

  private generateClientSeed(): string {
    return crypto.randomBytes(8).toString('hex');
  }

  private rollDice(serverSeed: string, clientSeed: string, nonce: number): { die1: number; die2: number; sum: number } {
    const hmac = crypto.createHmac('sha256', serverSeed);
    hmac.update(`${clientSeed}:${nonce}`);
    const hash = hmac.digest('hex');
    const die1 = (parseInt(hash.slice(0, 8), 16) % 6) + 1;
    const die2 = (parseInt(hash.slice(8, 16), 16) % 6) + 1;
    return { die1, die2, sum: die1 + die2 };
  }

  private computeWinChance(target: number): number {
    let favorable = 0;
    for (let sum = target + 1; sum <= 12; sum++) {
      favorable += SUM_WAYS[sum] ?? 0;
    }
    return (favorable / 36) * 100;
  }

  private computeMultiplier(winChancePercent: number): number {
    return parseFloat(((100 - HOUSE_EDGE_PERCENT) / winChancePercent).toFixed(4));
  }

  private async getOrCreateActiveSeed(userId: string) {
    let seed = await this.prisma.diceSeed.findFirst({
      where: { userId, active: true },
      orderBy: { createdAt: 'desc' },
    });

    if (!seed) {
      const serverSeed = this.generateServerSeed();
      seed = await this.prisma.diceSeed.create({
        data: {
          userId,
          serverSeed,
          serverSeedHash: this.hashServerSeed(serverSeed),
          clientSeed: this.generateClientSeed(),
          nonce: 0,
          active: true,
        },
      });
    }

    return seed;
  }

  async getSeed(userId: string): Promise<DiceSeedPublic> {
    const seed = await this.getOrCreateActiveSeed(userId);
    return {
      serverSeedHash: seed.serverSeedHash,
      clientSeed: seed.clientSeed,
      nonce: seed.nonce,
    };
  }

  async rotateSeed(userId: string, newClientSeed?: string) {
    const current = await this.getOrCreateActiveSeed(userId);

    await this.prisma.diceSeed.update({
      where: { id: current.id },
      data: { active: false, rotatedAt: new Date() },
    });

    const serverSeed = this.generateServerSeed();
    const next = await this.prisma.diceSeed.create({
      data: {
        userId,
        serverSeed,
        serverSeedHash: this.hashServerSeed(serverSeed),
        clientSeed: newClientSeed?.trim() || this.generateClientSeed(),
        nonce: 0,
        active: true,
      },
    });

    return {
      revealedServerSeed: current.serverSeed,
      revealedServerSeedHash: current.serverSeedHash,
      nextServerSeedHash: next.serverSeedHash,
      nextClientSeed: next.clientSeed,
    };
  }

  async placeBet(
    userId: string,
    amount: number,
    currency: Currency,
    target: number,
  ): Promise<DiceBetResult> {
    if (amount <= 0) throw new BadRequestException('Amount must be greater than 0');
    if (!Number.isInteger(target) || target < MIN_TARGET || target > MAX_TARGET) {
      throw new BadRequestException(`Target must be a whole number between ${MIN_TARGET} and ${MAX_TARGET}`);
    }
    await enforceOriginalsGameLimits(this.prisma, 'dice', amount);

    const seed = await this.getOrCreateActiveSeed(userId);
    const nonce = seed.nonce;

    const { die1, die2, sum } = this.rollDice(seed.serverSeed, seed.clientSeed, nonce);
    const winChance = this.computeWinChance(target);
    const multiplier = this.computeMultiplier(winChance);
    const won = sum > target;
    const payout = won ? parseFloat((amount * multiplier).toFixed(8)) : 0;

    // Deduct stake
    const walletAfterStake = await this.wallet.processGameTransaction(
      userId,
      currency,
      new Decimal(amount),
      'stake',
      seed.id,
      { game: 'dice', target, nonce },
    );

    let latestBalance = (walletAfterStake as any)[CURRENCY_BALANCE_FIELDS[currency]];

    if (won) {
      const walletAfterWin = await this.wallet.processGameTransaction(
        userId,
        currency,
        new Decimal(payout),
        'game_win',
        seed.id,
        { game: 'dice', target, nonce, die1, die2, sum },
      );
      latestBalance = (walletAfterWin as any)[CURRENCY_BALANCE_FIELDS[currency]];
    }

    const [bet] = await this.prisma.$transaction([
      this.prisma.diceBet.create({
        data: {
          seedId: seed.id,
          userId,
          nonce,
          currency,
          amount,
          target,
          die1,
          die2,
          sum,
          multiplier,
          payout,
          won,
        },
      }),
      this.prisma.diceSeed.update({
        where: { id: seed.id },
        data: { nonce: { increment: 1 } },
      }),
    ]);

    await this.redis.publish('wallet:balance_updated', {
      userId,
      currency,
      balance: latestBalance.toFixed(4),
      transactionType: 'game_round',
    });

    return {
      id: bet.id,
      die1,
      die2,
      sum,
      won,
      amount,
      payout,
      multiplier,
      target,
      nonce,
      serverSeedHash: seed.serverSeedHash,
      clientSeed: seed.clientSeed,
    };
  }

  async getHistory(userId: string, limit = 30) {
    return this.prisma.diceBet.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }
}
