const prisma = require('../lib/prisma');

// Each Originals game keeps its own bet/spin table plus a rotating provably-fair
// seed table. This map normalizes access across all seven so the admin UI can
// browse round history and audit fairness data with one set of endpoints.
const GAMES = {
  crash: {
    label: 'Crash',
    model: 'crashBet',
    include: { round: true, user: { select: { id: true, email: true, username: true } } },
    orderBy: { createdAt: 'desc' },
    toListItem: (r) => ({
      id: r.id,
      user: r.user,
      currency: r.currency,
      amount: r.amount,
      cashoutAt: r.cashoutAt,
      payout: r.payout,
      autoCashout: r.autoCashout,
      status: r.status,
      crashPoint: r.round?.crashPoint ?? null,
      createdAt: r.createdAt
    }),
    toDetail: (r) => ({
      id: r.id,
      user: r.user,
      currency: r.currency,
      amount: r.amount,
      cashoutAt: r.cashoutAt,
      payout: r.payout,
      autoCashout: r.autoCashout,
      status: r.status,
      createdAt: r.createdAt,
      round: r.round && {
        id: r.round.id,
        crashPoint: r.round.crashPoint,
        status: r.round.status,
        startedAt: r.round.startedAt,
        crashedAt: r.round.crashedAt
      },
      fairness: r.round && {
        serverSeed: r.round.serverSeed,
        serverSeedHash: r.round.serverSeedHash,
        clientSeed: r.round.clientSeed,
        nonce: r.round.nonce
      }
    })
  },

  dice: {
    label: 'Dice',
    model: 'diceBet',
    include: { seed: true, user: { select: { id: true, email: true, username: true } } },
    orderBy: { createdAt: 'desc' },
    toListItem: (r) => ({
      id: r.id, user: r.user, currency: r.currency, amount: r.amount,
      target: r.target, die1: r.die1, die2: r.die2, sum: r.sum,
      multiplier: r.multiplier, payout: r.payout, won: r.won, createdAt: r.createdAt
    }),
    toDetail: (r) => ({
      id: r.id, user: r.user, currency: r.currency, amount: r.amount, nonce: r.nonce,
      target: r.target, die1: r.die1, die2: r.die2, sum: r.sum,
      multiplier: r.multiplier, payout: r.payout, won: r.won, createdAt: r.createdAt,
      fairness: r.seed && {
        seedId: r.seed.id,
        serverSeed: r.seed.serverSeed,
        serverSeedHash: r.seed.serverSeedHash,
        clientSeed: r.seed.clientSeed,
        active: r.seed.active,
        rotatedAt: r.seed.rotatedAt
      }
    })
  },

  roulette: {
    label: 'Roulette',
    model: 'rouletteSpin',
    include: { seed: true, user: { select: { id: true, email: true, username: true } } },
    orderBy: { createdAt: 'desc' },
    toListItem: (r) => ({
      id: r.id, user: r.user, currency: r.currency, result: r.result,
      totalStake: r.totalStake, totalPayout: r.totalPayout, createdAt: r.createdAt
    }),
    toDetail: (r) => ({
      id: r.id, user: r.user, currency: r.currency, nonce: r.nonce, result: r.result,
      totalStake: r.totalStake, totalPayout: r.totalPayout, bets: r.bets, createdAt: r.createdAt,
      fairness: r.seed && {
        seedId: r.seed.id,
        serverSeed: r.seed.serverSeed,
        serverSeedHash: r.seed.serverSeedHash,
        clientSeed: r.seed.clientSeed,
        active: r.seed.active,
        rotatedAt: r.seed.rotatedAt
      }
    })
  },

  blackjack: {
    label: 'Blackjack',
    model: 'blackjackRound',
    include: { shoe: true, user: { select: { id: true, email: true, username: true } } },
    orderBy: { createdAt: 'desc' },
    toListItem: (r) => ({
      id: r.id, user: r.user, currency: r.currency, status: r.status,
      totalPayout: r.totalPayout, createdAt: r.createdAt, settledAt: r.settledAt
    }),
    toDetail: (r) => ({
      id: r.id, user: r.user, currency: r.currency, status: r.status,
      dealerCards: r.dealerCards, hands: r.hands, totalPayout: r.totalPayout,
      createdAt: r.createdAt, settledAt: r.settledAt,
      fairness: r.shoe && {
        shoeId: r.shoe.id,
        serverSeed: r.shoe.serverSeed,
        serverSeedHash: r.shoe.serverSeedHash,
        clientSeed: r.shoe.clientSeed,
        shoeNonce: r.shoe.shoeNonce,
        cardOrder: r.shoe.cardOrder,
        cursor: r.shoe.cursor,
        active: r.shoe.active,
        revealedAt: r.shoe.revealedAt
      }
    })
  },

  slots: {
    label: 'Slot Machine',
    model: 'slotsSpin',
    include: { seed: true, user: { select: { id: true, email: true, username: true } } },
    orderBy: { createdAt: 'desc' },
    toListItem: (r) => ({
      id: r.id, user: r.user, currency: r.currency, betPerLine: r.betPerLine,
      totalBet: r.totalBet, totalPayout: r.totalPayout, freeSpinsAwarded: r.freeSpinsAwarded, createdAt: r.createdAt
    }),
    toDetail: (r) => ({
      id: r.id, user: r.user, currency: r.currency, nonce: r.nonce, betPerLine: r.betPerLine,
      totalBet: r.totalBet, totalPayout: r.totalPayout, freeSpinsAwarded: r.freeSpinsAwarded,
      spins: r.spins, createdAt: r.createdAt,
      fairness: r.seed && {
        seedId: r.seed.id,
        serverSeed: r.seed.serverSeed,
        serverSeedHash: r.seed.serverSeedHash,
        clientSeed: r.seed.clientSeed,
        active: r.seed.active,
        rotatedAt: r.seed.rotatedAt
      }
    })
  },

  'anubis-wrath': {
    label: 'Anubis Wrath',
    model: 'anubisSpin',
    include: { seed: true, user: { select: { id: true, email: true, username: true } } },
    orderBy: { createdAt: 'desc' },
    toListItem: (r) => ({
      id: r.id, user: r.user, currency: r.currency, betAmount: r.betAmount,
      totalPayout: r.totalPayout, freeSpinsAwarded: r.freeSpinsAwarded, createdAt: r.createdAt
    }),
    toDetail: (r) => ({
      id: r.id, user: r.user, currency: r.currency, nonce: r.nonce, betAmount: r.betAmount,
      totalPayout: r.totalPayout, freeSpinsAwarded: r.freeSpinsAwarded, spins: r.spins, createdAt: r.createdAt,
      fairness: r.seed && {
        seedId: r.seed.id,
        serverSeed: r.seed.serverSeed,
        serverSeedHash: r.seed.serverSeedHash,
        clientSeed: r.seed.clientSeed,
        active: r.seed.active,
        rotatedAt: r.seed.rotatedAt
      }
    })
  },

  'burning-ice': {
    label: 'Burning Ice',
    model: 'burningIceSpin',
    include: { seed: true, user: { select: { id: true, email: true, username: true } } },
    orderBy: { createdAt: 'desc' },
    toListItem: (r) => ({
      id: r.id, user: r.user, currency: r.currency, betAmount: r.betAmount,
      totalPayout: r.totalPayout, bonusTriggered: r.bonusTriggered, createdAt: r.createdAt
    }),
    toDetail: (r) => ({
      id: r.id, user: r.user, currency: r.currency, nonce: r.nonce, betAmount: r.betAmount,
      totalPayout: r.totalPayout, bonusTriggered: r.bonusTriggered, grid: r.grid, bonusSteps: r.bonusSteps,
      createdAt: r.createdAt,
      fairness: r.seed && {
        seedId: r.seed.id,
        serverSeed: r.seed.serverSeed,
        serverSeedHash: r.seed.serverSeedHash,
        clientSeed: r.seed.clientSeed,
        active: r.seed.active,
        rotatedAt: r.seed.rotatedAt
      }
    })
  }
};

