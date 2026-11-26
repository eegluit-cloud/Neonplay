import { Injectable, BadRequestException } from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../../database/prisma/prisma.service';
import { enforceOriginalsGameLimits } from '../../common/utils/originals-game-limits.util';
import { RedisService } from '../../database/redis/redis.service';
import { WalletService } from '../wallet/wallet.service';
import { Decimal } from '@prisma/client/runtime/library';
import { Currency } from '../../shared/types';

const CURRENCY_BALANCE_FIELDS: Record<string, string> = {
  USD: 'usdBalance', EUR: 'eurBalance', GBP: 'gbpBalance', CAD: 'cadBalance', AUD: 'audBalance',
  PHP: 'phpBalance', INR: 'inrBalance', THB: 'thbBalance', CNY: 'cnyBalance', JPY: 'jpyBalance', MAD: 'madBalance',
  USDC: 'usdcBalance', USDT: 'usdtBalance', BTC: 'btcBalance', ETH: 'ethBalance', SOL: 'solBalance', DOGE: 'dogeBalance',
};

// ── Hold-and-Win engine — 5x3 grid (15 cells), each cell drawn independently ─
// (not reel-strip based). Coin symbols carry a random value. Land 6+ coins on a
// base spin and they lock in place, entering a 3-respin bonus: any respin that
// lands a NEW coin resets the counter to 3; the bonus ends when respins run out
// or the whole grid fills with coins (Grand Jackpot). Payout = sum of all locked
// coin values (+ jackpot bonus if the grid fills).

export type IceSymbol = 'flame' | 'snowflake' | 'droplet' | 'bolt' | 'coin';

const CELL_SYMBOL_WEIGHTS: Record<IceSymbol, number> = { flame: 8, snowflake: 8, droplet: 7, bolt: 7, coin: 4 };
const REGULAR_PAYOUT: Record<Exclude<IceSymbol, 'coin'>, number> = { flame: 0.5, snowflake: 0.5, droplet: 0.8, bolt: 1 };
const REGULAR_THRESHOLD = 8; // 8+ of the same non-coin symbol anywhere on the grid

const REELS = 5;
const ROWS = 3;
const TRIGGER_COIN_COUNT = 6;
const RESPIN_COIN_CHANCE_PCT = 12; // per empty cell, per respin
const GRAND_JACKPOT_MULTIPLIER = 500;
const MAX_WIN_MULTIPLIER = 5000;
const MAX_BONUS_STEPS = 200;

const COIN_VALUES = [1, 2, 3, 5, 10, 15, 25, 50];
const COIN_VALUE_WEIGHTS = [30, 25, 20, 12, 7, 3, 2, 1];

export interface CoinLock { reel: number; row: number; value: number; }
export interface BonusStep { newCoins: CoinLock[]; respinsLeft: number; }

export interface BurningIceSpinResult {
  grid: IceSymbol[][];
  initialCoins: CoinLock[];
  regularPayout: number;
  bonusTriggered: boolean;
  bonusSteps: BonusStep[];
  grandJackpot: boolean;
  finalCoins: CoinLock[];
  totalPayout: number;
}

export interface BurningIceSeedPublic {
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
}

function weightedPick<T extends string>(weights: Record<T, number>, rand: (max: number) => number): T {
  const entries = Object.entries(weights) as [T, number][];
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let r = rand(total);
  for (const [key, w] of entries) {
    if (r < w) return key;
    r -= w;
  }
  return entries[0][0];
}

function pickCoinValue(rand: (max: number) => number): number {
  const total = COIN_VALUE_WEIGHTS.reduce((a, b) => a + b, 0);
  let r = rand(total);
  for (let i = 0; i < COIN_VALUES.length; i++) {
    if (r < COIN_VALUE_WEIGHTS[i]) return COIN_VALUES[i];
    r -= COIN_VALUE_WEIGHTS[i];
  }
  return COIN_VALUES[0];
}

@Injectable()
export class BurningIceService {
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

  private makeRandomStream(serverSeed: string, clientSeed: string, nonce: number) {
    let counter = 0;
    return (maxExclusive: number): number => {
      const limit = Math.floor(0xffffffff / maxExclusive) * maxExclusive;
      for (;;) {
        const hash = crypto.createHmac('sha256', serverSeed).update(`${clientSeed}:${nonce}:${counter}`).digest();
        counter++;
        const n = hash.readUInt32BE(0);
        if (n < limit) return n % maxExclusive;
      }
    };
  }

