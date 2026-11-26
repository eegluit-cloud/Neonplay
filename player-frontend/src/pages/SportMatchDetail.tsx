import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Wifi, Globe, Lock, Loader2, AlertCircle, CheckCircle2, HelpCircle } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, ResponsiveContainer } from 'recharts';
import { cn } from '@/lib/utils';
import { Header } from '@/components/Header';
import { MobileBottomNav } from '@/components/MobileBottomNav';
import { Sidebar } from '@/components/Sidebar';
import { BetslipProvider } from '@/contexts/BetslipContext';
import { BetslipBar } from '@/components/sports/BetslipBar';
import { BetslipPanel } from '@/components/sports/BetslipPanel';
import { TeamLogo } from '@/components/sports/TeamLogo';
import { useBetslip, type BetSelection } from '@/contexts/BetslipContext';
import { sportsApi } from '@/lib/api';
import { connectSportsSocket, disconnectSportsSocket } from '@/lib/socket';
import { tokenManager } from '@/lib/tokenManager';
import type { Match, Market, Odd } from '@/hooks/useSports';

import { useTranslation } from 'react-i18next';
import i18n, { LITERAL } from '@/i18n';
const tr = (s: string) => i18n.t(s, LITERAL);
// ============================================
// HELPERS
// ============================================

const MARKET_LABEL: Record<string, string> = {
  // ── Main ──────────────────────────────────
  '1x2':                        'Full-time result',
  'draw_no_bet':                'Draw no bet',
  'double_chance':              'Double chance',
  'btts':                       'Both teams to score',
  // ── Goals ─────────────────────────────────
  'over_under':                 'Total goals',
  'team_total_home':            'Home team goals',
  'team_total_away':            'Away team goals',
  'exact_goals':                'Exact goals',
  // ── Halves ────────────────────────────────
  '1x2_h1':                    '1st half result',
  '1x2_h2':                    '2nd half result',
  'over_under_h1':              'Total goals. 1st half',
  'over_under_h2':              'Total goals. 2nd half',
  'handicap_h1':                'Handicap. 1st half',
  'btts_h1':                   'BTTS. 1st half',
  'btts_h2':                   'BTTS. 2nd half',
  // ── Handicap ──────────────────────────────
  'handicap':                   'Asian handicap',
  // ── Correct score ─────────────────────────
  'correct_score':              'Correct score',
  'correct_score_h1':           'Correct score. 1st half',
  // ── HT / FT ───────────────────────────────
  'htft':                       'Halftime / Fulltime',
  // ── Corners ───────────────────────────────
  'corners_over_under':         'Total corners',
  'corners_over_under_h1':      'Total corners. 1st half',
  'corners_over_under_h2':      'Total corners. 2nd half',
  'corners_handicap':           'Corner handicap',
  'corners_1x2':                'Corners winner',
  'corners_home_over_under':    'Home team corners',
  'corners_away_over_under':    'Away team corners',
  // ── Yellow cards ──────────────────────────
  'cards_over_under':           'Total cards',
  'cards_over_under_h1':        'Total cards. 1st half',
  'cards_home_over_under':      'Home team cards',
  'cards_away_over_under':      'Away team cards',
  // ── Shots ─────────────────────────────────
  'shots_on_target_over_under':      'Shots on target',
  'shots_on_target_home_over_under': 'Home shots on target',
  'shots_on_target_away_over_under': 'Away shots on target',
  // ── Offsides ──────────────────────────────
  'offsides_over_under':        'Total offsides',
  'offsides_home_over_under':   'Home team offsides',
  'offsides_away_over_under':   'Away team offsides',
  // ── Player markets ────────────────────────
  'player_to_score':            'Anytime goalscorer',
  'player_first_goal':          'First goalscorer',
  'player_last_goal':           'Last goalscorer',
  'player_to_score_h1':         'Anytime goalscorer. 1st half',
};

const OU_TYPES = new Set([
  // goals
  'over_under', 'over_under_h1', 'over_under_h2', 'team_total_home', 'team_total_away',
  // corners
  'corners_over_under', 'corners_over_under_h1', 'corners_over_under_h2',
  'corners_home_over_under', 'corners_away_over_under',
  // cards
  'cards_over_under', 'cards_over_under_h1', 'cards_home_over_under', 'cards_away_over_under',
  // shots
  'shots_on_target_over_under', 'shots_on_target_home_over_under', 'shots_on_target_away_over_under',
  // offsides
  'offsides_over_under', 'offsides_home_over_under', 'offsides_away_over_under',
]);

const HANDICAP_TYPES = new Set(['handicap', 'handicap_h1', 'corners_handicap']);

const PLAYER_TYPES = new Set([
  'player_to_score', 'player_first_goal', 'player_last_goal', 'player_to_score_h1',
]);

