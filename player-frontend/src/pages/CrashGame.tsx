import { useEffect, useRef, useState, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { connectCrashSocket, disconnectCrashSocket } from '@/lib/socket';
import { tokenManager } from '@/lib/tokenManager';
import { Header } from '@/components/Header';
import { Sidebar } from '@/components/Sidebar';
import { useSidebar } from '@/hooks/useSidebar';
import { LoginModal } from '@/components/LoginModal';
import { RegisterModal } from '@/components/RegisterModal';
import { MobileBottomNav } from '@/components/MobileBottomNav';
import { Volume2, VolumeX, Mic, MicOff } from 'lucide-react';
import { gsap } from 'gsap';

import { useTranslation } from 'react-i18next';
// ── Types ────────────────────────────────────────────────────────────────────

interface CrashBet {
  id: string;
  userId: string;
  username: string;
  amount: number;
  currency: string;
  autoCashout?: number;
  cashoutAt?: number;
  payout?: number;
  status: 'PENDING' | 'CASHED_OUT' | 'LOST';
}

interface RoundState {
  roundId: string;
  status: 'waiting' | 'running' | 'crashed';
  serverSeedHash: string;
  multiplier: number;
  crashPoint?: number;
  serverSeed?: string;
  bets: CrashBet[];
  elapsed: number;
}

interface HistoryItem {
  id: string;
  crashPoint: number;
}

// ── Canvas renderer ───────────────────────────────────────────────────────────

interface Star { x: number; y: number; r: number; speed: number; phase: number; }
interface Particle { x: number; y: number; vx: number; vy: number; life: number; maxLife: number; color: string; size: number; }

function initStars(W: number, H: number, count: number): Star[] {
  return Array.from({ length: count }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    r: Math.random() * 1.2 + 0.3,
    speed: Math.random() * 0.4 + 0.1,
    phase: Math.random() * Math.PI * 2,
  }));
}

