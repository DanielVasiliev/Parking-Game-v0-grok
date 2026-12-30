// What the player chose, and their best runs, kept in this browser.

import { chooseScenario, game, scenarioOf } from './state.js';

// Saved data is shared by everything on danielvasiliev.github.io, so this name differs from the one in
// the original Parking-Game-v0.
const KEY = 'parking-grok-sim';
const { car, weather, time } = game.scenario;

const settings = {
  pick: { car, weather, time },
  bests: {}, // see personal-bests.js
  mute: false,
  level: 'auto', // see LEVELS in graphics.js
  // or 'off', see frame-counter.js. Not "frameCounter": version 145 saved that as 'off' for everybody.
  fpsCounter: 'on',
  ...readSaved(),
};
settings.pick = { car, weather, time, ...settings.pick };
if (!scenarioOf(settings.pick.car)) {
  settings.pick.car = car; // a car from an older version
}

chooseScenario(settings.pick.car);

function readSaved() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}');
  } catch {
    return {}; // the browser keeps nothing, or something unreadable
  }
}

function saveSettings() {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // private browsing: the choice lasts until the page is closed
  }
}

export { settings, saveSettings };
