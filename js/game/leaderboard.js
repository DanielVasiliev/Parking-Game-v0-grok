// The shared top 10 on the cards: asks for a nickname after a drive, shows the list, and asks
// before a top 10 score is lost. score-service.js talks to the service.

import { CARS, TIMES, WEATHER } from '../driving/cars.js';
import { LONGEST_TEXT, fromText } from './recording.js';
import { watch } from './replay.js';
import { routeMark } from './route-mark.js';
import {
  PROBLEMS,
  askReplay,
  askTicket,
  askTop,
  boardOf,
  explain,
  postScore,
  proveHuman,
} from './score-service.js';
import { game, scenarioOf } from './state.js';

// Saved data is shared by everything on danielvasiliev.github.io, so this name differs from the one in
// the original Parking-Game-v0.
const KEY = 'parking-grok-board';
const PLACES = 10;

// Who plays on this device, kept in the browser. "best" is, for each board, the best
// run saved under the nickname used there last.
const me = { player: '', name: '', best: {}, ...readSaved() };
let ticket = null; // a promise of the signed start time of this drive
let latestOffer = 0;
let unsaved = null; // the last result, until it is saved or given up

function readSaved() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}');
  } catch {
    return {};
  }
}

function saveMe() {
  try {
    localStorage.setItem(KEY, JSON.stringify(me));
  } catch {
    // private browsing: the nickname lasts until the page is closed
  }
}

/** Makes an element. Nicknames only ever go in as text, never as HTML. */
function element(tag, settings = {}, ...inside) {
  const made = Object.assign(document.createElement(tag), settings);
  made.append(...inside);
  return made;
}

/** Whether this scenario has a leaderboard here. */
const on = (scenarioId) => !!boardOf(scenarioId);

// What a drive was driven with, as drawings on a field of 24 by 24.
const DEVICES = {
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2" /><path d="M11 18.500h2" />',
  tablet: '<rect x="4" y="2.5" width="16" height="19" rx="2" /><path d="M11 18.500h2" />',
  computer: '<rect x="3" y="4" width="18" height="12" rx="1.500" /><path d="M12 16v4M8 20h8" />',
};

/** The nickname, with a small picture of the device. Older scores have none. */
function nameAndDevice(name, device) {
  const cell = element('div', { className: 'who' }, element('b', { textContent: name }));
  if (Object.hasOwn(DEVICES, device ?? '')) {
    const icon = element('i', {
      className: 'device',
      innerHTML: `<svg viewBox="0 0 24 24" aria-hidden="true">${DEVICES[device]}</svg>`,
      title: `Driven on a ${device}`,
    });
    icon.setAttribute('role', 'img');
    icon.setAttribute('aria-label', `on a ${device}`);
    cell.append(icon);
  }

  return cell;
}

const TRIANGLE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>';

/** A button that shows the drive behind a score, or an empty place if there is nothing to show. */
function playButton({ name, score, replay, mark }) {
  // Older scores have no recording, and in some the streets were different.
  if (!replay || mark !== routeMark(game.scenario)) {
    return element('span');
  }

  const button = element('button', { type: 'button', className: 'play', innerHTML: TRIANGLE });
  button.setAttribute('aria-label', `Watch the drive of ${name}`);
  button.addEventListener('click', async (event) => {
    event.stopPropagation(); // the card would take it as Drive
    const list = button.closest('.top');
    list.querySelector('.note')?.remove();
    button.disabled = true;
    try {
      const { data, car, weather, light: time } = await askReplay(replay);
      if (!button.isConnected || game.mode === 'replay') {
        return; // gone on, or another one was quicker
      }

      const pick = { car, weather, time };
      if (scenarioOf(car) !== game.scenario || !WEATHER[weather] || !TIMES[time] || !CARS[car]) {
        throw new Error('replay');
      }

      watch({ recording: fromText(data), pick, title: `${name} · ${score}` });
    } catch (error) {
      const textContent = PROBLEMS[error.message] || 'This replay cannot be shown right now.';
      list.append(element('p', { className: 'note', role: 'status', textContent }));
    } finally {
      button.disabled = false;
    }
  });
  return button;
}

