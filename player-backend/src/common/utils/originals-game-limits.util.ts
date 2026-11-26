import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma/prisma.service';

/**
 * Originals games (crash, dice, roulette, blackjack, slot-machine,
 * anubis-wrath, burning-ice) each have a matching `Game` row (by slug) that
 * the admin Casino Manager can enable/disable and set bet limits on. Fails
 * open (no Game row found) so a missing seed never blocks play.
 */
export async function enforceOriginalsGameLimits(
  prisma: PrismaService,
  slug: string,
  amount: number,
): Promise<void> {
  const game = await prisma.game.findUnique({
    where: { slug },
    select: { isActive: true, minBet: true, maxBet: true },
  });

  if (!game) return;

  if (!game.isActive) {
    throw new BadRequestException('This game is currently unavailable');
  }
  if (game.minBet !== null && amount < Number(game.minBet)) {
    throw new BadRequestException(`Minimum bet is ${Number(game.minBet)}`);
  }
  if (game.maxBet !== null && amount > Number(game.maxBet)) {
    throw new BadRequestException(`Maximum bet is ${Number(game.maxBet)}`);
  }
}
