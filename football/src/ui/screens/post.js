// The box score: the line, the two teams against each other, what only this game can measure, and the men.
import { node, refs, htmlCell, textCell, esc, clockText, quarterText, fixed } from '../dom.js';
import { gaugeHTML } from '../ruler.js';
import { logoSVG } from '../../football/logos.js';
import { footer } from '../screens.js';
import { readySetup } from './teams.js';
import { kickoffOf } from '../setup.js';
import { dailyTile } from './daily.js';

const pair = (v) => (Array.isArray(v) ? v : [0, 0]);
const num = (v) => (Number.isFinite(v) ? v : 0);
// label, how it is written, and the number the bar is drawn from
const ROWS = [
  ['Total yards', (t) => num(t.yards)], ['Passing', (t) => num(t.pass)], ['Rushing', (t) => num(t.rush)], ['Plays', (t) => num(t.plays)], ['First downs', (t) => num(t.first)],
  ['Third down', (t) => pair(t.third).join(' of '), (t) => { const [a, b] = pair(t.third); return b ? a / b : 0; }],
  ['Red zone', (t) => pair(t.red).join(' of '), (t) => { const [a, b] = pair(t.red); return b ? a / b : 0; }],
  ['Turnovers', (t) => num(t.turnovers)], ['Sacks taken', (t) => pair(t.sacks)[0]], ['Penalties', (t) => pair(t.penalties).join(' for ')  , (t) => pair(t.penalties)[1]],
  ['Possession', (t) => clockText(num(t.possession)), (t) => num(t.possession)],
];
const TABLES = [
  ['passing', 'Passing', [['C-A', (p) => `${num(p.cmp)}-${num(p.att)}`], ['Yds', (p) => num(p.yds)], ['TD', (p) => num(p.td)], ['Int', (p) => num(p.int)], ['Time', (p) => (p.ttt ? `${fixed(p.ttt, 1)}s` : '')]]],
  ['rushing', 'Rushing', [['Att', (p) => num(p.att)], ['Yds', (p) => num(p.yds)], ['Long', (p) => num(p.long)], ['TD', (p) => num(p.td)], ['Broke', (p) => num(p.broken)]]],
  ['receiving', 'Receiving', [['Rec', (p) => `${num(p.rec)}-${num(p.tgt)}`], ['Yds', (p) => num(p.yds)], ['Long', (p) => num(p.long)], ['TD', (p) => num(p.td)], ['Gap', (p) => (p.sep !== undefined ? `${fixed(p.sep, 1)}` : '')]]],
  ['defense', 'Defense', [['Tkl', (p) => num(p.tkl)], ['TFL', (p) => num(p.tfl)], ['Sack', (p) => num(p.sack)], ['Int', (p) => num(p.int)], ['PD', (p) => num(p.pd)]]],
];

