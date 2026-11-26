import { Module } from '@nestjs/common';
import { RiskEngineService } from './risk-engine.service';
import { MarketEngineModule } from '../market-engine/market-engine.module';

@Module({
  imports: [MarketEngineModule],
  providers: [RiskEngineService],
  exports: [RiskEngineService],
})
export class RiskEngineModule {}
