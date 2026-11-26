const prisma = require('../lib/prisma');
const { invalidateSportsCache } = require('../lib/redis');
const { redis } = require('../lib/redis');

const balanceField = (currency) => `${(currency || 'USD').toLowerCase()}Balance`;

// ============================================
// SPORTS
// ============================================

const getSports = async (req, res) => {
  try {
    const sports = await prisma.sport.findMany({
      include: {
        _count: { select: { leagues: true, matches: true } }
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }]
    });

    res.json({
      sports: sports.map(s => ({
        id: s.id,
        name: s.name,
        slug: s.slug,
        iconKey: s.iconKey,
        sortOrder: s.sortOrder,
        status: s.isActive ? 'active' : 'inactive',
        leagueCount: s._count.leagues,
        matchCount: s._count.matches
      }))
    });
  } catch (error) {
    console.error('Get sports error:', error);
    res.status(500).json({ error: 'Failed to load sports' });
  }
};

const createSport = async (req, res) => {
  try {
    const { name, slug, iconKey, sortOrder } = req.body;
    const sport = await prisma.sport.create({
      data: { name, slug, iconKey, sortOrder: sortOrder || 0, isActive: true }
    });
    await invalidateSportsCache();
    res.status(201).json({ message: 'Sport created', sport });
  } catch (error) {
    console.error('Create sport error:', error);
    if (error.code === 'P2002') return res.status(400).json({ error: 'Sport slug already exists' });
    res.status(500).json({ error: 'Failed to create sport' });
  }
};

const updateSport = async (req, res) => {
  try {
    const { sportId } = req.params;
    const { name, iconKey, sortOrder, status } = req.body;

    const data = {};
    if (name !== undefined) data.name = name;
    if (iconKey !== undefined) data.iconKey = iconKey;
    if (sortOrder !== undefined) data.sortOrder = sortOrder;
    if (status !== undefined) data.isActive = status === 'active';

    await prisma.sport.update({ where: { id: sportId }, data });
    await invalidateSportsCache();
    res.json({ message: 'Sport updated' });
  } catch (error) {
    console.error('Update sport error:', error);
    if (error.code === 'P2025') return res.status(404).json({ error: 'Sport not found' });
    res.status(500).json({ error: 'Failed to update sport' });
  }
};

const deleteSport = async (req, res) => {
  try {
    const { sportId } = req.params;
    await prisma.sport.delete({ where: { id: sportId } });
    await invalidateSportsCache();
    res.json({ message: 'Sport deleted' });
  } catch (error) {
    console.error('Delete sport error:', error);
    if (error.code === 'P2025') return res.status(404).json({ error: 'Sport not found' });
    if (error.code === 'P2003') return res.status(400).json({ error: 'Sport has leagues, teams, or matches — remove those first' });
    res.status(500).json({ error: 'Failed to delete sport' });
  }
};

// ============================================
// LEAGUES
// ============================================

const getLeagues = async (req, res) => {
  try {
    const { sportId } = req.query;
    const where = {};
    if (sportId) where.sportId = sportId;

    const leagues = await prisma.league.findMany({
      where,
      include: { sport: true, _count: { select: { matches: true } } },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }]
    });

    res.json({
      leagues: leagues.map(l => ({
        id: l.id,
        name: l.name,
        slug: l.slug,
        sportId: l.sportId,
        sportName: l.sport?.name,
        country: l.country,
        countryFlag: l.countryFlag,
        logoUrl: l.logoUrl,
        sortOrder: l.sortOrder,
        status: l.isActive ? 'active' : 'inactive',
        matchCount: l._count.matches
      }))
    });
  } catch (error) {
    console.error('Get leagues error:', error);
    res.status(500).json({ error: 'Failed to load leagues' });
  }
};

const createLeague = async (req, res) => {
  try {
    const { sportId, name, slug, country, countryFlag, logoUrl, sortOrder } = req.body;
    const league = await prisma.league.create({
      data: { sportId, name, slug, country, countryFlag, logoUrl, sortOrder: sortOrder || 0, isActive: true }
    });
    await invalidateSportsCache();
    res.status(201).json({ message: 'League created', league });
  } catch (error) {
    console.error('Create league error:', error);
    if (error.code === 'P2002') return res.status(400).json({ error: 'League slug already exists' });
    res.status(500).json({ error: 'Failed to create league' });
  }
};

