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
 * Закръгляне със запазване на общия брой точки: сборът на закръглените
 * точки на двата отбора трябва да е равен на закръгления сбор на
 * раздаването (например 76–86 при общо 162 дава 7–9, а не 8–9).
 */
export function conservedRound(a: number, b: number): [number, number] {
  const total = Math.round((a + b) / 10);
  let ra = Math.round(a / 10);
  let rb = Math.round(b / 10);
  const fracA = a / 10 - Math.floor(a / 10);
  const fracB = b / 10 - Math.floor(b / 10);
  let guard = 0;
  while (ra + rb > total && guard++ < 10) {
    if (fracA < fracB || (fracA === fracB && a <= b)) ra -= 1;
    else rb -= 1;
  }
  guard = 0;
  while (ra + rb < total && guard++ < 10) {
    if (fracA > fracB || (fracA === fracB && a <= b)) ra += 1;
    else rb += 1;
  }
  return [ra, rb];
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
      awarded = conservedRound(raw[0], raw[1]);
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
