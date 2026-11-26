import { Controller, Post } from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';
import { ApiFootballSyncService } from './api-football-sync.service';
import { OddsSyncService } from './odds-sync.service';
import { SportsDataIoSyncService } from './sportsdata-io-sync.service';

@Controller('admin/sync')
export class MarketEngineController {
  constructor(
    private readonly afSync: ApiFootballSyncService,
    private readonly oddsSync: OddsSyncService,
    private readonly sdioSync: SportsDataIoSyncService,
  ) {}

  @Public()
  @Post('af')
  async triggerAfSync() {
    this.afSync.syncAll().catch(() => {}); // fire-and-forget
    return { message: 'API-Football sync triggered' };
  }

  @Public()
  @Post('odds')
  async triggerOddsSync() {
    this.oddsSync.syncAll().catch(() => {}); // fire-and-forget
    return { message: 'Odds sync triggered' };
  }

  @Public()
  @Post('sdio')
  async triggerSdioSync() {
    this.sdioSync.syncAll().catch(() => {}); // fire-and-forget
    return { message: 'SportsDataIO sync triggered' };
  }
}
