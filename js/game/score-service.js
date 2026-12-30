// Talks to the score service in server/, which keeps the shared top 10.

// Public addresses, not secrets. With "url" empty the game runs without a leaderboard and shows
// nothing of it. The service answers only to "site", so other copies of the game hide the
// leaderboard too. "boards" names this version of each route. Change it here and in
// server/worker.js when the route or the scoring changes.
const SERVICE = {
  site: 'danielvasiliev.github.io',
  url: '', // off until this copy has its own score service and database
  sitekey: '0x4AAAAAAHEIVdYJOtSJ1Bci',
  boards: { home: 'home-2', delivery: 'delivery-2' },
  ...window.SCORE_SERVICE,
};
const LONGEST_WAIT = 12000; // milliseconds

// What the service or this file can answer instead of a result.
const PROBLEMS = {
  name: 'Use 2 to 16 letters or numbers for the nickname, and keep it friendly.',
  human: 'The check that you are a person did not go through. Try again.',
  ticket: 'This drive is too old to post. Drive again and post right after.',
  run: 'This result was not accepted.',
  replay: 'This replay is no longer in the top 10.',
  slow: 'Too many tries. Wait a minute and try again.',
};

/** The board of a scenario, or undefined if this copy of the game has no leaderboard. */
const boardOf = (scenarioId) =>
  SERVICE.url && SERVICE.site === location.hostname ? SERVICE.boards[scenarioId] : undefined;

async function ask(path, body) {
  let response;
  let answer;
  try {
    response = await fetch(SERVICE.url + path, {
      method: body ? 'POST' : 'GET',
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(LONGEST_WAIT),
    });
    answer = await response.json();
  } catch {
    throw new Error('away');
  }

  if (!response.ok) {
    throw new Error(answer.error);
  }

  return answer;
}

/** When a drive begins the service hands out a signed start time, which goes back with the score. */
const askTicket = async (board, player) => (await ask('/start', { board, player })).ticket;

const askTop = async (board) => (await ask(`/top?board=${board}`)).top;

/** A drive from the list: { data, car, weather, light }. */
const askReplay = (id) => ask(`/replay?id=${encodeURIComponent(id)}`);

/** Gives { rank, best, top }. */
const postScore = (result) => ask('/score', result);

/** What to tell the player about an error from this file. */
const explain = (error) =>
  PROBLEMS[error.message] || 'The leaderboard cannot be reached right now. Try again in a moment.';

// ---------- the check that a person is playing, by Cloudflare Turnstile
let turnstile; // a promise of its library

function loadTurnstile() {
  turnstile ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.onload = () => resolve(window.turnstile);
    script.onerror = () => {
      turnstile = null; // try again next time
      script.remove();
      reject(new Error('away'));
    };

    document.head.append(script);
  });
  return turnstile;
}

/** Runs the check inside "box" and gives the proof the service wants. Mostly nobody sees it. */
async function proveHuman(box) {
  const library = await loadTurnstile();
  const spot = document.createElement('div');
  box.replaceChildren(spot);
  return new Promise((resolve, reject) => {
    const fail = () => reject(new Error('human'));
    library.render(spot, {
      sitekey: SERVICE.sitekey,
      action: 'score',
      theme: 'dark',
      size: 'flexible',
      appearance: 'interaction-only',
      callback: resolve,
      'error-callback': () => {
        fail();
        return true; // handled here, no message in the console
      },
      'timeout-callback': fail,
      'unsupported-callback': fail,
    });
  });
}

export { PROBLEMS, askReplay, askTicket, askTop, boardOf, explain, postScore, proveHuman };
