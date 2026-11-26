import { Controller, Get, Post, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { SlotsService } from './slots.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Currency } from '../../shared/types';

@ApiTags('Slots')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth('JWT-auth')
@Controller('slots')
export class SlotsController {
  constructor(private readonly slots: SlotsService) {}

  @Get('seed')
  @ApiOperation({ summary: 'Get active provably-fair seed info' })
  getSeed(@CurrentUser('id') userId: string) {
    return this.slots.getSeed(userId);
  }

  @Post('seed/rotate')
  @ApiOperation({ summary: 'Reveal current seed and rotate to a new one' })
  rotateSeed(@CurrentUser('id') userId: string, @Body() body: { clientSeed?: string }) {
    return this.slots.rotateSeed(userId, body?.clientSeed);
  }

  @Post('spin')
  @ApiOperation({ summary: 'Spin the reels (resolves any triggered free spins atomically)' })
  spin(
    @CurrentUser('id') userId: string,
    @Body() body: { currency: Currency; betPerLine: number },
  ) {
    return this.slots.spin(userId, body.currency, body.betPerLine);
  }

  @Get('history')
  @ApiOperation({ summary: 'Get recent slots spin history' })
  getHistory(@CurrentUser('id') userId: string, @Query('limit') limit?: string) {
    return this.slots.getHistory(userId, limit ? parseInt(limit, 10) : undefined);
  }
}
