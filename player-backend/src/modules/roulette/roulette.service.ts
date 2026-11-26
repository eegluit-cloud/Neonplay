import { Injectable, BadRequestException } from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../../database/prisma/prisma.service';
import { enforceOriginalsGameLimits } from '../../common/utils/originals-game-limits.util';
import { RedisService } from '../../database/redis/redis.service';
import { WalletService } from '../wallet/wallet.service';
import { Decimal } from '@prisma/client/runtime/library';
import { Currency } from '../../shared/types';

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

export const RED_NUMBERS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

export type RouletteBetType =
  | 'straight' | 'split' | 'street' | 'corner' | 'six_line'
  | 'column' | 'dozen'
  | 'red' | 'black' | 'odd' | 'even' | 'low' | 'high';

// Total return factor on a win (principal + profit) — e.g. "pays 35:1" = 36x total return
const PAYOUT_MULTIPLIER: Record<RouletteBetType, number> = {
  straight: 36,
  split: 18,
  street: 12,
  corner: 9,
  six_line: 6,
  column: 3,
  dozen: 3,
  red: 2,
  black: 2,
  odd: 2,
  even: 2,
  low: 2,
  high: 2,
};

const NUMBERS_REQUIRED: Partial<Record<RouletteBetType, number>> = {
  straight: 1, split: 2, street: 3, corner: 4, six_line: 6,
};

export interface RouletteBetInput {
  type: RouletteBetType;
  numbers?: number[];
  index?: number; // 1-3, for column/dozen
  amount: number;
}

export interface RouletteBetResult extends RouletteBetInput {
  won: boolean;
  payout: number;
}

export interface RouletteSpinResult {
  id: string;
  result: number;
  color: 'red' | 'black' | 'green';
  bets: RouletteBetResult[];
  totalStake: number;
  totalPayout: number;
  nonce: number;
  serverSeedHash: string;
  clientSeed: string;
}

export interface RouletteSeedPublic {
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
}

function colorOf(n: number): 'red' | 'black' | 'green' {
  if (n === 0) return 'green';
  return RED_NUMBERS.has(n) ? 'red' : 'black';
}

function dozenNumbers(index: number): number[] {
  const start = (index - 1) * 12 + 1;
  return Array.from({ length: 12 }, (_, i) => start + i);
}

function columnNumbers(index: number): number[] {
  return Array.from({ length: 12 }, (_, i) => index + i * 3);
}

function resolveBet(bet: RouletteBetInput, result: number): boolean {
  switch (bet.type) {
    case 'straight':
    case 'split':
    case 'street':
    case 'corner':
    case 'six_line':
      return (bet.numbers ?? []).includes(result);
    case 'column':
      return columnNumbers(bet.index!).includes(result);
    case 'dozen':
      return dozenNumbers(bet.index!).includes(result);
    case 'red':
      return result !== 0 && RED_NUMBERS.has(result);
    case 'black':
      return result !== 0 && !RED_NUMBERS.has(result);
    case 'odd':
      return result !== 0 && result % 2 === 1;
    case 'even':
      return result !== 0 && result % 2 === 0;
    case 'low':
      return result >= 1 && result <= 18;
    case 'high':
      return result >= 19 && result <= 36;
    default:
      return false;
  }
}

function validateBet(bet: RouletteBetInput) {
  if (!bet.amount || bet.amount <= 0) {
    throw new BadRequestException('Each bet amount must be greater than 0');
  }
  if (!(bet.type in PAYOUT_MULTIPLIER)) {
    throw new BadRequestException(`Unknown bet type: ${bet.type}`);
  }

  const requiredCount = NUMBERS_REQUIRED[bet.type];
  if (requiredCount !== undefined) {
    if (!Array.isArray(bet.numbers) || bet.numbers.length !== requiredCount) {
      throw new BadRequestException(`"${bet.type}" bet requires exactly ${requiredCount} number(s)`);
    }
    for (const n of bet.numbers) {
      if (!Number.isInteger(n) || n < 0 || n > 36) {
        throw new BadRequestException('Bet numbers must be integers between 0 and 36');
      }
    }
  } else if (bet.type === 'column' || bet.type === 'dozen') {
    if (![1, 2, 3].includes(bet.index as number)) {
      throw new BadRequestException(`"${bet.type}" bet requires index 1, 2, or 3`);
    }
  }
}

