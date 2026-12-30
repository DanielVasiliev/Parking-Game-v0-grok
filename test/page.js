// node test/page.js : plays the real page in a browser, as a player would: start, pedals, cameras,
// map, horn, parking, result.

import { REPOSITORY, launch, openGame, serve } from './support/browser.js';

let failures = 0;

function check(passed, text) {
  if (!passed) {
    failures++;
  }

  console.log((passed ? 'ok   ' : 'FAIL ') + text);
}

/**
 * Low graphics, because the test draws without a graphics card. And what version 145 saved for
 * everybody, which must not keep the FPS counter off.
 */
function chooseLowGraphics() {
  if (!localStorage.getItem('parking-grok-sim')) {
    localStorage.setItem('parking-grok-sim', JSON.stringify({ level: 'low', frameCounter: 'off' }));
  }
}

async function becomes(page, condition, argument) {
  try {
    await page.waitForFunction(condition, argument, { timeout: 60000 });
    return true;
  } catch {
    return false;
  }
}

const isVisible = (id) => !document.getElementById(id).hidden;
const isHidden = (id) => document.getElementById(id).hidden;

async function testFrameCounter(page) {
  const reading = () => /^\d+ FPS$/.test(document.getElementById('fps').textContent);
  const isOnAtFirst = await page.evaluate(isVisible, 'fps');
  await page.click('[data-do="settings"]');
  check(
    !(await page.textContent('#card .version')).includes('simple crashes'),
    'Settings opens, and the crash library is there',
  );
  check((await page.locator('#card .credit a').count()) > 5, 'with the credits');
  await page.click('[data-set="fpsCounter"][data-v="off"]');
  const goesOff = await page.evaluate(isHidden, 'fps');
  await page.click('[data-set="fpsCounter"][data-v="on"]');
  const isBuilding = await page.evaluate(() => window.game.busy);
  await page.click('[data-do="done"]');
  check(isOnAtFirst, 'the FPS counter is on at first');
  check(goesOff && !isBuilding, 'it can be switched off and on without a wait');
  check(await becomes(page, isVisible, 'fps'), 'it appears');
  check(await becomes(page, reading), 'and shows a number');
}

async function testChangelog(page) {
  const versions = () => document.querySelectorAll('.changes section').length;
  await page.click('[data-do="changelog"]');
  check(
    await becomes(page, () => document.querySelectorAll('.changes li').length > 10),
    'the changelog opens in the game',
  );
  const atFirst = await page.evaluate(versions);
  await page.click('.changes button');
  check((await page.evaluate(versions)) > atFirst + 100, 'and shows the older versions too');
  await page.click('[data-do="done"]');
}

async function testDriving(page) {
  await page.click('.go');
  check(await becomes(page, () => window.game.mode === 'drive'), 'the start button starts a run');
  check(await becomes(page, isVisible, 'controls'), 'the controls appear');

  await page.keyboard.down('ArrowUp');
  check(await becomes(page, () => window.game.car.speed > 1.5), 'the up arrow makes the car drive');
  check(
    await becomes(page, () => Number(document.getElementById('kmh').textContent) > 4),
    'the speedometer shows it',
  );
  await page.keyboard.up('ArrowUp');
  await page.keyboard.down(' ');
  check(await becomes(page, () => Math.abs(window.game.car.speed) < 0.1), 'the space bar stops it');
  await page.keyboard.up(' ');

  await page.keyboard.press('r');
  check(
    await becomes(page, () => document.getElementById('gear').textContent === 'R'),
    'R selects reverse',
  );
  await page.keyboard.press('r');
  await page.keyboard.press('p');
  check(
    (await page.textContent('#toast')) === 'You are not in the bay yet',
    'P is refused outside the bay',
  );
}

async function testButtons(page) {
  const cameraHeight = () =>
    page.evaluate(() => window.game.camera.position.y - window.game.car.position[1]);
  const low = await cameraHeight();
  await page.click('#cam');
  await page.click('#cam');
  await page.waitForTimeout(3000);
  check((await cameraHeight()) > low + 2, 'the camera button goes round to the high camera');

  await page.keyboard.press('m');
  check(await becomes(page, isVisible, 'chart'), 'M opens the map');
  const time = await page.evaluate(() => window.game.run.time + window.game.run.wait);
  await page.waitForTimeout(500);
  check(
    (await page.evaluate(() => window.game.run.time + window.game.run.wait)) === time,
    'time stands still meanwhile',
  );
  await page.click('#chart button');
  check(await becomes(page, isHidden, 'chart'), 'its button closes it');

  await page.dispatchEvent('#horn', 'pointerdown', { pointerId: 1 }).catch(() => {});
  await page.keyboard.down('h');
  check(
    await becomes(page, () => document.getElementById('horn').classList.contains('on')),
    'the horn sounds while H is held',
  );
  await page.keyboard.up('h');
}