const updateLeague = async (req, res) => {
  try {
    const { leagueId } = req.params;
    const { name, country, countryFlag, logoUrl, sortOrder, status } = req.body;

    const data = {};
    if (name !== undefined) data.name = name;
    if (country !== undefined) data.country = country;
    if (countryFlag !== undefined) data.countryFlag = countryFlag;
    if (logoUrl !== undefined) data.logoUrl = logoUrl;
    if (sortOrder !== undefined) data.sortOrder = sortOrder;
    if (status !== undefined) data.isActive = status === 'active';

    await prisma.league.update({ where: { id: leagueId }, data });
    await invalidateSportsCache();
    res.json({ message: 'League updated' });
  } catch (error) {
    console.error('Update league error:', error);
    if (error.code === 'P2025') return res.status(404).json({ error: 'League not found' });
    res.status(500).json({ error: 'Failed to update league' });
  }
};

const deleteLeague = async (req, res) => {
  try {
    const { leagueId } = req.params;
    await prisma.league.delete({ where: { id: leagueId } });
    await invalidateSportsCache();
    res.json({ message: 'League deleted' });
  } catch (error) {
    console.error('Delete league error:', error);
    if (error.code === 'P2025') return res.status(404).json({ error: 'League not found' });
    if (error.code === 'P2003') return res.status(400).json({ error: 'League has matches — remove those first' });
    res.status(500).json({ error: 'Failed to delete league' });
  }
};

// ============================================
// TEAMS
// ============================================

const getTeams = async (req, res) => {
  try {
    const { sportId, search } = req.query;
    const where = {};
    if (sportId) where.sportId = sportId;
    if (search) where.name = { contains: search, mode: 'insensitive' };

    const teams = await prisma.team.findMany({
      where,
      include: { sport: true },
      orderBy: { name: 'asc' },
      take: 200
    });

    res.json({
      teams: teams.map(t => ({
        id: t.id,
        name: t.name,
        shortName: t.shortName,
        slug: t.slug,
        sportId: t.sportId,
        sportName: t.sport?.name,
        logoUrl: t.logoUrl,
        country: t.country
      }))
    });
  } catch (error) {
    console.error('Get teams error:', error);
    res.status(500).json({ error: 'Failed to load teams' });
  }
};

const createTeam = async (req, res) => {
  try {
    const { sportId, name, shortName, slug, logoUrl, country } = req.body;
    const team = await prisma.team.create({
      data: { sportId, name, shortName, slug, logoUrl, country }
    });
    res.status(201).json({ message: 'Team created', team });
  } catch (error) {
    console.error('Create team error:', error);
    if (error.code === 'P2002') return res.status(400).json({ error: 'Team slug already exists' });
    res.status(500).json({ error: 'Failed to create team' });
  }
};

const updateTeam = async (req, res) => {
  try {
    const { teamId } = req.params;
    const { name, shortName, logoUrl, country } = req.body;

    const data = {};
    if (name !== undefined) data.name = name;
    if (shortName !== undefined) data.shortName = shortName;
    if (logoUrl !== undefined) data.logoUrl = logoUrl;
    if (country !== undefined) data.country = country;

    await prisma.team.update({ where: { id: teamId }, data });
    res.json({ message: 'Team updated' });
  } catch (error) {
    console.error('Update team error:', error);
    if (error.code === 'P2025') return res.status(404).json({ error: 'Team not found' });
    res.status(500).json({ error: 'Failed to update team' });
  }
};

const deleteTeam = async (req, res) => {
  try {
    const { teamId } = req.params;
    await prisma.team.delete({ where: { id: teamId } });
    res.json({ message: 'Team deleted' });
  } catch (error) {
    console.error('Delete team error:', error);
    if (error.code === 'P2025') return res.status(404).json({ error: 'Team not found' });
    if (error.code === 'P2003') return res.status(400).json({ error: 'Team has matches — remove those first' });
    res.status(500).json({ error: 'Failed to delete team' });
  }
};

