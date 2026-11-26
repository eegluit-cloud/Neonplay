import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { slotsApi } from '@/lib/api';
import { Header } from '@/components/Header';
import { Sidebar } from '@/components/Sidebar';
import { useSidebar } from '@/hooks/useSidebar';
import { LoginModal } from '@/components/LoginModal';
import { RegisterModal } from '@/components/RegisterModal';
import { MobileBottomNav } from '@/components/MobileBottomNav';
import { RefreshCw, Mic, MicOff } from 'lucide-react';

import { useTranslation } from 'react-i18next';
// ── Symbols ──────────────────────────────────────────────────────────────────

type SlotSymbol = 'cherry' | 'lemon' | 'grape' | 'bell' | 'star' | 'seven' | 'diamond' | 'wild' | 'scatter';

const SYMBOL_EMOJI: Record<SlotSymbol, string> = {
  cherry: '🍒', lemon: '🍋', grape: '🍇', bell: '🔔', star: '⭐', seven: '7️⃣', diamond: '💎', wild: '🃏', scatter: '💰',
};
const ALL_SYMBOLS: SlotSymbol[] = ['cherry', 'lemon', 'grape', 'bell', 'star', 'seven', 'diamond', 'wild', 'scatter'];

const PAYTABLE: Record<Exclude<SlotSymbol, 'scatter'>, Record<3 | 4 | 5, number>> = {
  cherry: { 3: 1, 4: 2, 5: 5 },
  lemon: { 3: 1, 4: 2, 5: 5 },
  grape: { 3: 1.5, 4: 3, 5: 8 },
  bell: { 3: 2, 4: 5, 5: 15 },
  star: { 3: 2.5, 4: 6, 5: 20 },
  seven: { 3: 5, 4: 15, 5: 50 },
  diamond: { 3: 8, 4: 25, 5: 100 },
  wild: { 3: 10, 4: 30, 5: 150 },
};
const SCATTER_PAYTABLE: Record<3 | 4 | 5, number> = { 3: 2, 4: 10, 5: 50 };
const FREE_SPINS_TABLE: Record<3 | 4 | 5, number> = { 3: 8, 4: 12, 5: 20 };
const LINE_COUNT = 20;

const IDLE_GRID: SlotSymbol[][] = [
  ['cherry', 'bell', 'star'],
  ['lemon', 'seven', 'grape'],
  ['bell', 'diamond', 'cherry'],
  ['star', 'lemon', 'wild'],
  ['grape', 'cherry', 'bell'],
];

function randomSymbol(): SlotSymbol {
  return ALL_SYMBOLS[Math.floor(Math.random() * ALL_SYMBOLS.length)];
}

// Each reel is rendered as a tall strip of fixed-height cells inside a 3-cell-tall
// overflow:hidden window. Spinning = translateY-ing the strip so it visibly scrolls,
// landing on the real result as the last 3 cells — not a random per-frame symbol swap.
const CELL_SIZE = 72;
const STRIP_FILLER_COUNT = 20;
const STRIP_LENGTH = STRIP_FILLER_COUNT + 3;
const REST_Y = -(STRIP_LENGTH - 3) * CELL_SIZE;

function buildStripSymbols(final: SlotSymbol[]): SlotSymbol[] {
  return [...Array.from({ length: STRIP_FILLER_COUNT }, randomSymbol), ...final];
}

// ── Sound (Web Audio API — no external assets) ──────────────────────────────

function playTone(ctx: AudioContext, freq: number, duration: number, type: OscillatorType = 'sine', peak = 0.12, delay = 0) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  const now = ctx.currentTime + delay;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peak, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.05);
}

function playWin(ctx: AudioContext) {
  playTone(ctx, 660, 0.15);
  playTone(ctx, 880, 0.2, 'sine', 0.12, 0.09);
}

function playBonus(ctx: AudioContext) {
  playTone(ctx, 523, 0.15, 'sine', 0.15);
  playTone(ctx, 659, 0.15, 'sine', 0.15, 0.12);
  playTone(ctx, 784, 0.25, 'sine', 0.15, 0.24);
}

