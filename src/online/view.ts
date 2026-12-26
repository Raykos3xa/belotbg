import { availableCombos, belotSuitForPlay, belotSuits } from '../engine/announcements';
import { legalCards } from '../engine/rules';
import type { Card, Combo, GameState, Seat, Suit } from '../engine/types';

/**
 * Минималният интерфейс, който масата и модалите ползват от играта.
 * `BelotGame` го покрива директно; онлайн изгледът се строи от санитизирано
 * състояние, получено от сървъра.
 */
export interface GameView {
  state: GameState;
  legalMoves(seat: Seat): Card[];
  announcementOptions(seat: Seat): { combos: Combo[]; belots: Suit[] };
  /** Цветът на белот, който изиграването на картата би зачело, или null. */
  belotForPlay(seat: Seat, card: Card): Suit | null;
}

export function makeOnlineView(state: GameState): GameView {
  return {
    state,
    legalMoves(seat) {
      const deal = state.deal;
      if (!deal || state.phase !== 'playing' || deal.turn !== seat || !deal.contract) return [];
      return legalCards(deal.hands[seat], deal.current, deal.contract, seat);
    },
    announcementOptions(seat) {
      const deal = state.deal;
      if (!deal || !deal.contract || deal.contract === 'NT') return { combos: [], belots: [] };
      const declaration = deal.declarations[seat];
      if (!declaration || declaration.revealed) return { combos: [], belots: [] };
      return {
        combos: availableCombos(deal.hands[seat], deal.contract),
        belots: belotSuits(deal.hands[seat], deal.contract),
      };
    },
    belotForPlay(seat, card) {
      const deal = state.deal;
      if (!deal || state.phase !== 'playing' || deal.turn !== seat || !deal.contract) return null;
      const legal = legalCards(deal.hands[seat], deal.current, deal.contract, seat);
      if (!legal.some((c) => c.suit === card.suit && c.rank === card.rank)) return null;
      return belotSuitForPlay(
        deal.hands[seat],
        card,
        deal.current,
        deal.contract,
        deal.lostBelots,
        seat,
        deal.belots,
      );
    },
  };
}

/** Има ли играчът още нещо за обявяване и още ли не е потвърдил избора си. */
export function needsDeclaration(view: GameView | null | undefined, seat: Seat): boolean {
  const state = view?.state;
  const deal = state?.deal;
  if (!view || !state || !deal || state.phase !== 'playing') return false;
  const declaration = deal.declarations[seat];
  if (!declaration || declaration.revealed || declaration.decided) return false;
  const options = view.announcementOptions(seat);
  return options.combos.length > 0 || options.belots.length > 0;
}
