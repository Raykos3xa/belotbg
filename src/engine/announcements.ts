import { RANKS, SUITS, groupBySuit, rankAnnounceIndex } from './cards';
import { belotPlayIsValid } from './rules';
import type {
  Card,
  Combo,
  ContractKind,
  PlayerDeclarations,
  Rank,
  Seat,
  Suit,
  Team,
  Trick,
} from './types';

const KARE_POINTS: Partial<Record<Rank, number>> = { J: 200, '9': 150, A: 100, '10': 100, K: 100, Q: 100 };

export function sequencePoints(length: number): number {
  if (length >= 5) return 100;
  if (length === 4) return 50;
  return 20;
}

/**
 * Каноничните поредици в ръка. Всяка максимална последователност от един цвят
 * се обявява като една комбинация, като се комбинират само 5 карти:
 * 3 карти → терца, 4 → кварта, 5–7 → една квинта (най-горните 5 карти),
 * а 8 поредни → квинта (10–A) + терца (7–9). Междинни прозорци не се обявяват.
 */
function sequencesOf(hand: Card[]): Combo[] {
  const bySuit = groupBySuit(hand);
  const out: Combo[] = [];
  const sequence = (suit: Suit, part: Rank[]): Combo => ({
    kind: 'sequence',
    points: sequencePoints(part.length),
    length: part.length,
    topRank: part[part.length - 1],
    suit,
    cards: part.map((rank) => ({ suit, rank })),
  });
  for (const suit of SUITS) {
    const ranks = bySuit[suit]
      .map((c) => c.rank)
      .sort((a, b) => rankAnnounceIndex(a) - rankAnnounceIndex(b));
    for (let start = 0; start < ranks.length; start++) {
      let end = start;
      while (
        end + 1 < ranks.length &&
        rankAnnounceIndex(ranks[end + 1]) === rankAnnounceIndex(ranks[end]) + 1
      ) {
        end++;
      }
      const run = ranks.slice(start, end + 1);
      if (run.length === 3 || run.length === 4) {
        out.push(sequence(suit, run));
      } else if (run.length >= 5 && run.length <= 7) {
        out.push(sequence(suit, run.slice(run.length - 5)));
      } else if (run.length >= 8) {
        out.push(sequence(suit, run.slice(run.length - 5)));
        out.push(sequence(suit, run.slice(0, 3)));
      }
      start = end;
    }
  }
  return out;
}

function karesOf(hand: Card[]): Combo[] {
  const out: Combo[] = [];
  for (const rank of RANKS) {
    const cards = hand.filter((c) => c.rank === rank && KARE_POINTS[rank] !== undefined);
    if (cards.length === 4) {
      out.push({
        kind: 'kare',
        points: KARE_POINTS[rank]!,
        rank,
        cards: SUITS.map((suit) => ({ suit, rank })),
      });
    }
  }
  return out;
}

/** Комбинацията с най-добра стойност при равенство (по-дълга/по-висока). */
function comboRank(combo: Combo): number {
  if (combo.kind === 'kare') return 1000 + combo.points;
  return combo.points * 10 + (combo.length ?? 0) * 5 + rankAnnounceIndex(combo.topRank ?? '7');
}

/** Всички възможни комбинации в ръка за даден вид игра (при „Без коз“ няма анонси). */
export function availableCombos(hand: Card[], kind: ContractKind | null): Combo[] {
  if (kind === null || kind === 'NT') return [];
  const all = [...karesOf(hand), ...sequencesOf(hand)];
  all.sort((a, b) => comboRank(b) - comboRank(a));
  return all;
}

/** Цветове, в които играчът може да обяви „белот“ (K+Q): козът, а при „Всичко коз“ – всеки цвят. */
export function belotSuits(hand: Card[], kind: ContractKind | null): Suit[] {
  if (kind === null || kind === 'NT') return [];
  const candidates: Suit[] = kind === 'AT' ? [...SUITS] : [kind];
  return candidates.filter(
    (suit) =>
      hand.some((c) => c.suit === suit && c.rank === 'K') &&
      hand.some((c) => c.suit === suit && c.rank === 'Q'),
  );
}

/**
 * Ако изиграването на `card` в текущата взятка би зачело белот (K или Q с
 * партньорската карта в ръката, валидно изиграване и цвят, който не е отказан),
 * връща цвета на белота; иначе null. Ползва се от интерфейса, за да предложи
 * на играча интерактивно „Белот!“ точно преди картата да бъде изиграна.
 */
