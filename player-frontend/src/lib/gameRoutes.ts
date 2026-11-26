import type { Game } from '@/hooks/useGames';

/**
 * Originals are native React pages with their own game logic (not iframe-launched
 * third-party titles), so they route directly to their dedicated path instead of
 * the generic `/game/:slug` launch page. Their seeded slugs match those routes 1:1.
 */
export const getGamePlayPath = (game: Pick<Game, 'slug' | 'category'>): string => {
  if (game.category?.slug === 'originals') {
    return `/${game.slug}`;
  }
  return `/game/${game.slug}`;
};