// ============================================
// MATCHES
// ============================================

const getMatches = async (req, res) => {
  try {
    const { search, sportId, leagueId, status, page = 1, limit = 50 } = req.query;

    const where = {};
    if (sportId) where.sportId = sportId;
    if (leagueId) where.leagueId = leagueId;
    if (status) where.status = status;
    if (search) {
      where.OR = [
        { homeTeam: { name: { contains: search, mode: 'insensitive' } } },
        { awayTeam: { name: { contains: search, mode: 'insensitive' } } }
      ];
    }

    const total = await prisma.match.count({ where });
    const matches = await prisma.match.findMany({
      where,
      include: {
        sport: true,
        league: true,
        homeTeam: true,
        awayTeam: true,
        _count: { select: { markets: true, betSelections: true } }
      },
      orderBy: { scheduledAt: 'desc' },
      skip: (parseInt(page) - 1) * parseInt(limit),
      take: parseInt(limit)
    });

    res.json({
      matches: matches.map(m => ({
        id: m.id,
        sportId: m.sportId,
        sportName: m.sport?.name,
        leagueId: m.leagueId,
        leagueName: m.league?.name,
        homeTeam: { id: m.homeTeam.id, name: m.homeTeam.name, logoUrl: m.homeTeam.logoUrl },
        awayTeam: { id: m.awayTeam.id, name: m.awayTeam.name, logoUrl: m.awayTeam.logoUrl },
        scheduledAt: m.scheduledAt,
        status: m.status,
        homeScore: m.homeScore,
        awayScore: m.awayScore,
        liveMinute: m.liveMinute,
        livePeriod: m.livePeriod,
        result: m.result,
        isFeatured: m.isFeatured,
        marketCount: m._count.markets,
        betSelectionCount: m._count.betSelections
      })),
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / parseInt(limit))
      }
    });
  } catch (error) {
    console.error('Get matches error:', error);
    res.status(500).json({ error: 'Failed to load matches' });
  }
};

const getMatch = async (req, res) => {
  try {
    const { matchId } = req.params;
    const match = await prisma.match.findUnique({
      where: { id: matchId },
      include: {
        sport: true,
        league: true,
        homeTeam: true,
        awayTeam: true,
        markets: { include: { odds: true }, orderBy: { createdAt: 'asc' } }
      }
    });

    if (!match) return res.status(404).json({ error: 'Match not found' });

    const pendingCount = await prisma.betSelection.count({ where: { matchId, status: 'pending' } });

    res.json({
      match: {
        id: match.id,
        sportId: match.sportId,
        sportName: match.sport?.name,
        leagueId: match.leagueId,
        leagueName: match.league?.name,
        homeTeam: { id: match.homeTeam.id, name: match.homeTeam.name, logoUrl: match.homeTeam.logoUrl },
        awayTeam: { id: match.awayTeam.id, name: match.awayTeam.name, logoUrl: match.awayTeam.logoUrl },
        scheduledAt: match.scheduledAt,
        startedAt: match.startedAt,
        endedAt: match.endedAt,
        status: match.status,
        homeScore: match.homeScore,
        awayScore: match.awayScore,
        liveMinute: match.liveMinute,
        livePeriod: match.livePeriod,
        result: match.result,
        isFeatured: match.isFeatured,
        pendingSelections: pendingCount,
        markets: match.markets.map(mk => ({
          id: mk.id,
          type: mk.type,
          name: mk.name,
          line: mk.line ? Number(mk.line) : null,
          isActive: mk.isActive,
          isSuspended: mk.isSuspended,
          odds: mk.odds.map(o => ({
            id: o.id,
            selection: o.selection,
            value: Number(o.value),
            isActive: o.isActive
          }))
        }))
      }
    });
  } catch (error) {
    console.error('Get match error:', error);
    res.status(500).json({ error: 'Failed to load match' });
  }
};

