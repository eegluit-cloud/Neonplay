import { Module, forwardRef } from '@nestjs/common';
import { OddsApiService } from './odds-api.service';
import { OddsSyncService } from './odds-sync.service';
import { ScoreSyncService } from './score-sync.service';
import { MarketEngineService } from './market-engine.service';
import { ApiFootballService } from './api-football.service';
import { ApiFootballSyncService } from './api-football-sync.service';
import { SportsDataIoService } from './sportsdata-io.service';
import { SportsDataIoSyncService } from './sportsdata-io-sync.service';
import { MarketEngineController } from './market-engine.controller';
import { SportsModule } from '../sports/sports.module';
import { WebsocketsModule } from '../../websockets/websockets.module';

@Module({
  imports: [forwardRef(() => SportsModule), WebsocketsModule],
  controllers: [MarketEngineController],
  providers: [
    OddsApiService,
    MarketEngineService,
    OddsSyncService,
    ScoreSyncService,
    ApiFootballService,
    ApiFootballSyncService,
    SportsDataIoService,
    SportsDataIoSyncService,
  ],
  exports: [MarketEngineService, OddsApiService, ApiFootballService, ApiFootballSyncService, SportsDataIoService],
})
export class MarketEngineModule {}
