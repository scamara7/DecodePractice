// Names, versions and the settings a player can change. The only place the game's name is written in code.
import { DEFAULT_SETTINGS } from './ui/model.js';

export const GAME_NAME = 'Pad Level';
export const VERSION = '0.2';
const KEY = 'padlevel.settings';

/** What the last match was set up as; the player's own preferences are DEFAULT_SETTINGS in src/ui/model.js. */
const MATCH = { home: 'POR', away: 'ORL', user: 0, quarterLen: 180, difficulty: 'pro', time: 'night', weather: 'clear' };

export function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { ...DEFAULT_SETTINGS, ...MATCH, ...s, draw: null };
  } catch { return { ...DEFAULT_SETTINGS, ...MATCH }; }
}
export function saveSettings(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode: settings last for this visit */ } }
