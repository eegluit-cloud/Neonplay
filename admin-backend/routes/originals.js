const express = require('express');
const { authenticateAdmin } = require('../middleware/auth');
const originalsController = require('../controllers/originalsController');

const router = express.Router();

router.use(authenticateAdmin);

router.get('/games', originalsController.getGameKeys);
router.get('/:gameKey/rounds', originalsController.getRounds);
router.get('/:gameKey/rounds/:roundId', originalsController.getRound);

module.exports = router;
