import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { blackjackApi } from '@/lib/api';
import { Header } from '@/components/Header';
import { Sidebar } from '@/components/Sidebar';
import { useSidebar } from '@/hooks/useSidebar';
import { LoginModal } from '@/components/LoginModal';
import { RegisterModal } from '@/components/RegisterModal';
import { MobileBottomNav } from '@/components/MobileBottomNav';
import { RefreshCw, Volume2, VolumeX } from 'lucide-react';

import { useTranslation } from 'react-i18next';
// ── Card model — 0-51, rank = card % 13 (0=A .. 9=10,10=J,11=Q,12=K) ────────

const SUIT_SYMBOLS = ['♠', '♥', '♦', '♣'];
const RANK_LABELS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

function cardRank(c: number) { return c % 13; }
function cardSuit(c: number) { return Math.floor(c / 13); }
function isRedCard(c: number) { const s = cardSuit(c); return s === 1 || s === 2; }
function rankLabel(c: number) { return RANK_LABELS[cardRank(c)]; }

const RANK_LABELS_FR = ['As', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'Valet', 'Dame', 'Roi'];
function rankLabelFr(c: number) { return RANK_LABELS_FR[cardRank(c)]; }

function localHandValue(cards: number[]): number {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    const r = cardRank(c);
    if (r === 0) { aces++; total += 11; }
    else if (r >= 9) total += 10;
    else total += r + 1;
  }
  while (total > 21 && aces > 0) { total -= 10; aces--; }
  return total;
}

type DealFrom = 'dealer' | 'player' | 'none';

function PlayingCard({ card, faceDown, from = 'none' }: { card?: number; faceDown?: boolean; from?: DealFrom }) {
  const dealClass = from === 'dealer' ? 'bj-deal-dealer' : from === 'player' ? 'bj-deal-player' : 'bj-card-enter';

  if (faceDown || card === undefined) {
    return (
      <div className={`${dealClass} w-12 h-16 rounded-md border-2 border-white/20 bg-gradient-to-br from-blue-900 to-blue-950 flex items-center justify-center shrink-0`}>
        <div
          className="w-8 h-11 rounded border border-white/20"
          style={{ backgroundImage: 'repeating-linear-gradient(45deg, rgba(255,255,255,0.08) 0 4px, transparent 4px 8px)' }}
        />
      </div>
    );
  }
  const red = isRedCard(card);
  return (
    <div className={`${dealClass} w-12 h-16 rounded-md bg-white flex flex-col items-center justify-center shadow shrink-0 ${red ? 'text-red-600' : 'text-zinc-900'}`}>
      <span className="text-sm font-bold leading-none">{RANK_LABELS[cardRank(card)]}</span>
      <span className="text-base leading-none">{SUIT_SYMBOLS[cardSuit(card)]}</span>
    </div>
  );
}

function DeckShoe() {
  return (
    <div className="absolute top-3 right-3 z-0 pointer-events-none" style={{ width: 48, height: 64 }}>
      {[0, 1, 2, 3, 4].map(i => (
        <div
          key={i}
          className="absolute w-12 h-16 rounded-md border-2 border-white/20 bg-gradient-to-br from-blue-900 to-blue-950 shadow"
          style={{ top: -i * 1.2, left: -i * 0.8 }}
        >
          <div
            className="absolute inset-1 rounded border border-white/20"
            style={{ backgroundImage: 'repeating-linear-gradient(45deg, rgba(255,255,255,0.08) 0 4px, transparent 4px 8px)' }}
          />
        </div>
      ))}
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

function playCardSound(ctx: AudioContext) {
  playTone(ctx, 1400, 0.05, 'triangle', 0.05);
}

// ── Voice commentary (Web Speech API — no external assets) ──────────────────

let cachedFrenchVoice: SpeechSynthesisVoice | null | undefined; // undefined = not resolved yet

function pickFrenchVoice(): SpeechSynthesisVoice | null {
  if (cachedFrenchVoice !== undefined) return cachedFrenchVoice;
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) return null; // not loaded yet — warmupVoices() will populate the cache
  cachedFrenchVoice = voices.find(v => v.lang?.toLowerCase().startsWith('fr')) ?? null;
  return cachedFrenchVoice;
}

// Voice lists load asynchronously in most browsers — prime the cache once so the
// first spoken line doesn't miss the French voice while it's still loading.
function warmupVoices() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  if (window.speechSynthesis.getVoices().length > 0) { pickFrenchVoice(); return; }
  window.speechSynthesis.addEventListener('voiceschanged', () => pickFrenchVoice(), { once: true });
}

