import { Controller, Get, Post, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { RouletteService, RouletteBetInput } from './roulette.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Currency } from '../../shared/types';

@ApiTags('Roulette')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth('JWT-auth')
@Controller('roulette')
export class RouletteController {
  constructor(private readonly roulette: RouletteService) {}

  @Get('seed')
  @ApiOperation({ summary: 'Get active provably-fair seed info' })
  getSeed(@CurrentUser('id') userId: string) {
    return this.roulette.getSeed(userId);
  }

  @Post('seed/rotate')
  @ApiOperation({ summary: 'Reveal current seed and rotate to a new one' })
  rotateSeed(@CurrentUser('id') userId: string, @Body() body: { clientSeed?: string }) {
    return this.roulette.rotateSeed(userId, body?.clientSeed);
  }

  @Post('spin')
  @ApiOperation({ summary: 'Spin the wheel with one or more bets' })
  spin(
    @CurrentUser('id') userId: string,
    @Body() body: { currency: Currency; bets: RouletteBetInput[] },
  ) {
    return this.roulette.spin(userId, body.currency, body.bets);
  }

  @Get('history')
  @ApiOperation({ summary: 'Get recent roulette spin history' })
  getHistory(@CurrentUser('id') userId: string, @Query('limit') limit?: string) {
    return this.roulette.getHistory(userId, limit ? parseInt(limit, 10) : undefined);
  }
}
