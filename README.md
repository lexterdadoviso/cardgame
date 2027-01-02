# Blackjack Master

An offline Android game that teaches perfect blackjack play and grades every decision you make.

**Install:** copy `dist/BlackjackMaster.apk` to an Android phone (7.0 or newer), open it, and allow installs from that source when asked.

## What's in it

- **Play**: you against the dealer, with up to four computer players. Each decision is graded A+ to F by what it costs on average, not by whether you won. With card counting on, bet sizes are graded too.
- **Coach**: at the table, tap Coach for a hint, then the rule, then the answer. Three levels: Guide me, When needed, Quiet. It fades as you learn a hand, points out repeated mistakes, and recaps every 20 hands. Hands it helps with don't count toward your grade.
- **Online table**: a second set of rules for the casino you're preparing for, including no hole card, doubling only on 9 to 11, and a shuffle every hand. Counting is off there. It is for practice beforehand, not for use during real-money play.
- **Readiness check**: 200 hands with no hints, 15 seconds each, that you can pause.
- **Live**: enter cards by hand. Every card is remembered until you restart the shoe, and the best move is worked out from the cards left. Results are recorded as wins, losses and ties. Nothing is read from the screen, and these hands don't affect your grade.
- **Learn**: six basic lessons, six advanced lessons on card counting, a 20-hand drill weighted toward the hands you miss, and a timed 50-hand final exam.
- **Count**: Hi-Lo running count and true count practice.
- **Chart**: the full strategy chart. Tap a square for the reason, or switch to your own progress.
- **Report**: grades by category and by day, costliest mistakes, practice streak, and nine goals from Beginner to Master.
- **Table rules**: 1, 2, 6 or 8 decks, 3:2 or 6:5 blackjack, soft 17, double after split, surrender. The chart and grades follow the rules you pick.

Chips are pretend. The app has no ads, accounts or internet permission. Progress stays on the phone.

## How grading works

`engine.js` calculates the expected value of every option for each hand under the chosen table rules. The tests check its best plays against published charts for one, two and six decks, and for six decks with no hole card. A few near-ties with one or two decks are pinned to the published play. Count-based plays use the standard six-deck Hi-Lo indexes, so they are approximate for one or two decks.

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
