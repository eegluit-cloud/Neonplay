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

// ── "Ways to win" engine — 6 reels, each with a RANDOM height (2-6 symbols) per
// spin. A win is any symbol (or wild) appearing on 3+ consecutive reels starting
// from reel 1, ANYWHERE in that reel's column — no fixed paylines. Payout scales
// with "ways" = product of per-reel match counts, which is why per-way multipliers
// are small fractions (a 6-reel full-house can be tens of thousands of ways).

export type AnubisSymbol = 'scarab' | 'camel' | 'vase' | 'snake' | 'scorpion' | 'crown' | 'wild' | 'scatter';

const SYMBOL_WEIGHTS: Record<AnubisSymbol, number> = {
  scarab: 7, camel: 6, vase: 5, snake: 4, scorpion: 3, crown: 2, wild: 2, scatter: 2,
};

function buildReelStrip(): AnubisSymbol[] {
  const strip: AnubisSymbol[] = [];
  for (const [sym, weight] of Object.entries(SYMBOL_WEIGHTS) as [AnubisSymbol, number][]) {
    for (let i = 0; i < weight; i++) strip.push(sym);
  }
  let seed = 1337;
  const rand = () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = strip.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [strip[i], strip[j]] = [strip[j], strip[i]];
  }
  return strip;
}

const REEL_STRIP = buildReelStrip();
const REEL_COUNT = 6;
const MIN_HEIGHT = 2;
const MAX_HEIGHT = 6;

const PAYTABLE: Record<Exclude<AnubisSymbol, 'scatter'>, Record<3 | 4 | 5 | 6, number>> = {
  scarab: { 3: 0.002, 4: 0.004, 5: 0.008, 6: 0.02 },
  camel: { 3: 0.002, 4: 0.004, 5: 0.008, 6: 0.02 },
  vase: { 3: 0.003, 4: 0.006, 5: 0.012, 6: 0.03 },
  snake: { 3: 0.004, 4: 0.008, 5: 0.02, 6: 0.06 },
  scorpion: { 3: 0.006, 4: 0.012, 5: 0.03, 6: 0.08 },
  crown: { 3: 0.012, 4: 0.03, 5: 0.08, 6: 0.2 },
  wild: { 3: 0.02, 4: 0.05, 5: 0.15, 6: 0.4 },
};

const SCATTER_PAYTABLE: Record<4 | 5 | 6, number> = { 4: 2, 5: 10, 6: 50 };
const FREE_SPINS_TABLE: Record<4 | 5 | 6, number> = { 4: 8, 5: 12, 6: 20 };
const MAX_TRAIL_MULTIPLIER = 10;
const MAX_WIN_MULTIPLIER = 5000; // cap total round win as a multiple of bet
const MAX_CASCADE_SPINS = 200;

export interface WaysWin {
  symbol: Exclude<AnubisSymbol, 'scatter'>;
  count: number;
  ways: number;
  payout: number;
}

export interface AnubisSpinResult {
  reels: AnubisSymbol[][];
  wins: WaysWin[];
  scatterCount: number;
  scatterPayout: number;
  freeSpinsAwarded: number;
  isFreeSpin: boolean;
  spinMultiplier: number;
  payout: number;
}

export interface AnubisSpinResponse {
  id: string;
  spins: AnubisSpinResult[];
  betAmount: number;
  totalPayout: number;
  freeSpinsAwarded: number;
  nonce: number;
  serverSeedHash: string;
  clientSeed: string;
}

export interface AnubisSeedPublic {
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
}

function evaluateWays(reels: AnubisSymbol[][]): WaysWin[] {
  const wins: WaysWin[] = [];
  const payableSymbols: Exclude<AnubisSymbol, 'scatter' | 'wild'>[] = ['scarab', 'camel', 'vase', 'snake', 'scorpion', 'crown'];

  for (const symbol of payableSymbols) {
    if (!reels[0].some(s => s === symbol || s === 'wild')) continue;
    let consecutive = 0;
    let ways = 1;
    for (const reel of reels) {
      const matches = reel.filter(s => s === symbol || s === 'wild').length;
      if (matches === 0) break;
      consecutive++;
      ways *= matches;
    }
    if (consecutive >= 3) {
      const count = Math.min(consecutive, 6) as 3 | 4 | 5 | 6;
      wins.push({ symbol, count, ways, payout: 0 });
    }
  }

  // Pure-wild run (wild acting as its own symbol, not substituting)
  {
    let consecutive = 0;
    let ways = 1;
    for (const reel of reels) {
      const matches = reel.filter(s => s === 'wild').length;
      if (matches === 0) break;
      consecutive++;
      ways *= matches;
    }
    if (consecutive >= 3) {
      const count = Math.min(consecutive, 6) as 3 | 4 | 5 | 6;
      wins.push({ symbol: 'wild', count, ways, payout: 0 });
    }
  }

  return wins;
}

@Injectable()
export class AnubisWrathService {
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

  // A deterministic random-int stream derived from (serverSeed, clientSeed, nonce),
  // re-hashing with an internal sub-counter whenever more randomness is needed —
  // needed here because reel heights (and thus how many draws a spin consumes) vary.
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

  private spinReels(serverSeed: string, clientSeed: string, nonce: number): AnubisSymbol[][] {
    const rand = this.makeRandomStream(serverSeed, clientSeed, nonce);
    const reels: AnubisSymbol[][] = [];
    for (let r = 0; r < REEL_COUNT; r++) {
      const height = MIN_HEIGHT + rand(MAX_HEIGHT - MIN_HEIGHT + 1);
      const symbols: AnubisSymbol[] = [];
      for (let i = 0; i < height; i++) symbols.push(REEL_STRIP[rand(REEL_STRIP.length)]);
      reels.push(symbols);
    }
    return reels;
  }

