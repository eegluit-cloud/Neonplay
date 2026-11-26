import { Controller, Get, Post, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { BurningIceService } from './burning-ice.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Currency } from '../../shared/types';

@ApiTags('Burning Ice')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth('JWT-auth')
@Controller('burning-ice')
export class BurningIceController {
  constructor(private readonly burningIce: BurningIceService) {}

  @Get('seed')
  @ApiOperation({ summary: 'Get active provably-fair seed info' })
  getSeed(@CurrentUser('id') userId: string) {
    return this.burningIce.getSeed(userId);
  }

  @Post('seed/rotate')
  @ApiOperation({ summary: 'Reveal current seed and rotate to a new one' })
  rotateSeed(@CurrentUser('id') userId: string, @Body() body: { clientSeed?: string }) {
    return this.burningIce.rotateSeed(userId, body?.clientSeed);
  }

  @Post('spin')
  @ApiOperation({ summary: 'Spin the grid (resolves any hold-and-win bonus atomically)' })
  spin(@CurrentUser('id') userId: string, @Body() body: { currency: Currency; betAmount: number }) {
    return this.burningIce.spin(userId, body.currency, body.betAmount);
  }

  @Get('history')
  @ApiOperation({ summary: 'Get recent spin history' })
  getHistory(@CurrentUser('id') userId: string, @Query('limit') limit?: string) {
    return this.burningIce.getHistory(userId, limit ? parseInt(limit, 10) : undefined);
  }
}
