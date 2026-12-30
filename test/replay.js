// node test/replay.js [folder] : drives the way in the real page, watches the replay, and compares
// the two. With a folder it also saves pictures of what the film cameras see.

import path from 'node:path';
import { REPOSITORY, launch, openGame, serve } from './support/browser.js';

let failures = 0;

function check(passed, text) {
  if (!passed) {
    failures++;
  }

  console.log((passed ? 'ok   ' : 'FAIL ') + text);
}

const chooseLowGraphics = () =>
  localStorage.setItem('parking-grok-sim', JSON.stringify({ level: 'low' }));

/** Drives as fast as it can, notes where everybody is every second, and ends the run. */
async function driveWithPilot({ hitsWall }) {
  const { game } = window;
  game.paused = true;
  const { Pilot } = await import('/test/support/pilot.js');
  const pilot = new Pilot(game.sc);
  const places = [];
  let steps = 0;
  let isParked = false;
  let controls = {};
  game.hook = (car, step, run) => {
    steps++;
    if (game.recording.steps % 300 === 0) {
      places[game.recording.steps / 300] = window.everybody();
    }

    Object.assign(car, controls); // before the recording rounded them
    isParked = pilot.update(car, step, 0.6, run.go, game.traffic);
    if (hitsWall && steps > 300 * 14) {
      Object.assign(car, { throttle: 1, brake: 0, steer: 1 });
      isParked = steps > 300 * 18;
    }

    if (steps === 300 * 11 || steps === 300 * 13) {
      const type = steps === 300 * 11 ? 'keydown' : 'keyup';
      dispatchEvent(new KeyboardEvent(type, { key: 'h' })); // two seconds of horn
    }

    controls = { steer: car.steer, throttle: car.throttle, brake: car.brake };
  };

  const { render } = game.gl;
  game.gl.render = () => {}; // drawing is slow without a graphics card
  while (!isParked && steps < 300 * 100) {
    game.tick(1 / 60);
    game.draw(1 / 60); // what is drawn must not change what happens
  }

  game.gl.render = render;
  game.hook = null;
  game.run.finished = true;
  game.end();
  game.paused = false;
  return { places, steps: game.recording.steps, hits: game.run.hits.length };
}

function noteEverybody() {
  window.everybody = () => {
    const { car, traffic } = window.game;
    return [
      [car.position[0], car.position[2]],
      ...traffic.people.map(({ x, z }) => [x, z]),
      ...traffic.riders.map(({ obstacle }) => [obstacle.x, obstacle.z]),
    ];
  };
}

/** Plays the replay to its end without drawing. Gives how far off the car and the others were. */
async function followReplay({ places, picturesEvery }) {
  const { game } = window;
  const far = { car: 0, others: 0 };
  const { playback } = game;
  const pictures = [];
  let nextPicture = 0;
  while (!playback.isOver) {
    if (playback.step % 300 === 0) {
      const now = window.everybody();
      places[playback.step / 300]?.forEach(([x, z], i) => {
        const distance = Math.hypot(now[i][0] - x, now[i][1] - z);
        const who = i ? 'others' : 'car';
        far[who] = Math.max(far[who], distance);
      });
    }

    game.tick(1 / 300 + 1e-9);
    if (picturesEvery && playback.seconds >= nextPicture) {
      nextPicture += picturesEvery;
      game.draw(0.5);
      pictures.push(game.gl.domElement.toDataURL('image/jpeg', 0.85));
    }
  }

  return { far, hits: game.run.hits.length, pictures };
}

async function testReplay(browser, url, { name, car, hitsWall, folder }) {
  const { page, problems, close } = await openGame(browser, url, {
    viewport: folder ? { width: 412, height: 780 } : { width: 300, height: 420 },
    prepare: chooseLowGraphics,
  });
  await page.evaluate(noteEverybody);
  await page.click(`[data-v="${car}"]`);
  await page.waitForFunction(() => !window.game.busy);
  await page.click('.go');
  await page.waitForFunction(() => window.game.mode === 'drive' && !window.game.busy);
  const drive = await page.evaluate(driveWithPilot, { hitsWall });
  const score = await page.textContent('#total');
  await page.evaluate(() => (window.game.paused = true));
  await page.click('[data-do="replay"]');
  await page.waitForFunction(() => window.game.playback);
  const pick = await page.evaluate(() => window.game.car.spec.id ?? null);
  const replay = await page.evaluate(followReplay, {
    places: drive.places,
    picturesEvery: folder ? 1.5 : 0,
  });
  const cm = (metres) => `${(metres * 100).toFixed(1)} cm`;
  check(replay.far.car < 0.001, `${name}: the car is where it was, within ${cm(replay.far.car)}`);
  check(
    replay.far.others < 0.001,
    `${name}: so is everybody else, within ${cm(replay.far.others)}`,
  );
  check(
    replay.hits === drive.hits && replay.hits > 0 === !!hitsWall,
    `${name}: ${replay.hits} hits, as in the drive`,
  );
  if (folder) {
    const { writeFileSync } = await import('node:fs');
    replay.pictures.forEach((picture, i) => {
      const file = path.join(folder, `${name}-${String(i).padStart(2, '0')}.jpg`);
      writeFileSync(file, Buffer.from(picture.split(',')[1], 'base64'));
    });
    await page.screenshot({ path: path.join(folder, `${name}-screen.jpg`), type: 'jpeg' });
  }

  await page.evaluate(() => (window.game.paused = false));
  await page.waitForFunction(() => window.game.mode === 'over');
  check(
    (await page.isVisible('#total')) && (await page.textContent('#total')) === score,
    `${name}: the result card comes back by itself`,
  );
  await page.click('[data-do="replay"]');
  await page.click('#menu');
  await page.waitForFunction(() => window.game.mode === 'over' && !window.game.busy);
  check(await page.isVisible('#total'), `${name}: closing it early brings the card back too`);
  await page.click('[data-do="drive"]');
  await page.waitForFunction(() => window.game.mode === 'drive' && !window.game.busy);
  check(
    await page.evaluate(() => !window.game.playback && !!window.game.recording),
    `${name}: "Again" starts a new drive ${pick ?? ''}`,
  );
  check(!problems.length, `${name}: no errors on the page ${problems.join(' | ')}`);
  await close();
}

async function main() {
  const server = await serve(REPOSITORY);
  const browser = await launch();
  const folder = process.argv[2];
  await Promise.all([
    testReplay(browser, server.url, { name: 'home', car: 'city65', folder }),
    testReplay(browser, server.url, { name: 'crash', car: 'truck64', hitsWall: true, folder }),
  ]);
  await browser.close();
  server.close();
  console.log(failures ? `${failures} failed` : 'all passed');
  process.exitCode = failures ? 1 : 0;
}

main();
