// node server/test/two-phones.js match|invitation [folder] : two real pages and the real match service on this
// computer. They find each other, drive home at the same time, and one of them wins. With a folder
// it also saves pictures. Needs "npm install" both at the top and in server/.

import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import fs from 'node:fs';
import path from 'node:path';
import { REPOSITORY, launch, openGame, serve } from '../../test/support/browser.js';

const [, , part, folder] = process.argv;
let failures = 0;

function check(passed, text) {
  if (!passed) {
    failures++;
  }

  console.log((passed ? 'ok   ' : 'FAIL ') + text);
}

function startService(origin) {
  return new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: fs.readFileSync(new URL('../match.js', import.meta.url), 'utf8'),
      compatibilityDate: '2026-12-01',
      bindings: { ORIGINS: origin },
      durableObjects: {
        WAITING: { className: 'WaitingRoom', useSQLite: true },
        ROOMS: { className: 'MatchRoom', useSQLite: true },
      },
      ratelimits: { LIMIT: { namespace_id: '1002', simple: { limit: 30, period: 60 } } },
    }),
  );
}

/** Drawing is slow without a graphics card, so it is only done for pictures. */
const stopDrawing = (page) =>
  page.evaluate(() => {
    const { gl } = window.game;
    const { render } = gl;
    gl.render = () => {};
    window.drawAgain = () => {
      gl.render = render;
    };
  });

/** The pilot of the other tests at the wheel. */
async function driveHome(quickness) {
  const { game } = window;
  const { Pilot } = await import('/test/support/pilot.js');

  const pilot = new Pilot(game.sc);
  let isParked = false;
  game.hook = (car, step, run) => {
    isParked = isParked || pilot.update(car, step, quickness, run.go, game.traffic);
    if (isParked && !window.hasTapped) {
      window.hasTapped = true;
      setTimeout(() => document.querySelector('#gears [data-g="P"]').click());
    }
  };
}

const becomes = async (page, condition, timeout = 60000) => {
  try {
    await page.waitForFunction(condition, null, { timeout });
    return true;
  } catch {
    return false;
  }
};

const picture = async (page, name) => {
  if (folder) {
    await page.evaluate(() => window.drawAgain?.());
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(folder, `${name}.jpg`), type: 'jpeg', quality: 85 });
    await stopDrawing(page);
  }
};

const tap = (page, action) => page.click(`[data-match="${action}"]`);
const title = (page) => page.textContent('#card h1');
const everybody = (page) =>
  page.evaluate(() => {
    const { car, rival, traffic } = window.game;
    return {
      car: [car.position[0], car.position[2]],
      rival: [rival.car.position[0], rival.car.position[2]],
      others: [...traffic.people, ...traffic.riders.map(({ obstacle }) => obstacle)].map(
        ({ x, z }) => [x, z],
      ),
    };
  });
const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

async function openPhones(browser, server, port) {
  const prepare = `
    window.MATCH_SERVICE = { site: '127.0.0.1', url: 'ws://127.0.0.1:${port}' };
    localStorage.setItem('parking-grok-sim', JSON.stringify({ level: 'low' }));`;
  const options = { viewport: { width: 412, height: 800 }, prepare };
  const open = () => openGame(browser, server.url, options);
  return Promise.all([open(), open()]);
}

async function testMatch(a, b) {
  await tap(a, 'find');
  check((await title(a)) === 'Looking for an opponent', 'whoever taps Multiplayer first waits');
  await picture(a, 'waiting');
  await tap(b, 'find');
  const isFound = () => window.game.match?.startsAt > 0 && window.game.mode === 'drive';
  const found = await Promise.all([becomes(a, isFound), becomes(b, isFound)]);
  check(found.every(Boolean), 'the second one starts the match on both');
  const picks = await Promise.all(
    [a, b].map((page) =>
      page.evaluate(() => JSON.stringify([window.game.match.pick, window.game.match.luck])),
    ),
  );
  check(picks[0] === picks[1], `both have the same town (${picks[0]})`);
  await picture(a, 'at-the-light');
  await Promise.all([a.evaluate(driveHome, 0.5), b.evaluate(driveHome, 0.62)]);
  await becomes(a, () => window.game.run.time > 15);
  const [one, two] = await Promise.all([everybody(a), everybody(b)]);
  // the two pages are not read at exactly the same moment
  const off = Math.max(apart(one.car, two.rival), apart(two.car, one.rival));
  check(off < 3, `each sees the other car where it is (${off.toFixed(2)} m)`);
  const strays = one.others.filter((place, i) => apart(place, two.others[i] ?? [0, 0]) > 3);
  check(
    strays.length <= one.others.length * 0.05,
    `people and traffic are the same (${strays.length} of ${one.others.length} elsewhere)`,
  );
  await testCorrection(a, b);
  await testDamage(a, b);
  const gap = await a.textContent('#turn');
  check(/Opponent \d+ m (ahead|behind)|Side by side/.test(gap), `the bar tells the gap (${gap})`);
  await Promise.all([picture(a, 'driving-behind'), picture(b, 'driving-ahead')]);
  const isOver = () => window.game.mode === 'over';
  const over = await Promise.all([becomes(a, isOver, 120000), becomes(b, isOver, 120000)]);
  check(over.every(Boolean), 'the match ends on both');
  const titles = [await title(a), await title(b)];
  check(titles.join() === 'You lost,You won', `the quicker one wins (${titles.join(', ')})`);
  console.log(`     ${(await b.textContent('.times')).replace(/\s+/g, ' ')}`);
  await picture(b, 'result');
}