const createMatch = async (req, res) => {
  try {
    const { sportId, leagueId, homeTeamId, awayTeamId, scheduledAt, isFeatured } = req.body;

    if (homeTeamId === awayTeamId) {
      return res.status(400).json({ error: 'Home and away team must be different' });
    }

    const match = await prisma.match.create({
      data: {
        sportId,
        leagueId,
        homeTeamId,
        awayTeamId,
        scheduledAt: new Date(scheduledAt),
        status: 'upcoming',
        isFeatured: !!isFeatured
      }
    });

    await invalidateSportsCache(match.id);
    res.status(201).json({ message: 'Match created', match });
  } catch (error) {
    console.error('Create match error:', error);
    res.status(500).json({ error: 'Failed to create match' });
  }
};

const updateMatch = async (req, res) => {
  try {
    const { matchId } = req.params;
    const { scheduledAt, status, homeScore, awayScore, liveMinute, livePeriod, isFeatured } = req.body;

    const data = {};
    if (scheduledAt !== undefined) data.scheduledAt = new Date(scheduledAt);
    if (status !== undefined) data.status = status;
    if (homeScore !== undefined) data.homeScore = homeScore === null ? null : parseInt(homeScore);
    if (awayScore !== undefined) data.awayScore = awayScore === null ? null : parseInt(awayScore);
    if (liveMinute !== undefined) data.liveMinute = liveMinute === null ? null : parseInt(liveMinute);
    if (livePeriod !== undefined) data.livePeriod = livePeriod;
    if (isFeatured !== undefined) data.isFeatured = isFeatured;
    if (status === 'live' && !data.startedAt) data.startedAt = new Date();

    await prisma.match.update({ where: { id: matchId }, data });
    await invalidateSportsCache(matchId);
    res.json({ message: 'Match updated' });
  } catch (error) {
    console.error('Update match error:', error);
    if (error.code === 'P2025') return res.status(404).json({ error: 'Match not found' });
    res.status(500).json({ error: 'Failed to update match' });
  }
};

const deleteMatch = async (req, res) => {
  try {
    const { matchId } = req.params;
    const pendingCount = await prisma.betSelection.count({ where: { matchId, status: 'pending' } });
    if (pendingCount > 0) {
      return res.status(400).json({ error: 'Match has pending bet selections — void or settle it first' });
    }
    await prisma.match.delete({ where: { id: matchId } });
    await invalidateSportsCache(matchId);
    res.json({ message: 'Match deleted' });
  } catch (error) {
    console.error('Delete match error:', error);
    if (error.code === 'P2025') return res.status(404).json({ error: 'Match not found' });
    res.status(500).json({ error: 'Failed to delete match' });
  }
};

// ============================================
// MARKETS & ODDS
// ============================================

const createMarket = async (req, res) => {
  try {
    const { matchId } = req.params;
    const { type, name, line, odds } = req.body;

    if (!Array.isArray(odds) || odds.length === 0) {
      return res.status(400).json({ error: 'At least one odd selection is required' });
    }

    const market = await prisma.market.create({
      data: {
        matchId,
        type,
        name,
        line: line !== undefined && line !== null && line !== '' ? parseFloat(line) : null,
        isActive: true,
        isSuspended: false,
        odds: {
          create: odds.map(o => ({ selection: o.selection, value: parseFloat(o.value), isActive: true }))
        }
      },
      include: { odds: true }
    });

    await invalidateSportsCache(matchId);
    res.status(201).json({ message: 'Market created', market });
  } catch (error) {
    console.error('Create market error:', error);
    res.status(500).json({ error: 'Failed to create market' });
  }
};

const updateMarket = async (req, res) => {
  try {
    const { marketId } = req.params;
    const { name, line, isActive, isSuspended } = req.body;

    const data = {};
    if (name !== undefined) data.name = name;
    if (line !== undefined) data.line = line === null || line === '' ? null : parseFloat(line);
    if (isActive !== undefined) data.isActive = isActive;
    if (isSuspended !== undefined) data.isSuspended = isSuspended;

    const market = await prisma.market.update({ where: { id: marketId }, data });
    await invalidateSportsCache(market.matchId);
    res.json({ message: 'Market updated' });
  } catch (error) {
    console.error('Update market error:', error);
    if (error.code === 'P2025') return res.status(404).json({ error: 'Market not found' });
    res.status(500).json({ error: 'Failed to update market' });
  }
};