// Display order for market type groups
const TYPE_ORDER = [
  // Main
  '1x2', 'double_chance', 'draw_no_bet', 'btts',
  // Goals
  'over_under', 'team_total_home', 'team_total_away', 'exact_goals',
  // Handicap
  'handicap',
  // Halves
  '1x2_h1', '1x2_h2', 'btts_h1', 'btts_h2', 'over_under_h1', 'over_under_h2', 'handicap_h1',
  // Correct score
  'correct_score', 'correct_score_h1',
  // HT/FT
  'htft',
  // Corners
  'corners_1x2', 'corners_over_under', 'corners_over_under_h1', 'corners_over_under_h2',
  'corners_handicap', 'corners_home_over_under', 'corners_away_over_under',
  // Cards
  'cards_over_under', 'cards_over_under_h1', 'cards_home_over_under', 'cards_away_over_under',
  // Shots
  'shots_on_target_over_under', 'shots_on_target_home_over_under', 'shots_on_target_away_over_under',
  // Offsides
  'offsides_over_under', 'offsides_home_over_under', 'offsides_away_over_under',
  // Players
  'player_to_score', 'player_first_goal', 'player_last_goal', 'player_to_score_h1',
];

// Relative day label for upcoming matches
function getDayLabel(dateStr: string): string {
  const d = new Date(dateStr);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const matchDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = Math.round((matchDay.getTime() - today.getTime()) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  return d.toLocaleString('en-US', { weekday: 'short', day: 'numeric', month: 'short' });
}

// Sort O/U lines: main range (2.0–3.5) first, then ascending from there
function sortOUMarkets(markets: Market[]): Market[] {
  return [...markets].sort((a, b) => {
    const la = parseFloat(a.line ?? '0');
    const lb = parseFloat(b.line ?? '0');
    const mainRange = (v: number) => v >= 1.5 && v <= 3.5;
    if (mainRange(la) && !mainRange(lb)) return -1;
    if (!mainRange(la) && mainRange(lb)) return 1;
    return la - lb;
  });
}

function groupMarketsByType(markets: Market[]): { type: string; label: string; markets: Market[] }[] {
  const map = new Map<string, Market[]>();
  for (const m of markets) {
    const key = m.type;
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(m);
  }
  for (const [type, list] of map) {
    if (OU_TYPES.has(type)) {
      map.set(type, sortOUMarkets(list));
    } else {
      list.sort((a, b) => parseFloat(a.line ?? '0') - parseFloat(b.line ?? '0'));
    }
  }
  return TYPE_ORDER
    .filter((t) => map.has(t))
    .map((t) => ({ type: t, label: MARKET_LABEL[t] ?? t, markets: map.get(t)! }));
}

// ============================================
// ODD BUTTON — value-first style
// ============================================

function useOddButton(match: Match, market: Market, odd: Odd) {
  const { addSelection, removeSelection, selections, openBetslip, quickBetEnabled } = useBetslip();
  const selectionId = `${match.id}-${market.id}-${odd.id}`;
  const isSelected = selections.some((s) => s.id === selectionId);
  const isDisabled = market.isSuspended || !odd.isActive;

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isDisabled) return;
    if (isSelected) { removeSelection(selectionId); return; }
    addSelection({
      id: selectionId,
      eventId: match.id,
      matchName: `${match.homeTeam.name} vs ${match.awayTeam.name}`,
      market: odd.selection,
      selectionKey: odd.selection,
      marketType: market.type,
      marketId: market.id,
      oddId: odd.id,
      odds: Number(odd.value),
      league: match.league?.name || '',
      homeTeam: { name: match.homeTeam.name, logoUrl: match.homeTeam.logoUrl },
      awayTeam: { name: match.awayTeam.name, logoUrl: match.awayTeam.logoUrl },
    });
    if (!quickBetEnabled) openBetslip();
  };

  return { isSelected, isDisabled, handleClick };
}

function OddCell({
  match, market, odd, label,
}: {
  match: Match; market: Market; odd: Odd; label?: string;
}) {
  const { isSelected, isDisabled, handleClick } = useOddButton(match, market, odd);

  return (
    <button
      onClick={handleClick}
      disabled={isDisabled}
      className={cn(
        "flex flex-col items-center justify-center py-4 px-2 rounded-xl border transition-all w-full",
        isDisabled
          ? "opacity-40 cursor-not-allowed bg-[#13131f] border-white/5"
          : isSelected
            ? "bg-amber-500/15 border-amber-500 shadow-md shadow-amber-500/10"
            : "bg-[#1e1e30] hover:bg-[#252540] border-white/10 hover:border-white/25 active:scale-[0.98]"
      )}
    >
      <span className={cn(
        "font-bold font-mono text-lg leading-none",
        isDisabled ? "text-gray-600" : isSelected ? "text-amber-400" : "text-cyan-400"
      )}>
        {isDisabled ? '—' : Number(odd.value).toFixed(2)}
      </span>
      {label && (
        <span className={cn(
          "text-[10px] uppercase tracking-wide mt-2 text-center leading-tight line-clamp-2 max-w-full px-1",
          isSelected ? "text-amber-300/70" : "text-gray-500"
        )}>
          {label}
        </span>
      )}
    </button>
  );
}

