import { Controller, Get, Post, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { DiceService } from './dice.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Currency } from '../../shared/types';

@ApiTags('Dice')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth('JWT-auth')
@Controller('dice')
export class DiceController {
  constructor(private readonly dice: DiceService) {}

  @Get('seed')
  @ApiOperation({ summary: 'Get active provably-fair seed info' })
  getSeed(@CurrentUser('id') userId: string) {
    return this.dice.getSeed(userId);
  }

  @Post('seed/rotate')
  @ApiOperation({ summary: 'Reveal current seed and rotate to a new one' })
  rotateSeed(@CurrentUser('id') userId: string, @Body() body: { clientSeed?: string }) {
    return this.dice.rotateSeed(userId, body?.clientSeed);
  }

  @Post('bet')
  @ApiOperation({ summary: 'Place a dice bet' })
  placeBet(
    @CurrentUser('id') userId: string,
    @Body() body: { amount: number; currency: Currency; target: number },
  ) {
    return this.dice.placeBet(userId, body.amount, body.currency, body.target);
  }

  @Get('history')
  @ApiOperation({ summary: 'Get recent dice bet history' })
  getHistory(@CurrentUser('id') userId: string, @Query('limit') limit?: string) {
    return this.dice.getHistory(userId, limit ? parseInt(limit, 10) : undefined);
  }
}
