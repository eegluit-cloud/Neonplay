import { useRef, useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Zap } from 'lucide-react';
import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SectionHeaderRow } from './SectionHeaderRow';
import { HighlightCard } from '@/components/sports/HighlightCard';
import { highlightMatches } from '@/data/sportsData';
import type { HighlightMatch } from '@/data/sportsData';
import { sportsApi } from '@/lib/api';
import type { Match } from '@/hooks/useSports';
import { getLiveMinute } from '@/hooks/useSports';
import { getTeamLogoUrl } from '@/data/teamLogos';

const GRADIENTS = [
  'from-blue-600 via-purple-600 to-pink-500',
  'from-red-600 via-blue-600 to-blue-800',
  'from-indigo-700 via-purple-700 to-indigo-900',
  'from-red-700 via-yellow-600 to-purple-700',
  'from-green-700 via-teal-600 to-blue-700',
];

function matchToHighlight(match: Match): HighlightMatch {
  const h2hMarket = match.markets?.find((m) => m.type === '1x2') || match.markets?.[0];
  const homeOdd = h2hMarket?.odds.find((o) => o.selection === 'home');
  const drawOdd = h2hMarket?.odds.find((o) => o.selection === 'draw');
  const awayOdd  = h2hMarket?.odds.find((o) => o.selection === 'away');
  return {
    id: match.id,
    league: match.league?.name || '',
    time: match.status === 'live'
      ? 'LIVE'
      : new Date(match.scheduledAt).toLocaleString('en-US', {
          month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
        }),
    isLive: match.status === 'live',
    liveMinute: getLiveMinute(match)?.toString(),
    sport: (match.sport?.slug || 'soccer') as any,
    teams: [
      { name: match.homeTeam.name, logoUrl: match.homeTeam.logoUrl || getTeamLogoUrl(match.homeTeam.name), score: match.homeScore ?? undefined },
      { name: match.awayTeam.name, logoUrl: match.awayTeam.logoUrl || getTeamLogoUrl(match.awayTeam.name), score: match.awayScore ?? undefined },
    ],
    odds: {
      home: Number(homeOdd?.value) || 2.0,
      draw: Number(drawOdd?.value) || 3.5,
      away: Number(awayOdd?.value)  || 2.5,
    },
    bgGradient: GRADIENTS[parseInt(match.id, 16) % GRADIENTS.length] || GRADIENTS[0],
    marketId: h2hMarket?.id,
    homeOddId: homeOdd?.id,
    drawOddId: drawOdd?.id,
    awayOddId: awayOdd?.id,
  };
}

export const LiveSportsHighlights = () => {
  const { t } = useTranslation();
  const containerRef = useRef<HTMLDivElement>(null);
  const cardsRef = useRef<HTMLDivElement>(null);
  const [matches, setMatches] = useState<HighlightMatch[]>([]);

  useEffect(() => {
    async function load() {
      try {
        const [liveRes, featuredRes, recentRes] = await Promise.allSettled([
          sportsApi.getLiveMatches(),
          sportsApi.getFeaturedMatches(),
          sportsApi.getMatches({ status: 'finished', limit: 8 }),
        ]);

        const live: Match[] = liveRes.status === 'fulfilled'
          ? (liveRes.value.data.items || liveRes.value.data || [])
          : [];
        const featured: Match[] = featuredRes.status === 'fulfilled'
          ? (featuredRes.value.data.items || featuredRes.value.data || [])
          : [];
        const recent: Match[] = recentRes.status === 'fulfilled'
          ? (recentRes.value.data.items || recentRes.value.data || [])
          : [];

        // Priority: live → featured upcoming → recently finished (with real scores)
        const seen = new Set<string>();
        const merged: Match[] = [];
        for (const m of [...live, ...featured, ...recent]) {
          if (!seen.has(m.id)) { seen.add(m.id); merged.push(m); }
          if (merged.length >= 8) break;
        }

        if (merged.length > 0) {
          setMatches(merged.map(matchToHighlight));
        }
      } catch {
        // keep empty → falls back to static below
      }
    }
    load();
  }, []);

  const items = matches.length > 0 ? matches : highlightMatches;

  useGSAP(() => {
    if (!containerRef.current) return;
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    gsap.from(containerRef.current, {
      opacity: 0, y: 20, duration: 0.4, ease: 'power2.out', immediateRender: false,
      scrollTrigger: { trigger: containerRef.current, start: 'top 85%', once: true },
    });

    if (cardsRef.current) {
      gsap.from(cardsRef.current.children, {
        opacity: 0, x: -30, scale: 0.95, duration: 0.45, stagger: 0.08, delay: 0.2,
        ease: 'power2.out', immediateRender: false,
        scrollTrigger: { trigger: containerRef.current, start: 'top 85%', once: true },
      });
    }
  }, { scope: containerRef, dependencies: [items] });

  return (
    <div ref={containerRef}>
      <SectionHeaderRow
        title={
          <>
            <Zap className="w-4 h-4 md:w-5 md:h-5 text-yellow-500" />
            {t('nav.liveSports')}
          </>
        }
        linkTo="/sports"
        linkText={t('common.viewAll')}
        showNavigation={true}
        showAllButton={true}
      />
      <div className="overflow-x-auto scrollbar-hide">
        <div ref={cardsRef} className="flex gap-2.5 sm:gap-4">
          {items.map((match) => (
            <HighlightCard key={match.id} match={match} />
          ))}
        </div>
      </div>
    </div>
  );
};