  private resolveSpin(rand: (max: number) => number, betAmount: number): BurningIceSpinResult {
    const grid: IceSymbol[][] = [];
    const initialCoins: CoinLock[] = [];
    for (let reel = 0; reel < REELS; reel++) {
      const col: IceSymbol[] = [];
      for (let row = 0; row < ROWS; row++) {
        const sym = weightedPick(CELL_SYMBOL_WEIGHTS, rand);
        col.push(sym);
        if (sym === 'coin') initialCoins.push({ reel, row, value: pickCoinValue(rand) });
      }
      grid.push(col);
    }

    const counts: Partial<Record<IceSymbol, number>> = {};
    for (const col of grid) for (const s of col) if (s !== 'coin') counts[s] = (counts[s] ?? 0) + 1;
    let regularPayout = 0;
    for (const [sym, count] of Object.entries(counts) as [Exclude<IceSymbol, 'coin'>, number][]) {
      if (count >= REGULAR_THRESHOLD) regularPayout += betAmount * REGULAR_PAYOUT[sym];
    }
    regularPayout = parseFloat(regularPayout.toFixed(8));

    const bonusTriggered = initialCoins.length >= TRIGGER_COIN_COUNT;
    let bonusSteps: BonusStep[] = [];
    let grandJackpot = false;
    let finalCoins = [...initialCoins];
    let coinPayout = 0;

    if (bonusTriggered) {
      const locked = new Map<string, CoinLock>();
      for (const c of initialCoins) locked.set(`${c.reel},${c.row}`, c);

      let respinsLeft = 3;
      while (respinsLeft > 0 && locked.size < REELS * ROWS && bonusSteps.length < MAX_BONUS_STEPS) {
        const newCoins: CoinLock[] = [];
        for (let reel = 0; reel < REELS; reel++) {
          for (let row = 0; row < ROWS; row++) {
            const key = `${reel},${row}`;
            if (locked.has(key)) continue;
            if (rand(100) < RESPIN_COIN_CHANCE_PCT) {
              const coin: CoinLock = { reel, row, value: pickCoinValue(rand) };
              locked.set(key, coin);
              newCoins.push(coin);
            }
          }
        }
        respinsLeft = newCoins.length > 0 ? 3 : respinsLeft - 1;
        bonusSteps.push({ newCoins, respinsLeft });
      }

      finalCoins = Array.from(locked.values());
      grandJackpot = finalCoins.length >= REELS * ROWS;
      coinPayout = finalCoins.reduce((s, c) => s + c.value, 0) * betAmount;
      if (grandJackpot) coinPayout += betAmount * GRAND_JACKPOT_MULTIPLIER;
    }

    let totalPayout = regularPayout + coinPayout;
    totalPayout = Math.min(totalPayout, betAmount * MAX_WIN_MULTIPLIER);
    totalPayout = parseFloat(totalPayout.toFixed(8));

    return { grid, initialCoins, regularPayout, bonusTriggered, bonusSteps, grandJackpot, finalCoins, totalPayout };
  }

  private async getOrCreateActiveSeed(userId: string) {
    let seed = await this.prisma.burningIceSeed.findFirst({ where: { userId, active: true }, orderBy: { createdAt: 'desc' } });
    if (!seed) {
      const serverSeed = this.generateServerSeed();
      seed = await this.prisma.burningIceSeed.create({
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

  async getSeed(userId: string): Promise<BurningIceSeedPublic> {
    const seed = await this.getOrCreateActiveSeed(userId);
    return { serverSeedHash: seed.serverSeedHash, clientSeed: seed.clientSeed, nonce: seed.nonce };
  }

  async rotateSeed(userId: string, newClientSeed?: string) {
    const current = await this.getOrCreateActiveSeed(userId);
    await this.prisma.burningIceSeed.update({ where: { id: current.id }, data: { active: false, rotatedAt: new Date() } });

    const serverSeed = this.generateServerSeed();
    const next = await this.prisma.burningIceSeed.create({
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

  async spin(userId: string, currency: Currency, betAmount: number) {
    if (betAmount <= 0) throw new BadRequestException('Bet amount must be greater than 0');
    await enforceOriginalsGameLimits(this.prisma, 'burning-ice', betAmount);

    const seed = await this.getOrCreateActiveSeed(userId);
    const nonce = seed.nonce;

    const walletAfterStake = await this.wallet.processGameTransaction(
      userId, currency, new Decimal(betAmount), 'stake', seed.id, { game: 'burning-ice', nonce },
    );
    let latestBalance = (walletAfterStake as any)[CURRENCY_BALANCE_FIELDS[currency]];

    const rand = this.makeRandomStream(seed.serverSeed, seed.clientSeed, nonce);
    const result = this.resolveSpin(rand, betAmount);

    if (result.totalPayout > 0) {
      const walletAfterWin = await this.wallet.processGameTransaction(
        userId, currency, new Decimal(result.totalPayout), 'game_win', seed.id, { game: 'burning-ice', nonce },
      );
      latestBalance = (walletAfterWin as any)[CURRENCY_BALANCE_FIELDS[currency]];
    }

    const [spinRow] = await this.prisma.$transaction([
      this.prisma.burningIceSpin.create({
        data: {
          seedId: seed.id,
          userId,
          nonce,
          currency,
          betAmount,
          totalPayout: result.totalPayout,
          bonusTriggered: result.bonusTriggered,
          grid: result.grid as any,
          bonusSteps: result.bonusSteps as any,
        },
      }),
      this.prisma.burningIceSeed.update({ where: { id: seed.id }, data: { nonce: { increment: 1 } } }),
    ]);

    await this.redis.publish('wallet:balance_updated', {
      userId,
      currency,
      balance: latestBalance.toFixed(4),
      transactionType: 'game_round',
    });

    return {
      id: spinRow.id,
      ...result,
      betAmount,
      nonce,
      serverSeedHash: seed.serverSeedHash,
      clientSeed: seed.clientSeed,
    };
  }

  async getHistory(userId: string, limit = 20) {
    return this.prisma.burningIceSpin.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: limit });
  }
}