/** Somebody is moved on one phone only: the other one, whose car is nearest, has to put that right. */
async function testCorrection(a, b) {
  const index = await a.evaluate(() => {
    const { traffic } = window.game;
    return traffic.people.findIndex(
      (person) =>
        person.plan?.phase === 'go' &&
        person.floor == null &&
        !person.doll &&
        traffic.carNear(person) === traffic.player,
    );
  });
  await b.evaluate((i) => (window.game.traffic.people[i].x += 3), index);
  await a.waitForTimeout(5000);
  const [one, two] = await Promise.all([everybody(a), everybody(b)]);
  const off = apart(one.others[index], two.others[index]);
  const count = await b.evaluate(() => window.game.match.sameTown.corrected);
  check(
    index >= 0 && off < 1.5 && count > 0,
    `somebody in the wrong place is put right (${off.toFixed(2)} m)`,
  );
}

/** One car is dented on its own phone: the other phone has to show it. */
async function testDamage(a, b) {
  const levels = await b.evaluate(async () => {
    const { game } = await import('/js/game/state.js');
    game.damage.strike('front', { x: -0.4, z: -1.5, speed: 5, isLow: false });
    return JSON.stringify(game.damage.levels);
  });
  await a.waitForTimeout(3000);
  const seen = await a.evaluate(async () => {
    const { game } = await import('/js/game/state.js');
    const { damage, model } = game.rival;
    return { levels: JSON.stringify(damage.levels), dents: model.damage.shown };
  });
  check(seen.levels === levels && seen.dents > 0, 'the damage to a car shows on both phones');
}

async function testAgain(a, b) {
  for (const page of [a, b]) {
    await page.evaluate(() => {
      window.game.hook = null;
      window.hasTapped = false;
    });
  }

  const seed = await a.evaluate(() => window.game.match.luck.seed);
  await tap(a, 'again');
  const isAsked = () => /wants to play again/.test(document.getElementById('card').textContent);
  check(await becomes(b, isAsked), 'the other one is asked for another round');
  await tap(b, 'again');
  await becomes(a, () => window.game.mode === 'drive' && window.game.match.startsAt);
  check(seed !== (await a.evaluate(() => window.game.match.luck.seed)), 'it is in another town');
  await a.click('#menu');
  check(
    (await a.textContent('.go')) === 'Drive' && (await a.evaluate(() => !window.game.match)),
    'the arrow leaves the match',
  );
  check(await becomes(b, () => window.game.mode === 'over'), 'and the other one hears of it');
  check((await title(b)) === 'You won', 'and has won');
}

/** Opens the link of one page in the other. */
async function testInvitation(a, b, server) {
  await tap(a, 'find');
  await tap(a, 'invite');
  const link = await a.textContent('.link');
  await picture(a, 'invitation');
  check(link.startsWith(`${server.url}/index.html?match=`), 'an invitation is a link to the game');
  await b.goto(link);
  await becomes(b, () => document.querySelector('[data-match="accept"]'));
  check((await title(b)) === 'You are invited to a multiplayer race', 'it opens on an invitation');
  await picture(b, 'invited');
  await tap(b, 'accept');
  const isOn = () => window.game.match?.startsAt > 0;
  check((await becomes(a, isOn)) && (await becomes(b, isOn)), 'and begins a match');
}

const server = await serve(REPOSITORY);
const service = startService(server.url);
const { port } = await service.ready;
const browser = await launch();
const [phoneA, phoneB] = await openPhones(browser, server, port);
await Promise.all([phoneA, phoneB].map(({ page }) => stopDrawing(page)));
if (part === 'invitation') {
  await testInvitation(phoneA.page, phoneB.page, server);
} else {
  await testMatch(phoneA.page, phoneB.page);
  await testAgain(phoneA.page, phoneB.page);
}

const problems = [...phoneA.problems, ...phoneB.problems];
check(!problems.length, `no errors on the pages ${problems.join(' | ')}`);
await browser.close();
await service.dispose();
server.close();
console.log(failures ? `${failures} failed` : 'all passed');
process.exitCode = failures ? 1 : 0;
