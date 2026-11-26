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

const DECKS = 6;
const SHOE_SIZE = 52 * DECKS;
const PENETRATION_THRESHOLD = SHOE_SIZE - 60; // reshuffle once fewer than 60 cards remain
const MAX_HANDS = 4;

// ── Card model — 0-51, rank = card % 13 (0=A .. 9=10,10=J,11=Q,12=K) ────────

function cardRank(card: number): number { return card % 13; }

function cardValuePoints(card: number): number {
  const r = cardRank(card);
  if (r === 0) return 11;
  if (r >= 9) return 10;
  return r + 1;
}

function handValue(cards: number[]): { value: number; soft: boolean } {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    if (cardRank(c) === 0) aces++;
    total += cardValuePoints(c);
  }
  while (total > 21 && aces > 0) { total -= 10; aces--; }
  return { value: total, soft: aces > 0 };
}

interface Hand {
  cards: number[];
  bet: number;
  status: 'playing' | 'stand' | 'bust' | 'blackjack';
  doubled: boolean;
  fromSplit: boolean;
  fromSplitAces: boolean;
}

type BlackjackAction = 'hit' | 'stand' | 'double' | 'split';

export interface HandPublic {
  cards: number[];
  value: number;
  soft: boolean;
  bet: number;
  status: Hand['status'];
  doubled: boolean;
  payout?: number;
}

export interface RoundPublic {
  id: string;
  status: 'active' | 'settled';
  currency: string;
  dealerCards: number[];
  dealerValue?: number;
  hands: HandPublic[];
  activeHandIndex: number | null;
  legalActions: BlackjackAction[];
  totalPayout?: number;
}

export interface ShoeSeedPublic {
  serverSeedHash: string;
  clientSeed: string;
  shoeNonce: number;
  cardsRemaining: number;
}