/** The top 10 as a list, with the player's own rank marked. */
function topList(top, rank) {
  if (!top.length) {
    return element('p', {
      className: 'note',
      textContent: 'No scores yet. Yours could be the first.',
    });
  }

  const titles = ['', 'Name', 'Time', 'Score', ''].map((textContent) =>
    element('span', { textContent }),
  );
  const head = element('div', { className: 'heads' }, ...titles);
  head.setAttribute('aria-hidden', 'true');
  const rows = top.map((entry, i) => {
    const { name, score, time, device } = entry;
    return element(
      'li',
      { className: i + 1 === rank ? 'me' : '' },
      element('span', { textContent: i + 1 }),
      nameAndDevice(name, device),
      element('span', { textContent: `${time.toFixed(1)} s` }),
      element('strong', { textContent: score }),
      playButton(entry),
    );
  });
  return element('div', { className: 'top' }, head, element('ol', {}, ...rows));
}

/** A drive begins. */
function start(scenarioId) {
  const board = boardOf(scenarioId);
  ticket = null;
  unsaved = null;
  if (!board) {
    return;
  }

  if (!me.player) {
    me.player = crypto.randomUUID();
    saveMe();
  }

  ticket = askTicket(board, me.player);
  ticket.catch(() => {}); // told when the score is posted
}

const isBetter = (a, b) => a.score > b.score || (a.score === b.score && a.time < b.time);

/** The place this result would take in the top 10, or null if it would not get in. */
async function placeOf(board, result) {
  const best = me.best[board];
  const isSameName = (best?.name ?? me.name) === me.name; // before version 170 it had no name
  if (best && isSameName && !isBetter(result, best)) {
    return null;
  }

  const top = await askTop(board);
  const place = top.filter((entry) => !isBetter(result, entry)).length + 1;
  return place <= PLACES ? place : null;
}

/** The form under the result: nickname, Post score, and a line that says how it went. */
function makeForm() {
  const name = element('input', {
    type: 'text',
    value: me.name,
    maxLength: 16,
    autocomplete: 'nickname',
    placeholder: 'Your nickname',
    enterKeyHint: 'send',
  });
  name.setAttribute('aria-label', 'Nickname for the top 10');
  const button = element('button', { type: 'submit', textContent: 'Post score' });
  const form = element('form', { className: 'post' }, name, button);
  const check = element('div', { className: 'check' }); // for the check that a person is playing
  const note = element('p', {
    className: 'note',
    textContent: 'Everyone can see the nickname, so leave out your real name.',
  });
  note.setAttribute('role', 'status');
  const part = element(
    'section',
    { className: 'board' },
    element('p', { className: 'call', textContent: 'Join the top 10' }),
    form,
    check,
    note,
  );
  // The card would take any other button as Drive.
  part.addEventListener('click', (event) => event.stopPropagation());
  return { part, form, name, button, check, note };
}

/** Puts the form on the result card. "result" is what the service needs to know of the run. */
function offer(card, scenarioId, result) {
  const board = boardOf(scenarioId);
  if (!board || !result.total) {
    return;
  }

  const thisOffer = ++latestOffer;
  const thisTicket = ticket;
  const { part, form, name, button, check, note } = makeForm();
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (button.disabled) {
      return;
    }

    const nickname = name.value.trim();
    if (nickname.length < 2) {
      note.textContent = PROBLEMS.name;
      name.focus();
      return;
    }

    name.blur();
    button.disabled = true;
    note.textContent = 'Posting…';
    try {
      const answer = await post(result, nickname, thisTicket, check);
      if (thisOffer === latestOffer) {
        remember(board, nickname, answer.best);
        part.replaceChildren(...rankAndList(answer, result.total));
      }
    } catch (error) {
      check.replaceChildren();
      note.textContent = explain(error);
      button.disabled = false;
    }
  });
  card.querySelector('.acts').before(part);
  unsaved = {
    part,
    button,
    total: result.total,
    place: placeOf(board, { score: result.total, time: result.time }).catch(() => null),
  };
}

