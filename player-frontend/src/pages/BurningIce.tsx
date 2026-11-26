import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { burningIceApi } from '@/lib/api';
import { Header } from '@/components/Header';
import { Sidebar } from '@/components/Sidebar';
import { useSidebar } from '@/hooks/useSidebar';
import { LoginModal } from '@/components/LoginModal';
import { RegisterModal } from '@/components/RegisterModal';
import { MobileBottomNav } from '@/components/MobileBottomNav';
import { RefreshCw, Mic, MicOff } from 'lucide-react';

import { useTranslation } from 'react-i18next';
// ── Symbols ──────────────────────────────────────────────────────────────────

type IceSymbol = 'flame' | 'snowflake' | 'droplet' | 'bolt' | 'coin';

const SYMBOL_EMOJI: Record<IceSymbol, string> = {
  flame: '🔥', snowflake: '❄️', droplet: '💧', bolt: '⚡', coin: '🪙',
};
const ALL_SYMBOLS: IceSymbol[] = ['flame', 'snowflake', 'droplet', 'bolt', 'coin'];
const REGULAR_PAYOUT: Record<Exclude<IceSymbol, 'coin'>, number> = { flame: 0.5, snowflake: 0.5, droplet: 0.8, bolt: 1 };
const REELS = 5;
const ROWS = 3;
const TRIGGER_COIN_COUNT = 6;
const GRAND_JACKPOT_MULTIPLIER = 500;

const IDLE_GRID: IceSymbol[][] = [
  ['flame', 'snowflake', 'droplet'],
  ['bolt', 'flame', 'snowflake'],
  ['droplet', 'bolt', 'flame'],
  ['snowflake', 'droplet', 'bolt'],
  ['flame', 'bolt', 'snowflake'],
];

