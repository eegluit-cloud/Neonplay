import { useBetslip, BetSelection } from '@/contexts/BetslipContext';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

import { useTranslation } from 'react-i18next';
interface OddsButtonProps {
  eventId: string;
  matchName: string;
  league: string;
  market: '1' | 'draw' | '2';
  odds: number;
  className?: string;
  homeTeam?: { name: string; logoUrl?: string };
  awayTeam?: { name: string; logoUrl?: string };
  // Bet placement IDs (optional — bets still work without them but won't hit API)
  marketId?: string;
  oddId?: string;
}

const MARKET_TO_SELECTION: Record<string, string> = {
  '1': 'home',
  'draw': 'draw',
  '2': 'away',
};

const MARKET_LABEL: Record<string, string> = {
  '1': '1',
  'draw': 'X',
  '2': '2',
};

export function OddsButton({
  eventId,
  matchName,
  league,
  market,
  odds,
  className,
  homeTeam,
  awayTeam,
  marketId,
  oddId,
}: OddsButtonProps) {
  const { t } = useTranslation();
  const { addSelection, removeSelection, selections, openBetslip, quickBetEnabled } = useBetslip();

  const selectionId = `${eventId}-${market}`;
  const isSelected = selections.some((s) => s.id === selectionId);

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();

    if (isSelected) {
      removeSelection(selectionId);
      return;
    }

    if (!marketId || !oddId) {
      toast.warning(t('oddsButton.liveOddsNotAvailable'), {
        description: t('oddsButton.theseOddsAreForPreview'),
      });
      return;
    }

    const selection: BetSelection = {
      id: selectionId,
      eventId,
      matchName,
      market,
      selectionKey: MARKET_TO_SELECTION[market],
      marketType: '1x2',
      marketId,
      oddId,
      odds,
      league,
      homeTeam,
      awayTeam,
    };

    addSelection(selection);

    if (!quickBetEnabled) {
      openBetslip();
    }
  };

  const isPreview = !marketId || !oddId;

  return (
    <button
      onClick={handleClick}
      title={isPreview ? t('oddsButton.previewOnlyNotAvailableFor') : undefined}
      className={cn(
        "flex-1 transition-all rounded-md sm:rounded-lg h-9 sm:h-10 px-1.5 sm:px-2 flex items-center justify-between min-w-0",
        isSelected
          ? "bg-amber-600 border border-amber-500"
          : isPreview
            ? "bg-white/3 border border-white/5 opacity-60 cursor-default"
            : "bg-white/5 hover:bg-white/10 border border-white/10",
        className
      )}
    >
      <span className={cn(
        "text-[10px] sm:text-xs",
        isSelected ? "text-white/80" : "text-gray-400"
      )}>
        {MARKET_LABEL[market]}
      </span>
      <span className="font-bold text-xs sm:text-sm font-mono text-white">
        {typeof odds === 'number' ? odds.toFixed(2) : Number(odds).toFixed(2)}
      </span>
    </button>
  );
}
