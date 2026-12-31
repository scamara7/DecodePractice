// The men behind the pages: whoever the page names stands there, and a man of the game before never brings the page down.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Stage } from '../src/app/stage.js';
import { Sim } from '../src/sim/sim.js';
import { TEAM } from '../src/football/teams.js';

/** An app without a picture: it only writes down who was dressed. */
function stand(home, away) {
  const looks = [], app = {
    teams: [TEAM[home], TEAM[away]], kits: ['home', 'away'], width: 848, height: 988, finished: true, covered: false, session: { sim: new Sim({ seed: 3, home, away, settings: { user: 0 } }) }, progress: { worn: () => '' },
    athletes: { max: 30, setLook: (i, l) => { looks[i] = l; }, setPose() {}, setVisible() {}, update() {} }, camera: { position: { set() {} }, lookAt() {}, setViewOffset() {}, clearViewOffset() {}, updateMatrixWorld() {} },
    ball: { group: { visible: false, position: { set() {} }, quaternion: { set() {} } }, set() {}, place() {}, pose() {} }, ground: { group: {} }, words: { hide() {} }, fx: { update() {} }, world: { update() {} }, post: { render() { app.painted++; } }, after() {}, painted: 0, dress() {}, director: { go() {}, s: {}, shot: '' },
  };
  return { app, looks, stage: new Stage(app) };
}
const WINDOW = [0, 0, 1, 0.6];

test('The page of a game shows the man who decided it, not the one of the game before', () => {
  const { app, looks, stage } = stand('POR', 'ORL'); const [a, b] = app.session.sim.rosters[0].men;
  stage.hold = () => {}; stage.open('post'); stage.pick({ home: app.teams[0], away: app.teams[1], user: 0, star: { team: 0, num: a.num, won: true, ball: false }, window: WINDOW }); stage.render(1 / 60); assert.equal(looks[0].number, a.num); assert.equal(app.painted, 1);
  stage.open(null); stage.open('post'); stage.render(1 / 60); assert.equal(app.painted, 1, 'nothing is painted before the page has said who it was');
  stage.pick({ star: { team: 0, num: b.num, won: true, ball: false }, window: WINDOW }); stage.render(1 / 60); assert.equal(looks[0].number, b.num); assert.equal(app.painted, 2);
});

test('A number nobody wears: three men of his own stand there instead, and the page stays up', () => {
  const { app, looks, stage } = stand('SLC', 'SAC'), nobody = Array.from({ length: 100 }, (_, i) => i).find((n) => !app.session.sim.rosters[0].men.some((m) => m.num === n)); stage.hold = () => {};
  stage.open('verdict'); stage.pick({ home: app.teams[0], away: app.teams[1], user: 0, star: { team: 0, num: nobody, won: false, ball: true }, window: WINDOW });
  assert.doesNotThrow(() => stage.render(1 / 60)); assert.equal(looks.length, 3); assert.ok(looks.every((l) => l.team.id === 'SLC' && l.name));
});

test('A page that never says who it was is not left without a picture', () => {
  const { app, stage } = stand('POR', 'ORL'); stage.hold = () => {}; stage.open('post'); for (let i = 0; i < 60; i++) stage.render(1 / 60); assert.ok(app.painted > 10);
});
