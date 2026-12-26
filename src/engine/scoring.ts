import { cardValue, teamOf } from './cards';
import { resolveDeclarations } from './announcements';
import type {
  Card,
  Combo,
  ContractKind,
  DealResult,
  PremiumLine,
  Seat,
  Team,
  TeamTally,
} from './types';

/**
 * Закръгляне до десетици на изкарана игра според официалните правила:
 * - игра на коз (боя): отборът с по-малко точки закръгля нагоре от 6,
 *   а отборът с повече точки – от 7 (например 86–76 става 8–8);
 * - „Всичко коз“: отборът с по-малко точки закръгля нагоре от 4,
 *   а отборът с повече точки – от 5 (например 124–134 става 13–13);
 * - „Без коз“: след удвояването – обикновено закръгляне нагоре от 5.
 * При равни точки се закръгля по общото правило (равенството по принцип виси).
 */
export function roundMadeDeal(contract: ContractKind, a: number, b: number): [number, number] {
  if (contract === 'NT' || a === b) return [Math.round(a / 10), Math.round(b / 10)];
  const lowFirst = a < b;
  const low = lowFirst ? a : b;
  const high = lowFirst ? b : a;
  const lowFrom = contract === 'AT' ? 4 : 6;
  const highFrom = contract === 'AT' ? 5 : 7;
  const roundedLow = Math.floor(low / 10) + (low % 10 >= lowFrom ? 1 : 0);
  const roundedHigh = Math.floor(high / 10) + (high % 10 >= highFrom ? 1 : 0);
  return lowFirst ? [roundedLow, roundedHigh] : [roundedHigh, roundedLow];
}

function comboLine(combo: Combo): PremiumLine {
  return {
    kind: combo.kind,
    points: combo.points,
    cards: combo.cards,
    seat: combo.seat,
    length: combo.length,
    rank: combo.rank,
    suit: combo.suit,
    topRank: combo.topRank,
  };
}

export interface ScoreContext {
  contract: ContractKind;
  declarer: Seat;
  contra: 0 | 1 | 2;
  tricks: { cards: { player: Seat; card: Card }[]; winner: Seat | null }[];
  declarations: { seat: Seat; combos: Combo[]; revealed: boolean }[];
  belots: { seat: Seat; suit: Card['suit']; points: number; cards: Card[] }[];
  prevHanging: number;
}

/** Изчислява резултата от раздаването според правилата. */
export function scoreDeal(ctx: ScoreContext): DealResult {
  const { contract, declarer, contra, tricks } = ctx;
  const declarerTeam = teamOf(declarer);
  const opponentTeam = (1 - declarerTeam) as Team;
  const isNoTrump = contract === 'NT';
  const allowsAnnouncements = contract !== 'NT';

  const cardPoints: [number, number] = [0, 0];
  const trickWinners: Seat[] = [];
  for (const trick of tricks) {
    if (trick.winner === null) continue;
    trickWinners.push(trick.winner);
    for (const tc of trick.cards) cardPoints[teamOf(trick.winner)] += cardValue(tc.card, contract);
  }

  const lastWinner = trickWinners.length > 0 ? trickWinners[trickWinners.length - 1] : null;
  const lastTenTeam: Team | null = lastWinner === null ? null : teamOf(lastWinner);
  const firstWinnerTeam = trickWinners.length > 0 ? teamOf(trickWinners[0]) : null;
  const capotTeam: Team | null =
    tricks.length === 8 &&
    trickWinners.length === 8 &&
    firstWinnerTeam !== null &&
    trickWinners.every((w) => teamOf(w) === firstWinnerTeam)
      ? firstWinnerTeam
      : null;

  const lines: [PremiumLine[], PremiumLine[]] = [[], []];
  if (allowsAnnouncements) {
    const decl = resolveDeclarations(ctx.declarations.map((d) => ({ ...d, belot: 0 })));
    for (const team of [0, 1] as Team[]) {
      for (const combo of decl.sequences[team]) lines[team].push(comboLine(combo));
      for (const combo of decl.kares[team]) lines[team].push(comboLine(combo));
    }
    for (const b of ctx.belots) {
      lines[teamOf(b.seat)].push({
        kind: 'belot',
        points: b.points,
        cards: b.cards,
        seat: b.seat,
      });
    }
  }
  if (lastTenTeam !== null) {
    lines[lastTenTeam].push({ kind: 'last10', points: 10, cards: [] });
  }
  if (capotTeam !== null) {
    lines[capotTeam].push({ kind: 'capot', points: 90, cards: [] });
  }

  const raw: [number, number] = [0, 0];
  for (const team of [0, 1] as Team[]) {
    const premiums = lines[team]
      .filter((l) => l.kind !== 'last10' && l.kind !== 'capot')
      .reduce((sum, line) => sum + line.points, 0);
    const last = team === lastTenTeam ? 10 : 0;
    const capot = team === capotTeam ? 90 : 0;
    raw[team] = isNoTrump
      ? (cardPoints[team] + last) * 2 + capot
      : cardPoints[team] + premiums + last + capot;
  }

  const totalRaw = raw[0] + raw[1];
  let awarded: [number, number] = [0, 0];
  let outcome: DealResult['outcome'];
  let hangingContribution = 0;
  let dealWinner: Team | null = null;

  if (contra > 0) {
    const multiplier = contra === 1 ? 2 : 4;
    if (raw[0] === raw[1]) {
      outcome = 'hanging';
      hangingContribution = Math.round((multiplier * totalRaw) / 10);
    } else {
      dealWinner = raw[0] > raw[1] ? 0 : 1;
      const points = Math.round((multiplier * totalRaw) / 10);
      awarded = dealWinner === 0 ? [points, 0] : [0, points];
      outcome = dealWinner === declarerTeam ? 'made' : 'failed';
    }
  } else if (raw[0] === raw[1]) {
    outcome = 'hanging';
    // Висящите точки се закръгляват нагоре, остатъкът остава за противника.
    const totalRounded = Math.round(totalRaw / 10);
    hangingContribution = Math.ceil(raw[declarerTeam] / 10);
    awarded[opponentTeam] = totalRounded - hangingContribution;
  } else {
    dealWinner = raw[0] > raw[1] ? 0 : 1;
    if (dealWinner === declarerTeam) {
      outcome = 'made';
      awarded = roundMadeDeal(contract, raw[0], raw[1]);
    } else {
      outcome = 'failed';
      awarded[opponentTeam] = Math.round(totalRaw / 10);
    }
  }

  const tallies: [TeamTally, TeamTally] = [
    {
      cardPoints: cardPoints[0],
      lines: lines[0],
      raw: raw[0],
      rounded: awarded[0],
    },
    {
      cardPoints: cardPoints[1],
      lines: lines[1],
      raw: raw[1],
      rounded: awarded[1],
    },
  ];

  return {
    contract,
    declarer,
    declarerTeam,
    contra,
    trickWinners,
    tallies,
    outcome,
    awarded,
    hangingOut: dealWinner === null ? ctx.prevHanging + hangingContribution : 0,
    hangingIn: ctx.prevHanging,
    hangingPaidTo: dealWinner,
    capot: capotTeam !== null,
    dealWinner,
  };
}
