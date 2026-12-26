import {
  CONTRACT_STRENGTH,
  cardValue,
  makeDeck,
  nextSeat,
  teamOf,
} from './cards';
import {
  availableCombos,
  belotSuitForPlay,
  belotSuits,
  chooseCombos,
  declarationFor,
  resolveComboSelection,
} from './announcements';
import { shuffle } from './rng';
import { claimLine } from './claim';
import { legalCards, winnerOf } from './rules';
import { scoreDeal } from './scoring';
import type {
  BidAction,
  BidRecord,
  Card,
  Combo,
  ContractKind,
  DealResult,
  DealState,
  GameState,
  Rank,
  Seat,
  Suit,
  Team,
} from './types';

const CONTRACTS: ContractKind[] = ['C', 'D', 'H', 'S', 'NT', 'AT'];

export interface GameOptions {
  seed?: number;
  targetScore?: number;
  dealer?: Seat;
}

export interface LegalBid {
  action: BidAction;
}

export class BelotGame {
  state: GameState;

  constructor(options: GameOptions = {}) {
    const seed = options.seed ?? Math.floor(Math.random() * 0x7fffffff);
    this.state = {
      seed,
      rngState: seed,
      dealNumber: 0,
      dealer: options.dealer ?? 0,
      phase: 'idle',
      scores: [0, 0],
      hanging: 0,
      targetScore: options.targetScore ?? 151,
      extraDeal: false,
      winner: null,
      history: [],
      deal: null,
    };
  }

  get deal(): DealState | null {
    return this.state.deal;
  }

  start(): void {
    if (this.state.phase !== 'idle') return;
    this.startDeal(this.state.dealer);
  }

  private startDeal(dealer: Seat): void {
    const shuffled = shuffle(makeDeck(), this.state.rngState);
    this.state.rngState = shuffled.state;
    const deck = shuffled.items;
    const hands: Card[][] = [[], [], [], []];

    let index = 0;
    // Първо по 3 карти, после по 2 – обратно на часовниковата стрелка.
    for (const count of [3, 2]) {
      for (let i = 0; i < 4; i++) {
        const seat = nextSeat(((dealer + i) % 4) as Seat);
        for (let k = 0; k < count; k++) {
          hands[seat].push(deck[index++]);
        }
      }
    }

    this.state.dealNumber += 1;
    this.state.dealer = dealer;
    this.state.extraDeal = false;
    this.state.deal = {
      hands,
      undealt: deck.slice(index),
      dealer,
      bidTurn: nextSeat(dealer),
      bids: [],
      passes: 0,
      contract: null,
      declarer: null,
      contra: 0,
      contraTeam: null,
      tricks: [],
      current: { leader: nextSeat(dealer), cards: [], winner: null },
      turn: nextSeat(dealer),
      declarations: [],
      belots: [],
      lostBelots: [],
      trickPoints: [0, 0],
      passedOut: false,
    };
    this.state.phase = 'bidding';
  }

  legalBids(seat: Seat): LegalBid[] {
    const deal = this.state.deal;
    if (!deal || this.state.phase !== 'bidding' || deal.bidTurn !== seat) return [];
    const out: LegalBid[] = [{ action: { type: 'pass' } }];
    const current = deal.contract ? CONTRACT_STRENGTH[deal.contract] : 0;
    for (const kind of CONTRACTS) {
      if (CONTRACT_STRENGTH[kind] > current) out.push({ action: { type: 'contract', kind } });
    }
    if (
      deal.contract !== null &&
      deal.declarer !== null &&
      deal.contra === 0 &&
      teamOf(seat) !== teamOf(deal.declarer)
    ) {
      out.push({ action: { type: 'contra' } });
    }
    if (deal.contra === 1 && deal.contraTeam !== null && teamOf(seat) !== deal.contraTeam) {
      out.push({ action: { type: 'recontra' } });
    }
    return out;
  }