// Resolves once the line has actually finished being spoken (not just started) —
// callers await this so the game never advances mid-sentence and cuts a line off.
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

const DEAL_STEP_MS = 300;

// ── Types ────────────────────────────────────────────────────────────────────

interface HandPublic {
  cards: number[];
  value: number;
  soft: boolean;
  bet: number;
  status: 'playing' | 'stand' | 'bust' | 'blackjack';
  doubled: boolean;
  payout?: number;
}

interface RoundPublic {
  id: string;
  status: 'active' | 'settled';
  currency: string;
  dealerCards: number[];
  dealerValue?: number;
  hands: HandPublic[];
  activeHandIndex: number | null;
  legalActions: ('hit' | 'stand' | 'double' | 'split')[];
  totalPayout?: number;
}

// ── Commentary line generation ───────────────────────────────────────────────

function initialDealLine(data: RoundPublic): string {
  if (data.status === 'settled') return 'Voyons la main du croupier...';
  const hand = data.hands[0];
  return `Le croupier montre un ${rankLabelFr(data.dealerCards[0])}. Vous avez ${hand.value}${hand.soft ? ' souple' : ''}. Bonne chance !`;
}

function dealerStepLine(finalRound: RoundPublic, revealedCount: number): string {
  const cardsSoFar = finalRound.dealerCards.slice(0, revealedCount);
  const value = localHandValue(cardsSoFar);
  const justRevealed = finalRound.dealerCards[revealedCount - 1];

  if (revealedCount === 2) {
    if (value === 21) return `La carte cachée du croupier est un ${rankLabelFr(justRevealed)} — le croupier a un blackjack !`;
    return `La carte cachée du croupier est un ${rankLabelFr(justRevealed)}. Cela fait ${value}.`;
  }
  if (value > 21) return `Le croupier tire un ${rankLabelFr(justRevealed)} — il dépasse à ${value} !`;
  return `Le croupier tire un ${rankLabelFr(justRevealed)}. Maintenant à ${value}.`;
}

function outcomeLine(finalRound: RoundPublic): string {
  const totalBet = finalRound.hands.reduce((s, h) => s + h.bet, 0);
  const net = (finalRound.totalPayout ?? 0) - totalBet;

  if (finalRound.hands.length > 1) {
    if (net > 0) return `Excellente manche ! Vous gagnez ${net.toFixed(2)} au total.`;
    if (net === 0) return 'Match nul — vous êtes à égalité au total.';
    return `Manche difficile — vous perdez ${Math.abs(net).toFixed(2)} au total.`;
  }

  const h = finalRound.hands[0];
  if (h.status === 'bust') return 'Dépassé ! Vous perdez cette main.';
  if (h.status === 'blackjack') {
    return (h.payout ?? 0) > h.bet
      ? `Le blackjack paie ! Vous gagnez ${((h.payout ?? 0) - h.bet).toFixed(2)}.`
      : 'Le croupier a aussi un blackjack — égalité.';
  }
  if (net > 0) return `Vous gagnez ${net.toFixed(2)} !`;
  if (net === 0) return 'Égalité — votre mise est remboursée.';
  return 'Désolé, vous perdez cette main.';
}

interface SeedInfo { serverSeedHash: string; clientSeed: string; shoeNonce: number; cardsRemaining: number; }
interface HistoryItem { id: string; net: number; }

