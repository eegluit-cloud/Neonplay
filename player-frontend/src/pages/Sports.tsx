import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  Home, Star, Zap, RotateCcw, Target, Flame, Globe, Swords,
  Trophy, TrendingUp, Percent, Ticket, Search, ClipboardList, BarChart3, Crown,
  Loader2, CheckCircle2, XCircle, Clock, AlertCircle, RefreshCw, SlidersHorizontal,
  ChevronDown, X, Lock,
} from 'lucide-react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { Header } from '@/components/Header';
import { MobileBottomNav } from '@/components/MobileBottomNav';
import { Sidebar } from '@/components/Sidebar';
import { BetslipProvider, useBetslip } from '@/contexts/BetslipContext';
import { BetslipBar } from '@/components/sports/BetslipBar';
import { BetslipPanel } from '@/components/sports/BetslipPanel';
import { HighlightCard } from '@/components/sports/HighlightCard';
import { EventCard } from '@/components/sports/EventCard';
import { MatchCard } from '@/components/sports/MatchCard';
import { TeamLogo } from '@/components/sports/TeamLogo';
import {
  SportIcon,
  type SportIconKey,
} from '@/components/icons/SportIcons';
import { getTeamLogoUrl } from '@/data/teamLogos';
import { highlightMatches, eventMatches, sportChips } from '@/data/sportsData';
import type { Team, HighlightMatch } from '@/data/sportsData';
import { useSports, useMatches, useLeagues, useMyBets, getLiveMinute } from '@/hooks/useSports';
import type { Match, League, Bet } from '@/hooks/useSports';
import { sportsApi } from '@/lib/api';
import { toast } from 'sonner';

import { useTranslation } from 'react-i18next';
import { LITERAL } from '@/i18n';
// ============================================
// SPORTS-PAGE-SPECIFIC DATA
// ============================================

const sportIconDefs = [
  { id: 'home',      icon: Home,         label: undefined,  badge: false },
  { id: 'live',      icon: undefined,    label: 'LIVE',     badge: false },
  { id: 'favorites', icon: Star,         label: undefined,  badge: false },
  { id: 'flash',     icon: Zap,          label: undefined,  badge: false },
  { id: 'refresh',   icon: RotateCcw,    label: undefined,  badge: false },
  { id: 'soccer',    icon: Target,       label: undefined,  badge: false },
  { id: 'flame',     icon: Flame,        label: undefined,  badge: true  },
  { id: 'globe',     icon: Globe,        label: undefined,  badge: false },
  { id: 'esports',   icon: Swords,       label: undefined,  badge: false },
  { id: 'trophy',    icon: Trophy,       label: undefined,  badge: false },
  { id: 'trending',  icon: TrendingUp,   label: undefined,  badge: false },
  { id: 'percent',   icon: Percent,      label: undefined,  badge: false },
  { id: 'ticket',    icon: Ticket,       label: undefined,  badge: false },
];

// ============================================
// HELPERS
// ============================================