async function post(result, name, ticketPromise, checkBox) {
  const { parts, time, car, weather, light, recording, device } = result;
  const isShort = recording?.length <= LONGEST_TEXT;
  return postScore({
    ticket: await ticketPromise,
    name,
    parts,
    time,
    car,
    weather,
    light,
    replay: isShort ? { data: recording, mark: routeMark(game.scenario) } : undefined,
    device,
    human: await proveHuman(checkBox),
  });
}

/** The score is saved. */
function remember(board, name, { score, time }) {
  me.name = name;
  me.best[board] = { name, score, time };
  saveMe();
  unsaved = null;
}

function rankAndList({ rank, best, top }, total) {
  const isOlderRun = best.score > total;
  const textContent = isOlderRun
    ? `You are number ${rank} with the best score of this nickname, ${best.score}.`
    : `You are number ${rank}.`;
  return [element('p', { textContent }), topList(top, rank)];
}

/**
 * Called when the player wants to go on from the result. If a top 10 score would be lost, asks
 * first, with the same nickname form as under the result. "goOn" runs once the score is saved or
 * given up, and never if the player closes the question to stay.
 */
async function leave(goOn) {
  if (!unsaved) {
    goOn();
    return;
  }

  const result = unsaved;
  const tooLong = new Promise((resolve) => setTimeout(resolve, 2000, null));
  const place = await Promise.race([result.place, tooLong]);
  if (result !== unsaved || document.querySelector('dialog[open]')) {
    return; // saved meanwhile, or tapped twice
  }

  if (!place) {
    unsaved = null;
    goOn();
    return;
  }

  askBeforeLeaving(result, place, goOn);
}

function askBeforeLeaving({ part, button, total }, place, goOn) {
  const home = element('span'); // marks where the form goes back to if the player stays
  const giveUp = element('button', { textContent: 'Leave without saving' });
  const question = element(
    'dialog',
    { className: 'unsaved' },
    element('h2', { textContent: "Your score isn't saved yet" }),
    element('p', { textContent: `${total} points would be number ${place} in the top 10.` }),
  );
  part.before(home);
  question.append(part, element('div', { className: 'acts' }, giveUp));
  question.setAttribute('aria-label', "Your score isn't saved yet");
  button.textContent = 'Save';

  let going = false;
  giveUp.addEventListener('click', () => {
    going = true;
    unsaved = null;
    question.close();
  });
  question.addEventListener('click', (event) => {
    if (event.target === question) {
      question.close(); // a tap beside the question: stay
    }
  });
  question.addEventListener('close', () => {
    button.textContent = 'Post score';
    home.replaceWith(part);
    question.remove();
    if (going || !unsaved) {
      goOn();
    }
  });
  // Once it is saved, the form shows the list, and there is nothing left to give up.
  new MutationObserver(() => {
    if (!unsaved) {
      giveUp.textContent = 'Continue';
      giveUp.className = 'go';
      question.querySelector('h2').textContent = 'Your score is saved';
      question.querySelector('h2 + p')?.remove();
    }
  }).observe(part, { childList: true });
  document.body.append(question);
  question.showModal();
}

/** The top 10 by itself, opened from the start screen. */
async function show(card, scenarioId, title) {
  const loading = element('p', { className: 'note', textContent: 'Loading…' });
  const spot = element('div', {}, loading);
  const back = element('button', { textContent: 'Back' });
  back.dataset.do = 'menu';
  card.replaceChildren(
    element('h1', { textContent: 'Top 10' }),
    element('p', { textContent: title }),
    spot,
    element('div', { className: 'acts' }, back),
  );
  try {
    spot.replaceChildren(topList(await askTop(boardOf(scenarioId))));
  } catch (error) {
    spot.replaceChildren(element('p', { textContent: explain(error) }));
  }
}

export { on, start, offer, leave, show };
