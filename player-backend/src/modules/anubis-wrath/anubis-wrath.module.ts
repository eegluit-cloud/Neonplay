import { Module } from '@nestjs/common';
import { AnubisWrathService } from './anubis-wrath.service';
import { AnubisWrathController } from './anubis-wrath.controller';
import { WalletModule } from '../wallet/wallet.module';

@Module({
  imports: [WalletModule],
  controllers: [AnubisWrathController],
  providers: [AnubisWrathService],
})
export class AnubisWrathModule {}
