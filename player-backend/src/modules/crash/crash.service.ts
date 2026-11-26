import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma/prisma.service';
import { enforceOriginalsGameLimits } from '../../common/utils/originals-game-limits.util';
import { RedisService } from '../../database/redis/redis.service';
import { WalletService } from '../wallet/wallet.service';
import { RNGService } from './rng.service';
import { Decimal } from '@prisma/client/runtime/library';
import { Currency } from '../../shared/types';

const BETTING_WINDOW_MS = 5000;
const TICK_INTERVAL_MS = 100;
const GROWTH_RATE = 0.00006; // e^(GROWTH_RATE * elapsed_ms)
const CRASHED_DISPLAY_MS = 3000;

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

export interface CrashBetPublic {
  id: string;
  userId: string;
  username: string;
  amount: number;
  currency: string;
  autoCashout?: number;
  cashoutAt?: number;
  payout?: number;
  status: string;
}

export interface CrashRoundState {
  roundId: string;
  status: 'waiting' | 'running' | 'crashed';
  serverSeedHash: string;
  multiplier: number;
  crashPoint?: number;
  serverSeed?: string;
  bets: CrashBetPublic[];
  elapsed: number;
}

@Injectable()
export class CrashService {
  private readonly logger = new Logger(CrashService.name);

  private currentRound: any = null;
  private bets: Map<string, any> = new Map(); // betId → bet
  private userBets: Map<string, string> = new Map(); // userId → betId (one bet per round)
  private multiplier = 1.0;
  private elapsed = 0;
  private status: 'waiting' | 'running' | 'crashed' = 'waiting';
  private tickInterval: NodeJS.Timeout | null = null;