function matchToHighlight(match: Match): HighlightMatch {
  const h2hMarket = match.markets?.find((m) => m.type === '1x2') || match.markets?.[0];
  const homeOdd = h2hMarket?.odds.find((o) => o.selection === 'home');
  const drawOdd = h2hMarket?.odds.find((o) => o.selection === 'draw');
  const awayOdd = h2hMarket?.odds.find((o) => o.selection === 'away');
  const gradients = [
    'from-blue-600 via-purple-600 to-pink-500',
    'from-red-600 via-blue-600 to-blue-800',
    'from-indigo-700 via-purple-700 to-indigo-900',
    'from-red-700 via-yellow-600 to-purple-700',
    'from-green-700 via-teal-600 to-blue-700',
  ];
  const sportSlug = match.sport?.slug || 'soccer';
  return {
    id: match.id,
    league: match.league?.name || '',
    time: match.status === 'live' ? 'LIVE' : new Date(match.scheduledAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
    isLive: match.status === 'live',
    sport: sportSlug as SportIconKey,
    teams: [
      { name: match.homeTeam.name, logoUrl: match.homeTeam.logoUrl || getTeamLogoUrl(match.homeTeam.name), score: match.homeScore ?? undefined },
      { name: match.awayTeam.name, logoUrl: match.awayTeam.logoUrl || getTeamLogoUrl(match.awayTeam.name), score: match.awayScore ?? undefined },
    ],
    odds: {
      home: Number(homeOdd?.value) || 2.0,
      draw: Number(drawOdd?.value) || 3.5,
      away: Number(awayOdd?.value) || 2.5,
    },
    bgGradient: gradients[parseInt(match.id, 16) % gradients.length] || gradients[0],
    marketId: h2hMarket?.id,
    homeOddId: homeOdd?.id,
    drawOddId: drawOdd?.id,
    awayOddId: awayOdd?.id,
  };
}

// ============================================
// BET STATUS CHIP
// ============================================

function BetStatusChip({ status }: { status: string }) {
  const { t } = useTranslation();
  const map: Record<string, { label: string; icon: React.ElementType; color: string }> = {
    pending:  { label: t('sports.pending'),    icon: Clock,        color: 'text-yellow-400 bg-yellow-400/10' },
    won:      { label: t('sports.won'),        icon: CheckCircle2, color: 'text-green-400 bg-green-400/10' },
    lost:     { label: t('sports.lost'),       icon: XCircle,      color: 'text-red-400 bg-red-400/10' },
    void:     { label: t('sports.void'),       icon: AlertCircle,  color: 'text-gray-400 bg-gray-400/10' },
    cashout:  { label: t('sports.cashedOut'), icon: CheckCircle2, color: 'text-blue-400 bg-blue-400/10' },
  };
  const cfg = map[status] || map.pending;
  const Icon = cfg.icon;
  return (
    <span className={cn('inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium', cfg.color)}>
      <Icon className="w-3 h-3" />
      {cfg.label}
    </span>
  );
}

// ============================================
// BET DETAIL DRAWER
// ============================================

function BetDetailDrawer({ bet, onClose, onCashout, cashingOut }: {
  bet: Bet;
  onClose: () => void;
  onCashout: (id: string) => void;
  cashingOut: string | null;
}) {
  const { t } = useTranslation();
  const isCombo = bet.type === 'combo';
  const totalOdds = Number(bet.totalOdds);
  const stake = Number(bet.stake);
  const potentialWin = Number(bet.potentialWin);

  const statusConfig: Record<string, { label: string; color: string; bg: string; border: string }> = {
    pending:    { label: t('sports.pending'),    color: 'text-amber-400',  bg: 'bg-amber-400/10',  border: 'border-amber-400/30' },
    won:        { label: t('sports.won'),        color: 'text-green-400',  bg: 'bg-green-400/10',  border: 'border-green-400/30' },
    lost:       { label: t('sports.lost'),       color: 'text-red-400',    bg: 'bg-red-400/10',    border: 'border-red-400/30' },
    void:       { label: t('sports.void'),       color: 'text-gray-400',   bg: 'bg-white/5',       border: 'border-white/10' },
    cashed_out: { label: t('sports.cashedOut'), color: 'text-blue-400',   bg: 'bg-blue-400/10',   border: 'border-blue-400/30' },
  };
  const sc = statusConfig[bet.status] ?? statusConfig.void;

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Drawer */}
      <div className="fixed bottom-0 left-0 right-0 z-50 max-w-2xl mx-auto rounded-t-2xl bg-[#0f0f1a] border-t border-white/15 shadow-2xl overflow-hidden animate-in slide-in-from-bottom duration-200">
        {/* Handle + Header */}
        <div className="px-4 pt-3 pb-0">
          <div className="w-10 h-1 rounded-full bg-white/20 mx-auto mb-4" />
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              {isCombo && (
                <span className="text-[10px] px-2 py-0.5 bg-purple-500/20 text-purple-400 rounded font-medium border border-purple-500/30">
                  {bet.selections.length}{t('sports.foldCombo')}
                </span>
              )}
              <h3 className="text-white font-semibold text-sm">
                {isCombo ? t('sports.comboBet') : (bet.selections[0]?.match
                  ? `${bet.selections[0].match.homeTeam?.name} vs ${bet.selections[0].match.awayTeam?.name}`
                  : t('sports.betDetails')
                )}
              </h3>
            </div>
            <button onClick={onClose} className="text-gray-500 hover:text-white transition-colors">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Status banner */}
        <div className={cn("mx-4 mb-4 px-3 py-2 rounded-lg border flex items-center justify-between", sc.bg, sc.border)}>
          <span className={cn("text-xs font-semibold uppercase tracking-wide", sc.color)}>{sc.label}</span>
          <span className="text-gray-400 text-xs">
            {new Date(bet.placedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
          </span>
        </div>

        {/* Selections */}
        <div className="px-4 space-y-2 max-h-60 overflow-y-auto pb-1">
          {bet.selections.map((sel, idx) => {
            const match = sel.match;
            const selStatus = sel.status;
            const selColor = selStatus === 'won' ? 'text-green-400' : selStatus === 'lost' ? 'text-red-400' : 'text-gray-400';
            return (
              <div key={sel.id} className="bg-white/5 border border-white/10 rounded-xl p-3">
                {isCombo && (
                  <p className="text-gray-500 text-[10px] mb-1">{t('sports.leg')}{' '}{idx + 1}</p>
                )}
                {match && (
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <TeamLogo teamName={match.homeTeam?.name ?? ''} logoUrl={match.homeTeam?.logoUrl} size="sm" />
                      <span className="text-white text-xs font-medium truncate">{match.homeTeam?.name}</span>
                    </div>
                    <div className="text-center mx-2 flex-shrink-0">
                      {match.status === 'finished' && match.homeScore != null ? (
                        <span className="text-white text-xs font-bold">{match.homeScore} - {match.awayScore}</span>
                      ) : (
                        <span className="text-gray-600 text-[10px]">vs</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 min-w-0 justify-end">
                      <span className="text-white text-xs font-medium truncate text-right">{match.awayTeam?.name}</span>
                      <TeamLogo teamName={match.awayTeam?.name ?? ''} logoUrl={match.awayTeam?.logoUrl} size="sm" />
                    </div>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="text-gray-400 text-xs">{t('sports.pick')}</span>
                    <span className="text-white text-xs font-medium capitalize">{sel.selection}</span>
                    {match?.league && (
                      <span className="text-gray-600 text-[10px]">· {match.league.name}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-amber-400 font-mono text-xs">{Number(sel.oddsAtPlacement).toFixed(2)}</span>
                    {isCombo && <span className={cn("text-[10px] font-medium capitalize", selColor)}>{sel.status}</span>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Summary */}
        <div className="mx-4 mt-3 mb-2 bg-white/5 border border-white/10 rounded-xl p-3 space-y-1.5">
          <div className="flex justify-between text-xs">
            <span className="text-gray-400">{t('sports.stake')}</span>
            <span className="text-white font-mono">{stake.toFixed(2)} {bet.currency}</span>
          </div>
          <div className="flex justify-between text-xs">
            <span className="text-gray-400">{t('sports.totalOdds')}</span>
            <span className="text-amber-400 font-mono">{totalOdds.toFixed(2)}</span>
          </div>
          <div className="h-px bg-white/10" />
          <div className="flex justify-between text-sm">
            <span className="text-gray-300 font-medium">{bet.status === 'won' ? t('sports.won') : t('sports.potentialWin')}</span>
            <span className={cn("font-mono font-semibold", bet.status === 'won' ? 'text-green-400' : 'text-white')}>
              {potentialWin.toFixed(2)} {bet.currency}
            </span>
          </div>
        </div>

        {/* Cashout button */}
        {bet.status === 'pending' && (
          <div className="px-4 pb-6 pt-2">
            <button
              onClick={() => onCashout(bet.id)}
              disabled={cashingOut === bet.id}
              className="w-full py-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {cashingOut === bet.id ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              {t('sports.cashOut')}
            </button>
          </div>
        )}
        {bet.status !== 'pending' && <div className="pb-6" />}
      </div>
    </>
  );
}

// ============================================
// BETS FEED TAB
// ============================================

interface PublicBet {
  id: string;
  username: string;
  avatarUrl: string | null;
  type: 'single' | 'combo';
  stake: string | number;
  currency: string;
  totalOdds: string | number;
  potentialWin: string | number;
  status: 'pending' | 'won' | 'lost' | 'void' | 'cashed_out';
  placedAt: string;
  selections: Array<{
    id: string;
    selection: string;
    oddsAtPlacement: string | number;
    status: string;
    match: {
      id: string;
      homeTeam: { name: string; shortName?: string; logoUrl?: string };
      awayTeam: { name: string; shortName?: string; logoUrl?: string };
      scheduledAt: string;
      status: string;
      homeScore?: number | null;
      awayScore?: number | null;
      league?: { name: string } | null;
    } | null;
  }>;
}

const STATUS_COLORS: Record<string, string> = {
  pending: 'text-amber-400 bg-amber-500/10 border-amber-500/30',
  won:     'text-green-400 bg-green-500/10 border-green-500/30',
  lost:    'text-red-400 bg-red-500/10 border-red-500/30',
  void:    'text-gray-400 bg-white/5 border-white/10',
  cashed_out: 'text-blue-400 bg-blue-500/10 border-blue-500/30',
};

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function BetsFeedTab() {
  const { t } = useTranslation();
  const [bets, setBets] = useState<PublicBet[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await sportsApi.getPublicBetsFeed(30);
      setBets(res.data);
      setError(null);
    } catch {
      setError(t('sports.failedToLoadBetsFeed'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading) return (
    <div className="flex items-center justify-center py-16">
      <Loader2 className="w-8 h-8 animate-spin text-cyan-500" />
    </div>
  );

  if (error) return (
    <div className="px-4 py-10 text-center">
      <p className="text-red-400 text-sm mb-3">{error}</p>
      <button onClick={load} className="flex items-center gap-2 mx-auto text-cyan-400 text-sm hover:underline">
        <RefreshCw className="w-4 h-4" />{' '}{t('sports.retry')}
      </button>
    </div>
  );

  if (bets.length === 0) return (
    <div className="px-4 py-16 text-center text-gray-500">
      <BarChart3 className="w-12 h-12 mx-auto mb-3 opacity-30" />
      <p className="text-sm">{t('sports.noBetsYet')}</p>
      <p className="text-xs mt-1 text-gray-600">{t('sports.beTheFirstToPlace')}</p>
    </div>
  );

  return (
    <div className="px-3 sm:px-4 py-3 space-y-3">
      <div className="flex items-center justify-between mb-1">
        <p className="text-gray-400 text-xs">{bets.length}{' '}{t('sports.recentBets')}</p>
        <button onClick={load} className="text-gray-500 hover:text-cyan-400 transition-colors">
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
      </div>

      {bets.map((bet) => {
        const isCombo = bet.type === 'combo';
        const statusClass = STATUS_COLORS[bet.status] ?? STATUS_COLORS.void;
        const initials = bet.username.slice(0, 2).toUpperCase();

        return (
          <div key={bet.id} className="bg-[#1a1a2e]/80 border border-white/10 rounded-xl p-3 sm:p-4">
            {/* Header */}
            <div className="flex items-center justify-between mb-2.5">
              <div className="flex items-center gap-2">
                {bet.avatarUrl ? (
                  <img src={bet.avatarUrl} alt="" className="w-7 h-7 rounded-full object-cover" />
                ) : (
                  <div className="w-7 h-7 rounded-full bg-gradient-to-br from-cyan-500 to-purple-600 flex items-center justify-center text-white text-[10px] font-bold">
                    {initials}
                  </div>
                )}
                <div>
                  <span className="text-white text-xs font-medium">{bet.username}</span>
                  <span className="text-gray-500 text-[10px] ml-1.5">{timeAgo(bet.placedAt)}</span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {isCombo && (
                  <span className="text-[10px] px-1.5 py-0.5 bg-purple-500/20 text-purple-400 rounded font-medium border border-purple-500/30">
                    {bet.selections.length}-FOLD
                  </span>
                )}
                <span className={cn("text-[10px] px-1.5 py-0.5 rounded font-medium border capitalize", statusClass)}>
                  {bet.status.replace('_', ' ')}
                </span>
              </div>
            </div>

            {/* Selections */}
            <div className="space-y-1.5 mb-3">
              {bet.selections.map((sel) => (
                <div key={sel.id} className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    {sel.match && (
                      <p className="text-gray-400 text-[11px] truncate">
                        {sel.match.homeTeam.name} <span className="text-gray-600">vs</span> {sel.match.awayTeam.name}
                        {sel.match.league && <span className="text-gray-600"> · {sel.match.league.name}</span>}
                      </p>
                    )}
                    <p className="text-white text-xs font-medium capitalize mt-0.5">{sel.selection}</p>
                  </div>
                  <span className="text-amber-400 font-mono text-xs font-semibold flex-shrink-0">
                    {Number(sel.oddsAtPlacement).toFixed(2)}
                  </span>
                </div>
              ))}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between pt-2.5 border-t border-white/5 text-[11px]">
              <div className="flex items-center gap-3 text-gray-400">
                <span>{t('sports.stake2')}{' '}<span className="text-white font-medium">{Number(bet.stake).toFixed(2)} {bet.currency}</span></span>
                <span>{t('sports.odds')}{' '}<span className="text-amber-400 font-mono font-medium">{Number(bet.totalOdds).toFixed(2)}</span></span>
              </div>
              <span className="text-gray-400">
                {t('sports.toWin')}{' '}<span className={cn("font-medium", bet.status === 'won' ? 'text-green-400' : 'text-white')}>
                  {Number(bet.potentialWin).toFixed(2)} {bet.currency}
                </span>
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ============================================
// EVENT BUILDER TAB
// ============================================

function EventBuilderTab() {
  const { t } = useTranslation();
  const { matches, isLoading } = useMatches({ limit: 30, status: 'upcoming', sportCategory: 'soccer' });
  const { selections, addSelection, removeSelection, clearSelections, stake, setStake, totalOdds, potentialWin, openBetslip, setActiveTab: setBetslipTab } = useBetslip();
  const [activeLeagueFilter, setActiveLeagueFilter] = useState('all');
  const navigate = useNavigate();

  // Unique leagues from loaded matches
  const leagueOptions = useMemo(() => {
    const seen = new Set<string>();
    const out: { slug: string; name: string }[] = [];
    for (const m of matches) {
      if (m.league && !seen.has(m.league.slug)) {
        seen.add(m.league.slug);
        out.push({ slug: m.league.slug, name: m.league.name });
      }
    }
    return out;
  }, [matches]);

  const filteredMatches = useMemo(() =>
    activeLeagueFilter === 'all'
      ? matches
      : matches.filter((m) => m.league?.slug === activeLeagueFilter),
  [matches, activeLeagueFilter]);

  const addToBuilder = (match: Match, selectionKey: 'home' | 'draw' | 'away', odds: number, marketId?: string, oddId?: string) => {
    const labelMap = { home: '1', draw: 'X', away: '2' };
    addSelection({
      id: `${match.id}-${selectionKey}`,
      eventId: match.id,
      matchName: `${match.homeTeam.name} vs ${match.awayTeam.name}`,
      market: labelMap[selectionKey],
      selectionKey,
      marketType: '1x2',
      marketId,
      oddId,
      odds,
      league: match.league?.name ?? '',
      homeTeam: match.homeTeam,
      awayTeam: match.awayTeam,
    });
  };

  const handleAddToBetslip = () => {
    if (selections.length === 0) return;
    setBetslipTab(selections.length > 1 ? 'combo' : 'single');
    openBetslip();
  };

  if (isLoading) return (
    <div className="flex items-center justify-center py-16">
      <Loader2 className="w-8 h-8 animate-spin text-cyan-500" />
    </div>
  );

  return (
    <div className="flex flex-col h-full">
      {/* League filter chips */}
      <div className="px-3 sm:px-4 pt-3 pb-2">
        <div className="flex gap-1.5 overflow-x-auto scrollbar-hide">
          {[{ slug: 'all', name: 'All Leagues' }, ...leagueOptions].map((l) => (
            <button
              key={l.slug}
              onClick={() => setActiveLeagueFilter(l.slug)}
              className={cn(
                "flex-shrink-0 h-7 px-3 rounded-full text-xs font-medium border transition-all whitespace-nowrap",
                activeLeagueFilter === l.slug
                  ? "bg-cyan-500/20 text-cyan-400 border-cyan-500/40"
                  : "bg-white/5 text-gray-400 hover:bg-white/10 hover:text-white border-white/10"
              )}
            >
              {l.name}
            </button>
          ))}
        </div>
      </div>

      {/* Matches */}
      <div className="flex-1 overflow-y-auto px-3 sm:px-4 space-y-2 pb-48">
        {filteredMatches.length === 0 ? (
          <div className="py-12 text-center text-gray-500 text-sm">{t('sports.noUpcomingMatches')}</div>
        ) : filteredMatches.map((match) => {
          const h2h = match.markets?.find((m) => m.type === '1x2') ?? match.markets?.[0];
          const homeOdd = h2h?.odds.find((o) => o.selection === 'home');
          const drawOdd = h2h?.odds.find((o) => o.selection === 'draw');
          const awayOdd = h2h?.odds.find((o) => o.selection === 'away');
          const selected = selections.find((s) => s.eventId === match.id);

          return (
            <div key={match.id} className="bg-[#1a1a2e]/80 border border-white/10 rounded-xl p-3">
              {/* Match header */}
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-1.5 text-[10px] text-gray-500">
                  <Globe className="w-3 h-3" />
                  <span>{match.league?.name ?? t('sports.league')}</span>
                  <span>·</span>
                  <span>{new Date(match.scheduledAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                </div>
                <button
                  onClick={() => navigate(`/sports/match/${match.id}`)}
                  className="text-[10px] text-gray-500 hover:text-cyan-400 transition-colors"
                >
                  {t('sports.details')}
                </button>
              </div>

              {/* Teams */}
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <TeamLogo teamName={match.homeTeam.name} logoUrl={match.homeTeam.logoUrl} size="sm" />
                  <span className="text-white text-xs font-medium truncate">{match.homeTeam.name}</span>
                </div>
                <span className="text-gray-600 text-xs font-bold">vs</span>
                <div className="flex items-center gap-2 min-w-0 flex-1 justify-end">
                  <span className="text-white text-xs font-medium truncate text-right">{match.awayTeam.name}</span>
                  <TeamLogo teamName={match.awayTeam.name} logoUrl={match.awayTeam.logoUrl} size="sm" />
                </div>
              </div>

              {/* Odds buttons */}
              {h2h ? (
                <div className="grid grid-cols-3 gap-1.5">
                  {([
                    { key: 'home' as const, label: '1', odd: homeOdd },
                    { key: 'draw' as const, label: 'X', odd: drawOdd },
                    { key: 'away' as const, label: '2', odd: awayOdd },
                  ]).map(({ key, label, odd }) => {
                    const isSelected = selected?.selectionKey === key;
                    const val = Number(odd?.value ?? 0);
                    return (
                      <button
                        key={key}
                        disabled={!odd || val === 0}
                        onClick={() => isSelected
                          ? removeSelection(`${match.id}-${key}`)
                          : addToBuilder(match, key, val, h2h.id, odd?.id)
                        }
                        className={cn(
                          "flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-all",
                          isSelected
                            ? "bg-cyan-500/20 text-cyan-400 border-cyan-500/50"
                            : val === 0
                              ? "bg-white/3 text-gray-600 border-white/5 cursor-not-allowed"
                              : "bg-white/5 text-gray-300 border-white/10 hover:bg-white/10 hover:text-white"
                        )}
                      >
                        <span className="text-gray-500 text-[10px]">{label}</span>
                        <span>{val > 0 ? val.toFixed(2) : '-'}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-gray-600 text-[11px] text-center py-1">{t('sports.noOddsAvailable')}</p>
              )}
            </div>
          );
        })}
      </div>

      {/* Builder panel — sticky bottom */}
      {selections.length > 0 && (
        <div className="fixed bottom-16 sm:bottom-20 left-0 right-0 z-40 px-3 sm:px-4">
          <div className="bg-[#0f0f1a] border border-white/15 rounded-2xl p-3 shadow-2xl max-w-2xl mx-auto">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <span className="text-white text-xs font-semibold">{selections.length} leg{selections.length > 1 ? 's' : ''} selected</span>
                {selections.length > 1 && (
                  <span className="text-amber-400 font-mono text-xs">@ {totalOdds.toFixed(2)}</span>
                )}
              </div>
              <button onClick={clearSelections} className="text-gray-500 hover:text-red-400 transition-colors">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Mini selection list */}
            <div className="space-y-1 mb-2.5 max-h-24 overflow-y-auto">
              {selections.map((s) => (
                <div key={s.id} className="flex items-center justify-between text-[11px]">
                  <span className="text-gray-400 truncate flex-1">{s.matchName}</span>
                  <div className="flex items-center gap-2 flex-shrink-0 ml-2">
                    <span className="text-white font-medium">{s.market}</span>
                    <span className="text-amber-400 font-mono">{s.odds.toFixed(2)}</span>
                    <button onClick={() => removeSelection(s.id)} className="text-gray-600 hover:text-red-400">
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Stake + Add button */}
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 bg-white/5 rounded-lg px-2.5 py-1.5 flex-1 border border-white/10">
                <span className="text-gray-400 text-xs">{t('sports.stake')}</span>
                <input
                  type="number"
                  min={1}
                  value={stake}
                  onChange={(e) => setStake(Number(e.target.value))}
                  className="bg-transparent text-white text-xs font-medium outline-none w-full text-right"
                />
              </div>
              <div className="text-right text-[10px] text-gray-400 hidden sm:block">
                {t('sports.win')}{' '}<span className="text-green-400 font-medium">{potentialWin.toFixed(2)}</span>
              </div>
              <button
                onClick={handleAddToBetslip}
                className="flex items-center gap-1.5 h-9 px-4 rounded-xl bg-cyan-500 text-white text-xs font-semibold hover:bg-cyan-400 transition-colors flex-shrink-0"
              >
                <Ticket className="w-3.5 h-3.5" />
                {t('sports.addToBetslip')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================
// MY BETS TAB
// ============================================

function MyBetsTab() {
  const { t } = useTranslation();
  const { bets, isLoading, error, refetch } = useMyBets();
  const [cashingOut, setCashingOut] = useState<string | null>(null);
  const [selectedBet, setSelectedBet] = useState<Bet | null>(null);

  const handleCashout = async (betId: string) => {
    setCashingOut(betId);
    try {
      await sportsApi.cashoutBet(betId);
      toast.success(t('sports.cashedOutSuccessfully'));
      setSelectedBet(null);
      refetch();
    } catch (err: any) {
      toast.error(t('sports.cashoutFailed'), { description: err?.response?.data?.message || err?.message });
    } finally {
      setCashingOut(null);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="w-8 h-8 animate-spin text-cyan-500" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="px-4 py-8 text-center">
        <p className="text-red-400 text-sm mb-3">{error}</p>
        <button onClick={refetch} className="flex items-center gap-2 mx-auto text-cyan-400 text-sm hover:underline">
          <RefreshCw className="w-4 h-4" />{' '}{t('sports.retry')}
        </button>
      </div>
    );
  }

  if (bets.length === 0) {
    return (
      <div className="px-4 py-16 text-center text-gray-500">
        <Trophy className="w-12 h-12 mx-auto mb-3 opacity-30" />
        <p className="text-sm">{t('sports.noBetsYet')}</p>
        <p className="text-xs mt-1">{t('sports.placeYourFirstBetOn')}</p>
      </div>
    );
  }

  return (
    <>
      <div className="px-3 sm:px-4 py-3 space-y-3">
        {bets.map((bet) => {
          const firstSel = bet.selections?.[0];
          const isCombo = bet.type === 'combo';
          const hasSelections = (bet.selections?.length ?? 0) > 0;

          let matchTitle: string;
          if (!hasSelections) {
            matchTitle = 'Match details unavailable';
          } else if (isCombo) {
            matchTitle = `${bet.selections!.length}-fold Combo`;
          } else {
            const home = firstSel?.match?.homeTeam?.name;
            const away = firstSel?.match?.awayTeam?.name;
            matchTitle = home && away ? `${home} vs ${away}` : 'Match unavailable';
          }

          return (
            <button
              key={bet.id}
              onClick={() => setSelectedBet(bet)}
              className="w-full text-left bg-[#1a1a2e]/80 border border-white/10 rounded-lg p-3 sm:p-4 hover:border-white/20 hover:bg-[#1a1a2e] transition-all active:scale-[0.99]"
            >
              <div className="flex items-start justify-between gap-3 mb-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 mb-0.5">
                    {isCombo && (
                      <span className="text-[10px] px-1.5 py-0.5 bg-purple-500/20 text-purple-400 rounded font-medium">COMBO</span>
                    )}
                    <p className="text-white text-sm font-medium truncate">{matchTitle}</p>
                  </div>
                  {hasSelections ? bet.selections!.map((sel) => (
                    <p key={sel.id} className="text-gray-400 text-xs">
                      <span className="text-white capitalize">{sel.selection}</span>
                      {' · '}
                      <span className="text-amber-400 font-mono">{Number(sel.oddsAtPlacement).toFixed(2)}</span>
                      {isCombo && sel.match && (
                        <span className="text-gray-500"> · {sel.match.homeTeam?.name} vs {sel.match.awayTeam?.name}</span>
                      )}
                    </p>
                  )) : (
                    <p className="text-gray-600 text-xs italic">{t('sports.noSelectionData')}</p>
                  )}
                </div>
                <BetStatusChip status={bet.status} />
              </div>
              <div className="flex items-center justify-between">
                <div className="text-xs text-gray-400">
                  {t('sports.stake2')}{' '}<span className="text-white font-mono">{Number(bet.stake).toFixed(2)} {bet.currency}</span>
                  {' · '}
                  {t('sports.toWin')}{' '}<span className="text-green-400 font-mono">{Number(bet.potentialWin).toFixed(2)}</span>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-gray-600 -rotate-90" />
              </div>
            </button>
          );
        })}
      </div>

      {selectedBet && (
        <BetDetailDrawer
          bet={selectedBet}
          onClose={() => setSelectedBet(null)}
          onCashout={handleCashout}
          cashingOut={cashingOut}
        />
      )}
    </>
  );
}

// ============================================
// SPORTS-PAGE-SPECIFIC SUB-COMPONENTS
// ============================================

const TopIconNav = ({
  activeLive,
  onSetLive,
  onResetLive,
  onTabChange,
  onResetSport,
}: {
  activeLive: boolean;
  onSetLive: () => void;
  onResetLive: () => void;
  onTabChange: (tab: string) => void;
  onResetSport: () => void;
}) => {
  const activeId = activeLive ? 'live' : 'home';

  const handleClick = (id: string) => {
    if (id === 'home') {
      onResetLive();
      onResetSport();
    } else if (id === 'live') {
      onSetLive();
    } else if (id === 'refresh') {
      window.location.reload();
    } else if (id === 'flame') {
      onSetLive();
    } else if (id === 'globe' || id === 'soccer') {
      onResetLive();
      onResetSport();
    } else if (id === 'favorites' || id === 'ticket') {
      onTabChange('mybets');
    } else if (id === 'flash') {
      onTabChange('highlights');
    }
    // esports, trophy, trending, percent — visual only, no action
  };

  return (
    <div className="flex items-center gap-1 overflow-x-auto scrollbar-hide py-2 sm:py-3 px-3 sm:px-4 border-b border-white/10">
      {sportIconDefs.map((item) => {
        const isActive = item.id === activeId;
        const IconComp = item.icon;
        return (
          <button
            key={item.id}
            onClick={() => handleClick(item.id)}
            className={cn(
              "flex-shrink-0 w-9 h-9 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center transition-all relative",
              isActive
                ? "bg-cyan-500 text-white"
                : "bg-white/5 text-gray-400 hover:bg-white/10 hover:text-white"
            )}
          >
            {item.label ? (
              <span className="text-[9px] sm:text-[10px] font-bold">{item.label}</span>
            ) : IconComp ? (
              <IconComp className="w-4 h-4 sm:w-5 sm:h-5" />
            ) : null}
            {item.badge && (
              <span className="absolute -top-1 -right-1 w-3.5 h-3.5 sm:w-4 sm:h-4 bg-red-500 rounded-full text-[9px] sm:text-[10px] flex items-center justify-center text-white font-bold">
                6
              </span>
            )}
          </button>
        );
      })}
      <div className="flex-shrink-0 w-px h-5 sm:h-6 bg-white/20 mx-1.5 sm:mx-2" />
      <button className="flex-shrink-0 w-9 h-9 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center bg-white/5 text-gray-400 hover:bg-white/10 hover:text-white transition-all">
        <Search className="w-4 h-4 sm:w-5 sm:h-5" />
      </button>
    </div>
  );
};

const SecondaryTabs = ({ activeTab, onTabChange }: { activeTab: string; onTabChange: (tab: string) => void }) => {
  const { t } = useTranslation();
  const tabs = [
    { id: 'highlights', label: t('sports.highlights'), mobileLabel: 'HIGHLIGHTS', Icon: Zap },
    { id: 'eventbuilder', label: t('sports.eventBuilder'), mobileLabel: 'BUILDER', Icon: ClipboardList },
    { id: 'betsfeed', label: t('sports.betsFeed'), mobileLabel: 'FEED', Icon: BarChart3 },
    { id: 'mybets', label: t('sports.myBets'), mobileLabel: 'MY BETS', Icon: Trophy },
  ];

  return (
    <div className="flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-3 overflow-x-auto scrollbar-hide">
      {tabs.map((tab) => {
        const TabIcon = tab.Icon;
        return (
          <button
            key={tab.id}
            onClick={() => onTabChange(tab.id)}
            className={cn(
              "flex-shrink-0 px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-full text-xs sm:text-sm font-medium transition-all flex items-center gap-1.5 sm:gap-2",
              activeTab === tab.id
                ? "bg-white/10 text-white border border-white/20"
                : "text-gray-400 hover:text-white hover:bg-white/5"
            )}
          >
            <TabIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 md:w-[18px] md:h-[18px]" aria-hidden="true" />
            <span className="hidden sm:inline">{tab.label}</span>
            <span className="sm:hidden">{tab.mobileLabel}</span>
          </button>
        );
      })}
    </div>
  );
};

const HighlightsCarousel = ({ featuredMatches }: { featuredMatches: HighlightMatch[] }) => {
  const items = featuredMatches.length > 0 ? featuredMatches : highlightMatches;
  return (
    <div className="overflow-x-auto scrollbar-hide px-3 sm:px-4">
      <div className="flex gap-2.5 sm:gap-4 pb-3 sm:pb-4">
        {items.map((match) => (
          <HighlightCard key={match.id} match={match} />
        ))}
      </div>
    </div>
  );
};

const TIME_FILTERS = [
  { id: 'all',      label: 'All' },
  { id: 'today',    label: 'Today' },
  { id: 'tomorrow', label: 'Tomorrow' },
  { id: 'week',     label: 'This Week' },
] as const;

type TimeFilterId = typeof TIME_FILTERS[number]['id'];

function getDateRange(filter: TimeFilterId): { dateFrom?: string; dateTo?: string } {
  const now = new Date();
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const today = startOfDay(now);
  if (filter === 'today') {
    return {
      dateFrom: today.toISOString(),
      dateTo: new Date(today.getTime() + 86400000 - 1).toISOString(),
    };
  }
  if (filter === 'tomorrow') {
    const tom = new Date(today.getTime() + 86400000);
    return {
      dateFrom: tom.toISOString(),
      dateTo: new Date(tom.getTime() + 86400000 - 1).toISOString(),
    };
  }
  if (filter === 'week') {
    return {
      dateFrom: today.toISOString(),
      dateTo: new Date(today.getTime() + 7 * 86400000 - 1).toISOString(),
    };
  }
  return {};
}

const FilterRow = ({
  activeFilter,
  onFilterChange,
}: {
  activeFilter: TimeFilterId;
  onFilterChange: (f: TimeFilterId) => void;
}) => (
  <div className="px-3 sm:px-4 pb-3 flex items-center gap-2.5">
    <SlidersHorizontal className="w-4 h-4 text-gray-400 flex-shrink-0" aria-hidden="true" />
    <div className="flex gap-1.5 overflow-x-auto scrollbar-hide">
      {TIME_FILTERS.map((f) => (
        <button
          key={f.id}
          onClick={() => onFilterChange(f.id)}
          className={cn(
            "flex-shrink-0 h-7 px-3 rounded-full text-xs font-medium transition-all border",
            activeFilter === f.id
              ? "bg-cyan-500/20 text-cyan-400 border-cyan-500/40"
              : "bg-white/5 text-gray-400 hover:bg-white/10 hover:text-white border-white/10"
          )}
        >
          {t(f.label, LITERAL)}
        </button>
      ))}
    </div>
  </div>
);

const LeagueSearch = ({
  leagues,
  activeLeague,
  onLeagueChange,
}: {
  leagues: League[];
  activeLeague: string;
  onLeagueChange: (slug: string) => void;
}) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const activeLabel = activeLeague === 'all'
    ? 'All Leagues'
    : leagues.find((l) => l.slug === activeLeague)?.name ?? 'All Leagues';

  const filtered = useMemo(() => {
    if (!query.trim()) return leagues;
    const q = query.toLowerCase();
    return leagues.filter(
      (l) => l.name.toLowerCase().includes(q) || (l.country ?? '').toLowerCase().includes(q)
    );
  }, [leagues, query]);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 50);
  }, [open]);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const select = (slug: string) => {
    onLeagueChange(slug);
    setOpen(false);
    setQuery('');
  };

  if (leagues.length === 0) return null;

  return (
    <div className="px-3 sm:px-4 pb-3 relative" ref={panelRef}>
      {/* Trigger button */}
      <button
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "flex items-center gap-2 h-8 px-3 rounded-full text-xs font-medium transition-all border",
          activeLeague !== 'all'
            ? "bg-cyan-500/20 text-cyan-400 border-cyan-500/40"
            : "bg-white/5 text-gray-400 hover:bg-white/10 hover:text-white border-white/10"
        )}
      >
        <Trophy className="w-3 h-3" />
        <span className="max-w-[180px] truncate">{activeLabel}</span>
        {activeLeague !== 'all' && (
          <X
            className="w-3 h-3 ml-0.5 hover:text-white"
            onClick={(e) => { e.stopPropagation(); select('all'); }}
          />
        )}
        {activeLeague === 'all' && <ChevronDown className={cn("w-3 h-3 transition-transform", open && "rotate-180")} />}
      </button>

      {/* Dropdown panel */}
      {open && (
        <div className="absolute left-3 top-10 z-50 w-72 bg-[#1a1a2e] border border-white/15 rounded-xl shadow-2xl overflow-hidden">
          {/* Search input */}
          <div className="p-2 border-b border-white/10">
            <div className="flex items-center gap-2 bg-white/5 rounded-lg px-3 py-2">
              <Search className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('sports.searchLeagues')}
                className="bg-transparent text-xs text-white placeholder-gray-500 outline-none w-full"
              />
              {query && (
                <button onClick={() => setQuery('')}>
                  <X className="w-3 h-3 text-gray-400 hover:text-white" />
                </button>
              )}
            </div>
          </div>

          {/* League list */}
          <div className="max-h-64 overflow-y-auto">
            <button
              onClick={() => select('all')}
              className={cn(
                "w-full text-left px-4 py-2.5 text-xs transition-colors flex items-center gap-2",
                activeLeague === 'all'
                  ? "text-cyan-400 bg-cyan-500/10"
                  : "text-gray-300 hover:bg-white/5 hover:text-white"
              )}
            >
              <Globe className="w-3.5 h-3.5 flex-shrink-0" />
              {t('sports.allLeagues')}
            </button>
            {filtered.map((league) => (
              <button
                key={league.id}
                onClick={() => select(league.slug)}
                className={cn(
                  "w-full text-left px-4 py-2.5 text-xs transition-colors flex items-center gap-2",
                  activeLeague === league.slug
                    ? "text-cyan-400 bg-cyan-500/10"
                    : "text-gray-300 hover:bg-white/5 hover:text-white"
                )}
              >
                <Trophy className="w-3 h-3 flex-shrink-0 text-gray-500" />
                <span className="truncate">{league.name}</span>
              </button>
            ))}
            {filtered.length === 0 && (
              <p className="px-4 py-4 text-xs text-gray-500 text-center">{t('sports.noLeaguesFound')}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// Sport categories derived from slug prefix
const SPORT_CATEGORIES = [
  { id: 'all',               label: 'All',           iconKey: 'soccer',           comingSoon: false },
  { id: 'soccer',            label: 'Football',      iconKey: 'soccer',           comingSoon: false },
  { id: 'basketball',        label: 'Basketball',    iconKey: 'basketball',       comingSoon: true  },
  { id: 'americanfootball',  label: 'Am. Football',  iconKey: 'americanfootball', comingSoon: true  },
  { id: 'baseball',          label: 'Baseball',      iconKey: 'baseball',         comingSoon: true  },
  { id: 'icehockey',         label: 'Ice Hockey',    iconKey: 'icehockey',        comingSoon: true  },
  { id: 'tennis',            label: 'Tennis',        iconKey: 'tennis',           comingSoon: true  },
  { id: 'cricket',           label: 'Cricket',       iconKey: 'cricket',          comingSoon: true  },
  { id: 'mma',               label: 'MMA',           iconKey: 'mma',              comingSoon: true  },
  { id: 'boxing',            label: 'Boxing',        iconKey: 'boxing',           comingSoon: true  },
  { id: 'rugbyleague',       label: 'Rugby',         iconKey: 'rugby',            comingSoon: true  },
] as const;

const SportChipsRow = ({
  activeSport,
  onSportChange,
  apiSports,
}: {
  activeSport: string;
  onSportChange: (sport: string) => void;
  apiSports: Array<{ id: string; name: string; slug: string; iconKey: string }>;
}) => {
  const { t } = useTranslation();
  const presentCategories = SPORT_CATEGORIES.filter(
    (cat) => cat.id === 'all' || apiSports.some((s) => s.slug.startsWith(`${cat.id}_`))
  );

  return (
    <div className="px-3 sm:px-4 py-3 sm:py-4">
      <div className="flex items-center gap-1.5 sm:gap-2 mb-2.5 sm:mb-4">
        <Crown className="w-4 h-4 sm:w-5 sm:h-5 md:w-6 md:h-6 text-yellow-500" aria-hidden="true" />
        <h2 className="text-white font-bold text-base sm:text-lg">{t('sports.popular')}</h2>
      </div>
      <div className="overflow-x-auto scrollbar-hide -mx-3 sm:mx-0 px-3 sm:px-0">
        <div className="flex gap-1.5 sm:gap-2">
          {presentCategories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => onSportChange(cat.id)}
              aria-label={t(cat.label, LITERAL)}
              className={cn(
                "relative flex-shrink-0 h-8 sm:h-9 px-2.5 sm:px-4 rounded-full flex items-center gap-1.5 sm:gap-2 transition-all text-xs sm:text-sm font-medium",
                activeSport === cat.id
                  ? "bg-cyan-500 text-white"
                  : cat.comingSoon
                    ? "bg-white/5 text-gray-500 border border-white/10 cursor-pointer"
                    : "bg-white/5 text-gray-400 hover:bg-white/10 hover:text-white border border-white/10"
              )}
            >
              {cat.id !== 'all' && (
                <SportIcon
                  sport={cat.iconKey as SportIconKey}
                  className="w-3.5 h-3.5 sm:w-4 sm:h-4"
                  aria-hidden="true"
                />
              )}
              <span>{t(cat.label, LITERAL)}</span>
              {cat.comingSoon && (
                <Lock className="w-2.5 h-2.5 text-gray-600 ml-0.5" />
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

// ============================================
// MAIN COMPONENT
// ============================================

const Sports = () => {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const filterParam = searchParams.get('filter');
  const [activeTab, setActiveTab] = useState('highlights');
  const [activeSport, setActiveSport] = useState(filterParam || 'all');
  const [activeLive, setActiveLive] = useState(false);
  const [activeTimeFilter, setActiveTimeFilter] = useState<TimeFilterId>('all');
  const [activeLeague, setActiveLeague] = useState('all');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [featuredMatches, setFeaturedMatches] = useState<HighlightMatch[]>([]);

  // Sync activeSport when filter query param changes
  useEffect(() => {
    if (filterParam) setActiveSport(filterParam);
  }, [filterParam]);

  const isComingSoon = useMemo(() => {
    if (activeSport === 'all' || activeSport === 'soccer') return false;
    return SPORT_CATEGORIES.find((c) => c.id === activeSport)?.comingSoon ?? false;
  }, [activeSport]);

  // Reset league filter when sport category changes
  const handleSportChange = useCallback((sport: string) => {
    setActiveSport(sport);
    setActiveLeague('all');
  }, []);

  // Derive query params for the matches API
  const matchParams = useMemo(() => ({
    limit: 50,
    status: activeLive ? 'live' : undefined,
    sportCategory: activeSport !== 'all' && activeLeague === 'all' ? activeSport : undefined,
    leagueSlug: activeLeague !== 'all' ? activeLeague : undefined,
    ...getDateRange(activeTimeFilter),
  }), [activeLive, activeSport, activeLeague, activeTimeFilter]);

  // Fetch data from API
  const { sports: apiSports, isLoading: sportsLoading } = useSports();
  const { matches: apiMatches, isLoading: matchesLoading } = useMatches(matchParams);

  // Fetch all leagues once; show leagues filtered by active sport category
  const { leagues: allLeagues } = useLeagues();
  const leaguesForFilter = useMemo(() => {
    const filtered = activeSport === 'all'
      ? allLeagues
      : allLeagues.filter((l) => l.sport?.slug?.startsWith(`${activeSport}_`));
    return [...filtered]
      .filter((l) => (l.matchCount ?? 0) > 0)
      .sort((a, b) => (b.matchCount ?? 0) - (a.matchCount ?? 0))
      .slice(0, 25);
  }, [allLeagues, activeSport]);

  // Fetch featured matches for carousel
  const fetchFeatured = useCallback(async () => {
    try {
      const res = await sportsApi.getFeaturedMatches();
      const items: Match[] = res.data.items || res.data;
      if (items.length > 0) setFeaturedMatches(items.map(matchToHighlight));
    } catch {
      // fall back to static data
    }
  }, []);

  useEffect(() => { fetchFeatured(); }, [fetchFeatured]);

  // Convert API matches to EventMatch format, fall back to static data only if API returns nothing
  const displayedEvents = useMemo(() => {
    if (apiMatches.length > 0) {
      return apiMatches.map((match) => {
        const sportSlug = match.sport?.slug || 'soccer';
        const h2hMarket = match.markets?.find((m) => m.type === '1x2') || match.markets?.[0];
        const homeOdd = h2hMarket?.odds.find((o) => o.selection === 'home');
        const drawOdd = h2hMarket?.odds.find((o) => o.selection === 'draw');
        const awayOdd = h2hMarket?.odds.find((o) => o.selection === 'away');

        return {
          id: match.id,
          sport: sportSlug as SportIconKey,
          league: match.league?.name || 'Unknown League',
          country: match.league?.country || '',
          time: match.status === 'live'
            ? getLiveMinute(match) != null ? `${getLiveMinute(match)}' LIVE` : 'LIVE'
            : new Date(match.scheduledAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
          isLive: match.status === 'live',
          liveMinute: getLiveMinute(match)?.toString(),
          teams: [
            { name: match.homeTeam.name, logoUrl: match.homeTeam.logoUrl || getTeamLogoUrl(match.homeTeam.name), score: match.homeScore ?? undefined },
            { name: match.awayTeam.name, logoUrl: match.awayTeam.logoUrl || getTeamLogoUrl(match.awayTeam.name), score: match.awayScore ?? undefined },
          ] as [Team, Team],
          odds: {
            home: Number(homeOdd?.value) || 2.0,
            draw: Number(drawOdd?.value) || 3.5,
            away: Number(awayOdd?.value) || 2.5,
          },
          marketId: h2hMarket?.id,
          homeOddId: homeOdd?.id,
          drawOddId: drawOdd?.id,
          awayOddId: awayOdd?.id,
        };
      });
    }
    // Fall back to static mock data only when no filters are active
    return (activeSport === 'all' && activeTimeFilter === 'all') ? eventMatches : [];
  }, [apiMatches, activeSport, activeTimeFilter]);

  const isLoading = sportsLoading || matchesLoading;

  return (
    <BetslipProvider>
      <div className="min-h-screen bg-background">
        <Header
          onOpenSignIn={() => {}}
          onOpenSignUp={() => {}}
          onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
        />

        <Sidebar
          isOpen={sidebarOpen}
          onToggle={() => setSidebarOpen(!sidebarOpen)}
          onOpenSpinGift={() => {}}
        />

        {/* Main content with sidebar offset on desktop */}
        <main className={cn(
          "pt-14 md:pt-16 pb-32 sm:pb-24 transition-all duration-300",
          sidebarOpen ? "md:ml-56" : "md:ml-16"
        )}>
          {/* Top Icon Navigation */}
          <TopIconNav
            activeLive={activeLive}
            onSetLive={() => setActiveLive(true)}
            onResetLive={() => setActiveLive(false)}
            onTabChange={setActiveTab}
            onResetSport={() => { setActiveSport('all'); setActiveLeague('all'); }}
          />

          {/* Secondary Tabs */}
          <SecondaryTabs activeTab={activeTab} onTabChange={setActiveTab} />

          {activeTab === 'highlights' && (
            <>
              <HighlightsCarousel featuredMatches={featuredMatches} />

              <SportChipsRow
                activeSport={activeSport}
                onSportChange={handleSportChange}
                apiSports={apiSports}
              />

              <div className="px-3 sm:px-4 pb-3 flex items-center gap-2.5">
                <LeagueSearch
                  leagues={leaguesForFilter}
                  activeLeague={activeLeague}
                  onLeagueChange={setActiveLeague}
                />
              </div>

              <FilterRow activeFilter={activeTimeFilter} onFilterChange={setActiveTimeFilter} />

              {/* Coming Soon for non-football sports */}
              {isComingSoon ? (
                <div className="flex flex-col items-center justify-center py-20 gap-4">
                  <div className="w-16 h-16 rounded-full bg-white/5 border border-white/10 flex items-center justify-center">
                    <SportIcon
                      sport={(SPORT_CATEGORIES.find((c) => c.id === activeSport)?.iconKey ?? 'soccer') as SportIconKey}
                      className="w-8 h-8 text-gray-400"
                    />
                  </div>
                  <div className="text-center">
                    <p className="text-white font-semibold text-lg">{t('sports.comingSoon')}</p>
                    <p className="text-gray-500 text-sm mt-1">
                      {t(SPORT_CATEGORIES.find((c) => c.id === activeSport)?.label ?? '', LITERAL)}{' '}{t('sports.bettingIsOnItsWay')}
                    </p>
                  </div>
                  <button
                    onClick={() => handleSportChange('soccer')}
                    className="mt-2 h-8 px-4 rounded-full bg-cyan-500/20 text-cyan-400 border border-cyan-500/40 text-xs font-medium hover:bg-cyan-500/30 transition-colors"
                  >
                    {t('sports.backToFootball')}
                  </button>
                </div>
              ) : (
                <>
                  {/* Loading State */}
                  {isLoading && (
                    <div className="flex items-center justify-center py-12">
                      <Loader2 className="w-8 h-8 animate-spin text-cyan-500" />
                    </div>
                  )}

                  {/* Events Grid */}
                  {!isLoading && (
                    <div className="px-3 sm:px-4">
                      {apiMatches.length === 0 && (activeSport !== 'all' || activeTimeFilter !== 'all') ? (
                        <div className="text-center py-12 text-gray-500">
                          <p className="text-sm">{t('sports.no')}{' '}{activeLive ? 'live ' : ''}{t('sports.matchesFound')}{activeLeague !== 'all' ? ` for this league` : activeSport !== 'all' ? ` for this sport` : ''}.</p>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4">
                          {apiMatches.length > 0
                            ? apiMatches.map((match) => <MatchCard key={match.id} match={match} />)
                            : eventMatches.map((event) => <EventCard key={event.id} event={event} />)
                          }
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {activeTab === 'eventbuilder' && <EventBuilderTab />}

          {activeTab === 'betsfeed' && <BetsFeedTab />}

          {activeTab === 'mybets' && <MyBetsTab />}
        </main>

        {/* Betslip Components */}
        <BetslipBar />
        <BetslipPanel />

        <MobileBottomNav onMenuClick={() => setSidebarOpen(!sidebarOpen)} />
      </div>
    </BetslipProvider>
  );
};

export default Sports;
