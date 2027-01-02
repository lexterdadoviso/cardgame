# Blackjack Master

An offline Android game that teaches perfect blackjack play and grades every decision you make.

**Install:** copy `dist/BlackjackMaster.apk` to an Android phone (7.0 or newer), open it, and allow installs from that source when asked.

## What's in it

- **Play**: you against the dealer, with up to four computer players. Each decision is graded A+ to F by what it costs on average, not by whether you won. With card counting on, bet sizes are graded too.
- **Coach**: at the table, tap Coach for a hint, then the rule, then the answer. Three levels: Guide me, When needed, Quiet. It fades as you learn a hand, points out repeated mistakes, and recaps every 20 hands. Hands it helps with don't count toward your grade.
- **Online table**: a second set of rules for the casino you're preparing for, including no hole card, doubling only on 9 to 11, and a shuffle every hand. Counting is off there. It is for practice beforehand, not for use during real-money play.
- **Readiness check**: 200 hands with no hints, 15 seconds each, that you can pause.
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

# Poker Trainer

A separate offline app that teaches Texas Hold'em and grades every decision. The code is in `poker/`.

**Install:** copy `dist/PokerTrainer.apk` to an Android phone (7.0 or newer) and open it.

- **Play**: Texas Hold'em against one opponent of three styles (tight, calling station, aggressive). Each decision is graded, with your chance of winning, the price you're getting and what each choice is worth. Tap Odds to see the numbers first; those decisions aren't graded.
- **Learn**: a course of 25 lessons in five levels, each with a three-question test and a check when you finish it, a 20-question final test, a list of poker words, and four drills (who wins, starting hands, odds and outs, call or fold).
- **Live**: a six-player cash game with real blinds, moving seats, side pots and a stack that carries over. On your turn, tap Coach for a hint, then the numbers, then the best play, or keep it always on. Decisions it helps with aren't graded.
- **Hands**: a starter chart of what to raise from each seat.
- **Report**: grades, drill scores and your costliest leaks.

Chips are pretend, and the app has no internet permission. It is for practice beforehand, not for use during real-money play.

## How poker grading works

`poker-engine.js` counts every way the board can finish against every hand the opponent could hold. Opponents follow fixed styles, so those hands are known exactly. River values are exact against them. Flop and turn values assume no more betting, so choices within 4% of the pot count as right (1.5% on the river). Opponents never re-raise, and the starting hand chart is a simple guide, not a solver's output.

At the live table, `poker-live.js` deals the rest of the hand 5,000 times, drawing each opponent's cards from what they could still hold, so its numbers can be a point or so off. Before the flop it follows a chart. Raises are capped at three a round.

| Grade | Average cost as a share of the pot |
|---|---|
| A+ | best play, or a near-tie |
| B | under 7% |
| C | 7% to 15% |
| D | 15% to 30% |
| F | over 30% |

# Both apps

## Build and test

Needs JDK 17+, Gradle 8.13+ and Android SDK 35 (`ANDROID_HOME` set).

```
gradle :app:assembleRelease      # Blackjack Master: app/build/outputs/apk/release/app-release.apk
gradle :poker:assembleRelease    # Poker Trainer: poker/build/outputs/apk/release/poker-release.apk
node --test test/engine.test.js test/poker.test.js test/poker-live.test.js test/poker-lessons.test.js
node --test test/ui.test.js test/poker-ui.test.js test/poker-live-ui.test.js test/poker-learn-ui.test.js      # needs Playwright
```

Each game is plain HTML, CSS and JavaScript in its own `src/main/assets`, shown by a small WebView activity. The two apps share no code at run time and install side by side. `app/sideload.keystore` is a public signing key so that new builds install over old ones. Use a private key before publishing to a store.