  bid(seat: Seat, action: BidAction): boolean {
    const deal = this.state.deal;
    if (!deal || this.state.phase !== 'bidding' || deal.bidTurn !== seat) return false;
    const allowed = this.legalBids(seat);
    const ok = allowed.some((o) => {
      if (o.action.type !== action.type) return false;
      if (o.action.type === 'contract' && action.type === 'contract') return o.action.kind === action.kind;
      return true;
    });
    if (!ok) return false;

    const record: BidRecord = { player: seat, action };
    deal.bids.push(record);

    if (action.type === 'pass') {
      deal.passes += 1;
      if (deal.contract !== null && deal.passes >= 3) {
        this.finishAuction();
        return true;
      }
      if (deal.contract === null && deal.passes >= 4) {
        deal.passedOut = true;
        this.state.phase = 'dealEnd';
        return true;
      }
      deal.bidTurn = nextSeat(seat);
      return true;
    }

    if (action.type === 'contract') {
      deal.contract = action.kind;
      deal.declarer = seat;
      deal.contra = 0;
      deal.contraTeam = null;
      deal.passes = 0;
    } else if (action.type === 'contra') {
      deal.contra = 1;
      deal.contraTeam = teamOf(seat);
      deal.passes = 0;
    } else {
      deal.contra = 2;
      deal.passes = 0;
    }
    deal.bidTurn = nextSeat(seat);
    return true;
  }

  private finishAuction(): void {
    const deal = this.state.deal!;
    let index = 0;
    for (let i = 0; i < 4; i++) {
      const seat = nextSeat(((deal.dealer + i) % 4) as Seat);
      for (let k = 0; k < 3; k++) {
        deal.hands[seat].push(deal.undealt[index++]);
      }
    }
    deal.undealt = [];
    const kind = deal.contract;
    deal.declarations = deal.hands.map((hand, seatIndex) => {
      const seat = seatIndex as Seat;
      const decl = declarationFor(seat, kind === 'NT' ? [] : hand);
      return { ...decl, combos: decl.combos.map((c) => ({ ...c, seat })) };
    });
    this.state.phase = 'finalDeal';
  }

  beginPlay(): void {
    const deal = this.state.deal;
    if (!deal || this.state.phase !== 'finalDeal') return;
    const leader = nextSeat(deal.dealer);
    deal.current = { leader, cards: [], winner: null };
    deal.turn = leader;
    this.state.phase = 'playing';
  }

  /** Възможните анонси на дадено място, докато играчът още не е изиграл първата си карта. */
  announcementOptions(seat: Seat): { combos: Combo[]; belots: Suit[] } {
    const deal = this.state.deal;
    if (!deal || !deal.contract || deal.contract === 'NT') return { combos: [], belots: [] };
    const declaration = deal.declarations[seat];
    if (!declaration || declaration.revealed) return { combos: [], belots: [] };
    return {
      combos: availableCombos(deal.hands[seat], deal.contract),
      belots: belotSuits(deal.hands[seat], deal.contract),
    };
  }

  /** Има ли играчът анонси за обявяване и още ли не е потвърдил избора си. */
  needsAnnouncement(seat: Seat): boolean {
    const deal = this.state.deal;
    if (!deal || this.state.phase !== 'playing') return false;
    const declaration = deal.declarations[seat];
    if (!declaration || declaration.revealed || declaration.decided) return false;
    const options = this.announcementOptions(seat);
    return options.combos.length > 0 || options.belots.length > 0;
  }

  /**
   * Записва избора на анонси на играча (преди първата му карта). Ако `belots`
   * не е подаден, всички налични белоти се обявяват; изключените се отбелязват
   * в `lostBelots` и няма да бъдат зачетени при изиграване на K/Q.
   */
  declare(seat: Seat, combos: Combo[], options: { belots?: Suit[] } = {}): boolean {
    const deal = this.state.deal;
    if (!deal || this.state.phase !== 'playing') return false;
    const kind = deal.contract;
    if (!kind || kind === 'NT') return false;
    const declaration = deal.declarations[seat];
    if (!declaration || declaration.revealed) return false;
    const hand = deal.hands[seat];
    const picked = resolveComboSelection(hand, kind, combos, seat);
    if (!picked) return false;
    const ownedBelots = belotSuits(hand, kind);
    const wantedBelots = options.belots ?? ownedBelots;
    if (new Set(wantedBelots).size !== wantedBelots.length) return false;
    if (wantedBelots.some((suit) => !ownedBelots.includes(suit))) return false;

    declaration.combos = picked;
    declaration.decided = true;
    const prefix = `${seat}:`;
    deal.lostBelots = deal.lostBelots.filter((key) => !key.startsWith(prefix));
    for (const suit of ownedBelots) {
      if (!wantedBelots.includes(suit)) deal.lostBelots.push(`${seat}:${suit}`);
    }
    return true;
  }

