// The HUD model: everything the interface is told, once per rendered frame, through ui.update(model, dt).
// This is the list in docs/ARCHITECTURE.md plus the fields marked [+], which are optional: leave one out and
// the piece of interface that needs it stays hidden. The interface never writes to the model.
//
// model = {
//   screen: 'title' | 'game', paused, teams: [home, away] (entries of TEAMS), userTeam: 0 | 1 | null,
//
//   game: { phase, quarter, clock (s), playClock (s), clockRunning, score[2], timeouts[2], possession 0|1|null,
//           down, toGo (yards), goalToGo, flag [+] one lies on the grass, now [+] yards made on this play so far or null, spot: { yard 0..50, half -1|1, text: 'POR 35' },
//           ahead [+] the play is over and all this is already the next down (when the card says it),
//           dir [+] +1|-1, the way the offense attacks, used to place the ball on the ruler when text cannot }
//
//   mode: 'offPre' | 'pass' | 'run' | 'air' | 'defPre' | 'def' | 'kick' | 'watch' | 'playcall'
//   user: { id, num, last, pos, side [+] 'O'|'D' } | null
//   lineup [+] counts how often they lined up        live [+] the ball is in play        loose [+] it lies there for anybody
//   alarm [+] a few words the moment the ball changes hands: what the user has to do now, or ''
//   at [+] what the player is about to do, while there is time to read a tip: 'pass' 'run' 'defense' 'return' 'kick' or ''
//   play: { off: Play | null, def: Call | null, flip [+] boolean }        shapes in src/ui/sample-plays.js
//
//   passing: { focusId, charge 0..1, charging, pressure 0..1,
//              t [+] seconds since the snap,
//              mph [+] ball speed the current charge would give,
//              qb [+] { x, y } CSS pixels beside his throwing shoulder: the charge ruler stands there,
//              receivers: [{ id, slot, num, order 1..5, open 0..1, colour 'yes'|'some'|'no'|'' (thrown to now, will he catch it?), lane '#rrggbb' (his line on the grass before the snap), x, y, onScreen,
//                            last [+] name, route [+] 'Dig', sep [+] yards to the nearest defender now,
//                            breakAt [+] seconds after the snap when he makes his cut }] } | null
//              x, y are CSS pixels of a point just above the helmet. In 'offPre' the same list places the
//              read numbers and the hot-route targets, so fill it before the snap too.
//
//   runner: { mph, stamina 0..1, gained [+] yards past the line (negative behind it), top [+] best mph of the run } | null
//
//   kick: { stage: 'aim' | 'power' | 'accuracy', aim -1..1, power 0..1, accuracy -1..1, distance (yards),
//           type [+] 'fieldgoal' | 'pat' | 'punt' | 'kickoff' | 'onside' | 'safetykick', need [+] 0..1 power that just gets there,
//           reach [+] yards at full power, wind [+] { mph, dir radians, 0 = at his back } } | null
//
//   result: { title, detail, tone: 'good' | 'bad' | 'big' | 'info' | 'flag',
//             yards [+] number (shown as the headline figure), team [+] 0|1 whose moment it is,
//             gauges [+] [{ label, value, unit, min, max }]   at most three measurements
//             next [+] label of the button when it is not the next play ('Second half')
//             coach [+] one sentence: why it worked or not } | null
//
//             who [+] { num, name, line } the man of the play and his game so far
//
//   air [+]: broadcast graphic, see src/ui/broadcast.js: { type, team, num, name, sub, title, line, skip } | null
//
//   callouts [+]: [{ id, label, value, unit, x, y, min, max }]   live measurements pinned to a point on
//             screen ("Hit force 1,240 lb"). Same id = same callout. Leave x, y out to dock it at the side.
//   hits [+]: [{ on, name, n, value, unit, sx, sy, left }]   the name of a hit at its place, see src/ui/hits.js
//   keep [+]: [{ x0, y0, x1, y1 }]      the men no measurement may stand on, as boxes on the screen
//
//   playSheet: { side: 'O' | 'D', groups: [{ name, plays: [Play | Call] }],
//                suggested: [ id | { id, why } ], flip [+] boolean, title [+] } | null
//   adjust: { title, options: [{ id, label, on, detail [+] }], x [+], y [+] } | null
//   audibles [+]: [Play | Call]      up to four, offered at the line
//   rest [+]: 'play' | 'replay' | 'scene' | 'told' | 'half' or '': something is only shown to him (the end of a play, the play again, the opening, a drive that is told,
//             the half): any press ends it            may2 [+] his touchdown, and he can still go for two (Y, 4)        two [+] a button at the side says it
//   choice [+]: { title, detail, options: [{ id, label, detail, primary }] } | null     coin toss, penalties, tries
//
//   film: { t, dur, speed, playing, cam, notes: [{ t, text, focus }],
//           cams [+] [{ id, label }], title [+], snapAt [+] s, throwAt [+] s, layers [+] { zones, eyes, routes, force } } | null
//
//   stats [+]: see BOX SCORE below          settings: see SETTINGS below
//   playbook [+]: { off: [{ name, plays }], def: [{ name, plays }] }    what practice mode offers
//   ratings [+]: { POR: { pass, run, coverage, front, special, overall }, ... }  0..99
//   films [+]: [{ id, title, detail, tone, spot }]    plays the film room can open from the menu
// }
//
// SETTINGS  model.settings. Changes go out as bus 'setting' { key, value }, key as written here.
//   tier 'auto'|'low'|'medium'|'high'|'ultra'   renderScale 0.5..2   dynamicRes boolean   fps 30|60|120
//   speedNotes boolean (src/app/pace.js)
//   camera (ids in CAMERAS)   camHeight 0..1   shake 0..1
//   throwAssist 0..1   readClock boolean   openness boolean   art boolean (routes on the field)   hints 'auto'|'on'|'off'
//   haptics boolean   leftHanded boolean
//   master crowd hits field voices music  0..1   commentary 'voice'|'captions'|'off'   booth 0..1 how loud the announcers are
//   draw [+] { w, h, fps, tier }  read only: the pixels really being drawn this second
//
// BOX SCORE  model.stats
//   line: [[q1, q2, q3, q4, ot...], [...]]      points by quarter, home first
//   team: [{ plays, yards, pass, rush, first, third: [made, tries], fourth: [], red: [], turnovers,
//            sacks: [n, yards lost], penalties: [n, yards], possession (s) }, {...}]
//   players: { passing: [{ team, num, name, cmp, att, yds, td, int, sacks, ttt }],
//              rushing: [{ team, num, name, att, yds, long, td, broken }],
//              receiving: [{ team, num, name, tgt, rec, yds, long, td, sep }],
//              defense: [{ team, num, name, tkl, tfl, sack, int, pd, ff }] }
//   measured: [{ label, value, unit, min, max, who, team }]      what only this game can tell you
//
// BUS, interface to game
//   startGame { home, away, userTeam, minutes, difficulty, time, weather }     team ids; userTeam 0 home, 1 away, null watch
//   startPractice { off, def, flip, spot (yards to the goal), hash -1|0|1, team, time, weather }     ids
//   pause  resume  quit  timeout  photo
//   callPlay { id, flip }   flipPlay {}   audible { id }   hotRoute { id (receiver), route }
//   adjust { open: 'coverage' | 'protection' } | { id } | { close: true }      choose { id }
//   next {} (skip the dead time)   film { on: true | false, id }   filmSeek { t }   filmPlay { playing, speed }
//   filmCam { id }   filmFocus { id }   filmLayer { key, on }   setting { key, value }   keymap { action: code }
//   screen { name }  which menu is showing, for the camera behind it      sound { name: 'move'|'select'|'back'|'whoosh' }
// BUS, controls to interface: device { kind }, nav { dir }, act { name, id, device }, ui { name }, keymap { id: code }
// BUS, interface to controls: menu { open }  true while a menu, the call sheet or a question owns the buttons