// ============================================
// MARKET SECTION — collapsible container
// ============================================

function SectionShell({
  label, suspended, children,
}: {
  label: string; suspended?: boolean; children: React.ReactNode;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(true);
  return (
    <div className={cn("border rounded-xl overflow-hidden transition-all", suspended ? "border-white/5 opacity-60" : "border-white/10")}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-4 py-3.5 bg-[#16162a] hover:bg-[#1a1a30] transition-colors"
      >
        <div className="flex items-center gap-2">
          <span className="text-white font-semibold text-sm">{tr(label)}</span>
          <HelpCircle className="w-3.5 h-3.5 text-gray-600 flex-shrink-0" />
        </div>
        <div className="flex items-center gap-2">
          {suspended && (
            <span className="flex items-center gap-1 text-xs text-amber-400 bg-amber-400/10 px-2 py-0.5 rounded-full">
              <Lock className="w-3 h-3" />{' '}{t('sportMatchDetail.suspended')}
            </span>
          )}
          <span className={cn("text-gray-500 text-xs transition-transform duration-200", open ? "rotate-180" : "")}>▾</span>
        </div>
      </button>
      {open && <div className="bg-[#13131f] px-3 pb-3">{children}</div>}
    </div>
  );
}

// Selection display order for known market types
const SEL_ORDER: Record<string, number> = {
  home: 0, draw: 1, away: 2,       // 1x2
  yes: 0, no: 1,                    // btts
  home_draw: 0, no_draw: 1, away_draw: 2, // double_chance
  over: 0, under: 1,                // o/u (fallback)
};

// 1x2 / draw_no_bet / double_chance / btts — single-row buttons
function SingleMarketSection({ match, market }: { match: Match; market: Market }) {
  const label = MARKET_LABEL[market.type] ?? market.name;

  const getLabel = (sel: string) => {
    const t = market.type;
    if (['1x2', '1x2_h1', '1x2_h2', 'draw_no_bet', 'corners_1x2'].includes(t)) {
      if (sel === 'home') return match.homeTeam.name;
      if (sel === 'away') return match.awayTeam.name;
      if (sel === 'draw') return tr('Draw');
    }
    if (t === 'btts' || t === 'btts_h1' || t === 'btts_h2') return sel === 'yes' ? tr('Yes') : tr('No');
    if (t === 'double_chance') {
      if (sel === 'home_draw') return `${match.homeTeam.name} ${tr('or Draw')}`;
      if (sel === 'away_draw') return `${match.awayTeam.name} ${tr('or Draw')}`;
      if (sel === 'no_draw') return tr('No Draw');
    }
    return sel.replace(/_/g, ' ');
  };

  // Enforce canonical display order (home → draw → away, yes → no, etc.)
  const sortedOdds = [...market.odds].sort(
    (a, b) => (SEL_ORDER[a.selection] ?? 99) - (SEL_ORDER[b.selection] ?? 99),
  );

  return (
    <SectionShell label={label} suspended={market.isSuspended}>
      <div className={cn("grid gap-2 pt-3", sortedOdds.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
        {sortedOdds.map((odd) => (
          <OddCell key={odd.id} match={match} market={market} odd={odd} label={getLabel(odd.selection)} />
        ))}
      </div>
    </SectionShell>
  );
}

// Over/Under — 3-column table (Over | Line | Under), one row per line
function OUGroupSection({
  match, label, markets,
}: { match: Match; label: string; markets: Market[] }) {
  const suspended = markets.every((m) => m.isSuspended);
  return (
    <SectionShell label={label} suspended={suspended}>
      <div className="pt-2 space-y-1.5">
        {markets.map((market) => {
          const overOdd = market.odds.find((o) => o.selection === 'over');
          const underOdd = market.odds.find((o) => o.selection === 'under');
          if (!overOdd && !underOdd) return null;
          return (
            <div key={market.id} className="grid grid-cols-[1fr_40px_1fr] gap-1.5 items-center">
              {overOdd ? (
                <OddCell match={match} market={market} odd={overOdd} />
              ) : <div className="bg-[#1e1e30] rounded-lg h-[52px] border border-white/5" />}
              <div className="text-center text-gray-400 text-sm font-mono font-medium">
                {market.line}
              </div>
              {underOdd ? (
                <OddCell match={match} market={market} odd={underOdd} />
              ) : <div className="bg-[#1e1e30] rounded-lg h-[52px] border border-white/5" />}
            </div>
          );
        })}
      </div>
    </SectionShell>
  );
}

// Handicap — 2-column table (Home | Away), one row per line
function HandicapGroupSection({
  match, label, markets,
}: { match: Match; label: string; markets: Market[] }) {
  const suspended = markets.every((m) => m.isSuspended);
  return (
    <SectionShell label={label} suspended={suspended}>
      <div className="pt-2">
        {/* column headers */}
        <div className="grid grid-cols-2 gap-1.5 mb-1.5">
          <div className="text-center text-gray-500 text-[10px] uppercase tracking-wide px-1 truncate">
            {match.homeTeam.name}
          </div>
          <div className="text-center text-gray-500 text-[10px] uppercase tracking-wide px-1 truncate">
            {match.awayTeam.name}
          </div>
        </div>
        <div className="space-y-1.5">
          {markets.map((market) => {
            const homeOdd = market.odds.find((o) => o.selection === 'home');
            const awayOdd = market.odds.find((o) => o.selection === 'away');
            const line = parseFloat(market.line ?? '0');
            const homeLabel = `${match.homeTeam.name} (${line >= 0 ? '+' : ''}${line})`;
            const awayLabel = `${match.awayTeam.name} (${line <= 0 ? '+' : ''}${-line})`;
            return (
              <div key={market.id} className="grid grid-cols-2 gap-1.5">
                {homeOdd ? (
                  <OddCell match={match} market={market} odd={homeOdd} label={homeLabel} />
                ) : <div className="bg-[#1e1e30] rounded-lg h-[52px] border border-white/5 flex items-center justify-center text-gray-600 text-lg">—</div>}
                {awayOdd ? (
                  <OddCell match={match} market={market} odd={awayOdd} label={awayLabel} />
                ) : <div className="bg-[#1e1e30] rounded-lg h-[52px] border border-white/5 flex items-center justify-center text-gray-600 text-lg">—</div>}
              </div>
            );
          })}
        </div>
      </div>
    </SectionShell>
  );
}

// Correct score — grid of all score possibilities
function CorrectScoreSection({ match, market }: { match: Match; market: Market }) {
  const sorted = [...market.odds].sort((a, b) => {
    const parse = (s: string) => { const p = s.split(/[_:]/); return [parseInt(p[0]) ?? 99, parseInt(p[1]) ?? 99]; };
    const [ah, aa] = parse(a.selection);
    const [bh, ba] = parse(b.selection);
    return ah !== bh ? ah - bh : aa - ba;
  });
  const fmt = (sel: string) => { const p = sel.split(/[_:]/); return p.length >= 2 ? `${p[0]}:${p[1]}` : sel; };
  return (
    <SectionShell label={MARKET_LABEL[market.type] ?? market.name} suspended={market.isSuspended}>
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5 pt-3">
        {sorted.map((odd) => (
          <OddCell key={odd.id} match={match} market={market} odd={odd} label={fmt(odd.selection)} />
        ))}
      </div>
    </SectionShell>
  );
}

// HT/FT — 3×3 grid of 9 possible combinations
function HTFTSection({ match, market }: { match: Match; market: Market }) {
  const { t } = useTranslation();
  const H = match.homeTeam.name, A = match.awayTeam.name, D = tr('Draw');
  const LABELS: Record<string, string> = {
    home_home: `${H} / ${H}`, home_draw: `${H} / ${D}`, home_away: `${H} / ${A}`,
    draw_home: `${D} / ${H}`, draw_draw: `${D} / ${D}`,  draw_away: `${D} / ${A}`,
    away_home: `${A} / ${H}`, away_draw: `${A} / ${D}`,  away_away: `${A} / ${A}`,
  };
  const ORDER = ['home_home','home_draw','home_away','draw_home','draw_draw','draw_away','away_home','away_draw','away_away'];
  const sorted = [...market.odds].sort((a, b) => (ORDER.indexOf(a.selection) + 99) - (ORDER.indexOf(b.selection) + 99));
  return (
    <SectionShell label={t('sportMatchDetail.halftimeFulltime')} suspended={market.isSuspended}>
      <div className="grid grid-cols-3 gap-1.5 pt-3">
        {sorted.map((odd) => (
          <OddCell key={odd.id} match={match} market={market} odd={odd} label={LABELS[odd.selection] ?? odd.selection.replace(/_/g, ' / ')} />
        ))}
      </div>
    </SectionShell>
  );
}

// Player markets — 2-col grid sorted by lowest odds first (favourites first)
function PlayerMarketSection({ match, market }: { match: Match; market: Market }) {
  const sorted = [...market.odds].sort((a, b) => Number(a.value) - Number(b.value));
  return (
    <SectionShell label={MARKET_LABEL[market.type] ?? market.name} suspended={market.isSuspended}>
      <div className="grid grid-cols-2 gap-1.5 pt-3">
        {sorted.map((odd) => (
          <OddCell key={odd.id} match={match} market={market} odd={odd} label={odd.selection.replace(/_/g, ' ')} />
        ))}
      </div>
    </SectionShell>
  );
}

function MarketGroupRenderer({
  match, group,
}: { match: Match; group: { type: string; label: string; markets: Market[] } }) {
  if (OU_TYPES.has(group.type)) {
    return <OUGroupSection match={match} label={group.label} markets={group.markets} />;
  }
  if (HANDICAP_TYPES.has(group.type)) {
    return <HandicapGroupSection match={match} label={group.label} markets={group.markets} />;
  }
  if (group.type === 'correct_score' || group.type === 'correct_score_h1') {
    return <CorrectScoreSection match={match} market={group.markets[0]} />;
  }
  if (group.type === 'htft') {
    return <HTFTSection match={match} market={group.markets[0]} />;
  }
  if (PLAYER_TYPES.has(group.type)) {
    return <PlayerMarketSection match={match} market={group.markets[0]} />;
  }
  return <SingleMarketSection match={match} market={group.markets[0]} />;
}

// ============================================
// ODDS HISTORY CHART
// ============================================

interface OddsPoint { t: string; home: number; draw: number | null; away: number }

function OddsHistoryChart({ matchId }: { matchId: string }) {
  const { t } = useTranslation();
  const [data, setData] = useState<OddsPoint[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    sportsApi.getOddsHistory(matchId)
      .then((res) => setData(res.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [matchId]);

  if (loading) {
    return (
      <div className="bg-[#1a1a2e]/80 border border-white/10 rounded-xl p-4 h-36 flex items-center justify-center">
        <Loader2 className="w-5 h-5 animate-spin text-cyan-500" />
      </div>
    );
  }

  if (data.length < 2) return null;

  const hasDraw = data.some((d) => d.draw !== null);
  const formatted = data.map((d) => ({
    ...d,
    label: new Date(d.t).toLocaleString('en-US', {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
    }),
  }));

  return (
    <div className="bg-[#1a1a2e]/80 border border-white/10 rounded-xl p-4">
      <h3 className="text-sm font-semibold text-white mb-4">{t('sportMatchDetail.oddsMovement')}</h3>
      <ResponsiveContainer width="100%" height={160}>
        <LineChart data={formatted} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
          <XAxis
            dataKey="label"
            tick={{ fill: '#6b7280', fontSize: 10 }}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
          />
          <YAxis
            tick={{ fill: '#6b7280', fontSize: 10 }}
            tickLine={false}
            axisLine={false}
            domain={['auto', 'auto']}
            tickFormatter={(v: number) => v.toFixed(2)}
          />
          <Tooltip
            contentStyle={{ background: '#0f0f1a', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, fontSize: 12 }}
            labelStyle={{ color: '#9ca3af', marginBottom: 4 }}
            itemStyle={{ color: '#e5e7eb' }}
            formatter={(v: number) => v.toFixed(2)}
          />
          <Line type="monotone" dataKey="home" stroke="#06b6d4" strokeWidth={2} dot={false} name="Home" />
          {hasDraw && <Line type="monotone" dataKey="draw" stroke="#6b7280" strokeWidth={2} dot={false} name={tr('Draw')} />}
          <Line type="monotone" dataKey="away" stroke="#f97316" strokeWidth={2} dot={false} name="Away" />
        </LineChart>
      </ResponsiveContainer>
      <div className="flex items-center gap-5 mt-3 justify-center">
        <span className="flex items-center gap-1.5 text-xs text-gray-400">
          <span className="w-4 h-0.5 bg-cyan-500 inline-block rounded" />{' '}{t('sportMatchDetail.home')}
        </span>
        {hasDraw && (
          <span className="flex items-center gap-1.5 text-xs text-gray-400">
            <span className="w-4 h-0.5 bg-gray-500 inline-block rounded" />{' '}{t('sportMatchDetail.draw')}
          </span>
        )}
        <span className="flex items-center gap-1.5 text-xs text-gray-400">
          <span className="w-4 h-0.5 bg-orange-500 inline-block rounded" />{' '}{t('sportMatchDetail.away')}
        </span>
      </div>
    </div>
  );
}

// ============================================
// MAIN CONTENT
// ============================================

function MatchDetailContent({ matchId }: { matchId: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [match, setMatch] = useState<Match | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [marketTab, setMarketTab] = useState('all');

  useEffect(() => {
    const fetch = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await sportsApi.getMatch(matchId);
        setMatch(res.data);
      } catch (err: any) {
        setError(err?.response?.data?.message || err?.message || t('sportMatchDetail.failedToLoadMatch'));
      } finally {
        setIsLoading(false);
      }
    };
    fetch();
  }, [matchId]);

  // Live score subscription via WebSocket
  useEffect(() => {
    const token = tokenManager.getAccessToken() ?? undefined;
    const sock = connectSportsSocket(token);

    sock.emit('subscribe:match', { matchId });

    sock.on('match:score', (data: { homeScore: number; awayScore: number; liveMinute?: number }) => {
      setMatch((prev) => prev ? {
        ...prev,
        homeScore: data.homeScore,
        awayScore: data.awayScore,
        liveMinute: data.liveMinute ?? prev.liveMinute,
      } : prev);
    });

    sock.on('match:status', (data: { newStatus: string; result?: string; homeScore?: number; awayScore?: number }) => {
      setMatch((prev) => prev ? {
        ...prev,
        status: data.newStatus as Match['status'],
        ...(data.result ? { result: data.result } : {}),
        ...(data.homeScore !== undefined ? { homeScore: data.homeScore } : {}),
        ...(data.awayScore !== undefined ? { awayScore: data.awayScore } : {}),
      } : prev);
    });

    return () => {
      sock.emit('unsubscribe:match', { matchId });
      sock.off('match:score');
      sock.off('match:status');
    };
  }, [matchId]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="w-10 h-10 animate-spin text-cyan-500" />
      </div>
    );
  }

  if (error || !match) {
    return (
      <div className="px-4 py-16 text-center">
        <AlertCircle className="w-12 h-12 mx-auto mb-3 text-red-400 opacity-60" />
        <p className="text-red-400 text-sm">{error || t('sportMatchDetail.matchNotFound')}</p>
        <button
          onClick={() => navigate('/sports')}
          className="mt-4 text-cyan-400 text-sm hover:underline"
        >
          {t('sportMatchDetail.backToSports')}
        </button>
      </div>
    );
  }

  const scoreAvailable = match.homeScore !== null && match.homeScore !== undefined;
  const isFinished = match.status === 'finished';
  const isLive = match.status === 'live';

  const allMarkets = match.markets ?? [];

  const TAB_GROUPS: { id: string; label: string; types: string[]; alwaysShow?: boolean }[] = [
    { id: 'all',      label: t('sportMatchDetail.all'),          alwaysShow: true,
      types: [] },
    { id: 'main',     label: t('sportMatchDetail.main'),         alwaysShow: true,
      types: ['1x2', 'draw_no_bet', 'double_chance', 'btts'] },
    { id: 'goals',    label: t('sportMatchDetail.goals'),        alwaysShow: true,
      types: ['over_under', 'over_under_h1', 'over_under_h2', 'team_total_home', 'team_total_away', 'exact_goals', 'btts', 'btts_h1', 'btts_h2', 'correct_score', 'correct_score_h1'] },
    { id: 'halves',   label: t('sportMatchDetail.halves'),       alwaysShow: true,
      types: ['1x2_h1', '1x2_h2', 'over_under_h1', 'over_under_h2', 'handicap_h1', 'btts_h1', 'btts_h2', 'correct_score_h1', 'htft'] },
    { id: 'handicap', label: t('sportMatchDetail.handicap'),     alwaysShow: true,
      types: ['handicap', 'handicap_h1', 'corners_handicap'] },
    { id: 'combo',    label: t('sportMatchDetail.combo'),        alwaysShow: true,
      types: ['double_chance', 'draw_no_bet', 'htft'] },
    { id: 'score',    label: t('sportMatchDetail.score'),        alwaysShow: true,
      types: ['correct_score', 'correct_score_h1'] },
    { id: 'corners',  label: t('sportMatchDetail.corners'),      alwaysShow: true,
      types: ['corners_1x2', 'corners_over_under', 'corners_over_under_h1', 'corners_over_under_h2', 'corners_handicap', 'corners_home_over_under', 'corners_away_over_under'] },
    { id: 'cards',    label: t('sportMatchDetail.yellowCards'), alwaysShow: true,
      types: ['cards_over_under', 'cards_over_under_h1', 'cards_home_over_under', 'cards_away_over_under'] },
    { id: 'shots',    label: t('sportMatchDetail.shots'),        alwaysShow: true,
      types: ['shots_on_target_over_under', 'shots_on_target_home_over_under', 'shots_on_target_away_over_under'] },
    { id: 'offsides', label: t('sportMatchDetail.offsides'),     alwaysShow: true,
      types: ['offsides_over_under', 'offsides_home_over_under', 'offsides_away_over_under'] },
    { id: 'players',  label: t('sportMatchDetail.goalscorer'),   alwaysShow: true,
      types: ['player_to_score', 'player_first_goal', 'player_last_goal', 'player_to_score_h1'] },
  ];

  const TABS = TAB_GROUPS; // all tabs always visible

  const filteredMarkets = marketTab === 'all'
    ? allMarkets
    : allMarkets.filter((m) => {
        const group = TAB_GROUPS.find((t) => t.id === marketTab);
        return group ? group.types.includes(m.type) : false;
      });

  const marketGroups = groupMarketsByType(filteredMarkets);

  return (
    <div className="px-3 sm:px-4 py-4 space-y-4 max-w-3xl mx-auto">
      {/* Back */}
      <button
        onClick={() => navigate('/sports')}
        className="flex items-center gap-2 text-gray-400 hover:text-white transition-colors text-sm"
      >
        <ArrowLeft className="w-4 h-4" />{' '}{t('sportMatchDetail.backToSports2')}
      </button>

      {/* Match header card */}
      <div className={cn(
        "border rounded-xl overflow-hidden",
        isLive ? "border-red-500/30" : "border-white/10"
      )}>
        {/* Competition strip */}
        <div className={cn(
          "flex items-center justify-center gap-2 py-2.5 px-4 border-b",
          isLive ? "bg-red-950/40 border-red-500/20" : "bg-white/3 border-white/8"
        )}>
          <Globe className="w-3 h-3 text-gray-500 flex-shrink-0" />
          <span className="text-gray-400 text-xs font-medium truncate">
            {[match.league?.country, match.league?.name].filter(Boolean).join(' · ') || t('sportMatchDetail.football')}
          </span>
          {isLive && (
            <span className="flex items-center gap-1 ml-2 text-[10px] font-bold text-red-400 bg-red-500/15 px-2 py-0.5 rounded-full flex-shrink-0">
              <Wifi className="w-2.5 h-2.5 animate-pulse" /> LIVE
            </span>
          )}
          {isFinished && (
            <span className="flex items-center gap-1 ml-2 text-[10px] font-medium text-gray-500 bg-white/5 px-2 py-0.5 rounded-full flex-shrink-0">
              <CheckCircle2 className="w-2.5 h-2.5" /> FT
            </span>
          )}
        </div>

        {/* Teams + center time/score */}
        <div className={cn(
          "flex items-center px-3 py-6 sm:py-8",
          isLive ? "bg-red-950/20" : "bg-[#1a1a2e]/80"
        )}>
          {/* Home team */}
          <div className="flex flex-col items-center gap-2.5 flex-1 min-w-0">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-white/8 border-2 border-white/10 flex items-center justify-center overflow-hidden">
              <TeamLogo teamName={match.homeTeam.name} logoUrl={match.homeTeam.logoUrl} size="lg" />
            </div>
            <span className="text-white font-semibold text-xs sm:text-sm text-center leading-tight line-clamp-2 px-1">
              {match.homeTeam.name}
            </span>
          </div>

          {/* Center: time or score */}
          <div className="flex flex-col items-center gap-1 flex-shrink-0 px-3 min-w-[110px] sm:min-w-[130px]">
            {isLive ? (
              <>
                <span className="text-[10px] font-bold text-red-400 tracking-widest uppercase">
                  {match.liveMinute ? `${match.liveMinute}'` : t('sportMatchDetail.live')}
                </span>
                <div className="flex items-center gap-2.5 mt-0.5">
                  <span className="text-4xl sm:text-5xl font-black font-mono text-white leading-none">
                    {match.homeScore ?? 0}
                  </span>
                  <span className="text-gray-600 text-2xl font-light">:</span>
                  <span className="text-4xl sm:text-5xl font-black font-mono text-white leading-none">
                    {match.awayScore ?? 0}
                  </span>
                </div>
              </>
            ) : scoreAvailable ? (
              <>
                <span className="text-[10px] text-gray-500 uppercase tracking-widest">{t('sportMatchDetail.result')}</span>
                <div className="flex items-center gap-2.5 mt-0.5">
                  <span className={cn("text-4xl sm:text-5xl font-black font-mono leading-none", match.result === 'home' ? "text-white" : "text-gray-500")}>
                    {match.homeScore}
                  </span>
                  <span className="text-gray-600 text-2xl font-light">:</span>
                  <span className={cn("text-4xl sm:text-5xl font-black font-mono leading-none", match.result === 'away' ? "text-white" : "text-gray-500")}>
                    {match.awayScore}
                  </span>
                </div>
                {match.result && (
                  <span className="text-[10px] text-gray-500 mt-1 text-center">
                    {match.result === 'draw'
                      ? t('sportMatchDetail.draw')
                      : `${match.result === 'home' ? match.homeTeam.name : match.awayTeam.name} won`}
                  </span>
                )}
              </>
            ) : (
              <>
                <span className="text-[10px] font-semibold text-gray-500 tracking-widest uppercase">
                  {getDayLabel(match.scheduledAt)}
                </span>
                <span className="text-3xl sm:text-4xl font-black font-mono text-white tracking-tight leading-none mt-0.5">
                  {new Date(match.scheduledAt).toLocaleString('en-US', {
                    hour: '2-digit', minute: '2-digit', hour12: false,
                  })}
                </span>
                <span className="text-[10px] text-gray-600 mt-1">
                  {new Date(match.scheduledAt).toLocaleString('en-US', {
                    month: 'short', day: 'numeric',
                  })}
                </span>
              </>
            )}
          </div>

          {/* Away team */}
          <div className="flex flex-col items-center gap-2.5 flex-1 min-w-0">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-white/8 border-2 border-white/10 flex items-center justify-center overflow-hidden">
              <TeamLogo teamName={match.awayTeam.name} logoUrl={match.awayTeam.logoUrl} size="lg" />
            </div>
            <span className="text-white font-semibold text-xs sm:text-sm text-center leading-tight line-clamp-2 px-1">
              {match.awayTeam.name}
            </span>
          </div>
        </div>
      </div>

      {isFinished ? (
        <>
          <div className="text-center py-10 border border-white/5 rounded-xl bg-white/3">
            <CheckCircle2 className="w-10 h-10 mx-auto mb-3 text-gray-600" />
            <p className="text-gray-400 text-sm font-medium">{t('sportMatchDetail.thisMatchHasEnded')}</p>
            <p className="text-gray-600 text-xs mt-1">{t('sportMatchDetail.bettingMarketsAreNowClosed')}</p>
            <button
              onClick={() => navigate('/sports')}
              className="mt-4 text-cyan-400 text-sm hover:underline"
            >
              {t('sportMatchDetail.browseUpcomingMatches')}
            </button>
          </div>
          <OddsHistoryChart matchId={match.id} />
        </>
      ) : (
        <>
          {/* Market tabs */}
          {allMarkets.length > 0 && (
            <div className="flex gap-1.5 overflow-x-auto scrollbar-hide pb-1 -mx-1 px-1">
              {TABS.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setMarketTab(tab.id)}
                  className={cn(
                    "flex-shrink-0 text-xs font-semibold px-4 py-2 rounded-full transition-all border",
                    marketTab === tab.id
                      ? "bg-cyan-500 border-cyan-400 text-white shadow-lg shadow-cyan-500/20"
                      : "bg-white/5 border-white/10 text-gray-400 hover:text-white hover:bg-white/10 hover:border-white/20"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}

          {/* Markets */}
          {allMarkets.length === 0 ? (
            <div className="text-center py-10 border border-white/5 rounded-xl bg-white/3">
              <Globe className="w-8 h-8 mx-auto mb-3 text-gray-600" />
              <p className="text-gray-400 text-sm">{t('sportMatchDetail.marketsLoading')}</p>
              <p className="text-gray-600 text-xs mt-1">{t('sportMatchDetail.oddsAreUpdatedEvery30')}</p>
            </div>
          ) : marketGroups.length === 0 ? (
            <div className="text-center py-10 border border-white/8 rounded-xl bg-white/2">
              <Lock className="w-7 h-7 mx-auto mb-3 text-gray-600" />
              <p className="text-gray-400 text-sm font-medium">{t('sportMatchDetail.marketsNotYetAvailable')}</p>
              <p className="text-gray-600 text-xs mt-1">
                {TAB_GROUPS.find(t => t.id === marketTab)?.label ?? marketTab}{' '}{t('sportMatchDetail.marketsWillAppearHereOnce')}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {marketGroups.map((group) => (
                <MarketGroupRenderer key={group.type} match={match} group={group} />
              ))}
            </div>
          )}

          {/* Odds movement — below markets so it doesn't interrupt betting flow */}
          <OddsHistoryChart matchId={match.id} />
        </>
      )}
    </div>
  );
}

// ============================================
// PAGE WRAPPER
// ============================================

const SportMatchDetail = () => {
  const { t } = useTranslation();
  const { matchId } = useParams<{ matchId: string }>();
  const [sidebarOpen, setSidebarOpen] = useState(false);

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

        <main className={cn(
          "pt-14 md:pt-16 pb-32 sm:pb-24 transition-all duration-300",
          sidebarOpen ? "md:ml-56" : "md:ml-16"
        )}>
          {matchId ? (
            <MatchDetailContent matchId={matchId} />
          ) : (
            <div className="px-4 py-16 text-center text-gray-500 text-sm">{t('sportMatchDetail.invalidMatchId')}</div>
          )}
        </main>

        <BetslipBar />
        <BetslipPanel />

        <MobileBottomNav onMenuClick={() => setSidebarOpen(!sidebarOpen)} />
      </div>
    </BetslipProvider>
  );
};

export default SportMatchDetail;