  /** Автоматичен избор за компютър (и за играчи, поели AI): най-добрите комбинации и всички белоти. */
  autoDeclare(seat: Seat): boolean {
    const deal = this.state.deal;
    if (!deal || !deal.contract) return false;
    const declaration = deal.declarations[seat];
    if (!declaration || declaration.revealed) return false;
    declaration.decided = true;
    if (deal.contract === 'NT') return true;
    declaration.combos = chooseCombos(deal.hands[seat]).map((c) => ({ ...c, seat }));
    const prefix = `${seat}:`;
    deal.lostBelots = deal.lostBelots.filter((key) => !key.startsWith(prefix));
    return true;
  }

  /**
   * Ако изиграването на `card` сега би зачело белот за `seat`, връща цвета на
   * белота; иначе null. Интерфейсът ползва това, за да предложи на играча
   * избор „Белот!“ или „без белот“ преди картата да бъде изиграна.
   */
  belotForPlay(seat: Seat, card: Card): Suit | null {
    const deal = this.state.deal;
    if (!deal || this.state.phase !== 'playing' || deal.turn !== seat) return null;
    const kind = deal.contract;
    if (!kind) return null;
    const legal = legalCards(deal.hands[seat], deal.current, kind, seat);
    if (!legal.some((c) => c.suit === card.suit && c.rank === card.rank)) return null;
    return belotSuitForPlay(
      deal.hands[seat],
      card,
      deal.current,
      kind,
      deal.lostBelots,
      seat,
      deal.belots,
    );
  }

  /**
   * Играчът съзнателно пропуска белота в даден цвят (изиграва K/Q без да го
   * обявява). Цветът се записва като изгубен и няма да бъде зачетен.
   */
  declineBelot(seat: Seat, suit: Suit): boolean {
    const deal = this.state.deal;
    if (!deal || this.state.phase !== 'playing' || deal.turn !== seat) return false;
    const kind = deal.contract;
    if (!kind) return false;
    if (!belotSuits(deal.hands[seat], kind).includes(suit)) return false;
    const key = `${seat}:${suit}`;
    if (!deal.lostBelots.includes(key)) deal.lostBelots.push(key);
    return true;
  }

  legalMoves(seat: Seat): Card[] {
    const deal = this.state.deal;
    if (!deal || this.state.phase !== 'playing' || deal.turn !== seat) return [];
    const kind = deal.contract;
    if (!kind) return [];
    return legalCards(deal.hands[seat], deal.current, kind, seat);
  }

  playCard(seat: Seat, card: Card): boolean {
    const deal = this.state.deal;
    if (!deal || this.state.phase !== 'playing' || deal.turn !== seat) return false;
    const kind = deal.contract;
    if (!kind) return false;
    const legal = legalCards(deal.hands[seat], deal.current, kind, seat);
    if (!legal.some((c) => c.suit === card.suit && c.rank === card.rank)) return false;

    const trickBefore = deal.current;
    const handIndex = deal.hands[seat].findIndex((c) => c.suit === card.suit && c.rank === card.rank);
    if (handIndex < 0) return false;
    deal.hands[seat].splice(handIndex, 1);

    const declaration = deal.declarations[seat];
    if (declaration && !declaration.revealed) {
      declaration.revealed = true;
    }

    this.maybeDeclareBelot(seat, card, trickBefore, kind);

    deal.current.cards.push({ player: seat, card });
    if (deal.current.cards.length === 4) {
      deal.current.winner = winnerOf(deal.current.cards, kind, deal.current.cards[0].card.suit);
      this.state.phase = 'trickEnd';
    } else {
      deal.turn = nextSeat(seat);
    }
    return true;
  }

