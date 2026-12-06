// Registry of mini games. The hub builds one door per entry; the server runs the active one.
// To add a game: add an entry here, a level in systems/levels.js, and rules in systems/GameServer.js.
export const GAMES = [
  { id: 'chaos-run', name: 'Chaos Run', icon: '🏁', available: true, limit: 90,
    description: 'Race to the flag. Dodge saws and spikes!' },
  { id: 'friend-vs-friend', name: 'Friend vs Friend', icon: '🥊', available: true, limit: 120,
    description: 'Punch your friends off the stage!' },
  { id: 'hide-and-seek', name: 'Hide & Seek', icon: '🙈', available: false, limit: 60,
    description: 'Coming soon' }
];
export const GAME_BY_ID = new Map(GAMES.map(g => [g.id, g]));
