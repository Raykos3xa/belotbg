export type Suit = 'C' | 'D' | 'H' | 'S';
export type Rank = '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K' | 'A';

export interface Card {
  suit: Suit;
  rank: Rank;
}

/** C, D, H, S are trump suits; NT = без коз; AT = всичко коз. */
export type ContractKind = 'C' | 'D' | 'H' | 'S' | 'NT' | 'AT';
export type Seat = 0 | 1 | 2 | 3;
export type Team = 0 | 1;

export type BidAction =
  | { type: 'pass' }
  | { type: 'contract'; kind: ContractKind }
  | { type: 'contra' }
  | { type: 'recontra' };

export interface BidRecord {
  player: Seat;
  action: BidAction;
}

export interface TrickCard {
  player: Seat;
  card: Card;
}

export interface Trick {
  leader: Seat;
  cards: TrickCard[];
  winner: Seat | null;
}

export type ComboKind = 'sequence' | 'kare';

export interface Combo {
  kind: ComboKind;
  points: number;
  cards: Card[];
  seat?: Seat;
  /** За поредици: 3 = терца, 4 = кварта, 5+ = квинта. */
  length?: number;
  /** За поредици: най-високата карта. */
  topRank?: Rank;
  suit?: Suit;
  /** За карета: рангът. */
  rank?: Rank;
}

export interface PlayerDeclarations {
  seat: Seat;
  combos: Combo[];
  /** Декларациите се показват при първата изиграна карта. */
  revealed: boolean;
  belot: number;
  /** Играчът е потвърдил избора си за анонси (може и без нито един анонс). */
  decided?: boolean;
}

export interface PremiumLine {
  kind: 'sequence' | 'kare' | 'belot' | 'last10' | 'capot';
  points: number;
  cards: Card[];
  seat?: Seat;
  length?: number;
  rank?: Rank;
  suit?: Suit;
  topRank?: Rank;
}

export interface TeamTally {
  cardPoints: number;
  lines: PremiumLine[];
  raw: number;
  rounded: number;
}

export type DealOutcome = 'made' | 'failed' | 'hanging' | 'passed';

export interface DealResult {
  contract: ContractKind;
  declarer: Seat;
  declarerTeam: Team;
  contra: 0 | 1 | 2;
  trickWinners: Seat[];
  tallies: [TeamTally, TeamTally];
  outcome: Exclude<DealOutcome, 'passed'>;
  /** Точки, които всеки отбор печели от това раздаване (без висящите). */
  awarded: [number, number];
  /** Нови висящи точки след раздаването. */
  hangingOut: number;
  /** Взети висящи точки от предишно раздаване. */
  hangingIn: number;
  hangingPaidTo: Team | null;
  capot: boolean;
  /** Кой отбор взима висящите точки при следващо раздаване. */
  dealWinner: Team | null;
}

export interface DealSummary {
  dealNumber: number;
  dealer: Seat;
  result: DealResult;
  scoresAfter: [number, number];
}

export type Phase = 'idle' | 'bidding' | 'finalDeal' | 'playing' | 'trickEnd' | 'dealEnd' | 'gameEnd';

export interface GameState {
  seed: number;
  rngState: number;
  dealNumber: number;
  dealer: Seat;
  phase: Phase;
  scores: [number, number];
  hanging: number;
  targetScore: number;
  extraDeal: boolean;
  winner: Team | null;
  history: DealSummary[];
  deal: DealState | null;
}

export interface DealState {
  hands: Card[][];
  undealt: Card[];
  dealer: Seat;
  bidTurn: Seat;
  bids: BidRecord[];
  passes: number;
  contract: ContractKind | null;
  declarer: Seat | null;
  contra: 0 | 1 | 2;
  contraTeam: Team | null;
  tricks: Trick[];
  current: Trick;
  turn: Seat;
  declarations: PlayerDeclarations[];
  belots: { seat: Seat; suit: Suit; points: number; cards: Card[] }[];
  lostBelots: string[];
  trickPoints: [number, number];
  claim?: { seat: Seat; count: number };
  result?: DealResult;
  passedOut: boolean;
}