async function testParking(page) {
  await becomes(page, () => window.game.run.go);
  await page.evaluate(() => {
    const { car, sc } = window.game;
    const { x, z, heading } = sc.bay;
    car.position = [x, car.world.ground(x, z) + car.spec.cgHeight, z];
    car.rotation = [0, Math.sin(-heading / 2), 0, Math.cos(-heading / 2)];
    car.velocity = [0, 0, 0];
    car.angularVelocity = [0, 0, 0];
  });
  const hint = () => document.querySelector('#gears [data-g="P"]').classList.contains('call');
  check(await becomes(page, hint), 'P lights up in the bay');
  await page.click('#gears [data-g="P"]');
  check(await becomes(page, () => window.game.mode === 'over'), 'P ends the run there');
  const total = Number.parseInt(await page.textContent('#total'), 10);
  check(total >= 40 && total <= 100, `the result card shows a score (${total})`);
  check((await page.locator('#card .row').count()) === 4, 'and four bars');
  const stat = (id) => page.textContent(`[data-stat="${id}"] dd`);
  const metres = Number.parseInt(await stat('distance'), 10);
  check(metres > 0 && metres < 100, `the numbers below them: ${metres} m driven`);
  check(Number.parseInt(await stat('fps'), 10) > 0, `${await stat('fps')} FPS on average`);
  check((await stat('city')) === '0 lire', 'and nothing broken in the city');
  const bests = await page.evaluate(
    () => Object.keys(JSON.parse(localStorage.getItem('parking-grok-sim')).bests).length,
  );
  check(bests === 1, 'the best run is kept in the browser');
}

async function testTimeLimit(page) {
  await page.click('#card .go');
  await becomes(page, () => window.game.mode === 'drive' && window.game.run.go);
  const jumpTo = (seconds) =>
    page.evaluate((left) => {
      window.game.run.time = window.game.sc.limit - left;
    }, seconds);
  const limit = await page.evaluate(() => window.game.sc.limit);
  check(limit === 300, 'a drive may last five minutes');
  await jumpTo(59);
  const isWarned = () => document.getElementById('toast').textContent === 'One minute left to park';
  check(await becomes(page, isWarned), 'a message comes one minute before the end');
  check(await page.evaluate(() => window.game.mode === 'drive'), 'and the drive goes on');
  await jumpTo(0.2);
  check(await becomes(page, () => window.game.mode === 'over'), 'then the time runs out');
  check((await page.textContent('#card h1')) === 'Time is up', 'the card says so');
  check(Number.parseInt(await page.textContent('#total'), 10) === 0, 'and gives no points');
}

async function testChoices(page) {
  await page.click('[data-do="menu"]');
  check(
    await becomes(page, () => window.game.mode === 'menu' && !window.game.busy),
    '"Change setup" goes back to the start screen',
  );
  const title = await page.textContent('#card h1');
  await page.click('[data-v="truck64"]');
  await page.click('[data-v="rain"]');
  await page.click('[data-v="night"]');
  check(
    await becomes(page, () => !window.game.busy && window.game.car.spec.threeWheels),
    'the pickup can be chosen, with rain and night',
  );
  check((await page.textContent('#card h1')) !== title, 'and brings its own job');
  await testHeadlights(page);
  await page.click('[data-do="settings"]');
  await page.click('[data-set="fpsCounter"][data-v="off"]');
  check(await becomes(page, isHidden, 'fps'), 'the FPS counter can be switched off');
}

/** From inside the nose they would light up the inside of the car. */
async function testHeadlights(page) {
  const areInFront = async () => {
    const { game } = await import('/js/game/state.js');
    return game.carModel.lamps.of('head').every(({ beam, mesh }) => {
      mesh.geometry.computeBoundingBox();
      return beam.position.z < mesh.geometry.boundingBox.min.z;
    });
  };

  for (const id of ['truck64', 'city65']) {
    await page.click(`[data-v="${id}"]`);
    await becomes(page, (car) => !window.game.busy && window.game.save.pick.car === car, id);
    check(await page.evaluate(areInFront), `${id}: the headlights shine from in front of the car`);
  }
}

async function main() {
  const server = await serve(REPOSITORY);
  const browser = await launch();
  const viewport = { width: 480, height: 640 };
  const { page, problems } = await openGame(browser, server.url, {
    viewport,
    prepare: chooseLowGraphics,
  });
  await testFrameCounter(page);
  await testChangelog(page);
  await testDriving(page);
  await testButtons(page);
  await testParking(page);
  await testTimeLimit(page);
  await testChoices(page);
  check(!problems.length, `no errors on the page ${problems.join(' | ')}`);
  await browser.close();
  server.close();
  console.log(failures ? `${failures} failed` : 'all passed');
  process.exitCode = failures ? 1 : 0;
}

main();
