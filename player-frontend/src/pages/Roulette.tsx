import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { rouletteApi } from '@/lib/api';
import { Header } from '@/components/Header';
import { Sidebar } from '@/components/Sidebar';
import { useSidebar } from '@/hooks/useSidebar';
import { LoginModal } from '@/components/LoginModal';
import { RegisterModal } from '@/components/RegisterModal';
import { MobileBottomNav } from '@/components/MobileBottomNav';
import { RefreshCw, Undo2, Trash2, Mic, MicOff } from 'lucide-react';

import { useTranslation } from 'react-i18next';
// ── Game constants ───────────────────────────────────────────────────────────

const RED_NUMBERS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const WHEEL_ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const CHIP_VALUES = [1, 5, 10, 25, 100];
const CHIP_COLORS: Record<number, string> = { 1: '#e5e7eb', 5: '#dc2626', 10: '#2563eb', 25: '#16a34a', 100: '#18181b' };

type BetType = 'straight' | 'split' | 'street' | 'corner' | 'six_line' | 'column' | 'dozen' | 'red' | 'black' | 'odd' | 'even' | 'low' | 'high';

const PAYOUT_MULTIPLIER: Record<BetType, number> = {
  straight: 36, split: 18, street: 12, corner: 9, six_line: 6, column: 3, dozen: 3,
  red: 2, black: 2, odd: 2, even: 2, low: 2, high: 2,
};

interface PlacedBet {
  key: string;
  type: BetType;
  numbers?: number[];
  index?: number;
  amount: number;
}

function colorOf(n: number): 'red' | 'black' | 'green' {
  if (n === 0) return 'green';
  return RED_NUMBERS.has(n) ? 'red' : 'black';
}

function betKey(type: BetType, numbers?: number[], index?: number) {
  if (numbers) return `${type}:${numbers.join(',')}`;
  if (index !== undefined) return `${type}:${index}`;
  return type;
}

// ── Hit-zone geometry (percentages within the 3-col × 12-row number area) ───

interface HitZone { type: BetType; numbers?: number[]; index?: number; xPct: number; yPct: number; }

function numberAt(r: number, c: number) {
  return r * 3 + c + 1;
}

