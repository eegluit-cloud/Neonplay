import { Controller, Get, Post, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { BlackjackService } from './blackjack.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Currency } from '../../shared/types';

@ApiTags('Blackjack')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth('JWT-auth')
@Controller('blackjack')
export class BlackjackController {
  constructor(private readonly blackjack: BlackjackService) {}

  @Get('seed')
  @ApiOperation({ summary: 'Get active shoe provably-fair info' })
  getSeed(@CurrentUser('id') userId: string) {
    return this.blackjack.getSeed(userId);
  }

  @Post('seed/rotate')
  @ApiOperation({ summary: 'Reveal current shoe and start a fresh one' })
  rotateSeed(@CurrentUser('id') userId: string, @Body() body: { clientSeed?: string }) {
    return this.blackjack.rotateSeed(userId, body?.clientSeed);
  }

  @Get('round/active')
  @ApiOperation({ summary: 'Get the current in-progress round, if any' })
  getActiveRound(@CurrentUser('id') userId: string) {
    return this.blackjack.getActiveRound(userId);
  }

  @Post('deal')
  @ApiOperation({ summary: 'Start a new round' })
  deal(@CurrentUser('id') userId: string, @Body() body: { amount: number; currency: Currency }) {
    return this.blackjack.deal(userId, body.amount, body.currency);
  }

  @Post('action')
  @ApiOperation({ summary: 'Hit, stand, double, or split a hand' })
  action(
    @CurrentUser('id') userId: string,
    @Body() body: { roundId: string; handIndex: number; action: 'hit' | 'stand' | 'double' | 'split' },
  ) {
    return this.blackjack.action(userId, body.roundId, body.handIndex, body.action);
  }

  @Get('history')
  @ApiOperation({ summary: 'Get recent blackjack round history' })
  getHistory(@CurrentUser('id') userId: string, @Query('limit') limit?: string) {
    return this.blackjack.getHistory(userId, limit ? parseInt(limit, 10) : undefined);
  }
}
