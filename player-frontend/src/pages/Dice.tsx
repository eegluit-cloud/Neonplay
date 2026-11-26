import { useEffect, useRef, useState, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { diceApi } from '@/lib/api';
import { Header } from '@/components/Header';
import { Sidebar } from '@/components/Sidebar';
import { useSidebar } from '@/hooks/useSidebar';
import { LoginModal } from '@/components/LoginModal';
import { RegisterModal } from '@/components/RegisterModal';
import { MobileBottomNav } from '@/components/MobileBottomNav';
import { RefreshCw, Mic, MicOff } from 'lucide-react';

import { useTranslation } from 'react-i18next';
interface RollHistoryItem {
  id: string;
  sum: number;
  won: boolean;
}

interface SeedInfo {
  serverSeedHash: string;
  clientSeed: string;
  nonce: number;
}

interface BurstParticle {
  id: number;
  dx: number;
  dy: number;
  color: string;
  delay: number;
  size: number;
}

// ── Ambient starfield (canvas, twinkle-only — no drift needed here) ─────────

interface Star { x: number; y: number; r: number; speed: number; phase: number; }

function initStars(W: number, H: number, count: number): Star[] {
  return Array.from({ length: count }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    r: Math.random() * 1.1 + 0.3,
    speed: Math.random() * 0.4 + 0.1,
    phase: Math.random() * Math.PI * 2,
  }));
}

