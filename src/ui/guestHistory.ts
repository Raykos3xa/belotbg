import { HISTORY_LIMIT, type GameRecord } from '../online/account';

const KEY = 'belot.guest.history.v1';
type GuestGame = GameRecord & { gameId?: string };

export function guestGames(): GuestGame[] {
  try {
    const games = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(games) ? games : [];
  } catch {
    return [];
  }
}

export function saveGuestGame(record: GuestGame) {
  const games = guestGames();
  if (record.gameId && games.some(game => game.gameId === record.gameId)) return;
  try {
    localStorage.setItem(KEY, JSON.stringify([record, ...games].slice(0, HISTORY_LIMIT)));
  } catch {
    // Private browsing can disable storage.
  }
}
