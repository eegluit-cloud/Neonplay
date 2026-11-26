import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { RedisService } from '../redis/redis.service';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor(private readonly redis: RedisService) {
    // Only enable query logging in development to avoid leaking sensitive data
    const isProduction = process.env.NODE_ENV === 'production';
    super({
      log: isProduction
        ? [
            { emit: 'stdout', level: 'warn' },
            { emit: 'stdout', level: 'error' },
          ]
        : [
            { emit: 'event', level: 'query' },
            { emit: 'stdout', level: 'info' },
            { emit: 'stdout', level: 'warn' },
            { emit: 'stdout', level: 'error' },
          ],
    });

    // Push a live event for every Transaction row created anywhere in the
    // app (bets, wins, deposits, bonuses, admin adjustments, ...) so the
    // player's Game History / Transactions tabs can update without a
    // manual refresh. One middleware here covers every current and future
    // call site instead of publishing at each of them individually.
    this.$use(async (params, next) => {
      const result = await next(params);

      if (params.model === 'Transaction' && params.action === 'create' && result) {
        this.redis
          .publish('transaction:created', {
            userId: result.userId,
            id: result.id,
            type: result.type,
            category: result.category,
            amount: result.amount,
            currency: result.currency,
            createdAt: result.createdAt,
          })
          .catch((err) => this.logger.warn(`Failed to publish transaction:created: ${err}`));
      }

      return result;
    });
  }

  async onModuleInit() {
    await this.$connect();
    this.logger.log('Prisma connected to database');
  }

  async onModuleDestroy() {
    await this.$disconnect();
    this.logger.log('Prisma disconnected from database');
  }

  async cleanDatabase() {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('cleanDatabase is not allowed in production');
    }

    // Delete in correct order to respect foreign key constraints
    const models = Object.keys(this).filter(
      (key) => !key.startsWith('_') && !key.startsWith('$'),
    );

    return Promise.all(
      models.map((modelKey) => {
        const model = (this as any)[modelKey];
        if (model && typeof model.deleteMany === 'function') {
          return model.deleteMany();
        }
        return Promise.resolve();
      }),
    );
  }
}