export function belotSuitForPlay(
  hand: Card[],
  card: Card,
  trick: Trick,
  kind: ContractKind | null,
  lostBelots: string[],
  seat: Seat,
  belots: { seat: Seat; suit: Suit }[],
): Suit | null {
  if (!kind || kind === 'NT') return null;
  if (card.rank !== 'K' && card.rank !== 'Q') return null;
  const suit = card.suit;
  if (kind !== 'AT' && suit !== kind) return null;
  if (lostBelots.includes(`${seat}:${suit}`)) return null;
  const partnerRank: Rank = card.rank === 'K' ? 'Q' : 'K';
  if (!hand.some((c) => c.suit === suit && c.rank === partnerRank)) return null;
  if (!belotPlayIsValid(card, trick, kind)) return null;
  if (belots.some((b) => b.seat === seat && b.suit === suit)) return null;
  return suit;
}

/** Стабилен идентификатор на комбинация (за избор в интерфейса и заявките). */
export function comboKey(combo: Combo): string {
  if (combo.kind === 'kare') return `kare:${combo.rank}`;
  const ranks = combo.cards
    .map((c) => c.rank)
    .sort()
    .join(',');
  return `seq:${combo.suit}:${ranks}`;
}

/** Две комбинации си пречат, ако споделят поне една карта. */
export function combosConflict(a: Combo, b: Combo): boolean {
  return a.cards.some((ca) => b.cards.some((cb) => ca.suit === cb.suit && ca.rank === cb.rank));
}

/**
 * Проверява избор на анонси: всяка комбинация трябва да е налична в ръката и
 * избраните комбинации да не си споделят карти (например каре и поредица с обща
 * карта). Връща каноничните комбинации, или null при невалиден избор.
 */
export function resolveComboSelection(
  hand: Card[],
  kind: ContractKind | null,
  combos: Combo[],
  seat?: Seat,
): Combo[] | null {
  const available = availableCombos(hand, kind);
  const byKey = new Map(available.map((c) => [comboKey(c), c]));
  const keys = new Set<string>();
  const picked: Combo[] = [];
  for (const combo of combos) {
    const key = comboKey(combo);
    const canonical = byKey.get(key);
    if (!canonical || keys.has(key)) return null;
    if (picked.some((other) => combosConflict(other, canonical))) return null;
    keys.add(key);
    picked.push(seat === undefined ? canonical : { ...canonical, seat });
  }
  return picked;
}

/**
 * Избира кои комбинации да обяви играчът. Карта не може да участва
 * едновременно в каре и поредица, затова се търси най-добрата комбинация.
 */
export function chooseCombos(hand: Card[]): Combo[] {
  const candidates = [...karesOf(hand), ...sequencesOf(hand)];
  candidates.sort((a, b) => comboRank(b) - comboRank(a));

  const chosen: Combo[] = [];
  const used = new Set<string>();
  for (const combo of candidates) {
    if (combo.cards.some((c) => used.has(`${c.rank}${c.suit}`))) continue;
    // Поредица в същия цвят, която вече участва в друга поредица, се пропуска.
    if (
      combo.kind === 'sequence' &&
      chosen.some(
        (c) =>
          c.kind === 'sequence' &&
          c.suit === combo.suit &&
          c.cards.some((cc) => combo.cards.some((x) => x.rank === cc.rank)),
      )
    ) {
      continue;
    }
    chosen.push(combo);
    for (const c of combo.cards) used.add(`${c.rank}${c.suit}`);
  }
  return chosen;
}

export function declarationFor(seat: Seat, hand: Card[]): PlayerDeclarations {
  return { seat, combos: chooseCombos(hand), revealed: false, belot: 0, decided: false };
}

export interface DeclarationOutcome {
  sequences: [Combo[], Combo[]];
  kares: [Combo[], Combo[]];
  sequencePoints: [number, number];
  karePoints: [number, number];
  cancelledSequences: boolean;
  cancelledKares: [boolean, boolean];
}

function bestSequence(combos: Combo[]): Combo | null {
  let best: Combo | null = null;
  for (const c of combos) {
    if (!best) best = c;
    else if ((c.length ?? 0) > (best.length ?? 0)) best = c;
    else if (
      (c.length ?? 0) === (best.length ?? 0) &&
      rankAnnounceIndex(c.topRank ?? '7') > rankAnnounceIndex(best.topRank ?? '7')
    ) {
      best = c;
    }
  }
  return best;
}

