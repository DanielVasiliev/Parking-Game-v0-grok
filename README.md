# Parking game

[![Latest version](docs/version.svg)](https://github.com/DanielVasiliev/Parking-Game-v0-grok/releases)

Built exclusively through the Claude Code app with Claude Opus 5.6, in 4 days (December 26 to 29, 2026), with at most 6 agents
working on the game in parallel. 854 million tokens so far.

**Play it: <https://danielvasiliev.github.io/Parking-Game-v0-grok/>**

Latest updates:

<!-- latest: written by tools/version.sh from CHANGELOG.md -->

- Own top 10 and online match
- Mail vans
- Electricians on a lift truck
- Gas station workers, lanes and electric cables
- Football ground in the slums

<!-- /latest -->

A 3D driving and parking game that runs in the browser, on phones and computers. Each car has a job of its own:

- **Home from work**, in a small runabout: up the winding alley, past the church, and into the marked spot on the small square at home.
- **Morning round**, in a grocer's three-wheeled pickup with loose boxes in the back: along the main street, round by the wine shop, and up to the kerb in front of a shop on the market square.

Both start at the red light and take about a minute, at four times of day and in clear weather, fog, rain or snow. It runs smoothly on a Pixel 11.

Every feature is listed in [FEATURES.md](FEATURES.md).

Each run is scored from 0 to 100: parking 40, clean driving 30, time 20 (full points under 60 seconds) and a smooth ride 10.
The game keeps your best run for each car, time of day and weather in your own browser.

Plain JavaScript modules, no build step. [Three.js](https://threejs.org) r159 draws the picture (loaded from a CDN, so the page needs
the internet) and [Rapier](https://rapier.rs) moves things that are hit (in `lib/`). Car physics, traffic and people are our own.

## The town

![Map of the town seen from above: an irregular old town with a main street from west to east, a church hill, an upper town, a market, workshops and a station, and two routes from the red light: one up a winding alley and past the church to a small square, the other along the main street to the market](docs/map.png)

An old town without a plan: the streets follow the hills and the old edge of the town, no two blocks are alike, and nearly every
street leads back into another. One main street crosses it and goes on out of town, but it is closed at both ends. Narrow alleys are for people on foot, but a small car fits through,
and one street is a staircase that you can drive.

- **Along the main street:** the start, most of the shops, the theatre with the police station beside it, and a square with the tax office, a gas station and
  a bank, where people are protesting
- **Western end:** the last stop of a tram line, where the main street is dug up
- **Church hill:** a winding alley under an arch leads up to the church and its square
- **Upper town:** quiet streets behind the church, the fountain with a restaurant and its terrace, and the small square with the
  medical center where the run ends
- **Market:** rows of stalls with food shops and the fire station around them, the main street in a bow round it, and a wide street down to the station
- **Workshops:** garages, a tire shop, a carpenter and a blacksmith
- **The poor south:** shacks and tenements, and a small football ground where youths practice

The marked routes are 310 and 285 meters long. You can also ignore them and drive around the whole town: a run is lost if you have not parked after
5 minutes. Other cars, scooters and people on foot go about their day, and a parking officer rides in to write a ticket. The map
button opens the town with your car on it.

How many shops, homes, people, cars, potholes and cats there are: [the town in numbers](docs/STATS.md), a page of tables for nerds.

The map is drawn from the game's own street data with `node tools/map.js` (needs `npm install playwright` for the picture). The
streets and squares are written down in `js/town/street-plan.js`. After changing it, run `npm install polygon-clipping` once and then
`node tools/blocks.js`, which cuts the houses out between the streets and writes `js/town/house-blocks.js`. Then draw the map again,
and run `node tools/stats.js` (after `npm install`) to count the town again.

## Run it

You need any small web server, because browsers do not load the models from a file opened directly. From this folder:

    python3 -m http.server 8000        # or: npx serve -l 8000

Then open <http://localhost:8000>. To play on a phone in the same Wi-Fi, open `http://<your computer's address>:8000` there.
Edit a file and reload the page to see the change. Every update of the `main` branch goes to the live site by itself.

| | Keyboard | Touch |
|---|---|---|
| Accelerate, brake | arrow up, arrow down (or W, S) | pedals |
| Steer | arrow left, arrow right (or A, D) | turn the wheel |
| Reverse and back to drive | R (up to 10 km/h) | R, D |
| Park, which ends the run | P | P |
| Camera | C | camera button |
| Hand gesture at whoever is in front (two take turns) | G | 🤌🏼 button |
| Horn, for as long as it is held (people do not like it) | H | Horn button |

## Change it

Start with [the guide](docs/GUIDE.md): how the game fits together, which rules keep it working, and where to change what.

Before you commit a change, let the formatter lay the code out (after `npm install` once):

    npm run format      # one statement per line, lines of up to 100 characters
    npm run lint        # says what is laid out differently, and finds unused and misspelled names

## Test it

The tests need [Node.js](https://nodejs.org) 22 or later and nothing else. They print what they check and stop with an error if
something is wrong. Each takes from a few seconds to a few minutes.

    node test/drive.js        # physics, then every car in every weather along the route
    node test/crash.js        # parked cars, pots and scooters after a hit
    node test/damage.js       # what crashes do to the car: levels, dents, and that it drives the same
    node test/stats.js        # the numbers under the score: distance, frights, damage in lire
    node test/elbow.js        # the driver's left arm lies in the window and helps in tight turns
    node test/seat-look.js    # the view from the driver's seat follows the steering wheel gently, but not small turns of it
    node test/jolt.js         # how the driver is thrown about in a crash
    node test/traffic.js      # do people notice cars, do other cars get out of a jam
    node test/people.js 1     # people who are hit fall, are driven over and get up again
    node test/people.js 2     # the same, second half
    node test/town.js         # errands, road works, flags and the parking officer's timing
    node test/bests.js        # which of your runs are kept as your best
    node test/lights.js       # yellow beside green before red, and never green for both streets
    node test/road-markings.js  # stop lines are where cars stop, crossings lead somewhere, lines end before side streets
    node test/signals.js      # who blinks when, and that a bend in the street is not a turn
    node test/horn.js         # what your horn does to people and to other drivers
    node test/disbelief.js    # people who see a crash walk away, look back and make gestures, then go on as before
    node test/making-room.js  # people back off to the walls as the car comes closer, and take fright when it nearly hits them
    node test/hanging-on.js   # some with a barred window close by hang on to it, the car goes by below, and they climb down
    node test/toasts.js       # glasses meet, and nobody drinks in the rain
    node test/rally.js        # call and answer, signs in both hands, back to their places after a fall
    node test/signs.js        # every direction sign points the right way
    node test/deliveries.js   # delivery trucks beside shops block nobody, and older replays go without them
    node test/mail-vans.js    # mail vans stop at the curb, the postmen bring the mail, and nobody is in anybody's way
    node test/road-sides.js   # people walk at the sides of the streets and move over early for the car
    node test/way-back.js     # off the marked route, a way leads to the bay from every street
    node test/gesture.js      # the hand gesture works in every weather
    node test/scooter.js      # parked scooters tip, slide, bend and can be driven over
    node test/cargo.js        # the boxes on the pickup slide; only the top one can fall off
    node test/bells.js        # the church bell strikes the hour, and the scaffolding is in nobody's way
    node test/motor.js        # the engine recordings: in step, even, and wide enough for every speed
    node test/comings.js      # people go in and out at house doors near you, and nobody vanishes in plain view
    node test/sills.js        # women at the windows: how often, where, and in which weather
    node test/night.js        # at night the shops are shut and nobody goes in, except where people eat and drink
    node test/shop-workers.js # who works in a shop has work to do, and the hands get to it
    node test/recording.js    # a recorded drive can be saved as text and driven again
    node test/ambience.js     # the background of the city: hour, weather, market, fountain
    node test/voices.js       # voices: men and women for every occasion, echo, walls in between
    node test/recorded-drives.js  # every drive goes exactly as it did when it was recorded

All of them at once: `sh test/all.sh`

`test/recorded/drives.json` holds one drive for each car and weather, move by move. If you meant to change how things drive,
or how traffic and people behave, record them anew with `node test/recorded-drives.js --record`. If you did not, look for what
your change disturbed: an extra throw of the dice is enough.

Seven more tests open the real page in a browser. They need `npm install` and `npx playwright install chromium` once:

    node test/page.js             # plays a run with keys and buttons, from the start screen to the score
    node test/open-doors.js       # house, hut and shop doors open and shut in the picture
    node test/misty-air.js        # beams of light and mist, in the weather they belong to
    node test/unsaved-score.js    # asks before a top 10 score is lost
    node test/replay.js           # watches a replay and compares it with the drive
    node test/top-ten-replays.js  # posts a drive and watches it from the top 10
    node test/compare.js          # after tidying up: is the game still the same as on main?

The last one plays four scenes in both versions and compares every shape in the town, every movement and sound, and
pictures, which it keeps so that you can look at them. Name another version to compare with that one:
`node test/compare.js v86`. It takes a few minutes, because it draws without a graphics card.

## Replays

Each drive is recorded (`js/game/recording.js`): the seed of the dice that traffic and people used, and pedals and wheel sixty times
a second. A replay (`js/game/replay.js`) builds the town with the same dice and gives the car the same controls, so everything
happens again exactly as it did. The recording also says where the car was, fifteen times a second. In a browser that rounds
differently, or after a change to how cars drive, this brings the car back to its line, but the people beside it may do something
else. A minute takes about 10 KB. `js/game/film-cameras.js` looks for places to film from.

## Apart from the original

This game began as a copy of [Parking-Game-v0](https://github.com/DanielVasiliev/Parking-Game-v0) and shares nothing with it while it
runs. At Cloudflare it has the database and Worker `parking-scores-grok`, the Worker `parking-match-grok` and a Turnstile key of its own.
Both games are served from danielvasiliev.github.io, where browsers keep saved data together, so settings, best runs and the nickname
are saved under other names here (`KEY` in `js/game/settings.js` and `js/game/leaderboard.js`). When code is copied over from the original,
keep these names and addresses and the two `wrangler.jsonc` files as they are.

## The shared top 10

GitHub Pages only serves files, so scores live in a small [Cloudflare Worker](https://developers.cloudflare.com/workers/) with a
D1 database: `server/worker.js` and `server/schema.sql`. It keeps the best run of each nickname a player uses and checks that a result
is possible: a signed start time, points that fit the driving time, and Turnstile's check for robots. A browser game cannot rule
out cheating completely. The drives of the ten best runs on each board are kept too, for the replays.
`js/game/route-mark.js` notices when the streets on the way have changed, and the game then hides older replays by itself. Test it with `cd server && npm install && npm test`.

The service's address and the public Turnstile key are at the top of `js/game/score-service.js`. With an empty address the game hides the
top 10. The two secrets, `TICKET_KEY` and `TURNSTILE_SECRET`, are stored at Cloudflare and never in this repository.
**When the route or the scoring changes**, add a new board in `server/worker.js` (with its `par`, `limit` and `fastest` time), put
the worker online again, then name the new board in `js/game/score-service.js`. Old and new scores then stay apart.

## The online match

`js/game/match.js` is the match as the player sees it and `js/game/match-service.js` its connection. Each phone runs the whole game.
Both throw the same dice and count the same seconds, and ten times a second each tells the other where its car is.
`js/driving/rival-car.js` drives that car in the other town, so people, traffic and loose things react to both. News of the other
car comes about a tenth of a second late, so what happens near a car can turn out differently on the two phones.
`js/traffic/same-town.js` puts that right: for everybody and everything, the phone whose car is nearest decides, and the other one
takes over where they are and what they are doing.

`server/match.js` is a second Cloudflare Worker, apart from the scores. It has a waiting room and one room for each pair, passes the
messages on and says who has won. It keeps no names, and nothing of a match after it is over. **When the parking bay of the small
car moves**, change `BAY` there and put the worker online again (`server/match.wrangler.jsonc` has its settings); the test notices.

    cd server && node test/match.js             # the service: pairs, invitations, photo finish, broken lines
    node test/rival.js calm                     # two towns side by side: do they stay alike? Also "wild", "crash" and "nonsense"
    node server/test/two-phones.js match        # a whole match between two real pages. Also "invitation"

## Version number

Settings, on the start screen, shows how many commits the game has had. GitHub Pages counts them at each update. Before a commit, run
`sh tools/version.sh next` so that a copy run from the files shows the same number.

Each version has a section in `CHANGELOG.md`, and `sh tools/release.sh check` says whether the one you are about to commit has it.
Once the change is on `main`, GitHub makes the release, and the badge at the top of this page comes with it: `tools/version.sh` draws it.

The lines under the badge about how the game was built are written by hand, with the date of the last count. The number adds up all the Claude
conversations behind the game: text read, text written, and the earlier text that is read again at every step, which is most of it.

## Package it

    sh tools/package.sh

This writes `dist/parking-game.zip` with only what the game needs. Unpack it on any static web host (itch.io, GitHub Pages,
Netlify, your own server) with `index.html` at the top. Nothing runs on the server.

## Where things are

[The guide](docs/GUIDE.md) says where to go for the most common changes.

`js/game/game.js` is where it starts. Each file names the ones it uses at its top. The folders `driving`, `traffic` and `town`
know nothing of pictures, so the tests can run them without a browser.

| Folder in `js/` | What is in it |
|---|---|
| `game/` | the game itself. `game.js` starts it and runs the main loop, `state.js` holds what is going on, `build-town.js` puts everything in place, `drive.js` moves it, `draw.js` shows it. Also the controls, cameras, instruments, start screen and result card, the score, the replays, the shared top 10, the online match and the map |
| `driving/` | the cars, weather and times of day (`cars.js`), how a car drives (`vehicle.js`, `engine.js`), what happens after a hit (`crash.js` and the `crash-` files; `simple-sliding.js` until the crash library has loaded), loose boxes, spilt goods, how the driver is thrown about |
| `traffic/` | other drivers and the rules of the street: `traffic.js` runs all of it, `rider.js` is one driver, `detour.js` gets round what is in the way, `horns.js`, `turn-signals.js`, the parking officer, the railcar |
| `people/` | `person.js` says what is known of somebody; `reactions.js`, `making-room.js` and `disbelief.js` are what cars do to them, `errands.js` where they are going, `standing.js` and the files it names their poses, `falling.js` the rag doll; `crowd.js` draws everyone. Also the driver and the driver's gestures, who goes in and out of houses, the women at the windows |
| `town/` | the town as plain data: the streets (`street-plan.js`), the houses between them (`house-blocks.js`, made by `tools/blocks.js`), what stands and moves in it (`town.js` puts it together from `town-things.js`, `town-people.js`, `driving-lines.js` and others), where people go in (`doors.js`), and what follows from that: `city.js` puts together the ground (`ground.js`), the walls, what a car can hit (`obstacles.js`) and the shortest ways (`street-net.js`) |
| `scenery/` | builds the town you see. `town-view.js` calls the others: the houses (`houses/`), the shops with all that is in them (`shops/`), the special buildings and the train (`landmarks/`), the police, fire station and medical center (`public-buildings/`), the gas station (`gas-station/`), the tram (`tram/`), the hydrants, mailboxes and phone booths (`street-services/`), the football ground (`training-ground/`), the market, plants, water |
| `picture/` | materials and light, reflections, the film look, the cars' bodies, smoke and splashes, and what can be left out because it is hidden |
| `sound/` | `sound.js` is what the game calls; `audio.js` has what all sounds share. One file for each kind: the engine, noises (tyres, road, rain, knocks), thumps, horns, voices, the railway, the church bell, the city in the background. `hearing.js` is what the street does to a sound |

| Other folders | |
|---|---|
| `server/` | the two small online services: `worker.js` keeps the shared top 10, `match.js` runs the online matches |
| `test/` | the tests; `test/support/` has what several of them use |
| `tools/` | scripts that made the models, textures and voices. Only needed to make new ones |

## License

The game's own code, town, maps, films and the models made for it are under the
[PolyForm Noncommercial License 1.0.0](LICENSE.md). In short (the license itself is what counts):

- **You may** play, copy, change and share it for any noncommercial purpose, such as a hobby, study or teaching.
- **You may not** make money with it. For that, ask first.
- **You must give credit.** Whoever gets a copy from you, changed or not, must also get the license, or a link to it, and this line:

      Required Notice: Copyright 2026 Daniel Vasiliev (https://github.com/DanielVasiliev/Parking-Game-v0)

  If you put your own version online, please also name Daniel Vasiliev and link to this repository where players can see it.

**What others made is not covered** and keeps its own terms, which also allow commercial use:

| What | Terms | Credit |
|---|---|---|
| Model of the small car, by Parsa Farvadian | CC BY 4.0 | required |
| Voices from Emozionalmente and the Multilingual Spoken Words Corpus, two cries by klankbeeld and AderuMoro | CC BY 4.0 | required |
| Voices from EmoGator, by Fred Buhl | Apache 2.0 | keep the license with them |
| Rapier, the crash library in `lib/` | Apache 2.0 | keep the license with it |
| People, street and wall textures, all other recordings | CC0 (public domain) | not needed |

Three.js (MIT) and the typeface Jost (SIL Open Font License) are loaded from the internet and are not in this repository.

Keep the credits in Settings, on the start screen: the licenses above ask for them. Authors, links and what was changed:
[models](models/SOURCES.md), [textures](textures/SOURCES.md), [sounds](sounds/SOURCES.md), [libraries](lib/README.md).
