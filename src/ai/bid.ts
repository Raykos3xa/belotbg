import { CONTRACT_STRENGTH, teamOf } from '../engine/cards';
import type { BelotGame } from '../engine/game';
import type { BidAction, ContractKind, Seat } from '../engine/types';
import type { Difficulty } from './types';
import { evaluateHand } from './evaluate';

const CONTRACTS: ContractKind[] = ['C', 'D', 'H', 'S', 'NT', 'AT'];

/**
 * Минимална оценка, за да обявиш даден вид игра. По-високите
 * варианти изискват по-силна ръка.
 */
const THRESHOLDS: Record<ContractKind, number> = {
  C: 1.52,
  D: 1.55,
  H: 1.58,
  S: 1.62,
  NT: 1.55,
  AT: 1.62,
};

/**
 * По-високите договори носят повече точки, но и повече риск.
 * Малка „цена“ за риска пази наддаването реалистично.
 */
const RISK: Record<ContractKind, number> = {
  C: 0,
  D: 0.02,
  H: 0.04,
  S: 0.06,
  NT: 0.12,
  AT: 0.18,
};

const DIFFICULTY_OFFSET: Record<Difficulty, number> = {
  easy: 0.12,
  normal: 0,
  hard: -0.05,
};

export interface BidChoice {
  action: BidAction;
  score: number;
}

export function chooseBid(
  game: BelotGame,
  seat: Seat,
  difficulty: Difficulty = 'normal',
): BidAction {
  const deal = game.state.deal;
  if (!deal) return { type: 'pass' };
  const hand = deal.hands[seat];
  const legal = game.legalBids(seat);
  const canBid = (kind: ContractKind) =>
    legal.some((entry) => entry.action.type === 'contract' && entry.action.kind === kind);

  const offset = DIFFICULTY_OFFSET[difficulty];
  const candidates = CONTRACTS.filter(canBid).map((kind) => ({
    kind,
    margin: evaluateHand(hand, kind) - (THRESHOLDS[kind] + offset) - RISK[kind],
  }));
  candidates.sort((a, b) => b.margin - a.margin);

  const best = candidates[0];
  if (best && best.margin > 0) {
    return { type: 'contract', kind: best.kind };
  }

  // Контра при много силна ръка срещу нисък анонс на противника.
  if (deal.contract !== null && deal.declarer !== null && deal.contra === 0) {
    const opponentContract = deal.contract;
    const own = evaluateHand(hand, opponentContract);
    const contraAllowed = legal.some((entry) => entry.action.type === 'contra');
    if (contraAllowed && teamOf(seat) !== teamOf(deal.declarer)) {
      const strong = own - THRESHOLDS[opponentContract] > 0.28;
      if (strong && difficulty !== 'easy' && CONTRACT_STRENGTH[opponentContract] <= 3) {
        return { type: 'contra' };
      }
    }
  }

  return { type: 'pass' };
}

export function bidLabel(action: BidAction): string {
  switch (action.type) {
    case 'pass':
      return 'Пас';
    case 'contra':
      return 'Контра';
    case 'recontra':
      return 'Реконтра';
    case 'contract':
      return action.kind === 'NT' ? 'Без коз' : action.kind === 'AT' ? 'Всичко коз' : action.kind;
  }
}