/**
 * Разпределя премиите за анонси между отборите според правилата:
 * при поредици печели по-дългата, при равенство – по-високата; напълно
 * еднакви поредици се анулират. При карета печели по-силното каре.
 */
export function resolveDeclarations(declarations: PlayerDeclarations[]): DeclarationOutcome {
  const seqByTeam: [Combo[], Combo[]] = [[], []];
  const kareByTeam: [Combo[], Combo[]] = [[], []];
  for (const d of declarations) {
    if (!d.revealed) continue;
    const team = (d.seat % 2) as Team;
    for (const combo of d.combos) {
      if (combo.kind === 'sequence') seqByTeam[team].push(combo);
      else kareByTeam[team].push(combo);
    }
  }

  const result: DeclarationOutcome = {
    sequences: [[], []],
    kares: [[], []],
    sequencePoints: [0, 0],
    karePoints: [0, 0],
    cancelledSequences: false,
    cancelledKares: [false, false],
  };

  const bestSeq: [Combo | null, Combo | null] = [bestSequence(seqByTeam[0]), bestSequence(seqByTeam[1])];
  if (seqByTeam[0].length > 0 && seqByTeam[1].length > 0) {
    const a = bestSeq[0]!;
    const b = bestSeq[1]!;
    const sameLength = (a.length ?? 0) === (b.length ?? 0);
    const sameTop = rankAnnounceIndex(a.topRank ?? '7') === rankAnnounceIndex(b.topRank ?? '7');
    if (sameLength && sameTop) {
      result.cancelledSequences = true;
    } else {
      const aWins =
        (a.length ?? 0) > (b.length ?? 0) ||
        ((a.length ?? 0) === (b.length ?? 0) &&
          rankAnnounceIndex(a.topRank ?? '7') > rankAnnounceIndex(b.topRank ?? '7'));
      const winner = aWins ? 0 : 1;
      result.sequences[winner] = seqByTeam[winner];
      result.sequencePoints[winner] = seqByTeam[winner].reduce((s, c) => s + c.points, 0);
    }
  } else {
    for (const team of [0, 1] as Team[]) {
      result.sequences[team] = seqByTeam[team];
      result.sequencePoints[team] = seqByTeam[team].reduce((s, c) => s + c.points, 0);
    }
  }

  const bestKare: [Combo | null, Combo | null] = [
    kareByTeam[0].reduce<Combo | null>((a, b) => (!a || b.points > a.points ? b : a), null),
    kareByTeam[1].reduce<Combo | null>((a, b) => (!a || b.points > a.points ? b : a), null),
  ];
  if (kareByTeam[0].length > 0 && kareByTeam[1].length > 0) {
    // Печели само отборът с по-висока стойност на най-силното каре.
    // При равностойни карета никой не получава премия (както при поредиците).
    if (bestKare[0]!.points === bestKare[1]!.points) {
      result.cancelledKares = [true, true];
    } else {
      const winner: Team = bestKare[0]!.points > bestKare[1]!.points ? 0 : 1;
      const loser: Team = winner === 0 ? 1 : 0;
      result.kares[winner] = kareByTeam[winner];
      result.karePoints[winner] = kareByTeam[winner].reduce((s, c) => s + c.points, 0);
      result.cancelledKares[loser] = true;
    }
  } else {
    for (const team of [0, 1] as Team[]) {
      result.kares[team] = kareByTeam[team];
      result.karePoints[team] = kareByTeam[team].reduce((s, c) => s + c.points, 0);
    }
  }

  return result;
}

export function announcementLabel(combo: Combo): string {
  if (combo.kind === 'kare') {
    if (combo.rank === 'J') return 'Каре валета';
    if (combo.rank === '9') return 'Каре девятки';
    return `Каре ${combo.rank}`;
  }
  const names: Record<number, string> = { 3: 'Терца', 4: 'Кварта', 5: 'Квинта' };
  return names[combo.length ?? 3] ?? 'Квинта';
}

export function comboIsTrumpBased(combo: Combo, kind: ContractKind): boolean {
  return combo.kind === 'kare' || kind === 'AT' || combo.suit === kind;
}