export default function Blackjack() {
  const { t } = useTranslation();
  const { user, wallet } = useAuth();
  const { sidebarOpen, toggleSidebar } = useSidebar();
  const [signInOpen, setSignInOpen] = useState(false);
  const [signUpOpen, setSignUpOpen] = useState(false);

  const [round, setRound] = useState<RoundPublic | null>(null);
  const [betAmount, setBetAmount] = useState('10');
  const [isBusy, setIsBusy] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);
  const [dealProgress, setDealProgress] = useState(4); // 0-4 during the initial deal-in stagger; 4 = fully dealt
  const [dealerRevealCount, setDealerRevealCount] = useState(1); // how many dealer cards to render as face-up
  const [betError, setBetError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);

  const [seedInfo, setSeedInfo] = useState<SeedInfo | null>(null);
  const [revealed, setRevealed] = useState<{ serverSeed: string; serverSeedHash: string } | null>(null);

  const [commentary, setCommentary] = useState('Placez une mise pour commencer.');
  const [commentaryKey, setCommentaryKey] = useState(0);
  const [voiceEnabled, setVoiceEnabled] = useState(() => localStorage.getItem('bj_voice_enabled') !== 'false');
  const voiceEnabledRef = useRef(voiceEnabled);
  useEffect(() => {
    voiceEnabledRef.current = voiceEnabled;
    localStorage.setItem('bj_voice_enabled', String(voiceEnabled));
  }, [voiceEnabled]);

  const mountedRef = useRef(true);
  useEffect(() => () => { mountedRef.current = false; }, []);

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

  const revealTimersRef = useRef<number[]>([]);
  const clearRevealTimers = () => {
    revealTimersRef.current.forEach(id => window.clearTimeout(id));
    revealTimersRef.current = [];
  };
  useEffect(() => () => clearRevealTimers(), []);
  useEffect(() => { warmupVoices(); }, []);

  useEffect(() => {
    if (!user) return;
    blackjackApi.getActiveRound().then(res => { if (res.data) { setRound(res.data); setDealerRevealCount(res.data.dealerCards.length); } }).catch(() => {});
    blackjackApi.getSeed().then(res => setSeedInfo(res.data)).catch(() => {});
  }, [user]);

  const recordSettlement = (data: RoundPublic) => {
    const totalBet = data.hands.reduce((s, h) => s + h.bet, 0);
    const net = (data.totalPayout ?? 0) - totalBet;
    setHistory(h => [{ id: data.id, net }, ...h].slice(0, 30));
    blackjackApi.getSeed().then(res => setSeedInfo(res.data)).catch(() => {});
    try { net > 0 ? playWin(getAudioCtx()) : net < 0 ? playLose(getAudioCtx()) : undefined; } catch { /* audio unavailable */ }
  };

  // Reveals dealer cards one at a time (hole-card flip, then each drawn card) instead of
  // dumping the whole resolved hand on screen at once. Each line is fully spoken (awaited)
  // before the next card flips, so the sequencing can never race ahead of and cut off the voice.
  // `startDelay` lets a preceding action's commentary (e.g. "You drew a King") stay on screen
  // for a beat before the dealer narration takes over.
  const animateDealerReveal = async (finalRound: RoundPublic, fromCount: number, startDelay = 300) => {
    await wait(startDelay);
    if (!mountedRef.current) return;
    await say('Voyons ce que le croupier a...');

    const total = finalRound.dealerCards.length;
    let i = fromCount;
    while (i < total && mountedRef.current) {
      await wait(250);
      i++;
      setDealerRevealCount(i);
      try { playCardSound(getAudioCtx()); } catch { /* audio unavailable */ }
      await say(dealerStepLine(finalRound, i));
    }
    if (!mountedRef.current) return;

    await wait(200);
    setIsAnimating(false);
    recordSettlement(finalRound);
    say(outcomeLine(finalRound)); // fire-and-forget — nothing further depends on this finishing
  };

  const handleDeal = async () => {
    if (!user) { setSignInOpen(true); return; }
    const amount = parseFloat(betAmount);
    if (isNaN(amount) || amount <= 0) return;
    if (amount > balance) { setBetError('Insufficient balance'); return; }

    setBetError(null);
    setIsBusy(true);
    clearRevealTimers();
    say('Distribution des cartes...');
    try {
      const res = await blackjackApi.deal({ amount, currency });
      const data: RoundPublic = res.data;
      setRound(data);
      setDealerRevealCount(1);
      setDealProgress(0);
      setIsAnimating(true);

      [1, 2, 3, 4].forEach((n, idx) => {
        revealTimersRef.current.push(window.setTimeout(() => {
          setDealProgress(n);
          try { playCardSound(getAudioCtx()); } catch { /* audio unavailable */ }
          if (n === 4) {
            if (data.status === 'settled') animateDealerReveal(data, 1, 400);
            else { setIsAnimating(false); say(initialDealLine(data)); }
          }
        }, DEAL_STEP_MS * (idx + 1)));
      });
    } catch (err: any) {
      setBetError(err?.response?.data?.message ?? 'Deal failed');
      setIsAnimating(false);
    } finally {
      setIsBusy(false);
    }
  };

  const handleAction = async (action: 'hit' | 'stand' | 'double' | 'split') => {
    if (!round || round.activeHandIndex === null) return;
    setIsBusy(true);
    setBetError(null);
    const wasActive = round.status === 'active';
    const handIndex = round.activeHandIndex;
    const preHand = round.hands[handIndex];

    if (action === 'hit') say('Je tire une carte...');
    else if (action === 'double') say('Vous doublez la mise !');
    else if (action === 'split') say(`Vous séparez vos ${rankLabelFr(preHand.cards[0])} !`);
    else if (action === 'stand') say('Vous restez.');

    try {
      const res = await blackjackApi.action({ roundId: round.id, handIndex, action });
      const data: RoundPublic = res.data;
      setRound(data);
      try { playCardSound(getAudioCtx()); } catch { /* audio unavailable */ }

      if (action === 'hit' || action === 'double') {
        const updatedHand = data.hands[handIndex];
        const newCard = updatedHand.cards[updatedHand.cards.length - 1];
        if (updatedHand.status === 'bust') say(`Vous tirez un ${rankLabelFr(newCard)} — cela fait ${updatedHand.value}. Dépassé !`);
        else say(`Vous tirez un ${rankLabelFr(newCard)}. Cela fait ${updatedHand.value}${updatedHand.soft ? ' souple' : ''}.`);
      }

      if (data.status === 'settled' && wasActive) {
        setIsAnimating(true);
        animateDealerReveal(data, dealerRevealCount, action === 'stand' ? 700 : 1000);
      }
    } catch (err: any) {
      setBetError(err?.response?.data?.message ?? 'Action failed');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRotateSeed = async () => {
    try {
      const res = await blackjackApi.rotateSeed();
      const data = res.data;
      setRevealed({ serverSeed: data.revealedServerSeed, serverSeedHash: data.revealedServerSeedHash });
      setSeedInfo({ serverSeedHash: data.nextServerSeedHash, clientSeed: data.nextClientSeed, shoeNonce: (seedInfo?.shoeNonce ?? 0) + 1, cardsRemaining: 312 });
    } catch (err: any) {
      setBetError(err?.response?.data?.message ?? null);
    }
  };

  const canDeal = (!round || round.status === 'settled') && !isAnimating;
  const settledRevealed = round?.status === 'settled' && !isAnimating;
  const isFreshDeal = round !== null && round.hands.length === 1 && round.hands[0].cards.length === 2 && dealProgress < 4;

  const handOutcomeLabel = (h: HandPublic) => {
    if (h.status === 'bust') return <span className="text-red-400">BUST</span>;
    if (settledRevealed && h.status === 'blackjack') {
      if (h.payout !== undefined && h.payout > h.bet) return <span className="text-yellow-400">{t('blackjack.blackjack')}{(h.payout - h.bet).toFixed(2)}</span>;
      return <span className="text-gray-400">{t('blackjack.pushDealerBlackjack')}</span>;
    }
    if (settledRevealed && h.payout !== undefined) {
      if (h.payout > h.bet) return <span className="text-green-400">{t('blackjack.win')}{(h.payout - h.bet).toFixed(2)}</span>;
      if (h.payout === h.bet) return <span className="text-gray-400">PUSH</span>;
      return <span className="text-red-400">LOST</span>;
    }
    return null;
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

          {/* Table */}
          <div
            className="rounded-2xl p-2.5"
            style={{ background: 'linear-gradient(155deg, #7a5322 0%, #4a3315 55%, #2e1f0c 100%)', boxShadow: '0 8px 24px rgba(0,0,0,0.5)' }}
          >
            <div
              className="relative rounded-xl p-4 space-y-6 min-h-[320px]"
              style={{ background: 'radial-gradient(ellipse at 50% 15%, #0f6b40 0%, #0a4a2c 55%, #063822 100%)' }}
            >
              <DeckShoe />

              <button
                onClick={() => setVoiceEnabled(v => !v)}
                aria-label={voiceEnabled ? t('blackjack.muteDealerVoice') : t('blackjack.unmuteDealerVoice')}
                className="absolute top-3 left-3 z-10 w-8 h-8 rounded-full bg-black/30 hover:bg-black/50 flex items-center justify-center text-white/80 hover:text-white transition-colors"
              >
                {voiceEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>

              {/* Dealer commentary caption */}
              <div className="flex justify-center">
                <p key={commentaryKey} className="bj-caption-enter text-center text-xs text-white/90 bg-black/25 rounded-full px-3 py-1 max-w-full truncate">
                  {commentary}
                </p>
              </div>

              {/* Dealer */}
              <div>
                <p className="text-center text-xs text-white/70 mb-2 h-4">
                  {round?.status === 'settled' && (settledRevealed ? `Dealer — ${round.dealerValue}` : t('blackjack.dealerIsRevealing'))}
                  {round?.status === 'active' && t('blackjack.dealer')}
                  {!round && t('blackjack.dealer')}
                </p>
                <div className="flex justify-center gap-1.5">
                  {!round && <PlayingCard faceDown />}
                  {round?.status === 'active' && (
                    <>
                      {(!isFreshDeal || dealProgress >= 2) && <PlayingCard card={round.dealerCards[0]} from="dealer" />}
                      {(!isFreshDeal || dealProgress >= 4) && <PlayingCard faceDown from="dealer" />}
                    </>
                  )}
                  {round?.status === 'settled' && round.dealerCards.map((c, i) => (
                    <PlayingCard key={i} card={i < dealerRevealCount ? c : undefined} faceDown={i >= dealerRevealCount} from="dealer" />
                  ))}
                </div>
              </div>

              {/* Player hand(s) */}
              <div className="flex justify-center gap-4 flex-wrap">
                {round ? round.hands.map((h, i) => (
                  <div
                    key={i}
                    className={`rounded-lg p-2 transition-shadow ${
                      round.activeHandIndex === i ? 'shadow-[0_0_0_2px_rgba(250,204,21,0.8)]' : ''
                    } ${h.status === 'bust' ? 'opacity-60' : ''}`}
                  >
                    <div className="flex gap-1.5 justify-center mb-1">
                      {h.cards.map((c, ci) => {
                        if (isFreshDeal && i === 0) {
                          if (ci === 0 && dealProgress < 1) return null;
                          if (ci === 1 && dealProgress < 3) return null;
                        }
                        return <PlayingCard key={ci} card={c} from="player" />;
                      })}
                    </div>
                    <p className="text-center text-xs text-white">
                      {h.value}{h.soft ? t('blackjack.soft') : ''} · {h.bet.toFixed(2)} {currency}{h.doubled ? ' (2x)' : ''}
                    </p>
                    <p className="text-center text-xs font-bold h-4">{handOutcomeLabel(h)}</p>
                  </div>
                )) : (
                  <p className="text-white/50 text-sm py-6">{t('blackjack.placeABetToDeal')}</p>
                )}
              </div>
            </div>

            <style>{`
              @keyframes bj-card-enter {
                0% { opacity: 0; transform: translateY(-14px) scale(0.9); }
                100% { opacity: 1; transform: translateY(0) scale(1); }
              }
              .bj-card-enter { animation: bj-card-enter 260ms ease-out; }

              @keyframes bj-deal-dealer {
                0% { opacity: 0; transform: translate(50px, -26px) rotate(10deg) scale(0.9); }
                100% { opacity: 1; transform: translate(0, 0) rotate(0deg) scale(1); }
              }
              .bj-deal-dealer { animation: bj-deal-dealer 380ms cubic-bezier(0.22, 0.61, 0.36, 1); }

              @keyframes bj-deal-player {
                0% { opacity: 0; transform: translate(80px, -170px) rotate(14deg) scale(0.85); }
                100% { opacity: 1; transform: translate(0, 0) rotate(0deg) scale(1); }
              }
              .bj-deal-player { animation: bj-deal-player 480ms cubic-bezier(0.22, 0.61, 0.36, 1); }

              @keyframes bj-caption-enter {
                0% { opacity: 0; transform: translateY(-4px); }
                100% { opacity: 1; transform: translateY(0); }
              }
              .bj-caption-enter { animation: bj-caption-enter 200ms ease-out; }
            `}</style>
          </div>

          {/* Actions */}
          {round && round.status === 'active' && (
            <div className="bg-[#111827] rounded-2xl border border-white/5 p-4">
              <div className="grid grid-cols-4 gap-2">
                {(['hit', 'stand', 'double', 'split'] as const).map(action => {
                  const legal = round.legalActions.includes(action);
                  return (
                    <button
                      key={action}
                      onClick={() => handleAction(action)}
                      disabled={!legal || isBusy || isAnimating}
                      className="py-3 rounded-xl font-bold text-sm bg-white/5 hover:bg-white/10 text-white capitalize disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                    >
                      {action}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Bet controls */}
          {canDeal && (
            <div className="bg-[#111827] rounded-2xl border border-white/5 p-4 space-y-3">
              <div>
                <label className="text-xs text-gray-400 mb-1 block">{t('blackjack.betAmount')}{currency})</label>
                <input
                  type="number"
                  value={betAmount}
                  onChange={e => setBetAmount(e.target.value)}
                  disabled={isBusy}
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
                      disabled={isBusy}
                      className="flex-1 text-xs bg-white/5 hover:bg-white/10 text-gray-400 rounded px-2 py-1 disabled:opacity-40"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                onClick={handleDeal}
                disabled={isBusy || !user}
                className="w-full py-3 rounded-xl font-bold text-lg bg-green-500 hover:bg-green-400 text-black transition-colors disabled:opacity-60"
              >
                {!user ? t('blackjack.loginToPlay') : isBusy ? t('blackjack.dealing') : `Deal — ${betAmount} ${currency}`}
              </button>

              {betError && <p className="text-red-400 text-xs text-center">{betError}</p>}
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span>{t('blackjack.balance')}{' '}{balance.toFixed(4)} {currency}</span>
                <span>{t('blackjack.blackjackPays32')}</span>
              </div>
            </div>
          )}

          {/* Provably fair info */}
          <div className="bg-[#111827] rounded-xl border border-white/5 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-gray-500 truncate">
                <span className="text-gray-400 font-medium">{t('blackjack.provablyFair')}</span>{' '}{t('blackjack.shoeHash')}{' '}
                <span className="font-mono text-gray-600">{seedInfo?.serverSeedHash.slice(0, 32) ?? '—'}...</span>
                {' '}{t('blackjack.cardsLeft')}{' '}<span className="font-mono text-gray-600">{seedInfo?.cardsRemaining ?? 312}</span>/312
              </p>
              <button
                onClick={handleRotateSeed}
                disabled={!canDeal}
                className="shrink-0 flex items-center gap-1 text-xs text-gray-400 hover:text-white bg-white/5 hover:bg-white/10 disabled:opacity-40 rounded-lg px-2 py-1 transition-colors"
              >
                <RefreshCw className="w-3 h-3" />{' '}{t('blackjack.newShoe')}
              </button>
            </div>
            {revealed && (
              <p className="text-xs text-gray-600 font-mono break-all">
                {t('blackjack.previousShoeSeedRevealed')}{' '}{revealed.serverSeed}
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