function drawStars(ctx: CanvasRenderingContext2D, stars: Star[], t: number, driftX: number, W: number) {
  for (const s of stars) {
    const twinkle = 0.4 + 0.6 * Math.abs(Math.sin(t * s.speed + s.phase));
    // Larger/closer stars drift faster than small/distant ones — cheap parallax
    const rawX = s.x - driftX * (0.3 + s.r * 0.5);
    const x = W > 0 ? ((rawX % W) + W) % W : rawX;
    ctx.beginPath();
    ctx.arc(x, s.y, s.r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,255,255,${twinkle * 0.6})`;
    ctx.fill();
  }
}

function drawLaunchPad(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
  const pulse = 0.5 + 0.5 * Math.sin(t * 2);
  ctx.save();
  const grad = ctx.createRadialGradient(x, y + 6, 0, x, y + 6, 24);
  grad.addColorStop(0, `rgba(34,197,94,${0.35 + 0.15 * pulse})`);
  grad.addColorStop(1, 'rgba(34,197,94,0)');
  ctx.beginPath();
  ctx.ellipse(x, y + 6, 24, 8, 0, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.beginPath();
  ctx.ellipse(x, y + 6, 14, 4, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fill();
  ctx.restore();
}

function drawFlash(ctx: CanvasRenderingContext2D, W: number, H: number, intensity: number) {
  if (intensity <= 0) return;
  ctx.fillStyle = `rgba(255,255,255,${intensity * 0.5})`;
  ctx.fillRect(0, 0, W, H);
}

function drawVignette(ctx: CanvasRenderingContext2D, W: number, H: number, intensity: number) {
  if (intensity <= 0) return;
  const grad = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
  grad.addColorStop(0, 'rgba(239,68,68,0)');
  grad.addColorStop(1, `rgba(239,68,68,${intensity * 0.55})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
}

function drawCurve(ctx: CanvasRenderingContext2D, H: number, points: { x: number; y: number }[], crashed: boolean) {
  if (points.length < 2) return;
  const color = crashed ? '#ef4444' : '#22c55e';

  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, crashed ? 'rgba(239,68,68,0.25)' : 'rgba(34,197,94,0.25)');
  grad.addColorStop(1, crashed ? 'rgba(239,68,68,0)' : 'rgba(34,197,94,0)');

  ctx.beginPath();
  ctx.moveTo(points[0].x, H);
  for (const p of points) ctx.lineTo(p.x, p.y);
  ctx.lineTo(points[points.length - 1].x, H);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (const p of points) ctx.lineTo(p.x, p.y);
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

function drawRocket(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  const flameLen = 14 + Math.random() * 6;
  const flameGrad = ctx.createLinearGradient(-flameLen, 0, 0, 0);
  flameGrad.addColorStop(0, 'rgba(255,140,0,0)');
  flameGrad.addColorStop(1, 'rgba(255,200,60,0.9)');
  ctx.beginPath();
  ctx.moveTo(-6, -3);
  ctx.lineTo(-flameLen, 0);
  ctx.lineTo(-6, 3);
  ctx.closePath();
  ctx.fillStyle = flameGrad;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(12, 0);
  ctx.lineTo(-8, -5);
  ctx.lineTo(-4, 0);
  ctx.lineTo(-8, 5);
  ctx.closePath();
  ctx.fillStyle = '#e5e7eb';
  ctx.shadowColor = '#22c55e';
  ctx.shadowBlur = 10;
  ctx.fill();

  ctx.restore();
}

function spawnTrailParticle(particles: Particle[], x: number, y: number, angle: number) {
  const spread = (Math.random() - 0.5) * 0.6;
  const speed = 0.6 + Math.random() * 0.8;
  particles.push({
    x, y,
    vx: -Math.cos(angle + spread) * speed,
    vy: -Math.sin(angle + spread) * speed,
    life: 0,
    maxLife: 400 + Math.random() * 200,
    color: Math.random() > 0.5 ? '255,180,60' : '255,120,30',
    size: 1.5 + Math.random() * 1.5,
  });
}

function spawnExplosion(particles: Particle[], x: number, y: number) {
  const count = 46;
  for (let i = 0; i < count; i++) {
    const a = (Math.PI * 2 * i) / count + Math.random() * 0.3;
    const speed = 1.2 + Math.random() * 3;
    particles.push({
      x, y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      life: 0,
      maxLife: 500 + Math.random() * 400,
      color: Math.random() > 0.4 ? '239,68,68' : '250,204,21',
      size: 1.5 + Math.random() * 2.5,
    });
  }
}

function spawnCelebration(particles: Particle[], x: number, y: number) {
  const count = 26;
  const colors = ['34,197,94', '250,204,21', '255,255,255'];
  for (let i = 0; i < count; i++) {
    // Upward fan, like confetti popping off a win
    const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.9;
    const speed = 1 + Math.random() * 2.4;
    particles.push({
      x, y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      life: 0,
      maxLife: 450 + Math.random() * 350,
      color: colors[Math.floor(Math.random() * colors.length)],
      size: 1.5 + Math.random() * 2,
    });
  }
}

function updateAndDrawParticles(ctx: CanvasRenderingContext2D, particles: Particle[], dt: number) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life += dt;
    if (p.life >= p.maxLife) { particles.splice(i, 1); continue; }
    p.x += p.vx * (dt / 16);
    p.y += p.vy * (dt / 16);
    const alpha = 1 - p.life / p.maxLife;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * alpha + 0.3, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${p.color},${alpha})`;
    ctx.fill();
  }
}

// ── Sound synthesis (Web Audio API — no external assets) ────────────────────

function synthTone(ctx: AudioContext, freq: number, duration: number, opts: { type?: OscillatorType; peak?: number; startFreq?: number; delay?: number } = {}) {
  const { type = 'sine', peak = 0.15, startFreq, delay = 0 } = opts;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  const now = ctx.currentTime + delay;
  if (startFreq) {
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(freq, now + duration);
  } else {
    osc.frequency.setValueAtTime(freq, now);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peak, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.05);
}

function synthNoiseBurst(ctx: AudioContext, duration: number, peak = 0.3) {
  const bufferSize = Math.floor(ctx.sampleRate * duration);
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);

  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(1200, ctx.currentTime);
  filter.frequency.exponentialRampToValueAtTime(120, ctx.currentTime + duration);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(peak, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  noise.start();
}

function synthLiftoff(ctx: AudioContext) {
  synthTone(ctx, 520, 0.3, { type: 'sawtooth', startFreq: 120, peak: 0.12 });
}

function synthTick(ctx: AudioContext, multiplier: number) {
  const freq = Math.min(300 + multiplier * 20, 1200);
  synthTone(ctx, freq, 0.06, { type: 'sine', peak: 0.06 });
}

function synthCrash(ctx: AudioContext) {
  synthNoiseBurst(ctx, 0.5, 0.35);
  synthTone(ctx, 60, 0.4, { type: 'sine', startFreq: 180, peak: 0.25 });
}

function synthCashout(ctx: AudioContext) {
  synthTone(ctx, 660, 0.15, { peak: 0.12 });
  synthTone(ctx, 880, 0.2, { peak: 0.12, delay: 0.09 });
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

// ── Component ─────────────────────────────────────────────────────────────────

export default function CrashGame() {
  const { t } = useTranslation();
  const { user, wallet } = useAuth();
  const { sidebarOpen, toggleSidebar } = useSidebar();
  const [signInOpen, setSignInOpen] = useState(false);
  const [signUpOpen, setSignUpOpen] = useState(false);

  // Game state
  const [gameStatus, setGameStatus] = useState<'waiting' | 'running' | 'crashed'>('waiting');
  const [multiplier, setMultiplier] = useState(1.0);
  const [crashPoint, setCrashPoint] = useState<number | null>(null);
  const [bets, setBets] = useState<CrashBet[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [countdown, setCountdown] = useState(5);
  const [serverSeedHash, setServerSeedHash] = useState('');

  // My bet state
  const [myBet, setMyBet] = useState<CrashBet | null>(null);
  const [betAmount, setBetAmount] = useState('10');
  const [autoCashout, setAutoCashout] = useState('');
  const [isPlacingBet, setIsPlacingBet] = useState(false);
  const [isCashingOut, setIsCashingOut] = useState(false);

  // Canvas
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const canvasWrapRef = useRef<HTMLDivElement>(null);
  const multiplierRef = useRef<HTMLDivElement>(null);
  const roundDataRef = useRef<{ mult: number; elapsed: number }[]>([]);
  const starsRef = useRef<Star[]>([]);
  const trailRef = useRef<Particle[]>([]);
  const explosionRef = useRef<Particle[]>([]);
  const celebrationRef = useRef<Particle[]>([]);
  const flashRef = useRef(0);
  const vignetteRef = useRef(0);
  const starDriftRef = useRef(0);
  const gameStatusRef = useRef<'waiting' | 'running' | 'crashed'>('waiting');
  const prevFloorRef = useRef(1);
  const socketRef = useRef<ReturnType<typeof connectCrashSocket> | null>(null);
  const countdownRef = useRef<NodeJS.Timeout | null>(null);
  const [betError, setBetError] = useState<string | null>(null);

  // Sound
  const audioCtxRef = useRef<AudioContext | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(() => {
    const saved = localStorage.getItem('crash_sound_enabled');
    return saved === null ? true : saved === 'true';
  });
  const soundEnabledRef = useRef(soundEnabled);

  // Voice commentary
  const [commentary, setCommentary] = useState('Placez vos mises pour commencer.');
  const [commentaryKey, setCommentaryKey] = useState(0);
  const [voiceEnabled, setVoiceEnabled] = useState(() => localStorage.getItem('crash_voice_enabled') !== 'false');
  const voiceEnabledRef = useRef(voiceEnabled);
  const myBetRef = useRef<CrashBet | null>(null);
  const mountedRef = useRef(true);

  const say = useCallback((text: string): Promise<void> => {
    setCommentary(text);
    setCommentaryKey(k => k + 1);
    return speakLine(text, voiceEnabledRef.current);
  }, []);

  const currency = wallet?.primaryCurrency ?? 'USDT';
  const balance = wallet ? (wallet.balances as any)[currency] ?? 0 : 0;

  useEffect(() => { gameStatusRef.current = gameStatus; }, [gameStatus]);
  useEffect(() => { myBetRef.current = myBet; }, [myBet]);
  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
    localStorage.setItem('crash_sound_enabled', String(soundEnabled));
  }, [soundEnabled]);
  useEffect(() => {
    voiceEnabledRef.current = voiceEnabled;
    localStorage.setItem('crash_voice_enabled', String(voiceEnabled));
  }, [voiceEnabled]);
  useEffect(() => {
    warmupVoices();
    return () => { mountedRef.current = false; };
  }, []);

  const getAudioCtx = useCallback(() => {
    if (!audioCtxRef.current) {
      const Ctor = window.AudioContext || (window as any).webkitAudioContext;
      audioCtxRef.current = new Ctor();
    }
    if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume();
    }
    return audioCtxRef.current;
  }, []);

  const playSound = useCallback((fn: (ctx: AudioContext) => void) => {
    if (!soundEnabledRef.current) return;
    try { fn(getAudioCtx()); } catch { /* audio unavailable — ignore */ }
  }, [getAudioCtx]);

  // ── Canvas helpers ──────────────────────────────────────────────────────────

  // Keep canvas pixel dimensions in sync with CSS layout dimensions
  useEffect(() => {
    const wrap = canvasWrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      canvas.width = Math.round(width);
      canvas.height = Math.round(height);
      starsRef.current = [];
    });
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  // Continuous render loop — decoupled from socket tick rate so background/particles stay smooth
  useEffect(() => {
    let mounted = true;
    let lastTime = performance.now();
    let lastTrailSpawn = 0;

    const loop = (time: number) => {
      if (!mounted) return;
      const dt = time - lastTime;
      lastTime = time;

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx && canvas) {
        const W = canvas.width;
        const H = canvas.height;
        if (W > 0 && H > 0) {
          if (starsRef.current.length === 0) {
            starsRef.current = initStars(W, H, Math.floor((W * H) / 6000));
          }
          const status = gameStatusRef.current;
          if (status === 'running') {
            starDriftRef.current += (dt / 1000) * 26;
          }

          ctx.clearRect(0, 0, W, H);
          drawStars(ctx, starsRef.current, time / 1000, starDriftRef.current, W);

          if (status === 'waiting') {
            const pad = getCanvasPoint(1, 0);
            drawLaunchPad(ctx, pad.x, pad.y, time / 1000);
            drawRocket(ctx, pad.x, pad.y, -Math.PI / 2);
          }

          // Recomputed from raw {mult, elapsed} every frame so a mid-round canvas
          // resize can't leave stale points baked in against the old pixel space.
          const points = roundDataRef.current.map(d => getCanvasPoint(d.mult, d.elapsed));
          if (points.length >= 2) {
            drawCurve(ctx, H, points, status === 'crashed');

            if (status === 'running') {
              const last = points[points.length - 1];
              const prev = points[Math.max(0, points.length - 4)];
              const angle = Math.atan2(last.y - prev.y, last.x - prev.x);

              if (time - lastTrailSpawn > 20) {
                spawnTrailParticle(trailRef.current, last.x, last.y, angle);
                lastTrailSpawn = time;
              }
              updateAndDrawParticles(ctx, trailRef.current, dt);
              drawRocket(ctx, last.x, last.y, angle);
            }
          }

          if (explosionRef.current.length > 0) {
            updateAndDrawParticles(ctx, explosionRef.current, dt);
          }
          if (celebrationRef.current.length > 0) {
            updateAndDrawParticles(ctx, celebrationRef.current, dt);
          }

          if (flashRef.current > 0) {
            drawFlash(ctx, W, H, flashRef.current);
            flashRef.current = Math.max(0, flashRef.current - dt / 180);
          }
          if (vignetteRef.current > 0) {
            drawVignette(ctx, W, H, vignetteRef.current);
            vignetteRef.current = Math.max(0, vignetteRef.current - dt / 900);
          }
        }
      }

      requestAnimationFrame(loop);
    };

    const rafId = requestAnimationFrame(loop);
    return () => {
      mounted = false;
      cancelAnimationFrame(rafId);
    };
  }, []);

  const getCanvasPoint = useCallback((mult: number, elapsed: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 300 };
    const W = canvas.width || 900;
    const H = canvas.height || 340;
    const pad = 24;
    const maxElapsed = 60000;
    const x = pad + ((elapsed / maxElapsed) * (W - pad * 2));
    const logMult = Math.log(mult);
    const maxLog = Math.log(200);
    const y = H - pad - (logMult / maxLog) * (H - pad * 2);
    return { x: Math.min(x, W - pad), y: Math.max(y, pad) };
  }, []);

  const updateCanvas = useCallback((mult: number, elapsed: number) => {
    roundDataRef.current.push({ mult, elapsed });
  }, []);

  // ── Socket setup ────────────────────────────────────────────────────────────

  useEffect(() => {
    const token = tokenManager.getAccessToken() ?? undefined;
    const sock = connectCrashSocket(token);
    socketRef.current = sock;

    sock.on('crash:state', (state: RoundState) => {
      applyState(state);
    });

    sock.on('crash:waiting', (state: RoundState) => {
      roundDataRef.current = [];
      trailRef.current = [];
      explosionRef.current = [];
      celebrationRef.current = [];
      flashRef.current = 0;
      vignetteRef.current = 0;
      prevFloorRef.current = 1;
      setCrashPoint(null);
      setMyBet(null);
      setGameStatus('waiting');
      setMultiplier(1.0);
      setServerSeedHash(state.serverSeedHash);
      setBets(state.bets);
      startCountdown();
      say('Placez vos mises !');
    });

    sock.on('crash:running', () => {
      if (countdownRef.current) clearInterval(countdownRef.current);
      setGameStatus('running');
      playSound(synthLiftoff);
      say('Décollage !');
    });

    sock.on('crash:tick', ({ multiplier: m, elapsed }: { multiplier: number; elapsed: number }) => {
      setMultiplier(m);
      updateCanvas(m, elapsed);
      const floor = Math.floor(m);
      if (floor > prevFloorRef.current) {
        prevFloorRef.current = floor;
        playSound((ctx) => synthTick(ctx, m));
      }
    });

    sock.on('crash:crashed', ({ crashPoint: cp, bets: finalBets }: { crashPoint: number; serverSeed: string; bets: CrashBet[] }) => {
      setGameStatus('crashed');
      setCrashPoint(cp);
      setMultiplier(cp);
      setBets(finalBets);
      setMyBet(prev => finalBets.find(b => b.userId === user?.id) ?? prev);
      setHistory(h => [{ id: Date.now().toString(), crashPoint: cp }, ...h].slice(0, 20));

      const lastRaw = roundDataRef.current[roundDataRef.current.length - 1];
      if (lastRaw) {
        const last = getCanvasPoint(lastRaw.mult, lastRaw.elapsed);
        spawnExplosion(explosionRef.current, last.x, last.y);
      }
      flashRef.current = 1;
      vignetteRef.current = 1;
      playSound(synthCrash);

      const wasPending = myBetRef.current?.status === 'PENDING';
      say(wasPending
        ? `Ça explose à ${cp.toFixed(2)}x ! Vous perdez votre mise.`
        : `Ça explose à ${cp.toFixed(2)}x !`);

      // Shake animation on crash
      if (canvasRef.current) {
        gsap.fromTo(canvasRef.current, { x: -8 }, { x: 8, duration: 0.08, repeat: 5, yoyo: true, ease: 'none', onComplete: () => gsap.set(canvasRef.current, { x: 0 }) });
      }
    });

    sock.on('crash:bet_placed', (bet: CrashBet) => {
      setBets(prev => {
        const exists = prev.find(b => b.id === bet.id);
        return exists ? prev.map(b => b.id === bet.id ? bet : b) : [...prev, bet];
      });
    });

    sock.on('crash:cashout', (bet: CrashBet) => {
      setBets(prev => prev.map(b => b.id === bet.id ? bet : b));
      if (bet.userId === user?.id) {
        setMyBet(bet);
        playSound(synthCashout);
        say(`Encaissé à ${bet.cashoutAt?.toFixed(2)}x ! Vous gagnez ${bet.payout?.toFixed(2)}.`);

        const lastRaw = roundDataRef.current[roundDataRef.current.length - 1];
        if (lastRaw) {
          const pt = getCanvasPoint(lastRaw.mult, lastRaw.elapsed);
          spawnCelebration(celebrationRef.current, pt.x, pt.y);
        }
        if (multiplierRef.current) {
          gsap.fromTo(multiplierRef.current, { scale: 1 }, { scale: 1.25, duration: 0.15, yoyo: true, repeat: 1, ease: 'power2.out' });
        }
      }
    });

    // Request history on connect
    sock.emit('crash:history', {}, (res: any) => {
      if (res?.history) setHistory(res.history.map((r: any) => ({ id: r.id, crashPoint: r.crashPoint })));
    });

    return () => {
      disconnectCrashSocket();
    };
  }, []);

  function applyState(state: RoundState) {
    setGameStatus(state.status);
    setMultiplier(state.multiplier);
    setBets(state.bets);
    setServerSeedHash(state.serverSeedHash);
    if (state.status === 'waiting') startCountdown();
    if (state.crashPoint) setCrashPoint(state.crashPoint);
    const mine = state.bets.find(b => b.userId === user?.id);
    if (mine) setMyBet(mine);
  }

  function startCountdown() {
    if (countdownRef.current) clearInterval(countdownRef.current);
    setCountdown(5);
    let c = 5;
    countdownRef.current = setInterval(() => {
      c--;
      setCountdown(c);
      if (c <= 0) clearInterval(countdownRef.current!);
    }, 1000);
  }

  // ── Actions ─────────────────────────────────────────────────────────────────

  const handlePlaceBet = async () => {
    if (!user || !socketRef.current) return;
    const amount = parseFloat(betAmount);
    if (isNaN(amount) || amount <= 0) return;
    if (amount > balance) { setBetError('Insufficient balance'); return; }

    getAudioCtx();
    setBetError(null);
    setIsPlacingBet(true);

    // Fallback timeout in case acknowledgement never returns
    const timeout = setTimeout(() => {
      setIsPlacingBet(false);
      setBetError('Request timed out — try again');
    }, 5000);

    socketRef.current.emit(
      'crash:place_bet',
      {
        userId: user.id,
        username: user.username,
        amount,
        currency,
        autoCashout: autoCashout ? parseFloat(autoCashout) : undefined,
      },
      (res: any) => {
        clearTimeout(timeout);
        setIsPlacingBet(false);
        if (res?.ok) {
          setMyBet(res.bet);
        } else {
          setBetError(res?.error ?? 'Failed to place bet');
        }
      },
    );
  };

  const handleCashout = async () => {
    if (!user || !socketRef.current) return;
    setIsCashingOut(true);
    socketRef.current.emit('crash:cashout', { userId: user.id }, (res: any) => {
      setIsCashingOut(false);
      if (res?.ok) setMyBet(res.bet);
    });
  };

  // ── Derived ──────────────────────────────────────────────────────────────────

  const canBet = gameStatus === 'waiting' && !myBet;
  const canCashout = gameStatus === 'running' && myBet?.status === 'PENDING';
  const myPotentialWin = myBet ? (myBet.amount * multiplier).toFixed(4) : null;

  const multiplierColor =
    gameStatus === 'crashed' ? 'text-red-400' :
    multiplier >= 10 ? 'text-yellow-400' :
    multiplier >= 3 ? 'text-blue-400' :
    'text-green-400';

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-[#0d0d1a]">
      <Header onOpenSignIn={() => setSignInOpen(true)} onOpenSignUp={() => setSignUpOpen(true)} onToggleSidebar={toggleSidebar} />
      <Sidebar isOpen={sidebarOpen} onToggle={toggleSidebar} onOpenSpinGift={() => {}} />

      <div className={`transition-all duration-300 pt-14 md:pt-16 pb-20 md:pb-0 ${sidebarOpen ? 'md:ml-56' : 'md:ml-16'}`}>
        <div className="p-3 md:p-4 max-w-7xl mx-auto space-y-3">

          {/* Round history bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {history.map(h => (
              <span
                key={h.id}
                className={`shrink-0 text-xs font-bold px-2 py-0.5 rounded-full ${
                  h.crashPoint < 2 ? 'bg-red-500/20 text-red-400' :
                  h.crashPoint < 5 ? 'bg-blue-500/20 text-blue-400' :
                  'bg-yellow-500/20 text-yellow-400'
                }`}
              >
                {h.crashPoint.toFixed(2)}x
              </span>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-3">

            {/* Left: Game canvas */}
            <div className="space-y-3">
              {/* Chart area */}
              <div ref={canvasWrapRef} className="relative bg-[#111827] rounded-2xl border border-white/5 overflow-hidden" style={{ height: 340 }}>
                <canvas
                  ref={canvasRef}
                  className="absolute inset-0 w-full h-full"
                />

                <button
                  onClick={() => { getAudioCtx(); setSoundEnabled(v => !v); }}
                  aria-label={soundEnabled ? t('crashGame.muteSound') : t('crashGame.unmuteSound')}
                  className="absolute top-2 right-2 z-10 w-8 h-8 rounded-full bg-black/40 hover:bg-black/60 flex items-center justify-center text-gray-300 hover:text-white transition-colors"
                >
                  {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                </button>
                <button
                  onClick={() => setVoiceEnabled(v => !v)}
                  aria-label={voiceEnabled ? t('crashGame.muteCommentator') : t('crashGame.unmuteCommentator')}
                  className="absolute top-2 right-12 z-10 w-8 h-8 rounded-full bg-black/40 hover:bg-black/60 flex items-center justify-center text-gray-300 hover:text-white transition-colors"
                >
                  {voiceEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                </button>

                <div className="absolute top-2 left-2 z-10 max-w-[70%]">
                  <p key={commentaryKey} className="crash-caption-enter text-xs text-white/90 bg-black/40 rounded-full px-3 py-1 truncate">
                    {commentary}
                  </p>
                </div>

                <style>{`
                  @keyframes crash-caption-enter {
                    0% { opacity: 0; transform: translateY(-4px); }
                    100% { opacity: 1; transform: translateY(0); }
                  }
                  .crash-caption-enter { animation: crash-caption-enter 200ms ease-out; }
                `}</style>

                {/* Multiplier overlay */}
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  {gameStatus === 'waiting' ? (
                    <div className="text-center">
                      <p className="text-gray-400 text-sm mb-1">{t('crashGame.nextRoundIn')}</p>
                      <p className="text-5xl font-black text-white">{countdown}s</p>
                      <p className="text-gray-500 text-xs mt-2 font-mono truncate max-w-xs">{serverSeedHash.slice(0, 24)}...</p>
                    </div>
                  ) : (
                    <div className="text-center" ref={multiplierRef}>
                      <p className={`text-6xl font-black tabular-nums ${multiplierColor}`}>
                        {multiplier.toFixed(2)}x
                      </p>
                      {gameStatus === 'crashed' && (
                        <p className="text-red-400 font-bold text-lg mt-1">{t('crashGame.crashed')}</p>
                      )}
                      {gameStatus === 'running' && myBet?.status === 'PENDING' && (
                        <p className="text-green-400 text-sm mt-1">
                          {myPotentialWin} {currency}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Bet controls */}
              <div className="bg-[#111827] rounded-2xl border border-white/5 p-4">
                <div className="grid grid-cols-2 gap-3 mb-3">
                  <div>
                    <label className="text-xs text-gray-400 mb-1 block">{t('crashGame.betAmount')}{currency})</label>
                    <div className="flex gap-1">
                      <input
                        type="number"
                        value={betAmount}
                        onChange={e => setBetAmount(e.target.value)}
                        disabled={!canBet}
                        className="flex-1 bg-[#0d0d1a] border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-green-500/50 disabled:opacity-50"
                        placeholder="0.00"
                        min="0.01"
                      />
                    </div>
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
                          disabled={!canBet}
                          className="flex-1 text-xs bg-white/5 hover:bg-white/10 text-gray-400 rounded px-2 py-1 disabled:opacity-40"
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="text-xs text-gray-400 mb-1 block">{t('crashGame.autoCashoutOptional')}</label>
                    <input
                      type="number"
                      value={autoCashout}
                      onChange={e => setAutoCashout(e.target.value)}
                      disabled={!canBet}
                      className="w-full bg-[#0d0d1a] border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-green-500/50 disabled:opacity-50"
                      placeholder="e.g. 2.00"
                      min="1.01"
                      step="0.01"
                    />
                    <p className="text-xs text-gray-500 mt-1">{t('crashGame.autoCashoutAtThisMultiplier')}</p>
                  </div>
                </div>

                {/* Bet / Cashout button */}
                {canCashout ? (
                  <button
                    onClick={handleCashout}
                    disabled={isCashingOut}
                    className="w-full py-3 rounded-xl font-bold text-lg bg-yellow-500 hover:bg-yellow-400 text-black transition-colors disabled:opacity-60"
                  >
                    {isCashingOut ? t('crashGame.cashingOut') : `Cash Out @ ${multiplier.toFixed(2)}x`}
                  </button>
                ) : canBet ? (
                  <button
                    onClick={handlePlaceBet}
                    disabled={isPlacingBet || !user}
                    className="w-full py-3 rounded-xl font-bold text-lg bg-green-500 hover:bg-green-400 text-black transition-colors disabled:opacity-60"
                  >
                    {!user ? t('crashGame.loginToPlay') : isPlacingBet ? t('crashGame.placing') : `Bet ${betAmount} ${currency}`}
                  </button>
                ) : myBet?.status === 'CASHED_OUT' ? (
                  <div className="w-full py-3 rounded-xl font-bold text-lg bg-green-900/30 text-green-400 text-center border border-green-500/20">
                    {t('crashGame.cashedOut')}{' '}{myBet.cashoutAt?.toFixed(2)}{t('crashGame.xWon')}{' '}{myBet.payout?.toFixed(4)} {currency}
                  </div>
                ) : myBet?.status === 'LOST' ? (
                  <div className="w-full py-3 rounded-xl font-bold text-lg bg-red-900/30 text-red-400 text-center border border-red-500/20">
                    {t('crashGame.lost')}{' '}{myBet.amount} {currency} @ {crashPoint?.toFixed(2)}x
                  </div>
                ) : (
                  <button disabled className="w-full py-3 rounded-xl font-bold text-lg bg-white/5 text-gray-500 cursor-not-allowed">
                    {gameStatus === 'running' ? t('crashGame.roundInProgress') : t('crashGame.waitingForNextRound')}
                  </button>
                )}

                {betError && (
                  <p className="text-red-400 text-xs mt-2 text-center">{betError}</p>
                )}
                <div className="flex items-center justify-between mt-2 text-xs text-gray-500">
                  <span>{t('crashGame.balance')}{' '}{balance.toFixed(4)} {currency}</span>
                  <span>{t('crashGame.houseEdge1')}</span>
                </div>
              </div>
            </div>

            {/* Right: Live bets */}
            <div className="bg-[#111827] rounded-2xl border border-white/5 overflow-hidden">
              <div className="p-3 border-b border-white/5 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">{t('crashGame.liveBets')}</h3>
                <span className="text-xs text-gray-500">{bets.length} players</span>
              </div>

              <div className="overflow-y-auto" style={{ maxHeight: 560 }}>
                {bets.length === 0 ? (
                  <div className="p-6 text-center text-gray-500 text-sm">{t('crashGame.noBetsThisRound')}</div>
                ) : (
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-gray-500 border-b border-white/5">
                        <th className="text-left p-2 pl-3 font-medium">{t('crashGame.player')}</th>
                        <th className="text-right p-2 font-medium">{t('crashGame.bet')}</th>
                        <th className="text-right p-2 pr-3 font-medium">{t('crashGame.mult')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bets.map(bet => (
                        <tr key={bet.id} className={`border-b border-white/5 ${bet.userId === user?.id ? 'bg-white/5' : ''}`}>
                          <td className="p-2 pl-3 text-gray-300 truncate max-w-[100px]">{bet.username}</td>
                          <td className="p-2 text-right text-gray-400">
                            {bet.amount} <span className="text-gray-600">{bet.currency}</span>
                          </td>
                          <td className="p-2 pr-3 text-right font-bold">
                            {bet.status === 'CASHED_OUT' ? (
                              <span className="text-green-400">{bet.cashoutAt?.toFixed(2)}x</span>
                            ) : bet.status === 'LOST' ? (
                              <span className="text-red-400">bust</span>
                            ) : (
                              <span className="text-gray-500">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>

          {/* Provably fair info */}
          <div className="bg-[#111827] rounded-xl border border-white/5 p-3">
            <p className="text-xs text-gray-500">
              <span className="text-gray-400 font-medium">{t('crashGame.provablyFair')}</span>{' '}{t('crashGame.serverSeedHash')}{' '}
              <span className="font-mono text-gray-600">{serverSeedHash.slice(0, 32)}...</span>
            </p>
          </div>

        </div>
      </div>

      <LoginModal isOpen={signInOpen} onClose={() => setSignInOpen(false)} onSwitchToRegister={() => { setSignInOpen(false); setSignUpOpen(true); }} />
      <RegisterModal isOpen={signUpOpen} onClose={() => setSignUpOpen(false)} onSwitchToLogin={() => { setSignUpOpen(false); setSignInOpen(true); }} />
      <MobileBottomNav onMenuClick={toggleSidebar} />
    </div>
  );
}