export const CAMERAS = [
  { id: 'quarterback', label: 'Quarterback', detail: 'Low behind the ball. Best for reading a defense.' },
  { id: 'broadcast', label: 'Broadcast', detail: 'High from the sideline, like television.' },
  { id: 'cable', label: 'Cable', detail: 'Overhead cable, a little behind the play.' },
  { id: 'all22', label: 'All 22', detail: 'Everybody on screen, from the end zone.' },
];

export const DEFAULT_SETTINGS = {
  pace: 'auto', defense: 'auto',   // how fast the game runs: 'real' 'quick' 'fast'; how much of their ball he plays: 'all' 'big' 'none'; auto: by the kind of game
  tier: 'auto', renderScale: 1, dynamicRes: true, fps: 60, speedNotes: true,
  camera: 'quarterback', camHeight: 0.5, shake: 0.6,
  passing: 'tap', moves: 'swipe', handling: 'quick', contact: 'big',   // contact: how far a big hit throws a man, 'real' or 'big'
  throwAssist: 0.5, readClock: true, openness: true, art: true, hints: 'auto', deadZone: 0.35,
  haptics: true, leftHanded: false, showPad: false,
  master: 0.8, crowd: 0.7, hits: 0.9, field: 0.7, voices: 0.7, music: 0.7, commentary: 'voice', booth: 0.9,
  draw: null,
};

/** A complete, quiet model. The game fills it in; the interface can be shown with nothing else running. */
export function createModel(home, away) {
  return {
    screen: 'title', paused: false, teams: [home, away], userTeam: 0,
    game: {
      phase: 'kickoff', quarter: 1, clock: 480, playClock: 40, clockRunning: false, score: [0, 0], timeouts: [3, 3],
      possession: 0, down: 1, toGo: 10, goalToGo: false, kick: '', spot: { yard: 35, half: -1, text: `${home.abbr} 35` }, dir: 1,
    },
    mode: 'watch', lineup: 0, live: false, loose: false, alarm: '', at: '', user: null, play: { off: null, def: null, flip: false },
    passing: null, runner: null, kick: null, result: null, last: null, paper: null, tracer: null, story: null, two: false, giveBack: '', callouts: [], hits: [], keep: [], air: null, playSheet: null, adjust: null, audibles: [],
    choice: null, film: null, stats: null, settings: { ...DEFAULT_SETTINGS }, playbook: null, ratings: null, films: null,
  };
}
