import { Module } from '@nestjs/common';
import { BlackjackService } from './blackjack.service';
import { BlackjackController } from './blackjack.controller';
import { WalletModule } from '../wallet/wallet.module';

@Module({
  imports: [WalletModule],
  controllers: [BlackjackController],
  providers: [BlackjackService],
})
export class BlackjackModule {}