const deleteMarket = async (req, res) => {
  try {
    const { marketId } = req.params;
    const market = await prisma.market.findUnique({ where: { id: marketId } });
    if (!market) return res.status(404).json({ error: 'Market not found' });

    const pendingCount = await prisma.betSelection.count({ where: { marketId, status: 'pending' } });
    if (pendingCount > 0) {
      return res.status(400).json({ error: 'Market has pending bet selections — cannot delete' });
    }

    await prisma.market.delete({ where: { id: marketId } });
    await invalidateSportsCache(market.matchId);
    res.json({ message: 'Market deleted' });
  } catch (error) {
    console.error('Delete market error:', error);
    res.status(500).json({ error: 'Failed to delete market' });
  }
};

const createOdd = async (req, res) => {
  try {
    const { marketId } = req.params;
    const { selection, value } = req.body;

    const market = await prisma.market.findUnique({ where: { id: marketId } });
    if (!market) return res.status(404).json({ error: 'Market not found' });

    const odd = await prisma.odd.create({
      data: { marketId, selection, value: parseFloat(value), isActive: true }
    });

    await invalidateSportsCache(market.matchId);
    res.status(201).json({ message: 'Odd added', odd });
  } catch (error) {
    console.error('Create odd error:', error);
    res.status(500).json({ error: 'Failed to add odd' });
  }
};

const updateOdd = async (req, res) => {
  try {
    const { oddId } = req.params;
    const { value, isActive } = req.body;

    const data = {};
    if (value !== undefined) data.value = parseFloat(value);
    if (isActive !== undefined) data.isActive = isActive;

    const odd = await prisma.odd.update({
      where: { id: oddId },
      data,
      include: { market: true }
    });

    await invalidateSportsCache(odd.market.matchId);
    res.json({ message: 'Odd updated' });
  } catch (error) {
    console.error('Update odd error:', error);
    if (error.code === 'P2025') return res.status(404).json({ error: 'Odd not found' });
    res.status(500).json({ error: 'Failed to update odd' });
  }
};

const deleteOdd = async (req, res) => {
  try {
    const { oddId } = req.params;
    const odd = await prisma.odd.findUnique({ where: { id: oddId }, include: { market: true } });
    if (!odd) return res.status(404).json({ error: 'Odd not found' });

    const pendingCount = await prisma.betSelection.count({ where: { oddId, status: 'pending' } });
    if (pendingCount > 0) {
      return res.status(400).json({ error: 'Odd has pending bet selections — cannot delete' });
    }

    await prisma.odd.delete({ where: { id: oddId } });
    await invalidateSportsCache(odd.market.matchId);
    res.json({ message: 'Odd deleted' });
  } catch (error) {
    console.error('Delete odd error:', error);
    res.status(500).json({ error: 'Failed to delete odd' });
  }
};

// ============================================
// SETTLEMENT
// Ported from player-backend SportsService (updateMatchResult /
// settlePendingBetsForMatch / determineSelectionOutcome / checkAndSettleBet)
// so admin-backend can trigger the exact same settlement math directly
// against the shared database.
// ============================================

