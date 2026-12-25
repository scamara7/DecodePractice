// Numbers, spots and names the way an announcer says them.
const ONES = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
export const num = (n) => { n = Math.round(Math.abs(n)); return n === 0 ? 'zero' : n <= 12 ? ONES[n] : String(n); };
export const yards = (n) => { n = Math.round(Math.abs(n)); return n === 0 ? 'nothing' : `${num(n)} yard${n === 1 ? '' : 's'}`; };
/** "a seven-yard gain", "an 18-yard gain" */
export const long = (n) => { n = Math.round(Math.abs(n)); return `${n === 8 || n === 11 || n === 18 || (n >= 80 && n < 90) ? 'an' : 'a'} ${num(n)}-yard`; };
export const NTH = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
export const nth = (n) => NTH[n] || `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;
export const times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${num(n)} times`);
export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** A place on the field: yards from the goal line of the team whose name is own. */
export function spot(fromOwn, own, other) {
  const y = Math.round(fromOwn); if (y === 50) return 'midfield'; if (y < 50) return `the ${own} ${Math.max(1, y)}`; return `the ${other} ${Math.max(1, 100 - y)}`;
}
export const poss = (s) => (/s$/.test(s) ? `${s}'` : `${s}'s`);
const ROUTE = { go: 'go route', fade: 'fade', seam: 'seam', bender: 'bender', post: 'post', skinny: 'skinny post', corner: 'corner route', sluggo: 'slant and go', slotWheel: 'wheel', wheel: 'wheel', slant: 'slant', hitch: 'hitch', stick: 'stick route', choice: 'option route', spot: 'spot route', speedOut: 'out', in5: 'quick in', out: 'out', dig: 'dig', basic: 'in route', curl: 'curl', comeback: 'comeback', over: 'crosser', deepOver: 'deep crosser', drag: 'drag', mesh: 'shallow cross', whip: 'whip route', arrow: 'arrow route', flat: 'flat', sail: 'sail route', leak: 'leak route', bubble: 'bubble', tunnel: 'tunnel screen', slip: 'screen', check: 'checkdown', swing: 'swing' };
export const route = (n) => ROUTE[String(n || '').replace(/[<>]/g, '')] || 'route';
export const clockWords = (s) => { s = Math.max(0, Math.ceil(s)); const m = Math.floor(s / 60), r = s % 60; if (m === 0) return `${r} seconds`; if (r === 0) return m === 1 ? 'a minute' : `${num(m)} minutes`; return `${m}:${String(r).padStart(2, '0')}`; };