function drawStars(ctx: CanvasRenderingContext2D, stars: Star[], t: number) {
  for (const s of stars) {
    const twinkle = 0.4 + 0.6 * Math.abs(Math.sin(t * s.speed + s.phase));
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,255,255,${twinkle * 0.5})`;
    ctx.fill();
  }
}

// ── Die face — a flat 2D face that wobbles while rolling and flickers ───────
// through pip values, landing cleanly on the real rolled value.

const PIP_PATTERNS: Record<number, [number, number][]> = {
  1: [[2, 2]],
  2: [[1, 1], [3, 3]],
  3: [[1, 1], [2, 2], [3, 3]],
  4: [[1, 1], [1, 3], [3, 1], [3, 3]],
  5: [[1, 1], [1, 3], [2, 2], [3, 1], [3, 3]],
  6: [[1, 1], [1, 3], [2, 1], [2, 3], [3, 1], [3, 3]],
};

function DiceFace({ face, spinning, outcome }: { face: number; spinning: boolean; outcome: 'won' | 'lost' | null }) {
  const faceClass = [
    'dice-face-2d',
    spinning ? 'dice-face-2d-spinning' : '',
    !spinning && outcome === 'won' ? 'dice-face-2d-won' : '',
    !spinning && outcome === 'lost' ? 'dice-face-2d-lost' : '',
  ].filter(Boolean).join(' ');

  return (
    <div className={faceClass}>
      <div className="dice-face-grid">
        {(PIP_PATTERNS[face] ?? []).map(([row, col], i) => (
          <span key={i} className="dice-pip" style={{ gridRow: row, gridColumn: col }} />
        ))}
      </div>
    </div>
  );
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

const MIN_TARGET = 1;
const MAX_TARGET = 11; // 12 is shown but never selectable — max sum of two d6 is 12, so "over 12" can never win
const HOUSE_EDGE_PERCENT = 1;
const SUMS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
// Number of ways to roll each sum with two d6 (out of 36) — mirrors the backend's table
const SUM_WAYS: Record<number, number> = {
  2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1,
};

function computeWinChance(target: number): number {
  let favorable = 0;
  for (let s = target + 1; s <= 12; s++) favorable += SUM_WAYS[s] ?? 0;
  return (favorable / 36) * 100;
}

export default function Dice() {
  const { t } = useTranslation();
  const { user, wallet } = useAuth();
  const { sidebarOpen, toggleSidebar } = useSidebar();
  const [signInOpen, setSignInOpen] = useState(false);
  const [signUpOpen, setSignUpOpen] = useState(false);

  const [target, setTarget] = useState(6);
  const [betAmount, setBetAmount] = useState('10');
  const [isRolling, setIsRolling] = useState(false);
  const [hasRolled, setHasRolled] = useState(false);
  const [betError, setBetError] = useState<string | null>(null);

  const [die1Face, setDie1Face] = useState(1);
  const [die2Face, setDie2Face] = useState(1);
  const [lastSum, setLastSum] = useState<number | null>(null);
  const [lastWon, setLastWon] = useState<boolean | null>(null);
  const [lastPayout, setLastPayout] = useState<number | null>(null);
  const [history, setHistory] = useState<RollHistoryItem[]>([]);
  const [burst, setBurst] = useState<BurstParticle[]>([]);

  const [seedInfo, setSeedInfo] = useState<SeedInfo | null>(null);
  const [revealed, setRevealed] = useState<{ serverSeed: string; serverSeedHash: string } | null>(null);

  const [commentary, setCommentary] = useState('Placez une mise pour lancer les dés.');
  const [commentaryKey, setCommentaryKey] = useState(0);
  const [voiceEnabled, setVoiceEnabled] = useState(() => localStorage.getItem('dice_voice_enabled') !== 'false');
  const voiceEnabledRef = useRef(voiceEnabled);
  useEffect(() => {
    voiceEnabledRef.current = voiceEnabled;
    localStorage.setItem('dice_voice_enabled', String(voiceEnabled));
  }, [voiceEnabled]);
  useEffect(() => { warmupVoices(); }, []);

  const say = (text: string): Promise<void> => {
    setCommentary(text);
    setCommentaryKey(k => k + 1);
    return speakLine(text, voiceEnabledRef.current);
  };

  const starCanvasRef = useRef<HTMLCanvasElement>(null);
  const starWrapRef = useRef<HTMLDivElement>(null);
  const starsRef = useRef<Star[]>([]);
  const revealAnimRef = useRef<number | null>(null);

  const currency = wallet?.primaryCurrency ?? 'USDT';
  const balance = wallet ? (wallet.balances as any)[currency] ?? 0 : 0;

  const winChance = computeWinChance(target);
  const multiplier = parseFloat(((100 - HOUSE_EDGE_PERCENT) / winChance).toFixed(4));
  const potentialPayout = ((parseFloat(betAmount) || 0) * multiplier).toFixed(4);

  useEffect(() => {
    if (!user) return;
    diceApi.getSeed()
      .then(res => setSeedInfo(res.data))
      .catch(() => { /* seed will be created on first bet */ });
  }, [user]);

  // Ambient twinkling starfield behind the result panel
  useEffect(() => {
    const wrap = starWrapRef.current;
    const canvas = starCanvasRef.current;
    if (!wrap || !canvas) return;

    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      canvas.width = Math.round(width);
      canvas.height = Math.round(height);
      starsRef.current = initStars(canvas.width, canvas.height, Math.floor((canvas.width * canvas.height) / 5000));
    });
    ro.observe(wrap);

    let mounted = true;
    const loop = (t: number) => {
      if (!mounted) return;
      const ctx = canvas.getContext('2d');
      if (ctx && canvas.width > 0 && canvas.height > 0) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        drawStars(ctx, starsRef.current, t / 1000);
      }
      requestAnimationFrame(loop);
    };
    const rafId = requestAnimationFrame(loop);

    return () => {
      mounted = false;
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  const spawnBurst = useCallback((won: boolean) => {
    const count = won ? 22 : 14;
    const colors = won ? ['#22c55e', '#facc15', '#ffffff'] : ['#ef4444', '#f97316'];
    const particles: BurstParticle[] = Array.from({ length: count }, (_, i) => {
      const angle = won ? (-Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.1) : Math.random() * Math.PI * 2;
      const dist = 40 + Math.random() * 70;
      return {
        id: Date.now() + i,
        dx: Math.cos(angle) * dist,
        dy: Math.sin(angle) * dist,
        color: colors[Math.floor(Math.random() * colors.length)],
        delay: Math.random() * 80,
        size: 4 + Math.random() * 4,
      };
    });
    setBurst(particles);
  }, []);

  // Both dice flicker through random faces before landing on the real roll — builds suspense
  const animateReveal = useCallback((finalDie1: number, finalDie2: number, onDone: () => void) => {
    if (revealAnimRef.current) cancelAnimationFrame(revealAnimRef.current);
    const duration = 650;
    const start = performance.now();
    let lastFlicker = 0;

    const loop = (t: number) => {
      const elapsed = t - start;
      if (elapsed < duration) {
        if (t - lastFlicker > 80) {
          setDie1Face(1 + Math.floor(Math.random() * 6));
          setDie2Face(1 + Math.floor(Math.random() * 6));
          lastFlicker = t;
        }
        revealAnimRef.current = requestAnimationFrame(loop);
      } else {
        setDie1Face(finalDie1);
        setDie2Face(finalDie2);
        onDone();
      }
    };
    revealAnimRef.current = requestAnimationFrame(loop);
  }, []);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const getAudioCtx = () => {
    if (!audioCtxRef.current) {
      const Ctor = window.AudioContext || (window as any).webkitAudioContext;
      audioCtxRef.current = new Ctor();
    }
    if (audioCtxRef.current.state === 'suspended') audioCtxRef.current.resume();
    return audioCtxRef.current;
  };

  const handleRoll = async () => {
    if (!user) { setSignInOpen(true); return; }
    const amount = parseFloat(betAmount);
    if (isNaN(amount) || amount <= 0) return;
    if (amount > balance) { setBetError('Insufficient balance'); return; }

    setBetError(null);
    setIsRolling(true);
    setHasRolled(true);
    setBurst([]);
    say('Lancez les dés !');
    try {
      const res = await diceApi.placeBet({ amount, currency, target });
      const data = res.data;
      setSeedInfo(prev => prev ? { ...prev, nonce: data.nonce + 1 } : prev);

      animateReveal(data.die1, data.die2, () => {
        setLastSum(data.sum);
        setLastWon(data.won);
        setLastPayout(data.payout);
        setHistory(h => [{ id: data.id, sum: data.sum, won: data.won }, ...h].slice(0, 24));
        spawnBurst(data.won);
        setIsRolling(false);
        try { data.won ? playWin(getAudioCtx()) : playLose(getAudioCtx()); } catch { /* audio unavailable */ }
        say(data.won
          ? `Le total est ${data.sum} ! Vous gagnez ${data.payout.toFixed(2)}.`
          : `Le total est ${data.sum}. Dommage, vous perdez.`);
      });
    } catch (err: any) {
      setBetError(err?.response?.data?.message ?? 'Bet failed');
      setIsRolling(false);
    }
  };

  const handleRotateSeed = async () => {
    try {
      const res = await diceApi.rotateSeed();
      const data = res.data;
      setRevealed({ serverSeed: data.revealedServerSeed, serverSeedHash: data.revealedServerSeedHash });
      setSeedInfo({ serverSeedHash: data.nextServerSeedHash, clientSeed: data.nextClientSeed, nonce: 0 });
    } catch { /* ignore */ }
  };

  const outcome: 'won' | 'lost' | null = isRolling ? null : lastWon === null ? null : lastWon ? 'won' : 'lost';

  return (
    <div className="min-h-screen bg-[#0d0d1a]">
      <Header onOpenSignIn={() => setSignInOpen(true)} onOpenSignUp={() => setSignUpOpen(true)} onToggleSidebar={toggleSidebar} />
      <Sidebar isOpen={sidebarOpen} onToggle={toggleSidebar} onOpenSpinGift={() => {}} />

      <div className={`transition-all duration-300 pt-14 md:pt-16 pb-20 md:pb-0 ${sidebarOpen ? 'md:ml-56' : 'md:ml-16'}`}>
        <div className="p-3 md:p-4 max-w-4xl mx-auto space-y-3">

          {/* Roll history bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {history.map(h => (
              <span
                key={h.id}
                className={`shrink-0 text-xs font-bold px-2 py-0.5 rounded-full ${
                  h.won ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'
                }`}
              >
                {h.sum}
              </span>
            ))}
          </div>

          {/* Result display */}
          <div ref={starWrapRef} className="relative bg-[#111827] rounded-2xl border border-white/5 p-6 flex flex-col items-center justify-center overflow-hidden" style={{ minHeight: 200 }}>
            <canvas ref={starCanvasRef} className="absolute inset-0 w-full h-full" />

            <button
              onClick={() => setVoiceEnabled(v => !v)}
              aria-label={voiceEnabled ? t('dice.muteCommentator') : t('dice.unmuteCommentator')}
              className="absolute top-2 right-2 z-10 w-8 h-8 rounded-full bg-black/40 hover:bg-black/60 flex items-center justify-center text-gray-300 hover:text-white transition-colors"
            >
              {voiceEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            </button>

            <div className="absolute top-2 left-2 z-10 max-w-[70%]">
              <p key={commentaryKey} className="dice-caption-enter text-xs text-white/90 bg-black/40 rounded-full px-3 py-1 truncate">
                {commentary}
              </p>
            </div>

            <div className="absolute inset-0 pointer-events-none">
              {burst.map(p => (
                <span
                  key={p.id}
                  className="dice-particle"
                  style={{
                    ['--dx' as any]: `${p.dx}px`,
                    ['--dy' as any]: `${p.dy}px`,
                    left: '50%',
                    top: '50%',
                    width: p.size,
                    height: p.size,
                    background: p.color,
                    animationDelay: `${p.delay}ms`,
                  }}
                />
              ))}
            </div>

            <div className="relative mb-3 flex items-center gap-3">
              <DiceFace face={die1Face} spinning={isRolling} outcome={outcome} />
              <DiceFace face={die2Face} spinning={isRolling} outcome={outcome} />
            </div>

            {!hasRolled ? (
              <p className="relative text-gray-500 text-sm">{t('dice.placeABetToRoll')}</p>
            ) : (
              <div className="relative text-center">
                <p className={`text-5xl font-black tabular-nums ${
                  isRolling ? 'text-white' : lastWon ? 'text-green-400' : 'text-red-400'
                }`}>
                  {die1Face + die2Face}
                </p>
                <p className="text-xs text-gray-500 mt-0.5">{die1Face} + {die2Face}</p>
                {!isRolling && lastSum !== null && (
                  <p className={`font-bold text-lg mt-1 ${lastWon ? 'text-green-400' : 'text-red-400'}`}>
                    {lastWon ? `WIN +${lastPayout?.toFixed(4)} ${currency}` : 'LOST'}
                  </p>
                )}
              </div>
            )}

            <style>{`
              @keyframes dice-particle-burst {
                0% { transform: translate(-50%, -50%) translate(0, 0) scale(1); opacity: 1; }
                100% { transform: translate(-50%, -50%) translate(var(--dx), var(--dy)) scale(0.3); opacity: 0; }
              }
              .dice-particle {
                position: absolute;
                border-radius: 9999px;
                animation: dice-particle-burst 700ms ease-out forwards;
              }
              .dice-face-2d {
                width: 56px;
                height: 56px;
                background: #1a1f2e;
                border: 2px solid rgba(255,255,255,0.15);
                border-radius: 12px;
                transition: transform 0.25s ease-out, border-color 0.25s, box-shadow 0.25s;
              }
              .dice-face-2d-spinning {
                animation: dice-wobble 0.35s ease-in-out infinite;
              }
              @keyframes dice-wobble {
                0%, 100% { transform: rotate(0deg) scale(1); }
                25% { transform: rotate(-14deg) scale(1.08); }
                75% { transform: rotate(14deg) scale(1.08); }
              }
              .dice-face-grid {
                display: grid;
                grid-template-columns: repeat(3, 1fr);
                grid-template-rows: repeat(3, 1fr);
                width: 100%;
                height: 100%;
                padding: 9px;
                box-sizing: border-box;
              }
              .dice-pip {
                width: 8px;
                height: 8px;
                border-radius: 9999px;
                background: #9ca3af;
                justify-self: center;
                align-self: center;
              }
              .dice-face-2d-won {
                border-color: rgba(34,197,94,0.6);
                box-shadow: 0 0 16px rgba(34,197,94,0.4);
              }
              .dice-face-2d-won .dice-pip { background: #4ade80; }
              .dice-face-2d-lost {
                border-color: rgba(239,68,68,0.6);
                box-shadow: 0 0 16px rgba(239,68,68,0.4);
              }
              .dice-face-2d-lost .dice-pip { background: #f87171; }

              @keyframes dice-caption-enter {
                0% { opacity: 0; transform: translateY(-4px); }
                100% { opacity: 1; transform: translateY(0); }
              }
              .dice-caption-enter { animation: dice-caption-enter 200ms ease-out; }
            `}</style>
          </div>

          {/* Target picker: roll over 1-10, with a probability bar for sums 2-12 */}
          <div className="bg-[#111827] rounded-2xl border border-white/5 p-4 space-y-3">
            <div className="flex h-10 rounded-lg overflow-hidden bg-black/30">
              {SUMS.map(s => {
                const width = (SUM_WAYS[s] / 36) * 100;
                const isWinZone = s > target;
                const isRolledSum = !isRolling && lastSum === s;
                return (
                  <div
                    key={s}
                    style={{ width: `${width}%` }}
                    className={`relative flex items-center justify-center text-[10px] font-mono border-r border-black/40 last:border-r-0 transition-colors ${
                      isWinZone ? 'bg-green-500/25 text-green-300' : 'bg-red-500/10 text-red-300/70'
                    } ${isRolledSum ? (lastWon ? 'ring-2 ring-inset ring-green-400' : 'ring-2 ring-inset ring-red-400') : ''}`}
                  >
                    {s}
                  </div>
                );
              })}
            </div>

            <div>
              <label className="text-xs text-gray-400 mb-1 block">{t('dice.rollOver')}</label>
              <div className="grid grid-cols-6 gap-1">
                {Array.from({ length: 12 }, (_, i) => i + 1).map(t => {
                  const impossible = t > MAX_TARGET;
                  return (
                    <button
                      key={t}
                      onClick={() => !impossible && setTarget(t)}
                      disabled={isRolling || impossible}
                      title={impossible ? 'Impossible bet — max sum of two dice is 12' : undefined}
                      className={`py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                        target === t ? 'bg-green-500 text-black' : 'bg-white/5 text-gray-400 hover:bg-white/10'
                      }`}
                    >
                      {t}
                    </button>
                  );
                })}
              </div>
            </div>

            <p className="text-xs text-gray-500">
              {t('dice.winIfTheTwoDice')}{' '}{target}{' '}{t('dice.winChance')}{' '}{winChance.toFixed(2)}% · {multiplier.toFixed(4)}×
            </p>
          </div>

          {/* Bet controls */}
          <div className="bg-[#111827] rounded-2xl border border-white/5 p-4 space-y-3">
            <div>
              <label className="text-xs text-gray-400 mb-1 block">{t('dice.betAmount')}{currency})</label>
              <input
                type="number"
                value={betAmount}
                onChange={e => setBetAmount(e.target.value)}
                disabled={isRolling}
                className="w-full bg-[#0d0d1a] border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-green-500/50 disabled:opacity-50"
                placeholder="0.00"
                min="0.01"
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
                    disabled={isRolling}
                    className="flex-1 text-xs bg-white/5 hover:bg-white/10 text-gray-400 rounded px-2 py-1 disabled:opacity-40"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={handleRoll}
              disabled={isRolling || !user}
              className="w-full py-3 rounded-xl font-bold text-lg bg-green-500 hover:bg-green-400 text-black transition-colors disabled:opacity-60"
            >
              {!user ? t('dice.loginToPlay') : isRolling ? t('dice.rolling') : `Roll — Win ${potentialPayout} ${currency}`}
            </button>

            {betError && (
              <p className="text-red-400 text-xs text-center">{betError}</p>
            )}
            <div className="flex items-center justify-between text-xs text-gray-500">
              <span>{t('dice.balance')}{' '}{balance.toFixed(4)} {currency}</span>
              <span>{t('dice.houseEdge')}{' '}{HOUSE_EDGE_PERCENT}%</span>
            </div>
          </div>

          {/* Provably fair info */}
          <div className="bg-[#111827] rounded-xl border border-white/5 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-gray-500 truncate">
                <span className="text-gray-400 font-medium">{t('dice.provablyFair')}</span>{' '}{t('dice.seedHash')}{' '}
                <span className="font-mono text-gray-600">{seedInfo?.serverSeedHash.slice(0, 32) ?? '—'}...</span>
                {' '}{t('dice.nonce')}{' '}<span className="font-mono text-gray-600">{seedInfo?.nonce ?? 0}</span>
              </p>
              <button
                onClick={handleRotateSeed}
                className="shrink-0 flex items-center gap-1 text-xs text-gray-400 hover:text-white bg-white/5 hover:bg-white/10 rounded-lg px-2 py-1 transition-colors"
              >
                <RefreshCw className="w-3 h-3" />{' '}{t('dice.rotateSeed')}
              </button>
            </div>
            {revealed && (
              <p className="text-xs text-gray-600 font-mono break-all">
                {t('dice.previousSeedRevealed')}{' '}{revealed.serverSeed}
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