const determineSelectionOutcome = (selection, match) => {
  const market = selection.odd.market;
  const marketType = market.type;
  const userSelection = selection.selection;
  const matchResult = match.result;
  const homeScore = match.homeScore ?? 0;
  const awayScore = match.awayScore ?? 0;
  const totalGoals = homeScore + awayScore;

  if (['cancelled', 'postponed'].includes(match.status)) return 'void';

  switch (marketType) {
    case '1x2':
      return userSelection === matchResult ? 'won' : 'lost';

    case 'over_under': {
      const ouLine = market.line ? Number(market.line) : 2.5;
      if (userSelection === 'over') return totalGoals > ouLine ? 'won' : 'lost';
      return totalGoals < ouLine ? 'won' : 'lost';
    }

    case 'btts':
    case 'both_score': {
      const bothScored = homeScore > 0 && awayScore > 0;
      if (userSelection === 'yes') return bothScored ? 'won' : 'lost';
      return bothScored ? 'lost' : 'won';
    }

    case 'draw_no_bet':
      if (matchResult === 'draw') return 'void';
      return userSelection === matchResult ? 'won' : 'lost';

    case 'team_total_home': {
      const line = market.line ? Number(market.line) : 0;
      if (homeScore === line) return 'void';
      if (userSelection === 'over') return homeScore > line ? 'won' : 'lost';
      return homeScore < line ? 'won' : 'lost';
    }

    case 'team_total_away': {
      const line = market.line ? Number(market.line) : 0;
      if (awayScore === line) return 'void';
      if (userSelection === 'over') return awayScore > line ? 'won' : 'lost';
      return awayScore < line ? 'won' : 'lost';
    }

    case 'double_chance':
      if (userSelection === '1x') return matchResult === 'home' || matchResult === 'draw' ? 'won' : 'lost';
      if (userSelection === 'x2') return matchResult === 'draw' || matchResult === 'away' ? 'won' : 'lost';
      if (userSelection === '12') return matchResult === 'home' || matchResult === 'away' ? 'won' : 'lost';
      return 'void';

    case 'handicap': {
      const handicapLine = market.line ? Number(market.line) : 0;
      let adjHome = homeScore;
      let adjAway = awayScore;
      if (userSelection === 'home') adjHome += handicapLine;
      else adjAway -= handicapLine;

      if (adjHome > adjAway) return userSelection === 'home' ? 'won' : 'lost';
      if (adjHome < adjAway) return userSelection === 'away' ? 'won' : 'lost';
      return 'void';
    }

    case 'correct_score':
      return userSelection === `${homeScore}-${awayScore}` ? 'won' : 'lost';

    case 'odd_even': {
      const isEven = totalGoals % 2 === 0;
      if (userSelection === 'even') return isEven ? 'won' : 'lost';
      return isEven ? 'lost' : 'won';
    }

    default:
      return 'void';
  }
};

const processWinnings = async (userId, betId, amount, currency) => {
  const wallet = await prisma.wallet.findUnique({ where: { userId }, select: { id: true } });
  if (!wallet) return;

  const field = balanceField(currency);

  await prisma.$transaction(async (tx) => {
    const snap = await tx.wallet.findUniqueOrThrow({ where: { id: wallet.id } });
    const before = Number(snap[field] || 0);
    const after = before + amount;

    await tx.transaction.create({
      data: {
        userId,
        walletId: wallet.id,
        type: 'sport_win',
        category: 'sportsbook',
        currency,
        amount,
        usdcAmount: amount,
        exchangeRate: 1,
        balanceBefore: before,
        balanceAfter: after,
        referenceType: 'bet',
        referenceId: betId,
        status: 'completed',
        metadata: { type: 'bet_settlement', settledByAdmin: true }
      }
    });

    await tx.wallet.update({
      where: { id: wallet.id },
      data: { [field]: { increment: amount }, lifetimeWon: { increment: amount }, version: { increment: 1 } }
    });
  });

  const updated = await prisma.wallet.findUnique({ where: { id: wallet.id } });
  await redis.publish('wallet:balance_updated', JSON.stringify({
    userId,
    currency,
    balance: Number(updated[field]).toString()
  }));
};