function playReelStop(ctx: AudioContext) {
  playTone(ctx, 300, 0.06, 'square', 0.06);
}

// ── Voice commentary (Web Speech API, French — no external assets) ──────────

let cachedFrenchVoice: SpeechSynthesisVoice | null | undefined;

function pickFrenchVoice(): SpeechSynthesisVoice | null {
  if (cachedFrenchVoice !== undefined) return cachedFrenchVoice;
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) return null;
  cachedFrenchVoice = voices.find(v => v.lang?.toLowerCase().startsWith('fr')) ?? null;
  return cachedFrenchVoice;
}

function warmupVoices() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  if (window.speechSynthesis.getVoices().length > 0) { pickFrenchVoice(); return; }
  window.speechSynthesis.addEventListener('voiceschanged', () => pickFrenchVoice(), { once: true });
}

function speakLine(text: string, enabled: boolean): Promise<void> {
  return new Promise(resolve => {
    if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) { resolve(); return; }
    const utter = new SpeechSynthesisUtterance(text);
    const voice = pickFrenchVoice();
    if (voice) { utter.voice = voice; utter.lang = voice.lang; }
    utter.rate = 1.05;
    utter.pitch = 0.95;
    utter.volume = 0.9;
    utter.onend = () => resolve();
    utter.onerror = () => resolve();
    window.speechSynthesis.speak(utter);
  });
}

function wait(ms: number): Promise<void> {
  return new Promise(resolve => window.setTimeout(resolve, ms));
}

// ── Types ────────────────────────────────────────────────────────────────────

interface LineWin { line: number; symbol: SlotSymbol; count: number; payout: number; positions: [number, number][]; }
interface SlotSpinResult {
  grid: SlotSymbol[][];
  lineWins: LineWin[];
  scatterCount: number;
  scatterPayout: number;
  freeSpinsAwarded: number;
  isFreeSpin: boolean;
  payout: number;
}
interface SeedInfo { serverSeedHash: string; clientSeed: string; nonce: number; }
interface SpinHistoryItem { id: string; net: number; }

