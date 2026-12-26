# Blackjack Master

An offline Android game that teaches perfect blackjack play and grades every decision you make.

**Install:** copy `dist/BlackjackMaster.apk` to an Android phone (7.0 or newer), open it, and allow installs from that source when asked.

## What's in it

- **Play**: six-deck table with splits, doubles, surrender and insurance. Each decision is graded A+ to F by what it costs on average, not by whether you won.
- **Drill**: 20 quick hands, weighted toward the ones you miss.
- **Count**: Hi-Lo running count and true count practice.
- **Chart**: the full strategy chart. Tap a square for the reason, or switch to your own progress.
- **Report**: grades by category, costliest mistakes, and six goals from Beginner to Master.

Chips are pretend. The app has no ads, accounts or internet permission. Progress stays on the phone.

## How grading works

`engine.js` calculates the expected value of every option for each hand against a six-deck shoe. The tests check its best plays against the published six-deck charts for all four rule settings.

| Grade | Average cost per $100 bet |
|---|---|
| A+ | best play |
| B | under $2 |
| C | $2 to $6 |
| D | $6 to $15 |
| F | over $15 |

## Build and test

Needs JDK 17+, Gradle 8.13+ and Android SDK 35 (`ANDROID_HOME` set).

```
gradle :app:assembleRelease      # app/build/outputs/apk/release/app-release.apk
node --test test/engine.test.js
node --test test/ui.test.js      # needs Playwright
```

The game is plain HTML, CSS and JavaScript in `app/src/main/assets`, shown by a small WebView activity. `app/sideload.keystore` is a public signing key so that new builds install over old ones. Use a private key before publishing to a store.