@Injectable()
export class RouletteService {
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

  private spinWheel(serverSeed: string, clientSeed: string, nonce: number): number {
    const hmac = crypto.createHmac('sha256', serverSeed);
    hmac.update(`${clientSeed}:${nonce}`);
    const hash = hmac.digest('hex');
    return parseInt(hash.slice(0, 8), 16) % 37;
  }

  private async getOrCreateActiveSeed(userId: string) {
    let seed = await this.prisma.rouletteSeed.findFirst({
      where: { userId, active: true },
      orderBy: { createdAt: 'desc' },
    });

    if (!seed) {
      const serverSeed = this.generateServerSeed();
      seed = await this.prisma.rouletteSeed.create({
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

  async getSeed(userId: string): Promise<RouletteSeedPublic> {
    const seed = await this.getOrCreateActiveSeed(userId);
    return {
      serverSeedHash: seed.serverSeedHash,
      clientSeed: seed.clientSeed,
      nonce: seed.nonce,
    };
  }

  async rotateSeed(userId: string, newClientSeed?: string) {
    const current = await this.getOrCreateActiveSeed(userId);

    await this.prisma.rouletteSeed.update({
      where: { id: current.id },
      data: { active: false, rotatedAt: new Date() },
    });

    const serverSeed = this.generateServerSeed();
    const next = await this.prisma.rouletteSeed.create({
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

  async spin(userId: string, currency: Currency, bets: RouletteBetInput[]): Promise<RouletteSpinResult> {
    if (!Array.isArray(bets) || bets.length === 0) {
      throw new BadRequestException('At least one bet is required');
    }
    if (bets.length > 40) {
      throw new BadRequestException('Too many bets in one spin');
    }
    bets.forEach(validateBet);

    const totalStake = parseFloat(bets.reduce((sum, b) => sum + b.amount, 0).toFixed(8));
    await enforceOriginalsGameLimits(this.prisma, 'roulette', totalStake);

    const seed = await this.getOrCreateActiveSeed(userId);
    const nonce = seed.nonce;
    const result = this.spinWheel(seed.serverSeed, seed.clientSeed, nonce);

    const resolvedBets: RouletteBetResult[] = bets.map(bet => {
      const won = resolveBet(bet, result);
      const payout = won ? parseFloat((bet.amount * PAYOUT_MULTIPLIER[bet.type]).toFixed(8)) : 0;
      return { ...bet, won, payout };
    });
    const totalPayout = parseFloat(resolvedBets.reduce((sum, b) => sum + b.payout, 0).toFixed(8));

    const walletAfterStake = await this.wallet.processGameTransaction(
      userId,
      currency,
      new Decimal(totalStake),
      'stake',
      seed.id,
      { game: 'roulette', nonce, betCount: bets.length },
    );

    let latestBalance = (walletAfterStake as any)[CURRENCY_BALANCE_FIELDS[currency]];

    if (totalPayout > 0) {
      const walletAfterWin = await this.wallet.processGameTransaction(
        userId,
        currency,
        new Decimal(totalPayout),
        'game_win',
        seed.id,
        { game: 'roulette', nonce, result },
      );
      latestBalance = (walletAfterWin as any)[CURRENCY_BALANCE_FIELDS[currency]];
    }

    const [spin] = await this.prisma.$transaction([
      this.prisma.rouletteSpin.create({
        data: {
          seedId: seed.id,
          userId,
          nonce,
          currency,
          result,
          totalStake,
          totalPayout,
          bets: resolvedBets as any,
        },
      }),
      this.prisma.rouletteSeed.update({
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
      id: spin.id,
      result,
      color: colorOf(result),
      bets: resolvedBets,
      totalStake,
      totalPayout,
      nonce,
      serverSeedHash: seed.serverSeedHash,
      clientSeed: seed.clientSeed,
    };
  }

  async getHistory(userId: string, limit = 30) {
    return this.prisma.rouletteSpin.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }
}