const checkAndSettleBet = async (betId) => {
  const bet = await prisma.bet.findUnique({ where: { id: betId }, include: { selections: true } });
  if (!bet || bet.status !== 'pending') return;

  const allSettled = bet.selections.every(s => s.status !== 'pending');
  if (!allSettled) return;

  const hasLoss = bet.selections.some(s => s.status === 'lost');
  const allVoid = bet.selections.every(s => s.status === 'void');

  let betStatus;
  let actualWin = 0;

  if (allVoid) {
    betStatus = 'void';
    actualWin = Number(bet.stake);
  } else if (hasLoss) {
    betStatus = 'lost';
    actualWin = 0;
  } else {
    betStatus = 'won';
    const wonSelections = bet.selections.filter(s => s.status === 'won');
    if (bet.type === 'single') {
      actualWin = Number(bet.stake) * Number(bet.totalOdds);
    } else {
      let adjustedOdds = 1;
      for (const s of wonSelections) adjustedOdds *= Number(s.oddsAtPlacement);
      actualWin = Number(bet.stake) * adjustedOdds;
    }
  }

  await prisma.bet.update({
    where: { id: betId },
    data: { status: betStatus, actualWin, settledAt: new Date() }
  });

  if (actualWin > 0) {
    await processWinnings(bet.userId, bet.id, actualWin, bet.currency);
  }

  try {
    await prisma.notification.create({
      data: {
        userId: bet.userId,
        type: 'bet',
        title: betStatus === 'won' ? 'You Won!' : betStatus === 'void' ? 'Bet Voided' : 'Bet Settled',
        message: betStatus === 'won'
          ? `Congratulations! Your bet won ${actualWin.toFixed(2)}!`
          : betStatus === 'void'
            ? `Your bet has been voided. ${actualWin.toFixed(2)} has been refunded.`
            : 'Your bet was not successful. Better luck next time!',
        data: { betId, status: betStatus, amount: String(actualWin) }
      }
    });
  } catch (err) {
    console.error('Failed to send settlement notification:', err);
  }
};

const settlePendingBetsForMatch = async (matchId) => {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    include: { markets: { include: { odds: true } } }
  });

  if (!match || match.status !== 'finished' || !match.result) return 0;

  const pendingSelections = await prisma.betSelection.findMany({
    where: { matchId, status: 'pending' },
    include: { bet: true, odd: { include: { market: true } } }
  });

  let settledCount = 0;
  for (const selection of pendingSelections) {
    const outcome = determineSelectionOutcome(selection, match);
    await prisma.betSelection.update({
      where: { id: selection.id },
      data: { status: outcome, settledAt: new Date() }
    });
    settledCount++;
    await checkAndSettleBet(selection.betId);
  }

  return settledCount;
};

const settleMatch = async (req, res) => {
  try {
    const { matchId } = req.params;
    const { homeScore, awayScore, result } = req.body;

    if (!['home', 'draw', 'away'].includes(result)) {
      return res.status(400).json({ error: 'result must be home, draw, or away' });
    }

    const match = await prisma.match.findUnique({ where: { id: matchId } });
    if (!match) return res.status(404).json({ error: 'Match not found' });
    if (match.status === 'finished') {
      return res.status(400).json({ error: 'Match is already finished' });
    }

    await prisma.match.update({
      where: { id: matchId },
      data: {
        status: 'finished',
        homeScore: parseInt(homeScore),
        awayScore: parseInt(awayScore),
        result,
        endedAt: new Date()
      }
    });

    await prisma.market.updateMany({ where: { matchId }, data: { isActive: false, isSuspended: true } });

    const settledCount = await settlePendingBetsForMatch(matchId);
    await invalidateSportsCache(matchId);

    res.json({ message: `Match settled, ${settledCount} bet selections resolved`, settled: settledCount });
  } catch (error) {
    console.error('Settle match error:', error);
    res.status(500).json({ error: 'Failed to settle match' });
  }
};

const voidMatch = async (req, res) => {
  try {
    const { matchId } = req.params;
    const match = await prisma.match.findUnique({ where: { id: matchId } });
    if (!match) return res.status(404).json({ error: 'Match not found' });

    await prisma.match.update({
      where: { id: matchId },
      data: { status: 'cancelled', endedAt: new Date() }
    });
    await prisma.market.updateMany({ where: { matchId }, data: { isActive: false, isSuspended: true } });

    const pendingSelections = await prisma.betSelection.findMany({
      where: { matchId, status: 'pending' },
      include: { bet: true }
    });

    let voidedCount = 0;
    for (const selection of pendingSelections) {
      await prisma.betSelection.update({
        where: { id: selection.id },
        data: { status: 'void', settledAt: new Date() }
      });
      voidedCount++;
      await checkAndSettleBet(selection.betId);
    }

    await invalidateSportsCache(matchId);
    res.json({ message: `Match voided, ${voidedCount} bet selections refunded`, voided: voidedCount });
  } catch (error) {
    console.error('Void match error:', error);
    res.status(500).json({ error: 'Failed to void match' });
  }
};