function randomSymbol(): IceSymbol {
  return ALL_SYMBOLS[Math.floor(Math.random() * ALL_SYMBOLS.length)];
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
function playCoin(ctx: AudioContext) { playTone(ctx, 1046, 0.08, 'triangle', 0.1); }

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

interface CoinLock { reel: number; row: number; value: number; }
interface BonusStep { newCoins: CoinLock[]; respinsLeft: number; }
interface BurningIceSpinData {
  id: string;
  grid: IceSymbol[][];
  initialCoins: CoinLock[];
  regularPayout: number;
  bonusTriggered: boolean;
  bonusSteps: BonusStep[];
  grandJackpot: boolean;
  finalCoins: CoinLock[];
  totalPayout: number;
}
interface SeedInfo { serverSeedHash: string; clientSeed: string; nonce: number; }
interface SpinHistoryItem { id: string; net: number; }

export default function BurningIce() {
  const { t } = useTranslation();
  const { user, wallet } = useAuth();
  const { sidebarOpen, toggleSidebar } = useSidebar();
  const [signInOpen, setSignInOpen] = useState(false);
  const [signUpOpen, setSignUpOpen] = useState(false);

  const [betAmount, setBetAmount] = useState('1');
  const [isSpinning, setIsSpinning] = useState(false);
  const [betError, setBetError] = useState<string | null>(null);

  const [grid, setGrid] = useState<IceSymbol[][]>(IDLE_GRID);
  const [lockedCoins, setLockedCoins] = useState<Map<string, number>>(new Map());
  const [spinKey, setSpinKey] = useState(0);
  const [respinsLeft, setRespinsLeft] = useState<number | null>(null);
  const [lastTotalPayout, setLastTotalPayout] = useState<number | null>(null);
  const [history, setHistory] = useState<SpinHistoryItem[]>([]);

  const [seedInfo, setSeedInfo] = useState<SeedInfo | null>(null);
  const [revealed, setRevealed] = useState<{ serverSeed: string; serverSeedHash: string } | null>(null);

  const [commentary, setCommentary] = useState('Placez votre mise pour déclencher le brasier...');
  const [commentaryKey, setCommentaryKey] = useState(0);
  const [voiceEnabled, setVoiceEnabled] = useState(() => localStorage.getItem('burnice_voice_enabled') !== 'false');
  const voiceEnabledRef = useRef(voiceEnabled);
  useEffect(() => {
    voiceEnabledRef.current = voiceEnabled;
    localStorage.setItem('burnice_voice_enabled', String(voiceEnabled));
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
    burningIceApi.getSeed().then(res => setSeedInfo(res.data)).catch(() => { /* seed created on first spin */ });
  }, [user]);

  const handleSpin = async () => {
    if (!user) { setSignInOpen(true); return; }
    const amount = parseFloat(betAmount);
    if (isNaN(amount) || amount <= 0) return;
    if (amount > balance) { setBetError('Insufficient balance'); return; }

    setBetError(null);
    setIsSpinning(true);
    setLastTotalPayout(null);
    setRespinsLeft(null);
    say('Lancez les rouleaux enflammés !');

    try {
      const res = await burningIceApi.spin({ currency, betAmount: amount });
      const data: BurningIceSpinData = res.data;
      setSeedInfo(prev => prev ? { ...prev, nonce: prev.nonce + 1 } : prev);

      setGrid(data.grid);
      const coinMap = new Map<string, number>(data.initialCoins.map(c => [`${c.reel},${c.row}`, c.value]));
      setLockedCoins(coinMap);
      setSpinKey(k => k + 1);
      try { if (data.initialCoins.length > 0) playCoin(getAudioCtx()); } catch { /* audio unavailable */ }
      await wait(REELS * ROWS * 40 + 450);

      if (data.bonusTriggered) {
        try { playBonus(getAudioCtx()); } catch { /* audio unavailable */ }
        await say(`${data.initialCoins.length} pièces ! Hold and Win déclenché !`);
        setRespinsLeft(3);

        for (const step of data.bonusSteps) {
          await wait(700);
          setLockedCoins(prev => {
            const next = new Map(prev);
            for (const c of step.newCoins) next.set(`${c.reel},${c.row}`, c.value);
            return next;
          });
          setRespinsLeft(step.respinsLeft);
          if (step.newCoins.length > 0) {
            try { playCoin(getAudioCtx()); } catch { /* audio unavailable */ }
            await say(`Nouvelle pièce ! Relances à 3.`);
          } else {
            await say(`Aucune pièce. ${step.respinsLeft} relance${step.respinsLeft > 1 ? 's' : ''} restante${step.respinsLeft > 1 ? 's' : ''}.`);
          }
        }

        setRespinsLeft(null);
        if (data.grandJackpot) {
          try { playBonus(getAudioCtx()); } catch { /* audio unavailable */ }
          await say('GRAND JACKPOT ! La grille est complète !');
        }
      }

      setLastTotalPayout(data.totalPayout);
      setHistory(h => [{ id: data.id, net: data.totalPayout - amount }, ...h].slice(0, 30));

      if (data.totalPayout > 0) {
        try { playWin(getAudioCtx()); } catch { /* audio unavailable */ }
        say(`Vous gagnez ${data.totalPayout.toFixed(2)} !`);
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
      const res = await burningIceApi.rotateSeed();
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
            style={{ background: 'linear-gradient(155deg, #7c2d12 0%, #0c4a6e 55%, #082f49 100%)', boxShadow: '0 8px 24px rgba(0,0,0,0.5)' }}
          >
            <button
              onClick={() => setVoiceEnabled(v => !v)}
              aria-label={voiceEnabled ? t('burningIce.muteCommentator') : t('burningIce.unmuteCommentator')}
              className="absolute top-5 right-5 z-10 w-8 h-8 rounded-full bg-black/40 hover:bg-black/60 flex items-center justify-center text-gray-300 hover:text-white transition-colors"
            >
              {voiceEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            </button>

            <div className="absolute top-5 left-5 z-10 max-w-[60%]">
              <p key={commentaryKey} className="ice-caption-enter text-xs text-white/90 bg-black/40 rounded-full px-3 py-1 truncate">
                {commentary}
              </p>
            </div>

            <div className="text-center mb-2 pt-8 h-7">
              {respinsLeft !== null && (
                <span className="inline-block text-xs font-bold bg-yellow-400 text-black px-3 py-1 rounded-full">
                  {t('burningIce.holdAndWin')}{' '}{respinsLeft} respin{respinsLeft !== 1 ? 's' : ''} left
                </span>
              )}
            </div>

            <div className="grid grid-cols-5 gap-1.5 bg-black/40 rounded-xl p-2.5">
              {grid.map((col, reelIdx) => (
                <div key={reelIdx} className="flex flex-col gap-1.5">
                  {col.map((sym, row) => {
                    const key = `${reelIdx},${row}`;
                    const coinValue = lockedCoins.get(key);
                    return (
                      <div
                        key={`${spinKey}-${reelIdx}-${row}`}
                        className="ice-cell-reveal aspect-square rounded-lg overflow-hidden"
                        style={{ animationDelay: `${(reelIdx * ROWS + row) * 40}ms` }}
                      >
                        {coinValue !== undefined ? (
                          <div className="flex flex-col items-center justify-center w-full h-full bg-gradient-to-br from-yellow-300 to-yellow-600 text-black shadow-[0_0_10px_rgba(250,204,21,0.6)]">
                            <span className="text-lg leading-none">🪙</span>
                            <span className="text-[10px] font-bold leading-none mt-0.5">{coinValue}×</span>
                          </div>
                        ) : (
                          <div className="flex items-center justify-center w-full h-full bg-[#0a2540] text-2xl">
                            {SYMBOL_EMOJI[sym]}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>

            <div className="text-center mt-2 h-6">
              {lastTotalPayout !== null && (
                <p className={`font-bold text-lg ${lastTotalPayout > 0 ? 'text-green-400' : 'text-gray-400'}`}>
                  {lastTotalPayout > 0 ? `+${lastTotalPayout.toFixed(2)} ${currency}` : t('burningIce.pasDeGain')}
                </p>
              )}
            </div>

            <style>{`
              @keyframes ice-cell-reveal {
                0% { opacity: 0; transform: scale(0.5) rotateY(90deg); }
                100% { opacity: 1; transform: scale(1) rotateY(0deg); }
              }
              .ice-cell-reveal { animation: ice-cell-reveal 350ms ease-out both; }
              @keyframes ice-caption-enter { 0% { opacity: 0; transform: translateY(-4px); } 100% { opacity: 1; transform: translateY(0); } }
              .ice-caption-enter { animation: ice-caption-enter 200ms ease-out; }
            `}</style>
          </div>

          {/* Bet controls */}
          <div className="bg-[#111827] rounded-2xl border border-white/5 p-4 space-y-3">
            <div>
              <label className="text-xs text-gray-400 mb-1 block">{t('burningIce.bet')}{currency})</label>
              <input
                type="number"
                value={betAmount}
                onChange={e => setBetAmount(e.target.value)}
                disabled={isSpinning}
                className="w-full bg-[#0d0d1a] border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-orange-500/50 disabled:opacity-50"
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
              className="w-full py-3 rounded-xl font-bold text-lg bg-orange-500 hover:bg-orange-400 text-black transition-colors disabled:opacity-60"
            >
              {!user ? t('burningIce.loginToPlay') : isSpinning ? t('burningIce.spinning') : `Spin — ${(parseFloat(betAmount) || 0).toFixed(2)} ${currency}`}
            </button>

            {betError && <p className="text-red-400 text-xs text-center">{betError}</p>}
            <div className="flex items-center justify-between text-xs text-gray-500">
              <span>{t('burningIce.balance')}{' '}{balance.toFixed(4)} {currency}</span>
              <span>{TRIGGER_COIN_COUNT}{t('burningIce.coinsTriggersHoldAndWin')}</span>
            </div>
          </div>

          {/* Paytable */}
          <details className="bg-[#111827] rounded-2xl border border-white/5 p-4">
            <summary className="text-sm font-semibold text-white cursor-pointer">{t('burningIce.howItWorks')}</summary>
            <div className="mt-3 space-y-1.5 text-xs text-gray-400">
              <p>{t('burningIce.coinsCarryARandomValue')}{' '}{TRIGGER_COIN_COUNT}{t('burningIce.coinsAnywhereOnThe5')}{' '}{GRAND_JACKPOT_MULTIPLIER}{t('burningIce.grandJackpotOnTopOf')}</p>
              {(Object.keys(REGULAR_PAYOUT) as Exclude<IceSymbol, 'coin'>[]).map(sym => (
                <div key={sym} className="flex items-center justify-between pt-1 border-t border-white/5 first:border-t-0 first:pt-0">
                  <span className="flex items-center gap-2"><span className="text-lg">{SYMBOL_EMOJI[sym]}</span>{' '}{t('burningIce.n8AnywhereOnGrid')}</span>
                  <span className="font-mono">{REGULAR_PAYOUT[sym]}{t('burningIce.bet2')}</span>
                </div>
              ))}
            </div>
          </details>

          {/* Provably fair info */}
          <div className="bg-[#111827] rounded-xl border border-white/5 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-gray-500 truncate">
                <span className="text-gray-400 font-medium">{t('burningIce.provablyFair')}</span>{' '}{t('burningIce.seedHash')}{' '}
                <span className="font-mono text-gray-600">{seedInfo?.serverSeedHash.slice(0, 32) ?? '—'}...</span>
                {' '}{t('burningIce.nonce')}{' '}<span className="font-mono text-gray-600">{seedInfo?.nonce ?? 0}</span>
              </p>
              <button
                onClick={handleRotateSeed}
                className="shrink-0 flex items-center gap-1 text-xs text-gray-400 hover:text-white bg-white/5 hover:bg-white/10 rounded-lg px-2 py-1 transition-colors"
              >
                <RefreshCw className="w-3 h-3" />{' '}{t('burningIce.rotateSeed')}
              </button>
            </div>
            {revealed && (
              <p className="text-xs text-gray-600 font-mono break-all">{t('burningIce.previousSeedRevealed')}{' '}{revealed.serverSeed}</p>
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
