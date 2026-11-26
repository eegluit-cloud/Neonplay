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

// ── Reel strip — a fixed, publicly-known symbol sequence per reel (all 5 reels ─
// share this strip). Only the STOP POSITION is randomized per spin via the seed;
// the strip composition itself is a deterministic fixed asset, like a physical wheel.

export type SlotSymbol = 'cherry' | 'lemon' | 'grape' | 'bell' | 'star' | 'seven' | 'diamond' | 'wild' | 'scatter';

const SYMBOL_WEIGHTS: Record<SlotSymbol, number> = {
  cherry: 8, lemon: 7, grape: 6, bell: 5, star: 4, seven: 3, diamond: 2, wild: 2, scatter: 3,
};

function buildReelStrip(): SlotSymbol[] {
  const strip: SlotSymbol[] = [];
  for (const [sym, weight] of Object.entries(SYMBOL_WEIGHTS) as [SlotSymbol, number][]) {
    for (let i = 0; i < weight; i++) strip.push(sym);
  }
  // Fixed deterministic shuffle (mulberry32) so the strip layout is stable across restarts
  let seed = 42;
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
const REEL_COUNT = 5;
const ROW_COUNT = 3;

// row index (0=top,1=mid,2=bottom) per reel — 20 standard payline patterns
const PAYLINES: number[][] = [
  [1, 1, 1, 1, 1],
  [0, 0, 0, 0, 0],
  [2, 2, 2, 2, 2],
  [0, 1, 2, 1, 0],
  [2, 1, 0, 1, 2],
  [0, 0, 1, 2, 2],
  [2, 2, 1, 0, 0],
  [1, 0, 0, 0, 1],
  [1, 2, 2, 2, 1],
  [0, 1, 1, 1, 0],
  [2, 1, 1, 1, 2],
  [1, 0, 1, 2, 1],
  [1, 2, 1, 0, 1],
  [0, 0, 2, 0, 0],
  [2, 2, 0, 2, 2],
  [0, 2, 0, 2, 0],
  [2, 0, 2, 0, 2],
  [1, 1, 0, 1, 1],
  [1, 1, 2, 1, 1],
  [0, 2, 2, 2, 0],
];

// Payout = multiplier × bet-per-line, for N-of-a-kind starting from reel 1
const PAYTABLE: Record<Exclude<SlotSymbol, 'scatter'>, Record<3 | 4 | 5, number>> = {
  cherry: { 3: 1, 4: 2, 5: 5 },
  lemon: { 3: 1, 4: 2, 5: 5 },
  grape: { 3: 1.5, 4: 3, 5: 8 },
  bell: { 3: 2, 4: 5, 5: 15 },
  star: { 3: 2.5, 4: 6, 5: 20 },
  seven: { 3: 5, 4: 15, 5: 50 },
  diamond: { 3: 8, 4: 25, 5: 100 },
  wild: { 3: 10, 4: 30, 5: 150 },
};

// Scatter pays as a multiplier of TOTAL bet (not line bet) and isn't tied to a payline
const SCATTER_PAYTABLE: Record<3 | 4 | 5, number> = { 3: 2, 4: 10, 5: 50 };
const FREE_SPINS_TABLE: Record<3 | 4 | 5, number> = { 3: 8, 4: 12, 5: 20 };
const FREE_SPIN_MULTIPLIER = 2;
const MAX_CASCADE_SPINS = 200; // safety cap against a runaway free-spin retrigger chain

export interface LineWin {
  line: number;
  symbol: SlotSymbol;
  count: number;
  payout: number;
  positions: [number, number][]; // [reel, row]
}

export interface SlotSpinResult {
  grid: SlotSymbol[][]; // grid[reel][row]
  lineWins: LineWin[];
  scatterCount: number;
  scatterPayout: number;
  freeSpinsAwarded: number;
  isFreeSpin: boolean;
  payout: number;
}

export interface SlotsSpinResponse {
  id: string;
  spins: SlotSpinResult[];
  betPerLine: number;
  totalBet: number;
  totalPayout: number;
  freeSpinsAwarded: number;
  nonce: number;
  serverSeedHash: string;
  clientSeed: string;
}

export interface SlotsSeedPublic {
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
}

function evaluateLine(symbols: SlotSymbol[]): { symbol: Exclude<SlotSymbol, 'scatter'>; count: number } | null {
  let base: SlotSymbol = symbols[0];
  if (base === 'wild') {
    const firstReal = symbols.find(s => s !== 'wild' && s !== 'scatter');
    base = firstReal ?? 'wild';
  }
  if (base === 'scatter') return null;

  let count = 0;
  for (const s of symbols) {
    if (s === base || s === 'wild') count++;
    else break;
  }
  if (count < 3) return null;
  return { symbol: base as Exclude<SlotSymbol, 'scatter'>, count: count as 3 | 4 | 5 };
}

@Injectable()
export class SlotsService {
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

  private spinReelStops(serverSeed: string, clientSeed: string, nonce: number): number[] {
    const hash = crypto.createHmac('sha256', serverSeed).update(`${clientSeed}:${nonce}`).digest();
    const stops: number[] = [];
    for (let r = 0; r < REEL_COUNT; r++) {
      const n = hash.readUInt32BE(r * 4);
      stops.push(n % REEL_STRIP.length);
    }
    return stops;
  }

  private resolveSpin(stops: number[], betPerLine: number, totalBet: number, isFreeSpin: boolean): SlotSpinResult {
    const grid: SlotSymbol[][] = stops.map(stop =>
      Array.from({ length: ROW_COUNT }, (_, r) => REEL_STRIP[(stop + r) % REEL_STRIP.length]),
    );

    const lineWins: LineWin[] = [];
    let linePayoutTotal = 0;
    PAYLINES.forEach((line, idx) => {
      const symbols = line.map((row, reel) => grid[reel][row]);
      const result = evaluateLine(symbols);
      if (!result) return;
      const mult = PAYTABLE[result.symbol]?.[result.count as 3 | 4 | 5] ?? 0;
      if (mult <= 0) return;
      const payout = betPerLine * mult;
      linePayoutTotal += payout;
      lineWins.push({
        line: idx,
        symbol: result.symbol,
        count: result.count,
        payout,
        positions: line.slice(0, result.count).map((row, reel) => [reel, row] as [number, number]),
      });
    });

    let scatterCount = 0;
    for (const col of grid) for (const s of col) if (s === 'scatter') scatterCount++;
    const scatterKey = scatterCount >= 3 ? (Math.min(scatterCount, 5) as 3 | 4 | 5) : null;
    const scatterBaseMult = scatterKey ? SCATTER_PAYTABLE[scatterKey] : 0;
    const freeSpinsAwarded = scatterKey ? FREE_SPINS_TABLE[scatterKey] : 0;

    const multiplier = isFreeSpin ? FREE_SPIN_MULTIPLIER : 1;
    const scatterPayout = parseFloat((scatterBaseMult * totalBet * multiplier).toFixed(8));
    const payout = parseFloat((linePayoutTotal * multiplier + scatterPayout).toFixed(8));

    return { grid, lineWins, scatterCount, scatterPayout, freeSpinsAwarded, isFreeSpin, payout };
  }

  private async getOrCreateActiveSeed(userId: string) {
    let seed = await this.prisma.slotsSeed.findFirst({
      where: { userId, active: true },
      orderBy: { createdAt: 'desc' },
    });

    if (!seed) {
      const serverSeed = this.generateServerSeed();
      seed = await this.prisma.slotsSeed.create({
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

  async getSeed(userId: string): Promise<SlotsSeedPublic> {
    const seed = await this.getOrCreateActiveSeed(userId);
    return { serverSeedHash: seed.serverSeedHash, clientSeed: seed.clientSeed, nonce: seed.nonce };
  }

  async rotateSeed(userId: string, newClientSeed?: string) {
    const current = await this.getOrCreateActiveSeed(userId);

    await this.prisma.slotsSeed.update({
      where: { id: current.id },
      data: { active: false, rotatedAt: new Date() },
    });

    const serverSeed = this.generateServerSeed();
    const next = await this.prisma.slotsSeed.create({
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

  async spin(userId: string, currency: Currency, betPerLine: number): Promise<SlotsSpinResponse> {
    if (betPerLine <= 0) throw new BadRequestException('Bet per line must be greater than 0');

    const totalBet = parseFloat((betPerLine * PAYLINES.length).toFixed(8));
    await enforceOriginalsGameLimits(this.prisma, 'slot-machine', totalBet);
    const seed = await this.getOrCreateActiveSeed(userId);
    let nonce = seed.nonce;

    const walletAfterStake = await this.wallet.processGameTransaction(
      userId, currency, new Decimal(totalBet), 'stake', seed.id, { game: 'slots', nonce },
    );
    let latestBalance = (walletAfterStake as any)[CURRENCY_BALANCE_FIELDS[currency]];

    const allSpins: SlotSpinResult[] = [];
    const firstStops = this.spinReelStops(seed.serverSeed, seed.clientSeed, nonce);
    nonce++;
    const first = this.resolveSpin(firstStops, betPerLine, totalBet, false);
    allSpins.push(first);

    let freeSpinsRemaining = first.freeSpinsAwarded;
    let totalFreeSpinsAwarded = first.freeSpinsAwarded;

    while (freeSpinsRemaining > 0 && allSpins.length < MAX_CASCADE_SPINS) {
      const stops = this.spinReelStops(seed.serverSeed, seed.clientSeed, nonce);
      nonce++;
      const fsResult = this.resolveSpin(stops, betPerLine, totalBet, true);
      allSpins.push(fsResult);
      freeSpinsRemaining--;
      freeSpinsRemaining += fsResult.freeSpinsAwarded;
      totalFreeSpinsAwarded += fsResult.freeSpinsAwarded;
    }

    const totalPayout = parseFloat(allSpins.reduce((s, r) => s + r.payout, 0).toFixed(8));

    if (totalPayout > 0) {
      const walletAfterWin = await this.wallet.processGameTransaction(
        userId, currency, new Decimal(totalPayout), 'game_win', seed.id, { game: 'slots', nonce },
      );
      latestBalance = (walletAfterWin as any)[CURRENCY_BALANCE_FIELDS[currency]];
    }

    const [spinRow] = await this.prisma.$transaction([
      this.prisma.slotsSpin.create({
        data: {
          seedId: seed.id,
          userId,
          nonce: seed.nonce,
          currency,
          betPerLine,
          totalBet,
          totalPayout,
          freeSpinsAwarded: totalFreeSpinsAwarded,
          spins: allSpins as any,
        },
      }),
      this.prisma.slotsSeed.update({ where: { id: seed.id }, data: { nonce } }),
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
      betPerLine,
      totalBet,
      totalPayout,
      freeSpinsAwarded: totalFreeSpinsAwarded,
      nonce: seed.nonce,
      serverSeedHash: seed.serverSeedHash,
      clientSeed: seed.clientSeed,
    };
  }

  async getHistory(userId: string, limit = 20) {
    return this.prisma.slotsSpin.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }
}
