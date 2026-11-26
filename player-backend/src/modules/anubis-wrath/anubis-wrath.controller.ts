import { Controller, Get, Post, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AnubisWrathService } from './anubis-wrath.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Currency } from '../../shared/types';

@ApiTags('Anubis Wrath')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth('JWT-auth')
@Controller('anubis-wrath')
export class AnubisWrathController {
  constructor(private readonly anubis: AnubisWrathService) {}

  @Get('seed')
  @ApiOperation({ summary: 'Get active provably-fair seed info' })
  getSeed(@CurrentUser('id') userId: string) {
    return this.anubis.getSeed(userId);
  }

  @Post('seed/rotate')
  @ApiOperation({ summary: 'Reveal current seed and rotate to a new one' })
  rotateSeed(@CurrentUser('id') userId: string, @Body() body: { clientSeed?: string }) {
    return this.anubis.rotateSeed(userId, body?.clientSeed);
  }

  @Post('spin')
  @ApiOperation({ summary: 'Spin the reels (resolves any triggered free spins atomically)' })
  spin(@CurrentUser('id') userId: string, @Body() body: { currency: Currency; betAmount: number }) {
    return this.anubis.spin(userId, body.currency, body.betAmount);
  }

  @Get('history')
  @ApiOperation({ summary: 'Get recent spin history' })
  getHistory(@CurrentUser('id') userId: string, @Query('limit') limit?: string) {
    return this.anubis.getHistory(userId, limit ? parseInt(limit, 10) : undefined);
  }
}