const getGameKeys = (req, res) => {
  res.json({
    games: Object.entries(GAMES).map(([key, g]) => ({ key, label: g.label }))
  });
};

const getRounds = async (req, res) => {
  try {
    const { gameKey } = req.params;
    const game = GAMES[gameKey];
    if (!game) return res.status(404).json({ error: 'Unknown Originals game' });

    const { userId, search, page = 1, limit = 50 } = req.query;
    const where = {};
    if (userId) where.userId = userId;
    if (search) {
      where.user = {
        OR: [
          { email: { contains: search, mode: 'insensitive' } },
          { username: { contains: search, mode: 'insensitive' } }
        ]
      };
    }

    const delegate = prisma[game.model];
    const total = await delegate.count({ where });
    const rows = await delegate.findMany({
      where,
      include: game.include,
      orderBy: game.orderBy,
      skip: (parseInt(page) - 1) * parseInt(limit),
      take: parseInt(limit)
    });

    res.json({
      rounds: rows.map(game.toListItem),
      pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) }
    });
  } catch (error) {
    console.error('Get Originals rounds error:', error);
    res.status(500).json({ error: 'Failed to load round history' });
  }
};

const getRound = async (req, res) => {
  try {
    const { gameKey, roundId } = req.params;
    const game = GAMES[gameKey];
    if (!game) return res.status(404).json({ error: 'Unknown Originals game' });

    const delegate = prisma[game.model];
    const row = await delegate.findUnique({
      where: { id: roundId },
      include: { ...game.include, user: { select: { id: true, email: true, username: true } } }
    });

    if (!row) return res.status(404).json({ error: 'Round not found' });

    res.json({ round: game.toDetail(row) });
  } catch (error) {
    console.error('Get Originals round detail error:', error);
    res.status(500).json({ error: 'Failed to load round detail' });
  }
};

module.exports = { getGameKeys, getRounds, getRound };
