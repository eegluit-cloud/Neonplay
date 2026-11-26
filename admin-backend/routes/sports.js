const express = require('express');
const { body } = require('express-validator');
const { validate } = require('../middleware/validate');
const { authenticateAdmin, requireRole, logAction } = require('../middleware/auth');
const sportsController = require('../controllers/sportsController');

const router = express.Router();

router.use(authenticateAdmin);

// Sports
router.get('/sports', sportsController.getSports);
router.post('/sports', requireRole('super_admin', 'manager'), logAction('create_sport', 'sport'), [
  body('name').notEmpty().withMessage('Name required'),
  body('slug').notEmpty().matches(/^[a-z0-9-]+$/).withMessage('Invalid slug format'),
  validate
], sportsController.createSport);
router.put('/sports/:sportId', requireRole('super_admin', 'manager'), logAction('update_sport', 'sport'), sportsController.updateSport);
router.delete('/sports/:sportId', requireRole('super_admin', 'manager'), logAction('delete_sport', 'sport'), sportsController.deleteSport);

// Leagues
router.get('/leagues', sportsController.getLeagues);
router.post('/leagues', requireRole('super_admin', 'manager'), logAction('create_league', 'league'), [
  body('sportId').notEmpty().withMessage('sportId required'),
  body('name').notEmpty().withMessage('Name required'),
  body('slug').notEmpty().matches(/^[a-z0-9-]+$/).withMessage('Invalid slug format'),
  validate
], sportsController.createLeague);
router.put('/leagues/:leagueId', requireRole('super_admin', 'manager'), logAction('update_league', 'league'), sportsController.updateLeague);
router.delete('/leagues/:leagueId', requireRole('super_admin', 'manager'), logAction('delete_league', 'league'), sportsController.deleteLeague);

// Teams
router.get('/teams', sportsController.getTeams);
router.post('/teams', requireRole('super_admin', 'manager'), logAction('create_team', 'team'), [
  body('sportId').notEmpty().withMessage('sportId required'),
  body('name').notEmpty().withMessage('Name required'),
  body('slug').notEmpty().matches(/^[a-z0-9-]+$/).withMessage('Invalid slug format'),
  validate
], sportsController.createTeam);
router.put('/teams/:teamId', requireRole('super_admin', 'manager'), logAction('update_team', 'team'), sportsController.updateTeam);
router.delete('/teams/:teamId', requireRole('super_admin', 'manager'), logAction('delete_team', 'team'), sportsController.deleteTeam);

// Matches
router.get('/matches', sportsController.getMatches);
router.get('/matches/:matchId', sportsController.getMatch);
router.post('/matches', requireRole('super_admin', 'manager'), logAction('create_match', 'match'), [
  body('sportId').notEmpty().withMessage('sportId required'),
  body('leagueId').notEmpty().withMessage('leagueId required'),
  body('homeTeamId').notEmpty().withMessage('homeTeamId required'),
  body('awayTeamId').notEmpty().withMessage('awayTeamId required'),
  body('scheduledAt').notEmpty().withMessage('scheduledAt required'),
  validate
], sportsController.createMatch);
router.put('/matches/:matchId', requireRole('super_admin', 'manager'), logAction('update_match', 'match'), sportsController.updateMatch);
router.delete('/matches/:matchId', requireRole('super_admin', 'manager'), logAction('delete_match', 'match'), sportsController.deleteMatch);

router.post('/matches/:matchId/settle', requireRole('super_admin', 'manager'), logAction('settle_match', 'match'), [
  body('homeScore').isInt({ min: 0 }).withMessage('homeScore must be a non-negative integer'),
  body('awayScore').isInt({ min: 0 }).withMessage('awayScore must be a non-negative integer'),
  body('result').isIn(['home', 'draw', 'away']).withMessage('result must be home, draw, or away'),
  validate
], sportsController.settleMatch);

router.post('/matches/:matchId/void', requireRole('super_admin', 'manager'), logAction('void_match', 'match'), sportsController.voidMatch);

// Markets & Odds
router.post('/matches/:matchId/markets', requireRole('super_admin', 'manager'), logAction('create_market', 'market'), [
  body('type').notEmpty().withMessage('type required'),
  body('name').notEmpty().withMessage('name required'),
  body('odds').isArray({ min: 1 }).withMessage('odds must be a non-empty array'),
  validate
], sportsController.createMarket);
router.put('/markets/:marketId', requireRole('super_admin', 'manager'), logAction('update_market', 'market'), sportsController.updateMarket);
router.delete('/markets/:marketId', requireRole('super_admin', 'manager'), logAction('delete_market', 'market'), sportsController.deleteMarket);
router.post('/markets/:marketId/odds', requireRole('super_admin', 'manager'), logAction('create_odd', 'odd'), [
  body('selection').notEmpty().withMessage('selection required'),
  body('value').isFloat({ min: 1.01 }).withMessage('value must be a number >= 1.01'),
  validate
], sportsController.createOdd);
router.put('/odds/:oddId', requireRole('super_admin', 'manager'), logAction('update_odd', 'odd'), sportsController.updateOdd);
router.delete('/odds/:oddId', requireRole('super_admin', 'manager'), logAction('delete_odd', 'odd'), sportsController.deleteOdd);

// Bets
router.get('/bets', sportsController.getBets);
router.post('/bets/:betId/settle', requireRole('super_admin', 'manager'), logAction('override_settle_bet', 'bet'), [
  body('status').isIn(['won', 'lost', 'void']).withMessage('status must be won, lost, or void'),
  validate
], sportsController.overrideSettleBet);

module.exports = router;
