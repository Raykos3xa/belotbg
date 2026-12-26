import { teamOf } from '../engine/cards';
import type { GameState, Seat, Team } from '../engine/types';
import { translate, type Lang } from './i18n';

interface Props {
  state: GameState;
  lang: Lang;
  name: string;
  /** Отборът на играча зад екрана (0 за самостоятелна игра). */
  ourTeam?: Team;
}

function TeamRow({
  label,
  score,
  target,
  active,
  wins,
}: {
  label: string;
  score: number;
  target: number;
  active: boolean;
  wins: boolean;
}) {
  const percent = Math.min(100, (score / target) * 100);
  return (
    <div className={`score-row ${active ? 'is-active' : ''} ${wins ? 'is-winner' : ''}`}>
      <span className="score-dot" />
      <span className="score-label">{label}</span>
      <span className="score-value">{score}</span>
      <span className="score-bar">
        <span className="score-bar-fill" style={{ width: `${percent}%` }} />
      </span>
    </div>
  );
}

export function Scoreboard({ state, lang, name, ourTeam = 0 }: Props) {
  const deal = state.deal;
  const declarer: Seat | null = deal?.declarer ?? null;
  const declarerTeam = declarer === null ? null : teamOf(declarer);
  const theirTeam: Team = ourTeam === 0 ? 1 : 0;
  return (
    <div className="scoreboard">
      <div className="scoreboard-head">
        <span className="scoreboard-title">{translate(lang, 'score.target')} {state.targetScore}</span>
        {state.hanging > 0 && (
          <span className="hanging-badge" title={translate(lang, 'score.hangingHint')}>
            {translate(lang, 'score.hanging')} +{state.hanging}
          </span>
        )}
      </div>
      <TeamRow
        label={name || translate(lang, 'score.us')}
        score={state.scores[ourTeam]}
        target={state.targetScore}
        active={declarerTeam === ourTeam}
        wins={state.scores[ourTeam] >= state.targetScore}
      />
      <TeamRow
        label={translate(lang, 'score.them')}
        score={state.scores[theirTeam]}
        target={state.targetScore}
        active={declarerTeam === theirTeam}
        wins={state.scores[theirTeam] >= state.targetScore}
      />
    </div>
  );
}
