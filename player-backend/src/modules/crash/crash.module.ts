import { Module } from '@nestjs/common';
import { CrashService } from './crash.service';
import { RNGService } from './rng.service';
import { CrashGateway } from '../../websockets/gateways/crash.gateway';
import { WalletModule } from '../wallet/wallet.module';

@Module({
  imports: [WalletModule],
  providers: [CrashService, RNGService, CrashGateway],
  exports: [CrashService],
})
export class CrashModule {}