  private resolveSpin(reels: AnubisSymbol[][], betAmount: number, isFreeSpin: boolean, multiplier: number): AnubisSpinResult {
    const wayWins = evaluateWays(reels);
    let baseWinPayout = 0;
    const wins: WaysWin[] = wayWins.map(w => {
      const mult = PAYTABLE[w.symbol][w.count as 3 | 4 | 5 | 6];
      const payout = betAmount * mult * w.ways;
      baseWinPayout += payout;
      return { ...w, payout: parseFloat(payout.toFixed(8)) };
    });

    let scatterCount = 0;
    for (const reel of reels) for (const s of reel) if (s === 'scatter') scatterCount++;
    const scatterKey = scatterCount >= 4 ? (Math.min(scatterCount, 6) as 4 | 5 | 6) : null;
    const scatterMult = scatterKey ? SCATTER_PAYTABLE[scatterKey] : 0;
    const freeSpinsAwarded = scatterKey ? FREE_SPINS_TABLE[scatterKey] : 0;

    const scatterPayout = parseFloat((scatterMult * betAmount * multiplier).toFixed(8));
    const payout = parseFloat((baseWinPayout * multiplier + scatterPayout).toFixed(8));

    return { reels, wins, scatterCount, scatterPayout, freeSpinsAwarded, isFreeSpin, spinMultiplier: multiplier, payout };
  }

  private async getOrCreateActiveSeed(userId: string) {
    let seed = await this.prisma.anubisSeed.findFirst({ where: { userId, active: true }, orderBy: { createdAt: 'desc' } });
    if (!seed) {
      const serverSeed = this.generateServerSeed();
      seed = await this.prisma.anubisSeed.create({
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

  async getSeed(userId: string): Promise<AnubisSeedPublic> {
    const seed = await this.getOrCreateActiveSeed(userId);
    return { serverSeedHash: seed.serverSeedHash, clientSeed: seed.clientSeed, nonce: seed.nonce };
  }

  async rotateSeed(userId: string, newClientSeed?: string) {
    const current = await this.getOrCreateActiveSeed(userId);
    await this.prisma.anubisSeed.update({ where: { id: current.id }, data: { active: false, rotatedAt: new Date() } });

    const serverSeed = this.generateServerSeed();
    const next = await this.prisma.anubisSeed.create({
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

  async spin(userId: string, currency: Currency, betAmount: number): Promise<AnubisSpinResponse> {
    if (betAmount <= 0) throw new BadRequestException('Bet amount must be greater than 0');
    await enforceOriginalsGameLimits(this.prisma, 'anubis-wrath', betAmount);

    const seed = await this.getOrCreateActiveSeed(userId);
    let nonce = seed.nonce;

    const walletAfterStake = await this.wallet.processGameTransaction(
      userId, currency, new Decimal(betAmount), 'stake', seed.id, { game: 'anubis-wrath', nonce },
    );
    let latestBalance = (walletAfterStake as any)[CURRENCY_BALANCE_FIELDS[currency]];

    const allSpins: AnubisSpinResult[] = [];
    const firstReels = this.spinReels(seed.serverSeed, seed.clientSeed, nonce);
    nonce++;
    const first = this.resolveSpin(firstReels, betAmount, false, 1);
    allSpins.push(first);

    let freeSpinsRemaining = first.freeSpinsAwarded;
    let totalFreeSpinsAwarded = first.freeSpinsAwarded;
    let trailMultiplier = 1;

    while (freeSpinsRemaining > 0 && allSpins.length < MAX_CASCADE_SPINS) {
      trailMultiplier = Math.min(trailMultiplier + 1, MAX_TRAIL_MULTIPLIER);
      const reels = this.spinReels(seed.serverSeed, seed.clientSeed, nonce);
      nonce++;
      const fsResult = this.resolveSpin(reels, betAmount, true, trailMultiplier);
      allSpins.push(fsResult);
      freeSpinsRemaining--;
      freeSpinsRemaining += fsResult.freeSpinsAwarded;
      totalFreeSpinsAwarded += fsResult.freeSpinsAwarded;
    }

    let totalPayout = allSpins.reduce((s, r) => s + r.payout, 0);
    const cap = betAmount * MAX_WIN_MULTIPLIER;
    if (totalPayout > cap) totalPayout = cap;
    totalPayout = parseFloat(totalPayout.toFixed(8));

    if (totalPayout > 0) {
      const walletAfterWin = await this.wallet.processGameTransaction(
        userId, currency, new Decimal(totalPayout), 'game_win', seed.id, { game: 'anubis-wrath', nonce },
      );
      latestBalance = (walletAfterWin as any)[CURRENCY_BALANCE_FIELDS[currency]];
    }

    const [spinRow] = await this.prisma.$transaction([
      this.prisma.anubisSpin.create({
        data: {
          seedId: seed.id,
          userId,
          nonce: seed.nonce,
          currency,
          betAmount,
          totalPayout,
          freeSpinsAwarded: totalFreeSpinsAwarded,
          spins: allSpins as any,
        },
      }),
      this.prisma.anubisSeed.update({ where: { id: seed.id }, data: { nonce } }),
    ]);

    await this.redis.publish('wallet:balance_updated', {
      userId,
      currency,
      balance: latestBalance.toFixed(4),
      transactionType: 'game_round',
    });

    return {
      id: spinRow.id,
      spins: allSpins,
      betAmount,
      totalPayout,
      freeSpinsAwarded: totalFreeSpinsAwarded,
      nonce: seed.nonce,
      serverSeedHash: seed.serverSeedHash,
      clientSeed: seed.clientSeed,
    };
  }

  async getHistory(userId: string, limit = 20) {
    return this.prisma.anubisSpin.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: limit });
  }
}