// ============================================
// BETS (admin view + manual override)
// ============================================

const getBets = async (req, res) => {
  try {
    const { status, userId, matchId, search, page = 1, limit = 50 } = req.query;

    const where = {};
    if (status) where.status = status;
    if (userId) where.userId = userId;
    if (matchId) where.selections = { some: { matchId } };
    if (search) {
      where.user = {
        OR: [
          { email: { contains: search, mode: 'insensitive' } },
          { username: { contains: search, mode: 'insensitive' } }
        ]
      };
    }

    const total = await prisma.bet.count({ where });
    const bets = await prisma.bet.findMany({
      where,
      include: {
        user: { select: { id: true, email: true, username: true } },
        selections: {
          include: {
            match: { include: { homeTeam: true, awayTeam: true } },
            odd: true
          }
        }
      },
      orderBy: { placedAt: 'desc' },
      skip: (parseInt(page) - 1) * parseInt(limit),
      take: parseInt(limit)
    });

    res.json({
      bets: bets.map(b => ({
        id: b.id,
        type: b.type,
        currency: b.currency,
        stake: Number(b.stake),
        potentialWin: Number(b.potentialWin),
        actualWin: b.actualWin !== null ? Number(b.actualWin) : null,
        totalOdds: Number(b.totalOdds),
        status: b.status,
        placedAt: b.placedAt,
        settledAt: b.settledAt,
        user: b.user,
        selections: b.selections.map(s => ({
          id: s.id,
          matchLabel: s.match ? `${s.match.homeTeam.name} vs ${s.match.awayTeam.name}` : null,
          selection: s.selection,
          oddsAtPlacement: Number(s.oddsAtPlacement),
          status: s.status
        }))
      })),
      pagination: { page: parseInt(page), limit: parseInt(limit), total, pages: Math.ceil(total / parseInt(limit)) }
    });
  } catch (error) {
    console.error('Get bets error:', error);
    res.status(500).json({ error: 'Failed to load bets' });
  }
};

const overrideSettleBet = async (req, res) => {
  try {
    const { betId } = req.params;
    const { status, actualWin } = req.body;

    if (!['won', 'lost', 'void'].includes(status)) {
      return res.status(400).json({ error: 'status must be won, lost, or void' });
    }

    const bet = await prisma.bet.findUnique({ where: { id: betId }, include: { selections: true } });
    if (!bet) return res.status(404).json({ error: 'Bet not found' });
    if (bet.status !== 'pending') {
      return res.status(400).json({ error: `Bet is already settled as ${bet.status}` });
    }

    const finalWin = status === 'lost' ? 0
      : (actualWin !== undefined ? parseFloat(actualWin) : (status === 'void' ? Number(bet.stake) : Number(bet.stake) * Number(bet.totalOdds)));

    await prisma.$transaction(
      bet.selections
        .filter(s => s.status === 'pending')
        .map(s => prisma.betSelection.update({
          where: { id: s.id },
          data: { status, settledAt: new Date() }
        }))
    );

    await prisma.bet.update({
      where: { id: betId },
      data: { status, actualWin: finalWin, settledAt: new Date() }
    });

    if (finalWin > 0) {
      await processWinnings(bet.userId, bet.id, finalWin, bet.currency);
    }

    res.json({ message: `Bet manually settled as ${status}`, actualWin: finalWin });
  } catch (error) {
    console.error('Override settle bet error:', error);
    res.status(500).json({ error: 'Failed to settle bet' });
  }
};

module.exports = {
  getSports, createSport, updateSport, deleteSport,
  getLeagues, createLeague, updateLeague, deleteLeague,
  getTeams, createTeam, updateTeam, deleteTeam,
  getMatches, getMatch, createMatch, updateMatch, deleteMatch,
  createMarket, updateMarket, deleteMarket,
  createOdd, updateOdd, deleteOdd,
  settleMatch, voidMatch,
  getBets, overrideSettleBet
};
