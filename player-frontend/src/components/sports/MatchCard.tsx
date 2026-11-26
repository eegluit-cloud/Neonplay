import { useState } from 'react';
import { Globe, Wifi, ChevronDown } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { TeamLogo } from '@/components/sports/TeamLogo';
import { useBetslip, BetSelection } from '@/contexts/BetslipContext';
import { toast } from 'sonner';
import type { Match, Market, Odd } from '@/hooks/useSports';
import { getLiveMinute } from '@/hooks/useSports';
import { getTeamLogoUrl } from '@/data/teamLogos';

import { useTranslation } from 'react-i18next';
// ──────────────────────────────────────────────
// Market tab config
// ──────────────────────────────────────────────

const MARKET_TABS = [
  { type: '1x2',        label: '1×2'  },
  { type: 'over_under', label: 'O/U'  },
  { type: 'btts',       label: 'BTTS' },
  { type: 'handicap',   label: 'Hdcp' },
] as const;

type MarketTabType = typeof MARKET_TABS[number]['type'];

// Pick the best O/U line (prefer 2.5, fallback to first available)
function pickOUMarket(markets: Market[]): Market | undefined {
  const ous = markets.filter((m) => m.type === 'over_under');
  return ous.find((m) => Number(m.line) === 2.5) || ous[0];
}

function getDisplayMarket(markets: Market[], type: MarketTabType): Market | undefined {
  if (type === 'over_under') return pickOUMarket(markets);
  return markets.find((m) => m.type === type);
}

// ──────────────────────────────────────────────
// Individual odds button
// ──────────────────────────────────────────────

interface CardOddBtnProps {
  label: string;
  odd: Odd | undefined;
  market: Market | undefined;
  match: Match;
  marketType: string;
}

function CardOddBtn({ label, odd, market, match, marketType }: CardOddBtnProps) {
  const { addSelection, removeSelection, selections, openBetslip, quickBetEnabled } = useBetslip();

  const selectionId = odd ? `${match.id}-${market?.id}-${odd.id}` : '';
  const isSelected = !!selectionId && selections.some((s) => s.id === selectionId);
  const isAvailable = !!odd && !!market;

  const value = odd ? Number(odd.value).toFixed(2) : '—';

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isAvailable) return;

    if (isSelected) {
      removeSelection(selectionId);
      return;
    }

    const homeTeam = { name: match.homeTeam.name, logoUrl: match.homeTeam.logoUrl || getTeamLogoUrl(match.homeTeam.name) };
    const awayTeam = { name: match.awayTeam.name, logoUrl: match.awayTeam.logoUrl || getTeamLogoUrl(match.awayTeam.name) };
    const matchName = `${match.homeTeam.name} vs ${match.awayTeam.name}`;
    const league = match.league?.name || '';

    const selection: BetSelection = {
      id: selectionId,
      eventId: match.id,
      matchName,
      market: label,
      selectionKey: odd.selection,
      marketType,
      marketId: market!.id,
      oddId: odd.id,
      odds: Number(odd.value),
      league,
      homeTeam,
      awayTeam,
    };

    addSelection(selection);
    if (!quickBetEnabled) openBetslip();
  };

  return (
    <button
      onClick={handleClick}
      disabled={!isAvailable}
      className={cn(
        'flex-1 h-9 sm:h-10 px-1 sm:px-2 rounded-md sm:rounded-lg border flex items-center justify-between min-w-0 transition-all',
        isSelected
          ? 'bg-amber-600 border-amber-500'
          : isAvailable
            ? 'bg-white/5 hover:bg-white/10 border-white/10'
            : 'bg-white/3 border-white/5 opacity-40 cursor-default',
      )}
    >
      <span className={cn('text-[10px] sm:text-xs', isSelected ? 'text-white/80' : 'text-gray-400')}>
        {label}
      </span>
      <span className="font-bold text-xs sm:text-sm font-mono text-white">{value}</span>
    </button>
  );
}

// ──────────────────────────────────────────────
// Odds row per market type
// ──────────────────────────────────────────────

function OddsRow({ match, market, type }: { match: Match; market: Market | undefined; type: MarketTabType }) {
  const { t } = useTranslation();
  if (type === '1x2') {
    const home = market?.odds.find((o) => o.selection === 'home');
    const draw = market?.odds.find((o) => o.selection === 'draw');
    const away = market?.odds.find((o) => o.selection === 'away');
    return (
      <div className="flex items-center gap-1">
        <CardOddBtn label="1" odd={home} market={market} match={match} marketType={type} />
        <CardOddBtn label="X" odd={draw} market={market} match={match} marketType={type} />
        <CardOddBtn label="2" odd={away} market={market} match={match} marketType={type} />
      </div>
    );
  }

  if (type === 'over_under') {
    const line = market?.line ? Number(market.line) : null;
    const over  = market?.odds.find((o) => o.selection === 'over');
    const under = market?.odds.find((o) => o.selection === 'under');
    return (
      <div className="flex items-center gap-1">
        <CardOddBtn label={line !== null ? `O ${line}` : 'O'} odd={over}  market={market} match={match} marketType={type} />
        <CardOddBtn label={line !== null ? `U ${line}` : 'U'} odd={under} market={market} match={match} marketType={type} />
      </div>
    );
  }

  if (type === 'btts') {
    const yes = market?.odds.find((o) => o.selection === 'yes');
    const no  = market?.odds.find((o) => o.selection === 'no');
    return (
      <div className="flex items-center gap-1">
        <CardOddBtn label={t('matchCard.yes')} odd={yes} market={market} match={match} marketType={type} />
        <CardOddBtn label={t('matchCard.no')}  odd={no}  market={market} match={match} marketType={type} />
      </div>
    );
  }

  if (type === 'handicap') {
    const home = market?.odds.find((o) => o.selection === 'home');
    const away = market?.odds.find((o) => o.selection === 'away');
    const line = market?.line ? Number(market.line) : null;
    const homeLabel = line !== null ? `1 (${line > 0 ? '+' : ''}${line})` : '1';
    const awayLabel = line !== null ? `2 (${line > 0 ? '-' : '+'}${Math.abs(line)})` : '2';
    return (
      <div className="flex items-center gap-1">
        <CardOddBtn label={homeLabel} odd={home} market={market} match={match} marketType={type} />
        <CardOddBtn label={awayLabel} odd={away} market={market} match={match} marketType={type} />
      </div>
    );
  }

  return null;
}

