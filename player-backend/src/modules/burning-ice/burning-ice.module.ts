import { Module } from '@nestjs/common';
import { BurningIceService } from './burning-ice.service';
import { BurningIceController } from './burning-ice.controller';
import { WalletModule } from '../wallet/wallet.module';

@Module({
  imports: [WalletModule],
  controllers: [BurningIceController],
  providers: [BurningIceService],
})
export class BurningIceModule {}
