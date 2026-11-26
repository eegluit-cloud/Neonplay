import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { anubisApi } from '@/lib/api';
import { Header } from '@/components/Header';
import { Sidebar } from '@/components/Sidebar';
import { useSidebar } from '@/hooks/useSidebar';
import { LoginModal } from '@/components/LoginModal';
import { RegisterModal } from '@/components/RegisterModal';
import { MobileBottomNav } from '@/components/MobileBottomNav';
import { RefreshCw, Mic, MicOff } from 'lucide-react';

import { useTranslation } from 'react-i18next';
// ── Symbols ──────────────────────────────────────────────────────────────────

type AnubisSymbol = 'scarab' | 'camel' | 'vase' | 'snake' | 'scorpion' | 'crown' | 'wild' | 'scatter';

const SYMBOL_EMOJI: Record<AnubisSymbol, string> = {
  scarab: '🪲', camel: '🐫', vase: '🏺', snake: '🐍', scorpion: '🦂', crown: '👑', wild: '🔺', scatter: '👁️',
};
const ALL_SYMBOLS: AnubisSymbol[] = ['scarab', 'camel', 'vase', 'snake', 'scorpion', 'crown', 'wild', 'scatter'];

const PAYTABLE: Record<Exclude<AnubisSymbol, 'scatter'>, Record<3 | 4 | 5 | 6, number>> = {
  scarab: { 3: 0.002, 4: 0.004, 5: 0.008, 6: 0.02 },
  camel: { 3: 0.002, 4: 0.004, 5: 0.008, 6: 0.02 },
  vase: { 3: 0.003, 4: 0.006, 5: 0.012, 6: 0.03 },
  snake: { 3: 0.004, 4: 0.008, 5: 0.02, 6: 0.06 },
  scorpion: { 3: 0.006, 4: 0.012, 5: 0.03, 6: 0.08 },
  crown: { 3: 0.012, 4: 0.03, 5: 0.08, 6: 0.2 },
  wild: { 3: 0.02, 4: 0.05, 5: 0.15, 6: 0.4 },
};
const SCATTER_PAYTABLE: Record<4 | 5 | 6, number> = { 4: 2, 5: 10, 6: 50 };
const FREE_SPINS_TABLE: Record<4 | 5 | 6, number> = { 4: 8, 5: 12, 6: 20 };
const REEL_COUNT = 6;
const MIN_HEIGHT = 2;
const MAX_HEIGHT = 6;
const CELL_SIZE = 60;
const STRIP_FILLER_COUNT = 18;

const IDLE_REELS: AnubisSymbol[][] = [
  ['scarab', 'camel', 'vase'],
  ['snake', 'vase', 'scarab'],
  ['crown', 'scorpion', 'camel'],
  ['vase', 'scarab', 'snake'],
  ['camel', 'wild', 'vase'],
  ['scarab', 'vase', 'crown'],
];

function randomSymbol(): AnubisSymbol {
  return ALL_SYMBOLS[Math.floor(Math.random() * ALL_SYMBOLS.length)];
}

function buildStrip(final: AnubisSymbol[]): AnubisSymbol[] {
  return [...Array.from({ length: STRIP_FILLER_COUNT }, randomSymbol), ...final];
}