// ──────────────────────────────────────────────
// Main MatchCard
// ──────────────────────────────────────────────

export function MatchCard({ match }: { match: Match }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const markets = match.markets || [];

  // Determine which tabs are available
  const availableTabs = MARKET_TABS.filter((t) =>
    t.type === 'over_under'
      ? markets.some((m) => m.type === 'over_under')
      : markets.some((m) => m.type === t.type),
  );

  const defaultTab = availableTabs[0]?.type ?? '1x2';
  const [activeType, setActiveType] = useState<MarketTabType>(defaultTab);

  const activeMarket = getDisplayMarket(markets, activeType);

  const isLive = match.status === 'live';
  const hasScore = match.homeScore != null && match.awayScore != null;

  const league = match.league?.name || 'Unknown League';
  const country = match.league?.country || '';
  const leagueLabel = country ? `${country} • ${league}` : league;

  const liveMin = getLiveMinute(match);
  const timeLabel = isLive
    ? liveMin != null ? `${liveMin}' LIVE` : 'LIVE'
    : new Date(match.scheduledAt).toLocaleString('en-US', {
        month: 'short', day: 'numeric',
        hour: '2-digit', minute: '2-digit',
      });

  const goToMatch = () => navigate(`/sports/match/${match.id}`);

  return (
    <div className="bg-[#1a1a2e]/80 border border-white/10 rounded-lg sm:rounded-xl p-3 sm:p-4">
      {/* League */}
      <div className="flex items-center gap-1.5 mb-1.5 cursor-pointer" onClick={goToMatch}>
        <Globe className="w-3.5 h-3.5 text-gray-500 flex-shrink-0" />
        <span className="text-gray-400 text-xs truncate hover:text-white transition-colors">{leagueLabel}</span>
      </div>

      {/* Time / Status */}
      <div className="flex items-center gap-1.5 mb-2.5 cursor-pointer" onClick={goToMatch}>
        {isLive ? (
          <span className="text-amber-400 text-xs font-medium flex items-center gap-1">
            {timeLabel}
            <Wifi className="w-2.5 h-2.5 text-red-400 ml-0.5 animate-pulse" />
          </span>
        ) : (
          <span className="text-gray-400 text-xs">{timeLabel}</span>
        )}
      </div>

      {/* Teams + Scores */}
      <div className="space-y-1.5 mb-3 cursor-pointer" onClick={goToMatch}>
        {[
          { team: match.homeTeam, score: match.homeScore },
          { team: match.awayTeam, score: match.awayScore },
        ].map(({ team, score }, idx) => (
          <div key={idx} className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <TeamLogo
                teamName={team.name}
                logoUrl={team.logoUrl || getTeamLogoUrl(team.name)}
                size="sm"
                className="flex-shrink-0"
              />
              <span className="text-white text-xs sm:text-sm truncate">{team.name}</span>
            </div>
            {hasScore && (
              <span className="w-5 h-5 sm:w-6 sm:h-6 bg-white/10 rounded flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                {score}
              </span>
            )}
          </div>
        ))}
      </div>

      {/* Market type tabs */}
      {availableTabs.length > 1 && (
        <div className="flex items-center gap-1 mb-2">
          {availableTabs.map((tab) => (
            <button
              key={tab.type}
              onClick={(e) => { e.stopPropagation(); setActiveType(tab.type); }}
              className={cn(
                'h-5 px-2 rounded text-[10px] font-medium transition-all',
                activeType === tab.type
                  ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/40'
                  : 'text-gray-500 hover:text-gray-300',
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {/* Odds */}
      <div className="flex items-center gap-1">
        <div className="flex-1 min-w-0">
          <OddsRow match={match} market={activeMarket} type={activeType} />
        </div>
        <button
          onClick={goToMatch}
          className="w-7 h-9 sm:w-8 sm:h-10 bg-white/5 hover:bg-white/10 border border-white/10 rounded-md sm:rounded-lg flex items-center justify-center transition-all flex-shrink-0 ml-1"
          title={t('matchCard.moreMarkets')}
        >
          <ChevronDown className="w-3.5 h-3.5 text-gray-400" />
        </button>
      </div>
    </div>
  );
}