@Injectable()
export class BlackjackService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly wallet: WalletService,
  ) {}

  // ── Seed / shoe management ─────────────────────────────────────────────

  private generateServerSeed(): string {
    return crypto.randomBytes(32).toString('hex');
  }

  private hashServerSeed(serverSeed: string): string {
    return crypto.createHash('sha256').update(serverSeed).digest('hex');
  }

  private generateClientSeed(): string {
    return crypto.randomBytes(8).toString('hex');
  }

  private shuffleShoe(serverSeed: string, clientSeed: string, shoeNonce: number): number[] {
    const cards: number[] = [];
    for (let d = 0; d < DECKS; d++) {
      for (let c = 0; c < 52; c++) cards.push(c);
    }

    let counter = 0;
    const randomInt = (maxExclusive: number): number => {
      const limit = Math.floor(0xffffffff / maxExclusive) * maxExclusive;
      for (;;) {
        const hash = crypto.createHmac('sha256', serverSeed)
          .update(`${clientSeed}:${shoeNonce}:${counter}`)
          .digest();
        counter++;
        const n = hash.readUInt32BE(0);
        if (n < limit) return n % maxExclusive;
      }
    };

    for (let i = cards.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    return cards;
  }

  private async createShoe(userId: string, clientSeed?: string, shoeNonce = 0) {
    const serverSeed = this.generateServerSeed();
    const finalClientSeed = clientSeed?.trim() || this.generateClientSeed();
    const cardOrder = this.shuffleShoe(serverSeed, finalClientSeed, shoeNonce);
    return this.prisma.blackjackShoe.create({
      data: {
        userId,
        serverSeed,
        serverSeedHash: this.hashServerSeed(serverSeed),
        clientSeed: finalClientSeed,
        shoeNonce,
        cardOrder,
        cursor: 0,
        active: true,
      },
    });
  }

  private async getOrCreateActiveShoe(userId: string) {
    const shoe = await this.prisma.blackjackShoe.findFirst({
      where: { userId, active: true },
      orderBy: { createdAt: 'desc' },
    });
    if (shoe) return shoe;
    return this.createShoe(userId);
  }

  private async getFreshShoeForNewRound(userId: string) {
    const shoe = await this.getOrCreateActiveShoe(userId);
    if (shoe.cursor < PENETRATION_THRESHOLD) return shoe;

    await this.prisma.blackjackShoe.update({
      where: { id: shoe.id },
      data: { active: false, revealedAt: new Date() },
    });
    return this.createShoe(userId, shoe.clientSeed, shoe.shoeNonce + 1);
  }

  async getSeed(userId: string): Promise<ShoeSeedPublic> {
    const shoe = await this.getOrCreateActiveShoe(userId);
    return {
      serverSeedHash: shoe.serverSeedHash,
      clientSeed: shoe.clientSeed,
      shoeNonce: shoe.shoeNonce,
      cardsRemaining: SHOE_SIZE - shoe.cursor,
    };
  }

  async rotateSeed(userId: string, newClientSeed?: string) {
    const activeRound = await this.prisma.blackjackRound.findFirst({
      where: { userId, status: 'active' },
    });
    if (activeRound) {
      throw new BadRequestException('Finish your current round before rotating the shoe');
    }

    const current = await this.getOrCreateActiveShoe(userId);
    await this.prisma.blackjackShoe.update({
      where: { id: current.id },
      data: { active: false, revealedAt: new Date() },
    });
    const next = await this.createShoe(userId, newClientSeed, current.shoeNonce + 1);

    return {
      revealedServerSeed: current.serverSeed,
      revealedServerSeedHash: current.serverSeedHash,
      revealedCardOrder: current.cardOrder,
      nextServerSeedHash: next.serverSeedHash,
      nextClientSeed: next.clientSeed,
    };
  }

  // ── Round lifecycle ─────────────────────────────────────────────────────

  async getActiveRound(userId: string): Promise<RoundPublic | null> {
    const round = await this.prisma.blackjackRound.findFirst({
      where: { userId, status: 'active' },
      orderBy: { createdAt: 'desc' },
    });
    if (!round) return null;
    return this.toPublic(round);
  }

  async deal(userId: string, amount: number, currency: Currency): Promise<RoundPublic> {
    if (amount <= 0) throw new BadRequestException('Bet amount must be greater than 0');
    await enforceOriginalsGameLimits(this.prisma, 'blackjack', amount);

    const existingActive = await this.prisma.blackjackRound.findFirst({ where: { userId, status: 'active' } });
    if (existingActive) throw new BadRequestException('Finish your current round before starting a new one');

    let shoe = await this.getFreshShoeForNewRound(userId);
    const dealt: number[] = [];
    const draw = () => { const c = shoe.cardOrder[shoe.cursor + dealt.length]; dealt.push(c); return c; };

    const playerCards = [draw(), draw()];
    const dealerCards = [draw(), draw()];

    shoe = await this.prisma.blackjackShoe.update({
      where: { id: shoe.id },
      data: { cursor: { increment: dealt.length } },
    });

    await this.wallet.processGameTransaction(userId, currency, new Decimal(amount), 'stake', shoe.id, { game: 'blackjack' });
    await this.publishBalance(userId, currency);

    const hand: Hand = { cards: playerCards, bet: amount, status: 'playing', doubled: false, fromSplit: false, fromSplitAces: false };
    const playerBJ = handValue(playerCards).value === 21;
    const dealerBJ = handValue(dealerCards).value === 21;

    let round = await this.prisma.blackjackRound.create({
      data: {
        shoeId: shoe.id,
        userId,
        currency,
        status: playerBJ || dealerBJ ? 'settled' : 'active',
        dealerCards,
        hands: [hand] as any,
      },
    });

    if (playerBJ || dealerBJ) {
      let payout = 0;
      if (playerBJ && dealerBJ) { hand.status = 'blackjack'; payout = amount; } // push
      else if (playerBJ) { hand.status = 'blackjack'; payout = parseFloat((amount * 2.5).toFixed(8)); }
      else { hand.status = 'bust'; payout = 0; } // dealer blackjack, player loses
      (hand as any).payout = payout;

      round = await this.settleRound(round.id, [hand], payout, currency, dealerCards);
    }

    return this.toPublic(round);
  }

  async action(userId: string, roundId: string, handIndex: number, action: BlackjackAction): Promise<RoundPublic> {
    const round = await this.prisma.blackjackRound.findFirst({ where: { id: roundId, userId } });
    if (!round) throw new BadRequestException('Round not found');
    if (round.status !== 'active') throw new BadRequestException('Round already settled');

    const hands = round.hands as unknown as Hand[];
    const hand = hands[handIndex];
    if (!hand) throw new BadRequestException('Invalid hand index');
    if (hand.status !== 'playing') throw new BadRequestException('This hand is no longer playable');

    let shoe = await this.prisma.blackjackShoe.findUnique({ where: { id: round.shoeId } });
    if (!shoe) throw new BadRequestException('Shoe not found');
    const draw = () => {
      const c = shoe!.cardOrder[shoe!.cursor];
      shoe = { ...shoe!, cursor: shoe!.cursor + 1 };
      return c;
    };

    switch (action) {
      case 'hit': {
        hand.cards.push(draw());
        const v = handValue(hand.cards).value;
        if (v > 21) hand.status = 'bust';
        else if (v === 21) hand.status = 'stand';
        break;
      }
      case 'stand': {
        hand.status = 'stand';
        break;
      }
      case 'double': {
        if (hand.cards.length !== 2) throw new BadRequestException('Can only double on your first two cards');
        if (hand.fromSplitAces) throw new BadRequestException('Cannot double a split-aces hand');
        await this.wallet.processGameTransaction(userId, round.currency as Currency, new Decimal(hand.bet), 'stake', shoe.id, { game: 'blackjack', roundId });
        await this.publishBalance(userId, round.currency as Currency);
        hand.bet *= 2;
        hand.doubled = true;
        hand.cards.push(draw());
        hand.status = handValue(hand.cards).value > 21 ? 'bust' : 'stand';
        break;
      }
      case 'split': {
        if (hand.cards.length !== 2) throw new BadRequestException('Can only split on your first two cards');
        if (cardRank(hand.cards[0]) !== cardRank(hand.cards[1])) throw new BadRequestException('Both cards must match to split');
        if (hands.length >= MAX_HANDS) throw new BadRequestException('Maximum number of split hands reached');

        await this.wallet.processGameTransaction(userId, round.currency as Currency, new Decimal(hand.bet), 'stake', shoe.id, { game: 'blackjack', roundId });
        await this.publishBalance(userId, round.currency as Currency);

        const isAceSplit = cardRank(hand.cards[0]) === 0;
        const secondCard = hand.cards[1];
        hand.cards = [hand.cards[0], draw()];
        hand.fromSplit = true;
        hand.fromSplitAces = isAceSplit;
        hand.status = isAceSplit ? 'stand' : 'playing';

        const newHand: Hand = {
          cards: [secondCard, draw()],
          bet: hand.bet,
          status: isAceSplit ? 'stand' : 'playing',
          doubled: false,
          fromSplit: true,
          fromSplitAces: isAceSplit,
        };
        hands.splice(handIndex + 1, 0, newHand);
        break;
      }
    }

    await this.prisma.blackjackShoe.update({ where: { id: shoe.id }, data: { cursor: shoe.cursor } });

    const stillPlayingIndex = hands.findIndex(h => h.status === 'playing');
    if (stillPlayingIndex === -1) {
      const settledRound = await this.finishDealerTurnAndSettle(round.id, shoe.id, round.dealerCards, hands, round.currency as Currency);
      return this.toPublic(settledRound);
    }

    const updated = await this.prisma.blackjackRound.update({
      where: { id: round.id },
      data: { hands: hands as any },
    });
    return this.toPublic(updated);
  }

  private async finishDealerTurnAndSettle(roundId: string, shoeId: string, dealerCardsIn: number[], hands: Hand[], currency: Currency) {
    let shoe = await this.prisma.blackjackShoe.findUnique({ where: { id: shoeId } });
    if (!shoe) throw new BadRequestException('Shoe not found');
    const draw = () => {
      const c = shoe!.cardOrder[shoe!.cursor];
      shoe = { ...shoe!, cursor: shoe!.cursor + 1 };
      return c;
    };

    const dealerCards = [...dealerCardsIn];
    const anyoneStillIn = hands.some(h => h.status === 'stand');
    if (anyoneStillIn) {
      let dv = handValue(dealerCards);
      while (dv.value < 17) {
        dealerCards.push(draw());
        dv = handValue(dealerCards);
      }
    }
    await this.prisma.blackjackShoe.update({ where: { id: shoe.id }, data: { cursor: shoe.cursor } });

    const dv = handValue(dealerCards);
    const dealerBust = dv.value > 21;
    let totalPayout = 0;
    for (const h of hands) {
      let payout = 0;
      if (h.status !== 'bust') {
        const hv = handValue(h.cards).value;
        if (dealerBust || hv > dv.value) payout = h.bet * 2;
        else if (hv === dv.value) payout = h.bet;
      }
      (h as any).payout = parseFloat(payout.toFixed(8));
      totalPayout += payout;
    }
    totalPayout = parseFloat(totalPayout.toFixed(8));

    return this.settleRound(roundId, hands, totalPayout, currency, dealerCards);
  }

  private async settleRound(roundId: string, hands: Hand[], totalPayout: number, currency: Currency, dealerCards?: number[]) {
    const round = await this.prisma.blackjackRound.findUniqueOrThrow({ where: { id: roundId } });
    const userId = round.userId;

    if (totalPayout > 0) {
      await this.wallet.processGameTransaction(userId, currency, new Decimal(totalPayout), 'game_win', round.shoeId, { game: 'blackjack', roundId });
      await this.publishBalance(userId, currency);
    }

    return this.prisma.blackjackRound.update({
      where: { id: roundId },
      data: {
        status: 'settled',
        hands: hands as any,
        totalPayout,
        settledAt: new Date(),
        ...(dealerCards ? { dealerCards } : {}),
      },
    });
  }

  private async publishBalance(userId: string, currency: Currency) {
    const wallet = await this.prisma.wallet.findUnique({ where: { userId } });
    if (!wallet) return;
    const balance = (wallet as any)[CURRENCY_BALANCE_FIELDS[currency]];
    await this.redis.publish('wallet:balance_updated', {
      userId,
      currency,
      balance: balance.toFixed(4),
      transactionType: 'game_round',
    });
  }

  async getHistory(userId: string, limit = 20) {
    return this.prisma.blackjackRound.findMany({
      where: { userId, status: 'settled' },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  // ── Public shape ─────────────────────────────────────────────────────────

  private toPublic(round: { id: string; status: string; currency: string; dealerCards: number[]; hands: unknown; totalPayout: number | null }): RoundPublic {
    const hands = round.hands as unknown as Hand[];
    const settled = round.status === 'settled';
    const activeHandIndex = settled ? null : hands.findIndex(h => h.status === 'playing');

    const handsPublic: HandPublic[] = hands.map(h => {
      const { value, soft } = handValue(h.cards);
      return {
        cards: h.cards,
        value,
        soft,
        bet: h.bet,
        status: h.status,
        doubled: h.doubled,
        ...(settled ? { payout: (h as any).payout ?? 0 } : {}),
      };
    });

    let legalActions: BlackjackAction[] = [];
    if (!settled && activeHandIndex !== null && activeHandIndex >= 0) {
      const h = hands[activeHandIndex];
      legalActions = ['hit', 'stand'];
      if (h.cards.length === 2 && !h.fromSplitAces) legalActions.push('double');
      if (h.cards.length === 2 && cardRank(h.cards[0]) === cardRank(h.cards[1]) && hands.length < MAX_HANDS) legalActions.push('split');
    }

    const dealerCards = settled ? round.dealerCards : [round.dealerCards[0]];

    return {
      id: round.id,
      status: settled ? 'settled' : 'active',
      currency: round.currency,
      dealerCards,
      ...(settled ? { dealerValue: handValue(round.dealerCards).value } : {}),
      hands: handsPublic,
      activeHandIndex: activeHandIndex === -1 ? null : activeHandIndex,
      legalActions,
      ...(settled ? { totalPayout: round.totalPayout ?? 0 } : {}),
    };
  }
}
