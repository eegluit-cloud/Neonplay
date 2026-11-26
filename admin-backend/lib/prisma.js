const { PrismaClient } = require('@prisma/client');
const { redis } = require('./redis');

// Use the Prisma client from the player-backend
const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
});

// Push a live event for every Transaction row admin-backend creates (manual
// adjustments, bet overrides, settlement refunds, ...) so the player's
// Game History / Transactions tabs pick it up without a manual refresh —
// mirrors the same middleware on player-backend's Prisma client.
prisma.$use(async (params, next) => {
  const result = await next(params);

  if (params.model === 'Transaction' && params.action === 'create' && result) {
    redis.publish('transaction:created', JSON.stringify({
      userId: result.userId,
      id: result.id,
      type: result.type,
      category: result.category,
      amount: result.amount,
      currency: result.currency,
      createdAt: result.createdAt,
    })).catch((err) => console.error('Failed to publish transaction:created:', err));
  }

  return result;
});

// Handle connection errors
prisma.$connect()
  .then(() => console.log('Admin backend connected to PostgreSQL via Prisma'))
  .catch((err) => {
    console.error('Admin backend Prisma connection error:', err);
    process.exit(1);
  });

// Graceful shutdown
process.on('beforeExit', async () => {
  await prisma.$disconnect();
});

module.exports = prisma;
