// Talks to the match service in server/match.js, which pairs up two players and referees them.

import { clamp } from '../numbers.js';

// A public address, not a secret. With "url" empty, or on another site than "site", the game runs
// without online matches and shows nothing of them.
const SERVICE = {
  site: 'danielvasiliev.github.io',
  url: 'wss://parking-match-grok.parking-game-v0.workers.dev',
  ...window.MATCH_SERVICE,
};
const PROTOCOL = 2; // raise it here and in server/match.js when what they say to each other changes
const PING_EVERY = 10000; // milliseconds
const CLOCK_QUESTIONS = 7;
const CLOCK_PAUSE = 150; // milliseconds between two of them
const TRY_AGAIN = [300, 1000, 2000, 3000, 4000]; // milliseconds before each new attempt
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const CODE = /^[a-z0-9]{8}$/;

const isOn = () => Boolean(SERVICE.url) && SERVICE.site === location.hostname;

function connect(path, values = {}) {
  const query = new URLSearchParams({ protocol: PROTOCOL, ...values });
  return new WebSocket(`${SERVICE.url}${path}?${query}`);
}

function read(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null; // "pong"
  }
}

/** Codes of rooms are hard to guess, so nobody walks in on others. */
function newCode() {
  const chance = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(chance, (byte) => ALPHABET[byte % ALPHABET.length]).join('');
}

const linkTo = (code) => {
  const url = new URL(location.href);
  url.search = `?match=${code}`;
  url.hash = '';
  return url.href;
};

/** The code of the invitation this page was opened with, or null. */
function invitation() {
  const code = new URLSearchParams(location.search).get('match');
  return code && CODE.test(code) ? code : null;
}

/** A connection that comes back by itself until "close" is called or "tries" are used up. */
class Line {
  /** "open" makes a socket, "hear" gets each message, "fail" is called when there is no hope. */
  constructor({ open, hear, fail }) {
    Object.assign(this, { open, hear, fail, tries: 0, isClosed: false, socket: null });
    this.lookAgain = () => {
      const isDown = this.socket.readyState > WebSocket.OPEN;
      if (!document.hidden && isDown) {
        this.connect(); // another app was in front, and the phone cut the line
      }
    };

    document.addEventListener('visibilitychange', this.lookAgain);
    this.connect();
    this.pings = setInterval(() => this.send('ping'), PING_EVERY);
  }

  connect() {
    clearTimeout(this.waiting);
    const socket = this.open();
    this.socket = socket;
    socket.onmessage = ({ data }) => {
      this.tries = 0;
      const message = read(data);
      if (message && !this.isClosed) {
        this.hear(message);
      }
    };

    socket.onclose = () => {
      if (this.isClosed || socket !== this.socket) {
        return;
      }

      if (this.tries >= TRY_AGAIN.length) {
        this.close();
        this.fail();
      } else if (!document.hidden) {
        this.waiting = setTimeout(() => this.connect(), TRY_AGAIN[this.tries++]);
      }
    };
  }

  send(message) {
    if (this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(typeof message === 'string' ? message : JSON.stringify(message));
    }
  }

  close() {
    this.isClosed = true;
    clearInterval(this.pings);
    clearTimeout(this.waiting);
    document.removeEventListener('visibilitychange', this.lookAgain);
    this.socket.close(1000);
  }
}

/** The waiting room. "found" gets the code of the room when somebody else is there. */
function wait({ found, old, fail }) {
  const line = new Line({
    open: () => connect('/wait'),
    hear({ type, code }) {
      if (type === 'matched') {
        line.close();
        found(code);
      } else if (type === 'old') {
        line.close();
        old();
      }
    },
    fail,
  });
  return line;
}

/**
 * The room of one match. "on" has a function for each type of message, see server/match.js, "news"
 * for where the other car is, and "fail".
 */
class Room {
  constructor(code, on) {
    this.code = code;
    this.on = on;
    this.clock = { offset: 0, delay: Infinity }; // of the service, milliseconds ahead of ours
    const player = crypto.randomUUID(); // so that this phone can come back to its seat
    this.line = new Line({
      open: () => connect('/room', { code, player }),
      hear: (message) => this.hear(message),
      fail: on.fail,
    });
  }

  hear(message) {
    if (Array.isArray(message)) {
      this.on.news(message);
    } else if (message.type === 'clock') {
      this.setClock(message);
    } else {
      if (message.type === 'match') {
        this.askClock();
      }

      this.on[message.type]?.(message);
    }
  }

  /** Asks a few times: the quickest answer says best what time it is there. */
  askClock() {
    for (let i = 0; i < CLOCK_QUESTIONS; i++) {
      setTimeout(
        () => this.send({ type: 'clock', sent: Math.round(performance.now()) }),
        i * CLOCK_PAUSE,
      );
    }
  }

  setClock({ sent, now }) {
    const delay = performance.now() - sent;
    if (delay >= 0 && delay < this.clock.delay) {
      this.clock = { delay, offset: now + delay / 2 - performance.now() };
    }
  }

  /** What the clock of the service says, in milliseconds. */
  get now() {
    return performance.now() + this.clock.offset;
  }

  send(message) {
    this.line.send(message);
  }

  leave() {
    this.send({ type: 'leave' });
    this.line.close();
  }
}

/** How long the start of a match is away; never more than the service would allow. */
const secondsSince = (room, startsAt) => clamp((room.now - startsAt) / 1000, -10, 3600);

export { Room, invitation, isOn, linkTo, newCode, secondsSince, wait };