export function createPost(env, bus, nav) {
  const el = node(`<section class="boxs paper"><header class="box-h" data-ref="head"></header><nav class="tabs" data-ref="tabs"></nav>
    <div class="box-b" data-ref="body"></div></section>`);
  el.append(node('<div class="title-day" data-ref="day"></div>'), footer('<button class="btn ink" data-go="films" data-focus>Films</button><button class="btn ink" data-box="quit" data-focus data-ref="quit"></button><button class="btn flag" data-box="again" data-focus data-ref="again">Play again</button>'));
  el.querySelector('.back').remove();
  const r = refs(el), quit = textCell(r.quit), day = dailyTile(env, bus, nav, 'post'), head = htmlCell(r.head), tabs = htmlCell(r.tabs), body = htmlCell(r.body);
  let tab = 'team', m = null, key = ''; if (day) r.day.append(day.el);

  function draw() {
    const s = m.stats || {}, score = m.game.score, line = s.line || [[], []], quarters = Math.max(4, line[0]?.length || 0, line[1]?.length || 0);
    const win = score[0] === score[1] ? null : score[0] > score[1] ? 0 : 1, over = m.game.phase === 'final';
    const say = win === null ? 'All square' : `${m.teams[win].nick} ${over ? 'win' : 'lead'} by ${Math.abs(score[0] - score[1])}`;
    head(`<h2>${esc(say)}</h2><table><tr><th></th>${Array.from({ length: quarters }, (_, i) => `<th>${i < 4 ? i + 1 : quarterText(i + 1)}</th>`).join('')}<th></th></tr>` +
      [1, 0].map((i) => { const t = m.teams[i]; return `<tr style="--bg:${t.colors.primary};--fg:${t.colors.onPrimary}"><td class="tm">${logoSVG(t.id, { size: 28 })}<b>${t.abbr}</b></td>${Array.from({ length: quarters }, (_, q) => `<td class="n">${line[i]?.[q] ?? '-'}</td>`).join('')}<td class="n tot">${score[i]}</td></tr>`; }).join('') + '</table>');
    const measured = s.measured || [], have = [['team', 'Teams', !!s.team], ['measured', 'Measured', measured.length > 0], ...TABLES.map(([id, label]) => [id, label, !!s.players?.[id]?.length])].filter((x) => x[2]);
    if (!have.some((x) => x[0] === tab)) tab = have[0]?.[0] || 'team';
    tabs(have.map(([id, label]) => `<button data-tab="${id}" data-focus class="${id === tab ? 'on' : ''}">${label}</button>`).join(''));

    if (!have.length) { body('<p class="box-none">Numbers appear here once there is a play to count.</p>'); return; }
    if (tab === 'team') {
      const [h, a] = s.team, top = (t) => `style="background:${t.colors.primary}"`;
      body(`<div class="vs-rows">${ROWS.map(([label, show, val = show]) => {
        const x = num(val(a)), y = num(val(h)), sum = x + y || 1;
        return `<div class="vs-row"><b class="n">${show(a)}</b><span>${label}</span><b class="n">${show(h)}</b><i class="l"><u ${top(m.teams[1])} data-w="${(x / sum * 100).toFixed(1)}"></u></i><i class="r"><u ${top(m.teams[0])} data-w="${(y / sum * 100).toFixed(1)}"></u></i></div>`;
      }).join('')}</div>`);
      for (const u of r.body.querySelectorAll('u[data-w]')) u.style.width = `${u.dataset.w}%`;
    } else if (tab === 'measured') {
      body(`<div class="measured">${measured.map((x) => `<div>${gaugeHTML({ ...x, label: esc(x.label), min: x.min ?? 0, max: x.max ?? (parseFloat(String(x.value).replace(/,/g, '')) * 1.25 || 1) })}<p>${esc(x.who || '')}</p></div>`).join('')}</div>`);
    } else {
      const [id, , cols] = TABLES.find((t) => t[0] === tab);
      body(`<table class="men"><tr><th></th>${cols.map(([c]) => `<th>${c}</th>`).join('')}</tr>${s.players[id].map((p) => `<tr><td><i style="background:${m.teams[p.team]?.colors.primary}"></i><b>${esc(p.name)}</b> <span>${esc(p.num ?? '')}</span></td>${cols.map(([, f]) => `<td class="n">${esc(f(p))}</td>`).join('')}</tr>`).join('')}</table>`);
    }
  }

  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.tab) { tab = b.dataset.tab; r.body.scrollTop = 0; bus.emit('sound', { name: 'move' }); draw(); } else if (b.dataset.box) { bus.emit('sound', { name: 'select' }); if (b.dataset.box === 'again') bus.emit('startGame', { ...kickoffOf(readySetup(nav, m)), userTeam: m.userTeam, again: true }); else bus.emit('quit'); }
  });
  return {
    el, covers: true,
    enter(params, model) { if (!model) return; m = model; key = ''; tab = 'team'; const season = !!m.career?.on; quit(season ? 'On with the season' : 'Title'); r.again.hidden = season; for (const b of [r.quit, r.again]) b.toggleAttribute('data-default', b === (season ? r.quit : r.again)); r.quit.classList.toggle('flag', season); r.quit.classList.toggle('ink', !season); },
    update(model) { m = model; day?.update?.(m); const k = `${m.game.score}|${m.game.phase}|${m.stats?.team?.[0]?.plays}|${m.stats?.team?.[1]?.plays}`; if (k !== key) { key = k; draw(); } },
    step(d) { const all = [...r.tabs.children], i = all.findIndex((b) => b.dataset.tab === tab); all[(i + d + all.length) % all.length]?.click(); },
  };
}