  /** Сваляне на картите: всяка взятка минава през обичайното точкуване. */
  claim(seat: Seat): boolean {
    const line = claimLine(this.state, seat);
    const deal = this.deal;
    if (!line || !deal) return false;
    deal.claim = { seat, count: line.length };
    for (const card of line) {
      this.playCard(seat, card);
      for (let i = 0; i < 3 && this.state.phase === 'playing'; i++) {
        const player = deal.turn;
        const legal = this.legalMoves(player);
        // Call selected belotes when valid. Avoid breaking a pair on a discard.
        const pairs = belotSuits(deal.hands[player], deal.contract);
        const reply = legal.find(c => this.belotForPlay(player, c)) ??
          legal.find(c => !pairs.includes(c.suit) || (c.rank !== 'K' && c.rank !== 'Q')) ?? legal[0];
        this.playCard(player, reply);
      }
      this.resolveTrick();
    }
    return true;
  }

  private maybeDeclareBelot(
    seat: Seat,
    card: Card,
    trickBefore: DealState['current'],
    kind: ContractKind,
  ): void {
    const deal = this.state.deal!;
    const suit = belotSuitForPlay(
      deal.hands[seat],
      card,
      trickBefore,
      kind,
      deal.lostBelots,
      seat,
      deal.belots,
    );
    if (!suit) return;
    const partnerRank: Rank = card.rank === 'K' ? 'Q' : 'K';
    const cards = [card, { suit, rank: partnerRank } as Card];
    deal.belots.push({ seat, suit, points: 20, cards });
  }

  resolveTrick(): void {
    const deal = this.state.deal;
    if (!deal || this.state.phase !== 'trickEnd') return;
    const trick = deal.current;
    if (trick.winner === null) return;
    deal.tricks.push({ ...trick, cards: [...trick.cards] });
    const kind = deal.contract!;
    deal.trickPoints[teamOf(trick.winner)] += trick.cards.reduce(
      (sum, tc) => sum + cardValue(tc.card, kind),
      0,
    );

    if (deal.tricks.length === 8) {
      this.finishDeal();
      return;
    }
    deal.current = { leader: trick.winner, cards: [], winner: null };
    deal.turn = trick.winner;
    this.state.phase = 'playing';
  }

  private finishDeal(): void {
    const deal = this.state.deal!;
    const kind = deal.contract!;
    const declarer = deal.declarer!;
    const result: DealResult = scoreDeal({
      contract: kind,
      declarer,
      contra: deal.contra,
      tricks: deal.tricks,
      declarations: deal.declarations,
      belots: deal.belots,
      prevHanging: this.state.hanging,
    });
    deal.result = result;

    const scores: [number, number] = [
      this.state.scores[0] + result.awarded[0],
      this.state.scores[1] + result.awarded[1],
    ];
    if (result.hangingPaidTo !== null) scores[result.hangingPaidTo] += result.hangingIn;
    this.state.scores = scores;
    this.state.hanging = result.hangingOut;
    this.state.history.push({
      dealNumber: this.state.dealNumber,
      dealer: deal.dealer,
      result,
      scoresAfter: scores,
    });

    const reachedTarget =
      scores[0] >= this.state.targetScore || scores[1] >= this.state.targetScore;
    const decided = reachedTarget && scores[0] !== scores[1];
    // „С капо не се излиза“: капо, което стига за 151, не завършва играта,
    // а изисква още едно раздаване. Флагът важи само за текущото раздаване.
    this.state.extraDeal = decided && result.capot;
    if (decided && !result.capot) {
      this.state.winner = (scores[0] > scores[1] ? 0 : 1) as Team;
    }
    this.state.phase = 'dealEnd';
  }

  nextDeal(): void {
    if (this.state.phase !== 'dealEnd') return;
    if (this.state.winner !== null) {
      this.state.phase = 'gameEnd';
      return;
    }
    const next = nextSeat(this.state.dealer);
    this.startDeal(next);
  }

  /** Помощни функции за интерфейса. */
  handOf(seat: Seat): Card[] {
    return this.state.deal?.hands[seat] ?? [];
  }

  currentWinner(): Seat | null {
    const deal = this.state.deal;
    if (!deal || !deal.contract || deal.current.cards.length === 0) return null;
    return winnerOf(deal.current.cards, deal.contract, deal.current.cards[0].card.suit);
  }

  isTrumpSuit(suit: Suit): boolean {
    const kind = this.state.deal?.contract;
    if (!kind) return false;
    return kind === 'AT' || kind === suit;
  }
}
