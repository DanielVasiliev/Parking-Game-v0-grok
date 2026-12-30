// node test/top-ten-replays.js [folder] : a drive is posted with its replay, and anyone can watch it
// from the top 10. Plays the real page against a pretend score service. With a folder it also saves
// pictures.

import path from 'node:path';
import { SCENARIOS } from '../js/town/city.js';
import { routeMark } from '../js/game/route-mark.js';
import { REPOSITORY, launch, openGame, serve } from './support/browser.js';

const SERVICE = 'https://scores.test';
const MARK = routeMark(SCENARIOS[0]);
let failures = 0;

function check(passed, text) {
  if (!passed) {
    failures++;
  }

  console.log((passed ? 'ok   ' : 'FAIL ') + text);
}

/** A score service that keeps its list in memory. */
function pretendService() {
  const replays = { broken: { data: 'AAAA', car: 'city65', weather: 'clear', light: 'noon' } };
  const top = [
    { name: 'Giulia', score: 91, time: 52.4, device: 'phone', replay: 'broken', mark: MARK },
    { name: 'Marco', score: 84, time: 58.1, device: 'tablet', replay: 'moved', mark: '00000000' },
    { name: 'Old score', score: 80, time: 49.9, device: null, replay: null, mark: null },
  ];
  const answers = {
    '/start': () => ({ ticket: 'ticket' }),
    '/top': () => ({ top }),
    '/replay': (request) => replays[new URL(request.url()).searchParams.get('id')],
    '/score': (request) => {
      const { name, parts, time, replay, device, car, weather, light } = JSON.parse(
        request.postData(),
      );
      const score = parts.park + parts.clean + parts.time + parts.smooth;
      replays.mine = { data: replay.data, car, weather, light };
      top.push({ name, score, time, device, replay: 'mine', mark: replay.mark });
      top.sort((a, b) => b.score - a.score);
      const rank = top.findIndex((entry) => entry.replay === 'mine') + 1;
      return { rank, best: { score, time }, top };
    },
  };
  return (address, request) => {
    if (address.includes('turnstile')) {
      const body = "window.turnstile = { render: (box, options) => options.callback('human') };";
      return { contentType: 'text/javascript', body };
    }

    if (!address.startsWith(SERVICE)) {
      return null;
    }

    const json = answers[new URL(address).pathname](request);
    return { json, headers: { 'Access-Control-Allow-Origin': '*' } };
  };
}

function prepare(service) {
  if (!localStorage.getItem('parking-grok-sim')) {
    const pick = { car: 'city65', weather: 'clear', time: 'noon' };
    localStorage.setItem('parking-grok-sim', JSON.stringify({ level: 'low', pick }));
  }

  window.SCORE_SERVICE = { site: '127.0.0.1', url: service };
}

/** Twelve seconds of driving with the up arrow held, then the car is put in the bay. */
async function finishDrive(page) {
  await page.waitForFunction(() => window.game.mode === 'drive' && !window.game.busy);
  await page.evaluate(() => (window.game.paused = true));
  await page.keyboard.down('ArrowUp');
  await page.evaluate(() => {
    const { game } = window;
    for (let i = 0; i < 12 * 60; i++) {
      game.tick(1 / 60);
    }

    const { car, run, sc } = game;
    const { x, z, heading } = sc.bay;
    car.position = [x, car.world.ground(x, z) + car.spec.cgHeight, z];
    car.rotation = [0, Math.sin(-heading / 2), 0, Math.cos(-heading / 2)];
    car.velocity = [0, 0, 0];
    run.time = 50;
    run.finished = true;
    game.end();
    game.paused = false;
  });
  await page.keyboard.up('ArrowUp');
}

const rowOf = (name) => `.top li:has-text("${name}")`;

async function main() {
  const server = await serve(REPOSITORY);
  const browser = await launch();
  const folder = process.argv[2];
  const { page, problems } = await openGame(browser, server.url, {
    viewport: folder ? { width: 412, height: 892 } : { width: 360, height: 520 },
    sharpness: folder ? 2 : 1,
    prepare: `(${prepare})(${JSON.stringify(SERVICE)})`,
    online: pretendService(),
  });
  const picture = async (name) => {
    if (folder) {
      const file = path.join(folder, `${name}.jpg`);
      await page.screenshot({ path: file, type: 'jpeg', quality: 88 });
    }
  };

  if (!folder) {
    await page.evaluate(() => (window.game.gl.render = () => {})); // drawing is slow here
  }

  const isWatching = () => page.waitForFunction(() => window.game.playback);

  await page.click('.go');
  await finishDrive(page);
  await page.fill('.post input', 'Maria');
  await page.click('.post button');
  await page.waitForSelector(rowOf('Maria'));
  check(
    (await page.locator(`${rowOf('Maria')} .play`).count()) === 1,
    'a posted score has a play button',
  );
  const deviceOf = (name) => page.locator(`${rowOf(name)} .device`).getAttribute('title');
  check((await deviceOf('Maria')) === 'Driven on a computer', 'driven with keys: a computer');
  await page.click(`${rowOf('Maria')} .play`);
  await isWatching();
  check((await page.textContent('#whose')).startsWith('Maria · '), 'it shows that drive');
  await page.waitForFunction(() => window.game.playback.seconds > 7);
  check(await page.evaluate(() => window.game.car.speed > 1), 'and the car drives');
  await picture('replay');
  await page.click('#menu');
  await page.waitForFunction(() => window.game.mode === 'over' && !window.game.busy);
  check(await page.isVisible(rowOf('Maria')), 'closing it goes back to the list');

  await page.click('[data-do="menu"]');
  await page.waitForFunction(() => window.game.mode === 'menu' && !window.game.busy);
  await page.click('[data-v="rain"]');
  await page.waitForFunction(() => !window.game.busy);
  await page.click('[data-do="top"]');
  await page.waitForSelector(rowOf('Maria'));
  await picture('top-10');
  check((await deviceOf('Giulia')) === 'Driven on a phone', 'a phone has another icon');
  check(!(await page.$(`${rowOf('Old score')} .device`)), 'an old score has no icon');
  check(!(await page.$(`${rowOf('Old score')} .play`)), 'an old score has no play button');
  check(!(await page.$(`${rowOf('Marco')} .play`)), 'nor has one from streets that have changed');
  await page.click(`${rowOf('Giulia')} .play`);
  await page.waitForSelector('.top .note');
  check(await page.isVisible('.top .note'), 'a broken replay is explained and nothing breaks');
  await page.click(`${rowOf('Maria')} .play`);
  await isWatching();
  check(
    await page.evaluate(() => window.game.car.world.weather !== 'Rain'),
    'a replay has its own weather',
  );
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.game.mode === 'menu' && !window.game.busy);
  check(
    await page.evaluate(() => window.game.car.world.weather === 'Rain'),
    'afterwards the player has their own weather again',
  );
  check(await page.isVisible(rowOf('Maria')), 'and the list is still there');
  check(!problems.length, `no errors on the page ${problems.join(' | ')}`);

  await browser.close();
  server.close();
  console.log(failures ? `${failures} failed` : 'all passed');
  process.exitCode = failures ? 1 : 0;
}

main();