function buildHitZones(): HitZone[] {
  const zones: HitZone[] = [];

  for (let r = 0; r < 12; r++) {
    for (let c = 0; c < 2; c++) {
      zones.push({ type: 'split', numbers: [numberAt(r, c), numberAt(r, c + 1)], xPct: ((c + 1) / 3) * 100, yPct: ((r + 0.5) / 12) * 100 });
    }
  }
  for (let r = 0; r < 11; r++) {
    for (let c = 0; c < 3; c++) {
      zones.push({ type: 'split', numbers: [numberAt(r, c), numberAt(r + 1, c)], xPct: ((c + 0.5) / 3) * 100, yPct: ((r + 1) / 12) * 100 });
    }
  }
  for (let r = 0; r < 11; r++) {
    for (let c = 0; c < 2; c++) {
      zones.push({
        type: 'corner',
        numbers: [numberAt(r, c), numberAt(r, c + 1), numberAt(r + 1, c), numberAt(r + 1, c + 1)],
        xPct: ((c + 1) / 3) * 100,
        yPct: ((r + 1) / 12) * 100,
      });
    }
  }
  for (let r = 0; r < 12; r++) {
    zones.push({ type: 'street', numbers: [numberAt(r, 0), numberAt(r, 1), numberAt(r, 2)], xPct: 0, yPct: ((r + 0.5) / 12) * 100 });
  }
  for (let r = 0; r < 11; r++) {
    zones.push({
      type: 'six_line',
      numbers: [numberAt(r, 0), numberAt(r, 1), numberAt(r, 2), numberAt(r + 1, 0), numberAt(r + 1, 1), numberAt(r + 1, 2)],
      xPct: 0,
      yPct: ((r + 1) / 12) * 100,
    });
  }
  return zones;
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

function playLose(ctx: AudioContext) {
  playTone(ctx, 160, 0.25, 'sawtooth', 0.15);
}

function playSpinTick(ctx: AudioContext) {
  playTone(ctx, 900, 0.03, 'square', 0.03);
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

function colorFr(c: 'red' | 'black' | 'green') {
  return c === 'red' ? 'rouge' : c === 'black' ? 'noir' : 'vert';
}

interface SeedInfo { serverSeedHash: string; clientSeed: string; nonce: number; }
interface SpinHistoryItem { id: string; result: number; won: boolean; }

export default function Roulette() {
  const { t } = useTranslation();
  const { user, wallet } = useAuth();
  const { sidebarOpen, toggleSidebar } = useSidebar();
  const [signInOpen, setSignInOpen] = useState(false);
  const [signUpOpen, setSignUpOpen] = useState(false);

  const [chipValue, setChipValue] = useState(5);
  const [bets, setBets] = useState<Map<string, PlacedBet>>(new Map());
  const [betOrder, setBetOrder] = useState<string[]>([]);
  const [isSpinning, setIsSpinning] = useState(false);
  const [betError, setBetError] = useState<string | null>(null);

  const [lastResult, setLastResult] = useState<number | null>(null);
  const [lastNet, setLastNet] = useState<number | null>(null);
  const [history, setHistory] = useState<SpinHistoryItem[]>([]);

  const [seedInfo, setSeedInfo] = useState<SeedInfo | null>(null);
  const [revealed, setRevealed] = useState<{ serverSeed: string; serverSeedHash: string } | null>(null);

  const [commentary, setCommentary] = useState('Placez vos mises sur le tapis.');
  const [commentaryKey, setCommentaryKey] = useState(0);
  const [voiceEnabled, setVoiceEnabled] = useState(() => localStorage.getItem('roulette_voice_enabled') !== 'false');
  const voiceEnabledRef = useRef(voiceEnabled);
  useEffect(() => {
    voiceEnabledRef.current = voiceEnabled;
    localStorage.setItem('roulette_voice_enabled', String(voiceEnabled));
  }, [voiceEnabled]);
  useEffect(() => { warmupVoices(); }, []);

  const say = (text: string): Promise<void> => {
    setCommentary(text);
    setCommentaryKey(k => k + 1);
    return speakLine(text, voiceEnabledRef.current);
  };

  const wheelRef = useRef<HTMLDivElement>(null);
  const ballWrapRef = useRef<HTMLDivElement>(null);
  const rotationRef = useRef(0);
  const ballRotationRef = useRef(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const tickIntervalRef = useRef<number | null>(null);

  const currency = wallet?.primaryCurrency ?? 'USDT';
  const balance = wallet ? (wallet.balances as any)[currency] ?? 0 : 0;

  const hitZones = useMemo(buildHitZones, []);
  const totalStaked = useMemo(() => Array.from(bets.values()).reduce((s, b) => s + b.amount, 0), [bets]);
  const maxPotentialPayout = useMemo(
    () => Array.from(bets.values()).reduce((s, b) => s + b.amount * PAYOUT_MULTIPLIER[b.type], 0),
    [bets],
  );

  useEffect(() => {
    if (!user) return;
    rouletteApi.getSeed()
      .then(res => setSeedInfo(res.data))
      .catch(() => { /* seed will be created on first spin */ });
  }, [user]);

  const getAudioCtx = useCallback(() => {
    if (!audioCtxRef.current) {
      const Ctor = window.AudioContext || (window as any).webkitAudioContext;
      audioCtxRef.current = new Ctor();
    }
    if (audioCtxRef.current.state === 'suspended') audioCtxRef.current.resume();
    return audioCtxRef.current;
  }, []);

  const wheelStep = 360 / 37;

  const wheelBackground = useMemo(() => {
    const stops = WHEEL_ORDER.map((n, i) => {
      const c = colorOf(n);
      const color = c === 'green' ? '#16a34a' : c === 'red' ? '#dc2626' : '#18181b';
      return `${color} ${(i * wheelStep).toFixed(3)}deg ${((i + 1) * wheelStep).toFixed(3)}deg`;
    });
    const frets = `repeating-conic-gradient(from 0deg, rgba(0,0,0,0.7) 0deg 0.8deg, transparent 0.8deg ${wheelStep}deg)`;
    return `${frets}, conic-gradient(${stops.join(', ')})`;
  }, [wheelStep]);

  const placeBet = (type: BetType, numbers?: number[], index?: number) => {
    if (isSpinning) return;
    const key = betKey(type, numbers, index);
    setBets(prev => {
      const next = new Map(prev);
      const existing = next.get(key);
      next.set(key, existing ? { ...existing, amount: existing.amount + chipValue } : { key, type, numbers, index, amount: chipValue });
      return next;
    });
    setBetOrder(prev => [...prev, key]);
    setBetError(null);
  };

  const undoLastChip = () => {
    if (isSpinning || betOrder.length === 0) return;
    const key = betOrder[betOrder.length - 1];
    setBetOrder(prev => prev.slice(0, -1));
    setBets(prev => {
      const next = new Map(prev);
      const existing = next.get(key);
      if (!existing) return next;
      if (existing.amount <= chipValue) {
        next.delete(key);
      } else {
        next.set(key, { ...existing, amount: existing.amount - chipValue });
      }
      return next;
    });
  };

  const clearBets = () => {
    if (isSpinning) return;
    setBets(new Map());
    setBetOrder([]);
  };

  const spinWheelTo = (result: number, onDone: () => void) => {
    const wheel = wheelRef.current;
    const ball = ballWrapRef.current;
    if (!wheel) { onDone(); return; }

    const index = WHEEL_ORDER.indexOf(result);
    const centerAngle = index * wheelStep + wheelStep / 2;
    const desiredMod = (360 - centerAngle + 360) % 360;
    const currentMod = ((rotationRef.current % 360) + 360) % 360;
    const delta = (desiredMod - currentMod + 360) % 360;
    const extraTurns = 6;
    rotationRef.current += delta + 360 * extraTurns;

    wheel.style.transition = 'transform 4.2s cubic-bezier(0.17, 0.67, 0.23, 1)';
    wheel.style.transform = `rotate(${rotationRef.current}deg)`;

    // Ball spins counter-clockwise on its own track and always settles back at the
    // fixed top marker — the wheel is what brings the winning pocket underneath it.
    if (ball) {
      const ballCurrentMod = ((ballRotationRef.current % 360) + 360) % 360;
      const ballDecrement = ballCurrentMod === 0 ? 360 : ballCurrentMod;
      ballRotationRef.current -= ballDecrement + 360 * (extraTurns + 3);

      ball.style.transition = 'transform 4.2s cubic-bezier(0.1, 0.5, 0.15, 1)';
      ball.style.transform = `rotate(${ballRotationRef.current}deg)`;
    }

    let tickCount = 0;
    const maxTicks = 28;
    tickIntervalRef.current = window.setInterval(() => {
      tickCount++;
      try { playSpinTick(getAudioCtx()); } catch { /* audio unavailable */ }
      if (tickCount >= maxTicks && tickIntervalRef.current) {
        clearInterval(tickIntervalRef.current);
        tickIntervalRef.current = null;
      }
    }, 4200 / maxTicks);

    window.setTimeout(() => {
      if (tickIntervalRef.current) { clearInterval(tickIntervalRef.current); tickIntervalRef.current = null; }
      onDone();
    }, 4300);
  };

  const handleSpin = async () => {
    if (!user) { setSignInOpen(true); return; }
    if (bets.size === 0) { setBetError('Place at least one bet'); return; }
    if (totalStaked > balance) { setBetError('Insufficient balance'); return; }

    setBetError(null);
    setIsSpinning(true);
    getAudioCtx();
    say('Les jeux sont faits !');

    try {
      const payload = Array.from(bets.values()).map(b => ({ type: b.type, numbers: b.numbers, index: b.index, amount: b.amount }));
      const res = await rouletteApi.spin({ currency, bets: payload });
      const data = res.data;
      setSeedInfo(prev => prev ? { ...prev, nonce: data.nonce + 1 } : prev);

      say('Rien ne va plus !');
      spinWheelTo(data.result, async () => {
        const net = data.totalPayout - data.totalStake;
        setLastResult(data.result);
        setLastNet(net);
        setHistory(h => [{ id: data.id, result: data.result, won: net > 0 }, ...h].slice(0, 30));
        setIsSpinning(false);
        setBets(new Map());
        setBetOrder([]);
        try { net > 0 ? playWin(getAudioCtx()) : playLose(getAudioCtx()); } catch { /* audio unavailable */ }

        await say(`Le numéro gagnant est le ${data.result}, ${colorFr(colorOf(data.result))} !`);
        say(net > 0 ? `Vous gagnez ${net.toFixed(2)} !` : net === 0 ? 'Aucun gain, aucune perte.' : 'Désolé, vous perdez cette manche.');
      });
    } catch (err: any) {
      setBetError(err?.response?.data?.message ?? 'Spin failed');
      setIsSpinning(false);
    }
  };

  const handleRotateSeed = async () => {
    try {
      const res = await rouletteApi.rotateSeed();
      const data = res.data;
      setRevealed({ serverSeed: data.revealedServerSeed, serverSeedHash: data.revealedServerSeedHash });
      setSeedInfo({ serverSeedHash: data.nextServerSeedHash, clientSeed: data.nextClientSeed, nonce: 0 });
    } catch { /* ignore */ }
  };

  const chipAt = (type: BetType, numbers?: number[], index?: number) => bets.get(betKey(type, numbers, index));

  return (
    <div className="min-h-screen bg-[#0d0d1a]">
      <Header onOpenSignIn={() => setSignInOpen(true)} onOpenSignUp={() => setSignUpOpen(true)} onToggleSidebar={toggleSidebar} />
      <Sidebar isOpen={sidebarOpen} onToggle={toggleSidebar} onOpenSpinGift={() => {}} />

      <div className={`transition-all duration-300 pt-14 md:pt-16 pb-20 md:pb-0 ${sidebarOpen ? 'md:ml-56' : 'md:ml-16'}`}>
        <div className="p-3 md:p-4 max-w-5xl mx-auto space-y-3">

          {/* History bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {history.map(h => {
              const c = colorOf(h.result);
              return (
                <span
                  key={h.id}
                  className={`shrink-0 text-xs font-bold w-7 h-7 flex items-center justify-center rounded-full ${
                    c === 'red' ? 'bg-red-500/20 text-red-400' : c === 'black' ? 'bg-white/10 text-gray-300' : 'bg-green-500/20 text-green-400'
                  }`}
                >
                  {h.result}
                </span>
              );
            })}
          </div>

          {/* Wheel + result */}
          <div className="relative bg-[#111827] rounded-2xl border border-white/5 p-6 flex flex-col items-center justify-center gap-3">
            <button
              onClick={() => setVoiceEnabled(v => !v)}
              aria-label={voiceEnabled ? t('roulette.muteCommentator') : t('roulette.unmuteCommentator')}
              className="absolute top-2 right-2 z-10 w-8 h-8 rounded-full bg-black/40 hover:bg-black/60 flex items-center justify-center text-gray-300 hover:text-white transition-colors"
            >
              {voiceEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            </button>

            <div className="absolute top-2 left-2 z-10 max-w-[65%]">
              <p key={commentaryKey} className="roulette-caption-enter text-xs text-white/90 bg-black/40 rounded-full px-3 py-1 truncate">
                {commentary}
              </p>
            </div>

            <style>{`
              @keyframes roulette-caption-enter {
                0% { opacity: 0; transform: translateY(-4px); }
                100% { opacity: 1; transform: translateY(0); }
              }
              .roulette-caption-enter { animation: roulette-caption-enter 200ms ease-out; }
            `}</style>

            <div className="relative" style={{ width: 240, height: 240 }}>
              {/* Static outer bezel */}
              <div className="absolute inset-0 rounded-full" style={{ boxShadow: 'inset 0 0 0 6px #2a2f3a, 0 0 30px rgba(0,0,0,0.5)' }} />

              {/* Fixed top marker */}
              <div
                className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1 z-20"
                style={{ width: 0, height: 0, borderLeft: '7px solid transparent', borderRight: '7px solid transparent', borderTop: '12px solid #e5e7eb' }}
              />

              {/* Ball — spins on its own track, independent of the wheel */}
              <div ref={ballWrapRef} className="absolute inset-0 z-10" style={{ transformOrigin: '50% 50%' }}>
                <div
                  className="absolute left-1/2 top-1/2 w-3 h-3 rounded-full bg-white shadow-[0_0_6px_2px_rgba(255,255,255,0.9)]"
                  style={{ transform: `translate(-50%, -50%) translateY(-108px)` }}
                />
              </div>

              {/* Rotating numbered wheel */}
              <div
                ref={wheelRef}
                className="absolute rounded-full border-4 border-[#2a2f3a]"
                style={{ inset: 8, backgroundImage: wheelBackground, transformOrigin: '50% 50%' }}
              >
                {WHEEL_ORDER.map((n, i) => {
                  const angle = i * wheelStep + wheelStep / 2;
                  return (
                    <span
                      key={n}
                      className="absolute left-1/2 top-1/2 text-white font-bold"
                      style={{ fontSize: 9, transform: `translate(-50%, -50%) rotate(${angle}deg) translateY(-90px)` }}
                    >
                      {n}
                    </span>
                  );
                })}
              </div>

              {/* Center hub */}
              <div className="absolute inset-0 m-auto rounded-full bg-[#111827] border-2 border-[#2a2f3a] z-10" style={{ width: 70, height: 70 }} />
            </div>

            {lastResult === null ? (
              <p className="text-gray-500 text-sm">{t('roulette.placeYourBetsAndSpin')}</p>
            ) : (
              <div className="text-center">
                <div className={`inline-flex items-center justify-center w-10 h-10 rounded-full text-lg font-black mb-1 ${
                  colorOf(lastResult) === 'red' ? 'bg-red-500 text-white' : colorOf(lastResult) === 'black' ? 'bg-white/10 text-white border border-white/20' : 'bg-green-500 text-black'
                }`}>
                  {lastResult}
                </div>
                {!isSpinning && lastNet !== null && (
                  <p className={`font-bold text-lg ${lastNet > 0 ? 'text-green-400' : 'text-red-400'}`}>
                    {lastNet > 0 ? `WIN +${lastNet.toFixed(4)} ${currency}` : `LOST ${Math.abs(lastNet).toFixed(4)} ${currency}`}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Table — wood rail + green felt, classic layout */}
          <div
            className="rounded-2xl p-2.5"
            style={{ background: 'linear-gradient(155deg, #7a5322 0%, #4a3315 55%, #2e1f0c 100%)', boxShadow: '0 8px 24px rgba(0,0,0,0.5)' }}
          >
            <div
              className="rounded-xl p-3 space-y-2.5"
              style={{ background: 'radial-gradient(ellipse at 50% 15%, #0f6b40 0%, #0a4a2c 55%, #063822 100%)' }}
            >
              <div className="flex gap-[3px]" style={{ height: 288 }}>
                {/* Zero */}
                <button
                  onClick={() => placeBet('straight', [0])}
                  disabled={isSpinning}
                  className="relative w-10 shrink-0 rounded-sm bg-green-600 hover:bg-green-500 text-white text-xs font-bold flex items-center justify-center disabled:opacity-60 border border-[#d4af5a]/50"
                >
                  0
                  {chipAt('straight', [0]) && <BetChip amount={chipAt('straight', [0])!.amount} />}
                </button>

                {/* Number grid + hit zones */}
                <div className="relative flex-1">
                  <div className="grid grid-cols-3 h-full gap-[3px]">
                    {Array.from({ length: 12 }, (_, r) => (
                      <div key={r} className="contents">
                        {[0, 1, 2].map(c => {
                          const n = numberAt(r, c);
                          const isRed = RED_NUMBERS.has(n);
                          const bet = chipAt('straight', [n]);
                          return (
                            <button
                              key={n}
                              onClick={() => placeBet('straight', [n])}
                              disabled={isSpinning}
                              className={`relative rounded-sm text-xs font-bold text-white flex items-center justify-center disabled:opacity-60 border border-[#d4af5a]/40 ${
                                isRed ? 'bg-red-600 hover:bg-red-500' : 'bg-zinc-900 hover:bg-zinc-800'
                              }`}
                            >
                              {n}
                              {bet && <BetChip amount={bet.amount} />}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>

                  {/* Split / street / corner / six-line hit zones */}
                  {hitZones.map((z, i) => {
                    const bet = chipAt(z.type, z.numbers);
                    return (
                      <button
                        key={i}
                        onClick={() => placeBet(z.type, z.numbers)}
                        disabled={isSpinning}
                        title={`${z.type} (${z.numbers?.join(', ')})`}
                        className="absolute z-10 rounded-full bg-white/0 hover:bg-white/40 disabled:pointer-events-none"
                        style={{
                          left: `${z.xPct}%`,
                          top: `${z.yPct}%`,
                          width: 12,
                          height: 12,
                          transform: 'translate(-50%, -50%)',
                        }}
                      >
                        {bet && <BetChip amount={bet.amount} small />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Columns */}
              <div className="grid grid-cols-3 gap-[3px]">
                {[1, 2, 3].map(idx => {
                  const bet = chipAt('column', undefined, idx);
                  return (
                    <button
                      key={idx}
                      onClick={() => placeBet('column', undefined, idx)}
                      disabled={isSpinning}
                      className="relative py-1.5 rounded-sm bg-black/15 hover:bg-black/25 text-white text-xs font-semibold disabled:opacity-60 border border-[#d4af5a]/40"
                    >
                      2:1
                      {bet && <BetChip amount={bet.amount} />}
                    </button>
                  );
                })}
              </div>

              {/* Dozens */}
              <div className="grid grid-cols-3 gap-[3px]">
                {[{ idx: 1, label: t('roulette.n1st12') }, { idx: 2, label: t('roulette.n2nd12') }, { idx: 3, label: t('roulette.n3rd12') }].map(({ idx, label }) => {
                  const bet = chipAt('dozen', undefined, idx);
                  return (
                    <button
                      key={idx}
                      onClick={() => placeBet('dozen', undefined, idx)}
                      disabled={isSpinning}
                      className="relative py-2 rounded-sm bg-black/15 hover:bg-black/25 text-white text-xs font-semibold disabled:opacity-60 border border-[#d4af5a]/40"
                    >
                      {label}
                      {bet && <BetChip amount={bet.amount} />}
                    </button>
                  );
                })}
              </div>

              {/* Outside bets */}
              <div className="grid grid-cols-6 gap-[3px]">
                {([
                  ['low', '1-18'], ['even', 'Even'], ['red', 'Red'], ['black', 'Black'], ['odd', 'Odd'], ['high', '19-36'],
                ] as [BetType, string][]).map(([type, label]) => {
                  const bet = chipAt(type);
                  return (
                    <button
                      key={type}
                      onClick={() => placeBet(type)}
                      disabled={isSpinning}
                      className={`relative py-2 rounded-sm text-xs font-semibold disabled:opacity-60 border border-[#d4af5a]/40 ${
                        type === 'red' ? 'bg-red-600 hover:bg-red-500 text-white' :
                        type === 'black' ? 'bg-zinc-900 hover:bg-zinc-800 text-white' :
                        'bg-black/15 hover:bg-black/25 text-white'
                      }`}
                    >
                      {label}
                      {bet && <BetChip amount={bet.amount} />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Chip selector + controls */}
          <div className="bg-[#111827] rounded-2xl border border-white/5 p-4 space-y-3">
            <div className="flex items-center gap-2">
              <span className="text-xs text-gray-400 mr-1">{t('roulette.chip')}</span>
              {CHIP_VALUES.map(v => (
                <button
                  key={v}
                  onClick={() => setChipValue(v)}
                  className={`w-10 h-10 rounded-full text-xs font-bold flex items-center justify-center transition-transform ${
                    chipValue === v ? 'scale-110' : 'hover:scale-105'
                  } ${v === 1 ? 'text-black' : 'text-white'}`}
                  style={{
                    background: CHIP_COLORS[v],
                    boxShadow: chipValue === v
                      ? '0 0 0 2px #78350f, 0 0 0 4px #fef3c7, 0 0 12px 2px rgba(250,204,21,0.6)'
                      : '0 0 0 2px #78350f, 0 0 0 4px #fef3c7',
                  }}
                >
                  {v}
                </button>
              ))}
              <div className="flex-1" />
              <button onClick={undoLastChip} disabled={isSpinning || betOrder.length === 0} className="w-9 h-9 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-40 flex items-center justify-center text-gray-300">
                <Undo2 className="w-4 h-4" />
              </button>
              <button onClick={clearBets} disabled={isSpinning || bets.size === 0} className="w-9 h-9 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-40 flex items-center justify-center text-gray-300">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>

            <button
              onClick={handleSpin}
              disabled={isSpinning || !user}
              className="w-full py-3 rounded-xl font-bold text-lg bg-green-500 hover:bg-green-400 text-black transition-colors disabled:opacity-60"
            >
              {!user ? t('roulette.loginToPlay') : isSpinning ? t('roulette.spinning') : `Spin — ${totalStaked.toFixed(2)} ${currency} staked`}
            </button>

            {betError && <p className="text-red-400 text-xs text-center">{betError}</p>}
            <div className="flex items-center justify-between text-xs text-gray-500">
              <span>{t('roulette.balance')}{' '}{balance.toFixed(4)} {currency}</span>
              {bets.size > 0 && <span>{t('roulette.maxPotential')}{' '}{maxPotentialPayout.toFixed(2)} {currency}</span>}
              <span>{t('roulette.houseEdge270')}</span>
            </div>
          </div>

          {/* Provably fair info */}
          <div className="bg-[#111827] rounded-xl border border-white/5 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-gray-500 truncate">
                <span className="text-gray-400 font-medium">{t('roulette.provablyFair')}</span>{' '}{t('roulette.seedHash')}{' '}
                <span className="font-mono text-gray-600">{seedInfo?.serverSeedHash.slice(0, 32) ?? '—'}...</span>
                {' '}{t('roulette.nonce')}{' '}<span className="font-mono text-gray-600">{seedInfo?.nonce ?? 0}</span>
              </p>
              <button
                onClick={handleRotateSeed}
                className="shrink-0 flex items-center gap-1 text-xs text-gray-400 hover:text-white bg-white/5 hover:bg-white/10 rounded-lg px-2 py-1 transition-colors"
              >
                <RefreshCw className="w-3 h-3" />{' '}{t('roulette.rotateSeed')}
              </button>
            </div>
            {revealed && (
              <p className="text-xs text-gray-600 font-mono break-all">
                {t('roulette.previousSeedRevealed')}{' '}{revealed.serverSeed}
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

function BetChip({ amount, small }: { amount: number; small?: boolean }) {
  return (
    <span
      className={`absolute -top-1.5 -right-1.5 rounded-full bg-gradient-to-br from-yellow-300 to-yellow-600 text-black font-bold flex items-center justify-center ${
        small ? 'text-[8px] w-4 h-4' : 'text-[9px] w-5 h-5'
      }`}
      style={{ boxShadow: '0 0 0 1.5px #78350f, 0 0 0 3px #fef3c7, 0 2px 4px rgba(0,0,0,0.5)' }}
    >
      {amount}
    </span>
  );
}