  // Injected by gateway after init
  onTick?: (multiplier: number, elapsed: number) => void;
  onCrashed?: (crashPoint: number, serverSeed: string, bets: CrashBetPublic[]) => void;
  onWaiting?: (state: CrashRoundState) => void;
  onRunning?: (state: CrashRoundState) => void;
  onCashout?: (bet: CrashBetPublic) => void;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly wallet: WalletService,
    private readonly rng: RNGService,
  ) {}

  async startGameLoop() {
    await this.beginWaiting();
  }

  getState(): CrashRoundState {
    return {
      roundId: this.currentRound?.id ?? '',
      status: this.status,
      serverSeedHash: this.currentRound?.serverSeedHash ?? '',
      multiplier: this.multiplier,
      crashPoint: this.status === 'crashed' ? this.currentRound?.crashPoint : undefined,
      serverSeed: this.status === 'crashed' ? this.currentRound?.serverSeed : undefined,
      bets: this.getPublicBets(),
      elapsed: this.elapsed,
    };
  }

  private getPublicBets(): CrashBetPublic[] {
    return Array.from(this.bets.values() as IterableIterator<any>).map((b: any) => ({
      id: b.id,
      userId: b.userId,
      username: b.username,
      amount: b.amount,
      currency: b.currency,
      autoCashout: b.autoCashout,
      cashoutAt: b.cashoutAt,
      payout: b.payout,
      status: b.status,
    }));
  }

  private async beginWaiting() {
    this.bets.clear();
    this.userBets.clear();
    this.multiplier = 1.0;
    this.elapsed = 0;
    this.status = 'waiting';

    const serverSeed = this.rng.generateServerSeed();
    const clientSeed = this.rng.generateClientSeed();
    const serverSeedHash = this.rng.hashServerSeed(serverSeed);

    // Get current nonce (count of previous rounds)
    const nonce = await this.prisma.crashRound.count();
    const crashPoint = this.rng.generateCrashPoint(serverSeed, clientSeed, nonce);

    this.currentRound = await this.prisma.crashRound.create({
      data: {
        serverSeed,
        serverSeedHash,
        clientSeed,
        nonce,
        crashPoint,
        status: 'WAITING',
      },
    });

    this.logger.debug(`Round ${this.currentRound.id} waiting — crash point: ${crashPoint.toFixed(2)}x`);

    this.onWaiting?.(this.getState());

    setTimeout(() => this.beginRunning(), BETTING_WINDOW_MS);
  }

  private async beginRunning() {
    if (this.status !== 'waiting') return;
    this.status = 'running';

    await this.prisma.crashRound.update({
      where: { id: this.currentRound.id },
      data: { status: 'RUNNING', startedAt: new Date() },
    });

    this.onRunning?.(this.getState());

    const startTime = Date.now();

    this.tickInterval = setInterval(async () => {
      this.elapsed = Date.now() - startTime;
      this.multiplier = Math.max(1.0, parseFloat(Math.exp(GROWTH_RATE * this.elapsed).toFixed(2)));

      // Check auto-cashouts
      const betEntries = Array.from(this.bets.entries());
      for (let i = 0; i < betEntries.length; i++) {
        const [betId, bet] = betEntries[i];
        if (bet.status === 'PENDING' && bet.autoCashout && this.multiplier >= bet.autoCashout) {
          await this.processCashout(bet.userId, betId);
        }
      }

      if (this.multiplier >= this.currentRound.crashPoint) {
        clearInterval(this.tickInterval!);
        this.tickInterval = null;
        await this.processCrash();
      } else {
        this.onTick?.(this.multiplier, this.elapsed);
      }
    }, TICK_INTERVAL_MS);
  }

  private async processCrash() {
    this.status = 'crashed';
    this.multiplier = this.currentRound.crashPoint;

    // Mark all remaining PENDING bets as LOST
    const allBets = Array.from(this.bets.values());
    for (let i = 0; i < allBets.length; i++) {
      const bet = allBets[i];
      if (bet.status === 'PENDING') {
        bet.status = 'LOST';
        await this.prisma.crashBet.update({
          where: { id: bet.id },
          data: { status: 'LOST' },
        });
      }
    }

    await this.prisma.crashRound.update({
      where: { id: this.currentRound.id },
      data: { status: 'CRASHED', crashedAt: new Date() },
    });

    this.logger.debug(`Round ${this.currentRound.id} crashed at ${this.currentRound.crashPoint.toFixed(2)}x`);

    this.onCrashed?.(
      this.currentRound.crashPoint,
      this.currentRound.serverSeed,
      this.getPublicBets(),
    );

    setTimeout(() => this.beginWaiting(), CRASHED_DISPLAY_MS);
  }

  async placeBet(
    userId: string,
    username: string,
    amount: number,
    currency: Currency,
    autoCashout?: number,
  ): Promise<CrashBetPublic> {
    if (this.status !== 'waiting') {
      throw new BadRequestException('Betting is closed — wait for next round');
    }

    if (this.userBets.has(userId)) {
      throw new BadRequestException('Already placed a bet this round');
    }

    if (amount <= 0) throw new BadRequestException('Amount must be greater than 0');
    if (autoCashout !== undefined && autoCashout < 1.01) {
      throw new BadRequestException('Auto cashout must be at least 1.01x');
    }
    await enforceOriginalsGameLimits(this.prisma, 'crash', amount);

    // Deduct stake from wallet
    const walletAfterStake = await this.wallet.processGameTransaction(
      userId,
      currency,
      new Decimal(amount),
      'stake',
      this.currentRound.id,
      { game: 'crash', roundId: this.currentRound.id },
    );

    await this.redis.publish('wallet:balance_updated', {
      userId,
      currency,
      balance: (walletAfterStake as any)[CURRENCY_BALANCE_FIELDS[currency]].toFixed(4),
      transactionType: 'game_round',
    });

    const dbBet = await this.prisma.crashBet.create({
      data: {
        roundId: this.currentRound.id,
        userId,
        currency,
        amount,
        autoCashout,
        status: 'PENDING',
      },
    });

    const bet = {
      id: dbBet.id,
      userId,
      username,
      amount,
      currency,
      autoCashout,
      status: 'PENDING',
      cashoutAt: undefined,
      payout: undefined,
    };

    this.bets.set(dbBet.id, bet);
    this.userBets.set(userId, dbBet.id);

    return bet;
  }

  async cashout(userId: string): Promise<CrashBetPublic> {
    if (this.status !== 'running') {
      throw new BadRequestException('Game is not running');
    }

    const betId = this.userBets.get(userId);
    if (!betId) throw new BadRequestException('No active bet found');

    return this.processCashout(userId, betId);
  }

  private async processCashout(userId: string, betId: string): Promise<CrashBetPublic> {
    const bet = this.bets.get(betId);
    if (!bet || bet.status !== 'PENDING') {
      throw new BadRequestException('Bet already settled');
    }

    const cashoutAt = this.multiplier;
    const payout = parseFloat((bet.amount * cashoutAt).toFixed(8));

    bet.status = 'CASHED_OUT';
    bet.cashoutAt = cashoutAt;
    bet.payout = payout;

    // Credit winnings
    const walletAfterWin = await this.wallet.processGameTransaction(
      userId,
      bet.currency,
      new Decimal(payout),
      'game_win',
      betId,
      { game: 'crash', roundId: this.currentRound.id, cashoutAt },
    );

    await this.redis.publish('wallet:balance_updated', {
      userId,
      currency: bet.currency,
      balance: (walletAfterWin as any)[CURRENCY_BALANCE_FIELDS[bet.currency]].toFixed(4),
      transactionType: 'game_round',
    });

    await this.prisma.crashBet.update({
      where: { id: betId },
      data: { status: 'CASHED_OUT', cashoutAt, payout },
    });

    this.onCashout?.(bet);

    return bet;
  }

  async getHistory(limit = 20) {
    return this.prisma.crashRound.findMany({
      where: { status: 'CRASHED' },
      orderBy: { createdAt: 'desc' },
      take: limit,
      select: { id: true, crashPoint: true, createdAt: true, serverSeedHash: true, serverSeed: true },
    });
  }
}
