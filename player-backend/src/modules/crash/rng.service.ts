import { Injectable } from '@nestjs/common';
import * as crypto from 'crypto';

@Injectable()
export class RNGService {
  generateServerSeed(): string {
    return crypto.randomBytes(32).toString('hex');
  }

  hashServerSeed(serverSeed: string): string {
    return crypto.createHash('sha256').update(serverSeed).digest('hex');
  }

  generateClientSeed(): string {
    return crypto.randomBytes(8).toString('hex');
  }

  /**
   * Provably fair crash point derivation.
   * House edge: ~1% (every 100th result is forced to 1.00x via the modulo check).
   */
  generateCrashPoint(serverSeed: string, clientSeed: string, nonce: number): number {
    const hmac = crypto.createHmac('sha256', serverSeed);
    hmac.update(`${clientSeed}-${nonce}`);
    const hash = hmac.digest('hex');

    const n = parseInt(hash.slice(0, 8), 16); // 0 – 0xFFFFFFFF

    if (n % 100 === 0) return 1.00; // instant crash — house edge

    const MAX = 0xffffffff;
    const raw = Math.floor((MAX / (MAX - n)) * 99) / 100;
    return Math.max(1.00, raw);
  }
}
