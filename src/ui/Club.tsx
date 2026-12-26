import { useEffect, useState } from 'react';
import { avatarGlyph, type AccountProfile, type GameRecord, type LeaderboardEntry } from '../online/account';
import { levelFor } from './AccountControls';
import { contractName } from './format';
import { guestGames } from './guestHistory';
import { translate, type Lang } from './i18n';
import { MenuIcon } from './MenuArt';

const pages = ['play', 'history', 'trophy', 'stats'] as const;
export type MenuPage = typeof pages[number];
type Filter = GameRecord['mode'] | 'all';

export function ClubNav({ lang, page, onChange }: {
  lang: Lang; page: MenuPage; onChange: (page: MenuPage) => void;
}) {
  return (
    <nav className="club-nav" aria-label={translate(lang, 'btn.menu')}>
      {pages.map(item => (
        <button key={item} aria-current={item === page ? 'page' : undefined} onClick={() => onChange(item)}>
          <MenuIcon name={item} />{translate(lang, `club.${item}`)}
        </button>
      ))}
    </nav>
  );
}

function rate(wins: number, games: number) {
  return games ? `${Math.round(100 * wins / games)}%` : '—';
}

function History({ lang, games }: { lang: Lang; games: GameRecord[] }) {
  const t = (key: string) => translate(lang, key);
  const dates = new Intl.DateTimeFormat(lang === 'bg' ? 'bg-BG' : 'en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
  return <div className="club-list">
    {games.map((game, index) => {
      const row = <>
        <span className={`match-result ${game.won ? 'won' : 'lost'}`}>{t(game.won ? 'account.win' : 'account.loss')}</span>
        <span className="match-info">{t(`club.${game.mode}`)} · {t('account.stats.deals')}: {game.deals}
          <time dateTime={game.at}>{dates.format(new Date(game.at))}</time>
        </span>
        <strong>{game.teamScore} : {game.opponentScore}</strong>
      </>;
      const key = `${game.at}-${index}`;
      if (!game.scores?.length) return <div key={key} className="match-row">{row}</div>;
      return <details key={key} className="match-details">
        <summary className="match-row">{row}</summary>
        <table className="club-table score-log">
          <thead><tr><th>#</th><th>{t('game.contract')}</th><th>{t('score.us')}</th><th>{t('score.them')}</th></tr></thead>
          <tbody>{game.scores.map(score => (
            <tr key={score.number}><td>{score.number}</td><td>{contractName(score.contract, lang)}</td>
              <td>{score.us}</td><td>{score.them}</td></tr>
          ))}</tbody>
        </table>
      </details>;
    })}
  </div>;
}

function Leaderboard({ lang, mode, token }: { lang: Lang; mode: GameRecord['mode']; token: string | null }) {
  const [entries, setEntries] = useState<LeaderboardEntry[] | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const t = (key: string) => translate(lang, key);
  useEffect(() => {
    const controller = new AbortController();
    setError(false);
    setEntries(null);
    void (async () => {
      try {
        const response = await fetch(`/api/leaderboard?mode=${mode}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!Array.isArray(data.entries)) throw new Error();
        if (!controller.signal.aborted) setEntries(data.entries);
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    })();
    return () => controller.abort();
  }, [attempt, mode, token]);

  if (error) return <div className="club-empty" role="alert">{t('account.error.connection')}
    <button className="secondary-button" onClick={() => setAttempt(n => n + 1)}>{t('club.retry')}</button>
  </div>;
  if (!entries) return <p role="status" className="club-empty">{t('account.busy')}</p>;
  if (!entries.length) return <div className="club-empty"><MenuIcon name="trophy" />{t('club.noRank')}</div>;
  return <table className="club-table leaderboard">
    <thead><tr><th>#</th><th>{t('club.player')}</th><th>{t('account.stats.wins')}</th>
      <th>{t('account.stats.games')}</th><th title={t('account.winRate')}>%</th></tr></thead>
    <tbody>{entries.map((entry, index) => (
      <tr key={index} className={entry.isYou ? 'is-you' : ''}>
        <td><b className={`rank rank-${entry.rank}`}>{entry.rank}</b></td>
        <td><div className="ranking-name"><span className="account-avatar">{avatarGlyph(entry.avatar)}</span>
          <span>{entry.displayName}{entry.isYou && <em> · {t('seat.you')}</em>}</span></div></td>
        <td><strong>{entry.wins}</strong></td><td>{entry.games}</td><td>{rate(entry.wins, entry.games)}</td>
      </tr>
    ))}</tbody>
  </table>;
}

function Statistics({ lang, games, profile }: { lang: Lang; games: GameRecord[]; profile: AccountProfile | null }) {
  const t = (key: string) => translate(lang, key);
  const stats = profile?.stats;
  const played = stats?.gamesPlayed ?? games.length;
  const wins = stats?.gamesWon ?? games.filter(game => game.won).length;
  const deals = stats?.dealsPlayed ?? games.reduce((sum, game) => sum + game.deals, 0);
  const metrics = [
    ['account.stats.games', played], ['account.stats.wins', wins],
    ['account.winRate', rate(wins, played)], ['account.stats.deals', deals],
  ];
  return <>
    <div className="club-metrics">{metrics.map(([label, value]) => (
      <div key={label}><b>{value}</b><span>{t(String(label))}</span></div>
    ))}</div>
    <div className="club-split">
      <section>
        <h3>{t('club.byMode')}</h3>
        {(['online', 'local'] as const).map(mode => {
          const matches = games.filter(game => game.mode === mode);
          const count = stats?.[`${mode}GamesPlayed`] ?? matches.length;
          const won = stats?.[`${mode}GamesWon`] ?? matches.filter(game => game.won).length;
          return <div key={mode} className="mode-stats">
            <span>{t(`club.${mode}`)}</span><b>{won} / {count} · {rate(won, count)}</b>
            <progress value={won} max={count || 1} aria-label={t(`club.${mode}`)} />
          </div>;
        })}
      </section>
      <section>
        <h3>{t('account.level')} {levelFor(played) + 1} · {t(`account.level.${levelFor(played)}`)}</h3>
        <p>{t('club.form')}</p>
        <div className="club-form">{games.slice(0, 10).reverse().map((game, i) => (
          <span key={i} className={game.won ? 'won' : 'lost'} title={`${game.teamScore} : ${game.opponentScore}`}>
            {t(game.won ? 'account.win' : 'account.loss')[0]}
          </span>
        ))}</div>
        {!games.length && <p>{t('account.recentEmpty')}</p>}
      </section>
    </div>
  </>;
}

export function ClubPage({ lang, page, profile, token, onPlay, onLogin }: {
  lang: Lang; page: Exclude<MenuPage, 'play'>; profile: AccountProfile | null;
  token: string | null; onPlay: () => void; onLogin: () => void;
}) {
  const t = (key: string) => translate(lang, key);
  const [mode, setMode] = useState<Filter>(page === 'trophy' ? 'online' : 'all');
  const games = profile?.recentGames ?? guestGames();
  const matches = games.filter(game => mode === 'all' || mode === game.mode);
  const filters: Filter[] = page === 'trophy' ? ['online', 'local'] : ['all', 'online', 'local'];
  return <main className="club-panel">
    <header className="club-head">
      <div><h1>{t(`club.${page}`)}</h1>
        <p>{page === 'trophy' ? t('club.order') : profile ? profile.displayName : t('account.guestHint')}</p>
      </div>
      {page !== 'stats' && <div className="segmented">
        {filters.map(filter => <button key={filter} className={mode === filter ? 'is-on' : ''}
          aria-pressed={mode === filter} onClick={() => setMode(filter)}>{t(`club.${filter}`)}</button>)}
      </div>}
    </header>
    {page === 'history' && (matches.length ? <History key={mode} lang={lang} games={matches} /> :
      <div className="club-empty"><MenuIcon name="history" />{t('account.recentEmpty')}
        <button className="secondary-button" onClick={onPlay}>{t('club.play')}</button>
      </div>)}
    {page === 'trophy' && <Leaderboard key={mode} lang={lang} mode={mode === 'local' ? 'local' : 'online'} token={token} />}
    {page === 'stats' && <Statistics lang={lang} profile={profile} games={games} />}
    {!profile && <div className="club-join">{t('club.join')}
      <button className="secondary-button" onClick={onLogin}>{t('account.login')}</button>
    </div>}
  </main>;
}
