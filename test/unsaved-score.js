// node test/unsaved-score.js : a top 10 score is not lost when the player drives on without saving it.
// Plays the real page against a pretend score service.

import { REPOSITORY, launch, openGame, serve } from './support/browser.js';

const SERVICE = 'https://scores.test';
const START_TIME = 50; // seconds of driving, enough for full time points
let failures = 0;

function check(passed, text) {
  if (!passed) {
    failures++;
  }

  console.log((passed ? 'ok   ' : 'FAIL ') + text);
}

/** A score service that keeps its list in memory. */
function pretendService(scores) {
  const top = scores.map((score, i) => ({ name: `Player ${i + 1}`, score, time: 45 }));
  const posts = [];
  const answers = {
    '/start': () => ({ ticket: 'ticket' }),
    '/top': () => ({ top }),
    '/score': (request) => {
      const { name, parts, time } = JSON.parse(request.postData());
      const score = parts.park + parts.clean + parts.time + parts.smooth;
      const best = { name, score, time };
      posts.push(best);
      return { rank: 1, best, top: [best, ...top].slice(0, 10) };
    },
  };
  const online = (address, request) => {
    if (address.includes('turnstile')) {
      const body = "window.turnstile = { render: (box, options) => options.callback('human') };";
      return { contentType: 'text/javascript', body };
    }

    if (!address.startsWith(SERVICE)) {
      return null;
    }

    const answer = answers[new URL(address).pathname](request);
    return { json: answer, headers: { 'Access-Control-Allow-Origin': '*' } };
  };

  return { online, posts };
}

function usePretendService(service) {
  localStorage.setItem('parking-grok-sim', JSON.stringify({ level: 'low' }));
  window.SCORE_SERVICE = { site: '127.0.0.1', url: service };
}

/** Starts a drive, puts the car in the bay and ends the run there. */
async function finishDrive(page) {
  await page.waitForFunction(() => window.game.mode === 'drive' && !window.game.busy);
  await page.evaluate((time) => {
    const { car, run, sc, end } = window.game;
    const { x, z, heading } = sc.bay;
    car.position = [x, car.world.ground(x, z) + car.spec.cgHeight, z];
    car.rotation = [0, Math.sin(-heading / 2), 0, Math.cos(-heading / 2)];
    run.time = time;
    run.finished = true;
    end();
  }, START_TIME);
}

/**
 * The same, and waits for the top 10. The game asks for it to know whether the score belongs there,
 * and goes on without a question when the answer takes longer than 2 seconds.
 */
async function finishDriveAndWait(page) {
  const answer = page.waitForResponse((response) => response.url().includes('/top'));
  await finishDrive(page);
  await (await answer).finished();
}

const isDriving = () => window.game.mode === 'drive';
const question = 'dialog[open]';

async function testHighScore(browser, url, picture) {
  const { online, posts } = pretendService([90, 80, 70]);
  const viewport = { width: 412, height: 892 };
  const prepare = `(${usePretendService})(${JSON.stringify(SERVICE)})`;
  const game = await openGame(browser, url, {
    viewport,
    sharpness: picture ? 2 : 1,
    prepare,
    online,
  });
  const { page } = game;

  await page.click('.go');
  await finishDriveAndWait(page);
  await page.click('#card .go');
  await page.waitForSelector(question);
  const text = await page.innerText(question);
  check(
    text.includes("Your score isn't saved yet"),
    '"Again" with an unsaved top 10 score asks first',
  );
  check(text.includes('would be number 1 in the top 10'), 'and says which place it would take');
  if (picture) {
    await page.waitForTimeout(500);
    await page.screenshot({ path: picture, type: 'jpeg', quality: 88 });
  }

  await page.keyboard.press('Escape');
  await page.waitForSelector('#card .post');
  check(!(await page.$('dialog')), 'closing the question goes back to the result');
  await page.click('#card [data-do="menu"]');
  await page.waitForSelector(question);
  check(true, '"Change setup" asks too');

  await page.fill(`${question} input`, 'Maria');
  await page.click(`${question} button[type="submit"]`);
  await page.waitForSelector(`${question} .top .me`);
  check(posts.length === 1 && posts[0].name === 'Maria', 'the score is saved under the nickname');
  await page.click(`${question} .go`);
  await page.waitForFunction(() => window.game.mode === 'menu' && !window.game.busy);
  check(!(await page.$('dialog')), 'then the start screen comes');

  await page.click('.go');
  await finishDrive(page);
  check((await page.inputValue('.post input')) === 'Maria', 'the nickname is there the next time');
  await page.click('#card .go');
  await page.waitForFunction(isDriving);
  check(!(await page.$('dialog')), 'no question when a score as good is saved already');
  check(!game.problems.length, `no errors on the page ${game.problems.join(' | ')}`);
  await game.close();
}

async function testGivingUp(browser, url) {
  const { online, posts } = pretendService([90, 80, 70]);
  const prepare = `(${usePretendService})(${JSON.stringify(SERVICE)})`;
  const game = await openGame(browser, url, { prepare, online });
  const { page } = game;
  await page.click('.go');
  await finishDriveAndWait(page);
  await page.click('#card .go');
  await page.click(`${question} >> text=Leave without saving`);
  await page.waitForFunction(isDriving);
  check(!posts.length, '"Leave without saving" drives on and saves nothing');
  await game.close();
}

async function testLowScore(browser, url) {
  const { online } = pretendService(Array(10).fill(100));
  const prepare = `(${usePretendService})(${JSON.stringify(SERVICE)})`;
  const game = await openGame(browser, url, { prepare, online });
  const { page } = game;
  await page.click('.go');
  await finishDriveAndWait(page);
  await page.click('#card .go');
  await page.waitForFunction(isDriving);
  check(!(await page.$('dialog')), 'no question for a score below the top 10');
  await game.close();
}

async function main() {
  const server = await serve(REPOSITORY);
  const browser = await launch();
  const picture = process.argv[2];
  await Promise.all([
    testHighScore(browser, server.url, picture),
    testGivingUp(browser, server.url),
    testLowScore(browser, server.url),
  ]);
  await browser.close();
  server.close();
  console.log(failures ? `${failures} failed` : 'all passed');
  process.exitCode = failures ? 1 : 0;
}

main();
