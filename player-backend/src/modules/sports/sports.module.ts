import { Module, forwardRef } from '@nestjs/common';
import { SportsController } from './sports.controller';
import { SportsService } from './sports.service';
import { WalletModule } from '../wallet/wallet.module';
import { RiskEngineModule } from '../risk-engine/risk-engine.module';

@Module({
  imports: [WalletModule, forwardRef(() => RiskEngineModule)],
  controllers: [SportsController],
  providers: [SportsService],
  exports: [SportsService],
})
export class SportsModule {}