export default function Slots() {
  const { t } = useTranslation();
  const { user, wallet } = useAuth();
  const { sidebarOpen, toggleSidebar } = useSidebar();
  const [signInOpen, setSignInOpen] = useState(false);
  const [signUpOpen, setSignUpOpen] = useState(false);

  const [betPerLine, setBetPerLine] = useState('1');
  const [isSpinning, setIsSpinning] = useState(false);
  const [betError, setBetError] = useState<string | null>(null);

  const reelStripRefs = useRef<(HTMLDivElement | null)[]>([null, null, null, null, null]);
  const [winningPositions, setWinningPositions] = useState<Set<string>>(new Set());
  const [spinLabel, setSpinLabel] = useState<string | null>(null);
  const [freeSpinsTotal, setFreeSpinsTotal] = useState(0);
  const [lastTotalPayout, setLastTotalPayout] = useState<number | null>(null);
  const [history, setHistory] = useState<SpinHistoryItem[]>([]);

  const [seedInfo, setSeedInfo] = useState<SeedInfo | null>(null);
  const [revealed, setRevealed] = useState<{ serverSeed: string; serverSeedHash: string } | null>(null);

  const [commentary, setCommentary] = useState('Placez votre mise et lancez les rouleaux.');
  const [commentaryKey, setCommentaryKey] = useState(0);
  const [voiceEnabled, setVoiceEnabled] = useState(() => localStorage.getItem('slots_voice_enabled') !== 'false');
  const voiceEnabledRef = useRef(voiceEnabled);
  useEffect(() => {
    voiceEnabledRef.current = voiceEnabled;
    localStorage.setItem('slots_voice_enabled', String(voiceEnabled));
  }, [voiceEnabled]);
  useEffect(() => { warmupVoices(); }, []);

  const say = (text: string): Promise<void> => {
    setCommentary(text);
    setCommentaryKey(k => k + 1);
    return speakLine(text, voiceEnabledRef.current);
  };

  const currency = wallet?.primaryCurrency ?? 'USDT';
  const balance = wallet ? (wallet.balances as any)[currency] ?? 0 : 0;
  const totalBet = (parseFloat(betPerLine) || 0) * LINE_COUNT;

  const audioCtxRef = useRef<AudioContext | null>(null);
  const getAudioCtx = () => {
    if (!audioCtxRef.current) {
      const Ctor = window.AudioContext || (window as any).webkitAudioContext;
      audioCtxRef.current = new Ctor();
    }
    if (audioCtxRef.current.state === 'suspended') audioCtxRef.current.resume();
    return audioCtxRef.current;
  };

  useEffect(() => {
    if (!user) return;
    slotsApi.getSeed().then(res => setSeedInfo(res.data)).catch(() => { /* seed created on first spin */ });
  }, [user]);

  // Position each reel strip at rest (showing the idle grid) before first paint —
  // avoids a flash of filler symbols on load.
  useLayoutEffect(() => {
    for (let reel = 0; reel < 5; reel++) {
      const stripEl = reelStripRefs.current[reel];
      if (!stripEl) continue;
      const symbols = buildStripSymbols(IDLE_GRID[reel]);
      for (let i = 0; i < STRIP_LENGTH; i++) {
        const cell = stripEl.children[i] as HTMLElement | undefined;
        if (cell) cell.textContent = SYMBOL_EMOJI[symbols[i]];
      }
      stripEl.style.transition = 'none';
      stripEl.style.transform = `translateY(${REST_Y}px)`;
    }
  }, []);

  // Scrolls each reel's strip downward-revealing motion (translateY) to land on the real
  // result, staggering each reel's stop time left-to-right like a physical machine.
  const animateReelSpin = (finalGrid: SlotSymbol[][]): Promise<void> => {
    return new Promise(resolve => {
      let completed = 0;
      const total = 5;
      const finishOne = () => { completed++; if (completed === total) resolve(); };

      for (let reel = 0; reel < 5; reel++) {
        const stripEl = reelStripRefs.current[reel];
        if (!stripEl) { finishOne(); continue; }

        const symbols = buildStripSymbols(finalGrid[reel]);
        for (let i = 0; i < STRIP_LENGTH; i++) {
          const cell = stripEl.children[i] as HTMLElement | undefined;
          if (cell) cell.textContent = SYMBOL_EMOJI[symbols[i]];
        }

        // Snap back to the top instantly, then animate down to reveal the result —
        // force a reflow between the two so the browser doesn't collapse them into one.
        stripEl.style.transition = 'none';
        stripEl.style.transform = 'translateY(0px)';
        void stripEl.offsetHeight;

        const duration = 900 + reel * 150;
        requestAnimationFrame(() => {
          stripEl.style.transition = `transform ${duration}ms cubic-bezier(0.17, 0.67, 0.3, 1)`;
          stripEl.style.transform = `translateY(${REST_Y}px)`;
        });

        window.setTimeout(() => {
          try { playReelStop(getAudioCtx()); } catch { /* audio unavailable */ }
          finishOne();
        }, duration + 20);
      }
    });
  };

  const handleSpin = async () => {
    if (!user) { setSignInOpen(true); return; }
    const bpl = parseFloat(betPerLine);
    if (isNaN(bpl) || bpl <= 0) return;
    if (bpl * LINE_COUNT > balance) { setBetError('Insufficient balance'); return; }

    setBetError(null);
    setIsSpinning(true);
    setLastTotalPayout(null);
    setWinningPositions(new Set());
    setSpinLabel(null);
    say('Bonne chance !');

    try {
      const res = await slotsApi.spin({ currency, betPerLine: bpl });
      const data: { spins: SlotSpinResult[]; totalPayout: number; nonce: number; serverSeedHash: string; clientSeed: string; id: string } = res.data;
      setSeedInfo(prev => prev ? { ...prev, nonce: data.nonce + 1 } : prev);

      const totalCascadeSpins = data.spins.length;
      for (let i = 0; i < totalCascadeSpins; i++) {
        const spin = data.spins[i];
        if (spin.isFreeSpin) {
          setSpinLabel(`Tour gratuit ${i} / ${totalCascadeSpins - 1}`);
        } else {
          setSpinLabel(null);
        }

        setWinningPositions(new Set());
        await animateReelSpin(spin.grid);

        const positions = new Set<string>();
        spin.lineWins.forEach(lw => lw.positions.forEach(([r, c]) => positions.add(`${r},${c}`)));
        setWinningPositions(positions);

        if (spin.scatterCount >= 3) {
          setFreeSpinsTotal(t => t + spin.freeSpinsAwarded);
          try { playBonus(getAudioCtx()); } catch { /* audio unavailable */ }
          await say(`${spin.scatterCount} symboles Scatter ! ${spin.freeSpinsAwarded} tours gratuits !`);
        } else if (spin.payout > 0) {
          try { playWin(getAudioCtx()); } catch { /* audio unavailable */ }
          await wait(700);
        } else {
          await wait(400);
        }
      }

      setLastTotalPayout(data.totalPayout);
      setHistory(h => [{ id: data.id, net: data.totalPayout - bpl * LINE_COUNT }, ...h].slice(0, 30));
      setFreeSpinsTotal(0);
      setSpinLabel(null);

      if (data.totalPayout > 0) {
        try { playWin(getAudioCtx()); } catch { /* audio unavailable */ }
        say(`Total : vous gagnez ${data.totalPayout.toFixed(2)} !`);
      } else {
        say('Pas de chance cette fois.');
      }
    } catch (err: any) {
      setBetError(err?.response?.data?.message ?? 'Spin failed');
      say('La rotation a échoué.');
    } finally {
      setIsSpinning(false);
    }
  };

  const handleRotateSeed = async () => {
    try {
      const res = await slotsApi.rotateSeed();
      const data = res.data;
      setRevealed({ serverSeed: data.revealedServerSeed, serverSeedHash: data.revealedServerSeedHash });
      setSeedInfo({ serverSeedHash: data.nextServerSeedHash, clientSeed: data.nextClientSeed, nonce: 0 });
    } catch { /* ignore */ }
  };

  return (
    <div className="min-h-screen bg-[#0d0d1a]">
      <Header onOpenSignIn={() => setSignInOpen(true)} onOpenSignUp={() => setSignUpOpen(true)} onToggleSidebar={toggleSidebar} />
      <Sidebar isOpen={sidebarOpen} onToggle={toggleSidebar} onOpenSpinGift={() => {}} />

      <div className={`transition-all duration-300 pt-14 md:pt-16 pb-20 md:pb-0 ${sidebarOpen ? 'md:ml-56' : 'md:ml-16'}`}>
        <div className="p-3 md:p-4 max-w-4xl mx-auto space-y-3">

          {/* History bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {history.map(h => (
              <span
                key={h.id}
                className={`shrink-0 text-xs font-bold px-2 py-0.5 rounded-full ${
                  h.net > 0 ? 'bg-green-500/20 text-green-400' : h.net < 0 ? 'bg-red-500/20 text-red-400' : 'bg-white/10 text-gray-300'
                }`}
              >
                {h.net > 0 ? `+${h.net.toFixed(2)}` : h.net.toFixed(2)}
              </span>
            ))}
          </div>

          {/* Machine */}
          <div
            className="relative rounded-2xl p-3"
            style={{ background: 'linear-gradient(155deg, #4c1d95 0%, #2e1065 55%, #1a0938 100%)', boxShadow: '0 8px 24px rgba(0,0,0,0.5)' }}
          >
            <button
              onClick={() => setVoiceEnabled(v => !v)}
              aria-label={voiceEnabled ? t('slotMachine.muteCommentator') : t('slotMachine.unmuteCommentator')}
              className="absolute top-5 right-5 z-10 w-8 h-8 rounded-full bg-black/40 hover:bg-black/60 flex items-center justify-center text-gray-300 hover:text-white transition-colors"
            >
              {voiceEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            </button>

            <div className="absolute top-5 left-5 z-10 max-w-[65%]">
              <p key={commentaryKey} className="slots-caption-enter text-xs text-white/90 bg-black/40 rounded-full px-3 py-1 truncate">
                {commentary}
              </p>
            </div>

            {freeSpinsTotal > 0 && (
              <div className="text-center mb-2 pt-8">
                <span className="inline-block text-xs font-bold bg-yellow-400 text-black px-3 py-1 rounded-full">
                  {spinLabel ?? t('slotMachine.toursGratuits')}
                </span>
              </div>
            )}
            {freeSpinsTotal === 0 && <div className="pt-8" />}

            <div className="grid grid-cols-5 gap-1.5 bg-black/40 rounded-xl p-2.5">
              {Array.from({ length: 5 }, (_, reelIdx) => (
                <div
                  key={reelIdx}
                  className="relative overflow-hidden rounded-lg bg-[#1a1033]"
                  style={{ height: CELL_SIZE * 3 }}
                >
                  <div
                    ref={el => { reelStripRefs.current[reelIdx] = el; }}
                    className={isSpinning ? 'blur-[0.5px]' : ''}
                  >
                    {Array.from({ length: STRIP_LENGTH }, (_, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-center text-2xl md:text-3xl"
                        style={{ height: CELL_SIZE }}
                      />
                    ))}
                  </div>

                  {[0, 1, 2].map(row => (
                    winningPositions.has(`${reelIdx},${row}`) && (
                      <div
                        key={row}
                        className="absolute left-0 right-0 pointer-events-none rounded"
                        style={{
                          top: row * CELL_SIZE,
                          height: CELL_SIZE,
                          boxShadow: 'inset 0 0 0 2px rgba(250,204,21,0.9), 0 0 16px rgba(250,204,21,0.6)',
                          background: 'rgba(250,204,21,0.12)',
                        }}
                      />
                    )
                  ))}
                </div>
              ))}
            </div>

            <div className="text-center mt-2 h-6">
              {lastTotalPayout !== null && (
                <p className={`font-bold text-lg ${lastTotalPayout > 0 ? 'text-green-400' : 'text-gray-400'}`}>
                  {lastTotalPayout > 0 ? `+${lastTotalPayout.toFixed(2)} ${currency}` : t('slotMachine.pasDeGain')}
                </p>
              )}
            </div>

            <style>{`
              @keyframes slots-caption-enter {
                0% { opacity: 0; transform: translateY(-4px); }
                100% { opacity: 1; transform: translateY(0); }
              }
              .slots-caption-enter { animation: slots-caption-enter 200ms ease-out; }
            `}</style>
          </div>

          {/* Bet controls */}
          <div className="bg-[#111827] rounded-2xl border border-white/5 p-4 space-y-3">
            <div>
              <label className="text-xs text-gray-400 mb-1 block">{t('slotMachine.betPerLine')}{currency}) · {LINE_COUNT} lines</label>
              <input
                type="number"
                value={betPerLine}
                onChange={e => setBetPerLine(e.target.value)}
                disabled={isSpinning}
                className="w-full bg-[#0d0d1a] border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-green-500/50 disabled:opacity-50"
                placeholder="0.00"
                min="0.01"
                step="0.01"
              />
              <div className="flex gap-1 mt-1">
                {['½', '2×', 'Max'].map(label => (
                  <button
                    key={label}
                    onClick={() => {
                      const amt = parseFloat(betPerLine) || 0;
                      if (label === '½') setBetPerLine((amt / 2).toFixed(2));
                      else if (label === '2×') setBetPerLine(Math.min(amt * 2, balance / LINE_COUNT).toFixed(2));
                      else setBetPerLine((balance / LINE_COUNT).toFixed(2));
                    }}
                    disabled={isSpinning}
                    className="flex-1 text-xs bg-white/5 hover:bg-white/10 text-gray-400 rounded px-2 py-1 disabled:opacity-40"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={handleSpin}
              disabled={isSpinning || !user}
              className="w-full py-3 rounded-xl font-bold text-lg bg-green-500 hover:bg-green-400 text-black transition-colors disabled:opacity-60"
            >
              {!user ? t('slotMachine.loginToPlay') : isSpinning ? t('slotMachine.spinning') : `Spin — ${totalBet.toFixed(2)} ${currency} total`}
            </button>

            {betError && <p className="text-red-400 text-xs text-center">{betError}</p>}
            <div className="flex items-center justify-between text-xs text-gray-500">
              <span>{t('slotMachine.balance')}{' '}{balance.toFixed(4)} {currency}</span>
              <span>{t('slotMachine.n3ScatterAnywhereFreeSpins')}</span>
            </div>
          </div>

          {/* Paytable */}
          <details className="bg-[#111827] rounded-2xl border border-white/5 p-4">
            <summary className="text-sm font-semibold text-white cursor-pointer">{t('slotMachine.paytable')}</summary>
            <div className="mt-3 space-y-1.5">
              {(Object.keys(PAYTABLE) as Exclude<SlotSymbol, 'scatter'>[]).map(sym => (
                <div key={sym} className="flex items-center justify-between text-xs text-gray-400">
                  <span className="flex items-center gap-2">
                    <span className="text-lg">{SYMBOL_EMOJI[sym]}</span>
                    {sym === 'wild' ? t('slotMachine.wildSubstitutes') : sym}
                  </span>
                  <span className="font-mono">
                    3× {PAYTABLE[sym][3]} · 4× {PAYTABLE[sym][4]} · 5× {PAYTABLE[sym][5]}
                  </span>
                </div>
              ))}
              <div className="flex items-center justify-between text-xs text-gray-400 pt-1 border-t border-white/5">
                <span className="flex items-center gap-2"><span className="text-lg">{SYMBOL_EMOJI.scatter}</span>{' '}{t('slotMachine.scatterAnyPositionTotalBet')}</span>
                <span className="font-mono">3× {SCATTER_PAYTABLE[3]} · 4× {SCATTER_PAYTABLE[4]} · 5× {SCATTER_PAYTABLE[5]}</span>
              </div>
              <div className="flex items-center justify-between text-xs text-gray-400">
                <span>{t('slotMachine.freeSpinsAwarded')}</span>
                <span className="font-mono">3× {FREE_SPINS_TABLE[3]} · 4× {FREE_SPINS_TABLE[4]} · 5× {FREE_SPINS_TABLE[5]}{' '}{t('slotMachine.n2MultiplierDuringFreeSpins')}</span>
              </div>
            </div>
          </details>

          {/* Provably fair info */}
          <div className="bg-[#111827] rounded-xl border border-white/5 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-gray-500 truncate">
                <span className="text-gray-400 font-medium">{t('slotMachine.provablyFair')}</span>{' '}{t('slotMachine.seedHash')}{' '}
                <span className="font-mono text-gray-600">{seedInfo?.serverSeedHash.slice(0, 32) ?? '—'}...</span>
                {' '}{t('slotMachine.nonce')}{' '}<span className="font-mono text-gray-600">{seedInfo?.nonce ?? 0}</span>
              </p>
              <button
                onClick={handleRotateSeed}
                className="shrink-0 flex items-center gap-1 text-xs text-gray-400 hover:text-white bg-white/5 hover:bg-white/10 rounded-lg px-2 py-1 transition-colors"
              >
                <RefreshCw className="w-3 h-3" />{' '}{t('slotMachine.rotateSeed')}
              </button>
            </div>
            {revealed && (
              <p className="text-xs text-gray-600 font-mono break-all">
                {t('slotMachine.previousSeedRevealed')}{' '}{revealed.serverSeed}
              </p>
            )}
          </div>

        </div>
      </div>

      <LoginModal isOpen={signInOpen} onClose={() => setSignInOpen(false)} onSwitchToRegister={() => { setSignInOpen(false); setSignUpOpen(true); }} />
      <RegisterModal isOpen={signUpOpen} onClose={() => setSignUpOpen(false)} onSwitchToLogin={() => { setSignUpOpen(false); setSignInOpen(true); }} />
      <MobileBottomNav onMenuClick={toggleSidebar} />
    </div>
  );
}