function setStripContent(stripEl: HTMLDivElement, symbols: AnubisSymbol[]) {
  stripEl.innerHTML = '';
  for (const sym of symbols) {
    const cell = document.createElement('div');
    cell.style.height = `${CELL_SIZE}px`;
    cell.style.display = 'flex';
    cell.style.alignItems = 'center';
    cell.style.justifyContent = 'center';
    cell.style.fontSize = '26px';
    cell.textContent = SYMBOL_EMOJI[sym];
    stripEl.appendChild(cell);
  }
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
function playWin(ctx: AudioContext) { playTone(ctx, 660, 0.15); playTone(ctx, 880, 0.2, 'sine', 0.12, 0.09); }
function playBonus(ctx: AudioContext) {
  playTone(ctx, 523, 0.15, 'sine', 0.15);
  playTone(ctx, 659, 0.15, 'sine', 0.15, 0.12);
  playTone(ctx, 784, 0.25, 'sine', 0.15, 0.24);
}
function playReelStop(ctx: AudioContext) { playTone(ctx, 300, 0.06, 'square', 0.06); }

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
function wait(ms: number): Promise<void> { return new Promise(resolve => window.setTimeout(resolve, ms)); }

// ── Types ────────────────────────────────────────────────────────────────────

interface WaysWin { symbol: Exclude<AnubisSymbol, 'scatter'>; count: number; ways: number; payout: number; }
interface AnubisSpinResult {
  reels: AnubisSymbol[][];
  wins: WaysWin[];
  scatterCount: number;
  scatterPayout: number;
  freeSpinsAwarded: number;
  isFreeSpin: boolean;
  spinMultiplier: number;
  payout: number;
}
interface SeedInfo { serverSeedHash: string; clientSeed: string; nonce: number; }
interface SpinHistoryItem { id: string; net: number; }

export default function AnubisWrath() {
  const { t } = useTranslation();
  const { user, wallet } = useAuth();
  const { sidebarOpen, toggleSidebar } = useSidebar();
  const [signInOpen, setSignInOpen] = useState(false);
  const [signUpOpen, setSignUpOpen] = useState(false);

  const [betAmount, setBetAmount] = useState('1');
  const [isSpinning, setIsSpinning] = useState(false);
  const [betError, setBetError] = useState<string | null>(null);

  const reelStripRefs = useRef<(HTMLDivElement | null)[]>([null, null, null, null, null, null]);
  const reelContainerRefs = useRef<(HTMLDivElement | null)[]>([null, null, null, null, null, null]);
  const [winningCells, setWinningCells] = useState<Set<string>>(new Set());
  const [currentReels, setCurrentReels] = useState<AnubisSymbol[][]>(IDLE_REELS);
  const [spinLabel, setSpinLabel] = useState<string | null>(null);
  const [freeSpinsTotal, setFreeSpinsTotal] = useState(0);
  const [trailMultiplier, setTrailMultiplier] = useState(1);
  const [lastTotalPayout, setLastTotalPayout] = useState<number | null>(null);
  const [history, setHistory] = useState<SpinHistoryItem[]>([]);

  const [seedInfo, setSeedInfo] = useState<SeedInfo | null>(null);
  const [revealed, setRevealed] = useState<{ serverSeed: string; serverSeedHash: string } | null>(null);

  const [commentary, setCommentary] = useState('Réveillez la malédiction d\'Anubis...');
  const [commentaryKey, setCommentaryKey] = useState(0);
  const [voiceEnabled, setVoiceEnabled] = useState(() => localStorage.getItem('anubis_voice_enabled') !== 'false');
  const voiceEnabledRef = useRef(voiceEnabled);
  useEffect(() => {
    voiceEnabledRef.current = voiceEnabled;
    localStorage.setItem('anubis_voice_enabled', String(voiceEnabled));
  }, [voiceEnabled]);
  useEffect(() => { warmupVoices(); }, []);

  const say = (text: string): Promise<void> => {
    setCommentary(text);
    setCommentaryKey(k => k + 1);
    return speakLine(text, voiceEnabledRef.current);
  };

  const currency = wallet?.primaryCurrency ?? 'USDT';
  const balance = wallet ? (wallet.balances as any)[currency] ?? 0 : 0;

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
    anubisApi.getSeed().then(res => setSeedInfo(res.data)).catch(() => { /* seed created on first spin */ });
  }, [user]);

  useLayoutEffect(() => {
    for (let reel = 0; reel < REEL_COUNT; reel++) {
      const stripEl = reelStripRefs.current[reel];
      const containerEl = reelContainerRefs.current[reel];
      if (!stripEl || !containerEl) continue;
      const final = IDLE_REELS[reel];
      const symbols = buildStrip(final);
      setStripContent(stripEl, symbols);
      containerEl.style.height = `${final.length * CELL_SIZE}px`;
      const restY = -(symbols.length - final.length) * CELL_SIZE;
      stripEl.style.transition = 'none';
      stripEl.style.transform = `translateY(${restY}px)`;
    }
  }, []);

  const animateReelSpin = (finalReels: AnubisSymbol[][]): Promise<void> => {
    return new Promise(resolve => {
      let completed = 0;
      const finish = () => { completed++; if (completed === REEL_COUNT) resolve(); };

      for (let reel = 0; reel < REEL_COUNT; reel++) {
        const stripEl = reelStripRefs.current[reel];
        const containerEl = reelContainerRefs.current[reel];
        if (!stripEl || !containerEl) { finish(); continue; }

        const final = finalReels[reel];
        const symbols = buildStrip(final);
        setStripContent(stripEl, symbols);
        containerEl.style.height = `${final.length * CELL_SIZE}px`;

        stripEl.style.transition = 'none';
        stripEl.style.transform = 'translateY(0px)';
        void stripEl.offsetHeight;

        const restY = -(symbols.length - final.length) * CELL_SIZE;
        const duration = 850 + reel * 130;
        requestAnimationFrame(() => {
          stripEl.style.transition = `transform ${duration}ms cubic-bezier(0.17, 0.67, 0.3, 1)`;
          stripEl.style.transform = `translateY(${restY}px)`;
        });

        window.setTimeout(() => {
          try { playReelStop(getAudioCtx()); } catch { /* audio unavailable */ }
          finish();
        }, duration + 20);
      }
    });
  };

  const computeWinningCells = (reels: AnubisSymbol[][], wins: WaysWin[]): Set<string> => {
    const cells = new Set<string>();
    for (const w of wins) {
      for (let reel = 0; reel < w.count; reel++) {
        reels[reel].forEach((s, row) => {
          if (s === w.symbol || s === 'wild') cells.add(`${reel},${row}`);
        });
      }
    }
    return cells;
  };

  const handleSpin = async () => {
    if (!user) { setSignInOpen(true); return; }
    const amount = parseFloat(betAmount);
    if (isNaN(amount) || amount <= 0) return;
    if (amount > balance) { setBetError('Insufficient balance'); return; }

    setBetError(null);
    setIsSpinning(true);
    setLastTotalPayout(null);
    setWinningCells(new Set());
    setSpinLabel(null);
    say('Bonne chance, aventurier !');

    try {
      const res = await anubisApi.spin({ currency, betAmount: amount });
      const data: { spins: AnubisSpinResult[]; totalPayout: number; nonce: number; id: string } = res.data;
      setSeedInfo(prev => prev ? { ...prev, nonce: data.nonce + 1 } : prev);

      const total = data.spins.length;
      for (let i = 0; i < total; i++) {
        const spin = data.spins[i];
        setTrailMultiplier(spin.spinMultiplier);
        setSpinLabel(spin.isFreeSpin ? `Tour gratuit ${i} / ${total - 1} · x${spin.spinMultiplier}` : null);

        setWinningCells(new Set());
        setCurrentReels(spin.reels);
        await animateReelSpin(spin.reels);
        setWinningCells(computeWinningCells(spin.reels, spin.wins));

        if (spin.scatterCount >= 4) {
          setFreeSpinsTotal(t => t + spin.freeSpinsAwarded);
          try { playBonus(getAudioCtx()); } catch { /* audio unavailable */ }
          await say(`${spin.scatterCount} yeux d'Horus ! ${spin.freeSpinsAwarded} tours gratuits !`);
        } else if (spin.payout > 0) {
          try { playWin(getAudioCtx()); } catch { /* audio unavailable */ }
          await wait(700);
        } else {
          await wait(400);
        }
      }

      setLastTotalPayout(data.totalPayout);
      setHistory(h => [{ id: data.id, net: data.totalPayout - amount }, ...h].slice(0, 30));
      setFreeSpinsTotal(0);
      setTrailMultiplier(1);
      setSpinLabel(null);

      if (data.totalPayout > 0) {
        try { playWin(getAudioCtx()); } catch { /* audio unavailable */ }
        say(`Anubis vous récompense : ${data.totalPayout.toFixed(2)} !`);
      } else {
        say('La malédiction reste silencieuse.');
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
      const res = await anubisApi.rotateSeed();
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

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {history.map(h => (
              <span key={h.id} className={`shrink-0 text-xs font-bold px-2 py-0.5 rounded-full ${
                h.net > 0 ? 'bg-green-500/20 text-green-400' : h.net < 0 ? 'bg-red-500/20 text-red-400' : 'bg-white/10 text-gray-300'
              }`}>
                {h.net > 0 ? `+${h.net.toFixed(2)}` : h.net.toFixed(2)}
              </span>
            ))}
          </div>

          {/* Machine */}
          <div
            className="relative rounded-2xl p-3"
            style={{ background: 'linear-gradient(155deg, #78350f 0%, #451a03 55%, #1c0a02 100%)', boxShadow: '0 8px 24px rgba(0,0,0,0.5)' }}
          >
            <button
              onClick={() => setVoiceEnabled(v => !v)}
              aria-label={voiceEnabled ? t('anubisWrath.muteCommentator') : t('anubisWrath.unmuteCommentator')}
              className="absolute top-5 right-5 z-10 w-8 h-8 rounded-full bg-black/40 hover:bg-black/60 flex items-center justify-center text-gray-300 hover:text-white transition-colors"
            >
              {voiceEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            </button>

            <div className="absolute top-5 left-5 z-10 max-w-[60%]">
              <p key={commentaryKey} className="anubis-caption-enter text-xs text-white/90 bg-black/40 rounded-full px-3 py-1 truncate">
                {commentary}
              </p>
            </div>

            <div className="text-center mb-2 pt-8 h-7">
              {freeSpinsTotal > 0 ? (
                <span className="inline-block text-xs font-bold bg-yellow-400 text-black px-3 py-1 rounded-full">
                  {spinLabel ?? t('anubisWrath.toursGratuits')}
                </span>
              ) : trailMultiplier > 1 ? (
                <span className="inline-block text-xs font-bold bg-yellow-400 text-black px-3 py-1 rounded-full">×{trailMultiplier} multiplicateur</span>
              ) : null}
            </div>

            <div className="flex items-end justify-center gap-1.5 bg-black/40 rounded-xl p-2.5" style={{ minHeight: MAX_HEIGHT * CELL_SIZE + 20 }}>
              {Array.from({ length: REEL_COUNT }, (_, reelIdx) => (
                <div key={reelIdx} className="relative overflow-hidden rounded-lg bg-[#1a0f05]" style={{ width: 52, height: (currentReels[reelIdx]?.length ?? 3) * CELL_SIZE }}>
                  <div ref={el => { reelContainerRefs.current[reelIdx] = el; }} className="absolute inset-0 overflow-hidden">
                    <div ref={el => { reelStripRefs.current[reelIdx] = el; }} className={isSpinning ? 'blur-[0.5px]' : ''} />
                  </div>
                  {(currentReels[reelIdx] ?? []).map((_, row) => (
                    winningCells.has(`${reelIdx},${row}`) && (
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
                  {lastTotalPayout > 0 ? `+${lastTotalPayout.toFixed(2)} ${currency}` : t('anubisWrath.pasDeGain')}
                </p>
              )}
            </div>

            <style>{`
              @keyframes anubis-caption-enter { 0% { opacity: 0; transform: translateY(-4px); } 100% { opacity: 1; transform: translateY(0); } }
              .anubis-caption-enter { animation: anubis-caption-enter 200ms ease-out; }
            `}</style>
          </div>

          {/* Bet controls */}
          <div className="bg-[#111827] rounded-2xl border border-white/5 p-4 space-y-3">
            <div>
              <label className="text-xs text-gray-400 mb-1 block">{t('anubisWrath.bet')}{currency}{t('anubisWrath.upTo46656Ways')}</label>
              <input
                type="number"
                value={betAmount}
                onChange={e => setBetAmount(e.target.value)}
                disabled={isSpinning}
                className="w-full bg-[#0d0d1a] border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-yellow-500/50 disabled:opacity-50"
                placeholder="0.00"
                min="0.01"
                step="0.01"
              />
              <div className="flex gap-1 mt-1">
                {['½', '2×', 'Max'].map(label => (
                  <button
                    key={label}
                    onClick={() => {
                      const amt = parseFloat(betAmount) || 0;
                      if (label === '½') setBetAmount((amt / 2).toFixed(2));
                      else if (label === '2×') setBetAmount(Math.min(amt * 2, balance).toFixed(2));
                      else setBetAmount(balance.toFixed(2));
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
              className="w-full py-3 rounded-xl font-bold text-lg bg-yellow-500 hover:bg-yellow-400 text-black transition-colors disabled:opacity-60"
            >
              {!user ? t('anubisWrath.loginToPlay') : isSpinning ? t('anubisWrath.spinning') : `Spin — ${(parseFloat(betAmount) || 0).toFixed(2)} ${currency}`}
            </button>

            {betError && <p className="text-red-400 text-xs text-center">{betError}</p>}
            <div className="flex items-center justify-between text-xs text-gray-500">
              <span>{t('anubisWrath.balance')}{' '}{balance.toFixed(4)} {currency}</span>
              <span>{t('anubisWrath.n4EyeOfHorusAnywhere')}</span>
            </div>
          </div>

          {/* Paytable */}
          <details className="bg-[#111827] rounded-2xl border border-white/5 p-4">
            <summary className="text-sm font-semibold text-white cursor-pointer">{t('anubisWrath.paytablePerWay')}</summary>
            <div className="mt-3 space-y-1.5">
              {(Object.keys(PAYTABLE) as Exclude<AnubisSymbol, 'scatter'>[]).map(sym => (
                <div key={sym} className="flex items-center justify-between text-xs text-gray-400">
                  <span className="flex items-center gap-2">
                    <span className="text-lg">{SYMBOL_EMOJI[sym]}</span>
                    {sym === 'wild' ? t('anubisWrath.wildSubstitutes') : sym}
                  </span>
                  <span className="font-mono">3× {PAYTABLE[sym][3]} · 4× {PAYTABLE[sym][4]} · 5× {PAYTABLE[sym][5]} · 6× {PAYTABLE[sym][6]}</span>
                </div>
              ))}
              <div className="flex items-center justify-between text-xs text-gray-400 pt-1 border-t border-white/5">
                <span className="flex items-center gap-2"><span className="text-lg">{SYMBOL_EMOJI.scatter}</span>{' '}{t('anubisWrath.eyeOfHorusTotalBet')}</span>
                <span className="font-mono">4× {SCATTER_PAYTABLE[4]} · 5× {SCATTER_PAYTABLE[5]} · 6× {SCATTER_PAYTABLE[6]}</span>
              </div>
              <div className="flex items-center justify-between text-xs text-gray-400">
                <span>{t('anubisWrath.freeSpinsMultiplierTrail1')}</span>
                <span className="font-mono">4× {FREE_SPINS_TABLE[4]} · 5× {FREE_SPINS_TABLE[5]} · 6× {FREE_SPINS_TABLE[6]}</span>
              </div>
            </div>
          </details>

          {/* Provably fair info */}
          <div className="bg-[#111827] rounded-xl border border-white/5 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-gray-500 truncate">
                <span className="text-gray-400 font-medium">{t('anubisWrath.provablyFair')}</span>{' '}{t('anubisWrath.seedHash')}{' '}
                <span className="font-mono text-gray-600">{seedInfo?.serverSeedHash.slice(0, 32) ?? '—'}...</span>
                {' '}{t('anubisWrath.nonce')}{' '}<span className="font-mono text-gray-600">{seedInfo?.nonce ?? 0}</span>
              </p>
              <button
                onClick={handleRotateSeed}
                className="shrink-0 flex items-center gap-1 text-xs text-gray-400 hover:text-white bg-white/5 hover:bg-white/10 rounded-lg px-2 py-1 transition-colors"
              >
                <RefreshCw className="w-3 h-3" />{' '}{t('anubisWrath.rotateSeed')}
              </button>
            </div>
            {revealed && (
              <p className="text-xs text-gray-600 font-mono break-all">{t('anubisWrath.previousSeedRevealed')}{' '}{revealed.serverSeed}</p>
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
