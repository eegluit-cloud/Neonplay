import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  ConnectedSocket,
  MessageBody,
  OnGatewayInit,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger, UseGuards } from '@nestjs/common';
import { CrashService } from '../../modules/crash/crash.service';

@WebSocketGateway({
  cors: { origin: process.env.FRONTEND_URL || 'http://localhost:5173', credentials: true },
  namespace: '/crash',
})
export class CrashGateway implements OnGatewayInit {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(CrashGateway.name);

  constructor(private readonly crash: CrashService) {}

  afterInit() {
    // Wire service callbacks → broadcast to all connected clients
    this.crash.onWaiting = (state) => {
      this.server.emit('crash:waiting', state);
    };

    this.crash.onRunning = (state) => {
      this.server.emit('crash:running', state);
    };

    this.crash.onTick = (multiplier, elapsed) => {
      this.server.emit('crash:tick', { multiplier, elapsed });
    };

    this.crash.onCrashed = (crashPoint, serverSeed, bets) => {
      this.server.emit('crash:crashed', { crashPoint, serverSeed, bets });
    };

    this.crash.onCashout = (bet) => {
      this.server.emit('crash:cashout', bet);
    };

    // Start the game loop
    this.crash.startGameLoop().catch(err =>
      this.logger.error('Failed to start crash game loop', err),
    );
  }

  handleConnection(client: Socket) {
    // Send current state to newly connected client
    client.emit('crash:state', this.crash.getState());
  }

  @SubscribeMessage('crash:place_bet')
  async handlePlaceBet(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { userId: string; username: string; amount: number; currency: string; autoCashout?: number },
  ) {
    try {
      const bet = await this.crash.placeBet(
        data.userId,
        data.username,
        data.amount,
        data.currency as any,
        data.autoCashout,
      );
      // Broadcast new bet to all clients
      this.server.emit('crash:bet_placed', bet);
      return { ok: true, bet };
    } catch (err: any) {
      return { ok: false, error: err.message };
    }
  }

  @SubscribeMessage('crash:cashout')
  async handleCashout(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { userId: string },
  ) {
    try {
      const bet = await this.crash.cashout(data.userId);
      return { ok: true, bet };
    } catch (err: any) {
      return { ok: false, error: err.message };
    }
  }

  @SubscribeMessage('crash:history')
  async handleHistory() {
    const history = await this.crash.getHistory();
    return { ok: true, history };
  }
}
