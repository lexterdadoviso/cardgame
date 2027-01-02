/* The poker course. Plain data, checked by test/poker-lessons.test.js.
   Page: [heading, text, cards]. Cards: "Label:cards" groups split by ";". A last "=" names your best hand,
   and "==" names both players' hands. The first group (two for "==") is private cards, the rest the board.
   Question: [question, right answer, wrong answers, why, cards]. The app shuffles the answers. */
(function (root) {
  'use strict';
  var LEVELS = [
    { t: 'The basics', s: 'Rules, hand rankings and seats', l: [
      { id: 'rounds', t: 'How a hand works', s: 'Cards, betting rounds and blinds', d: 'win', p: [
        ['Make the best five cards', 'You get two cards of your own, called <b>hole cards</b>. Five more go face up for everyone. Your hand is the best five of those seven. You can use both of your cards, one, or none.', 'You:Ah Kh;Board:Kd 9s 4h 2c Jd;='],
        ['The blinds come first', 'The two players left of the dealer button must bet before seeing cards: the <b>small blind</b> and the <b>big blind</b>. At a $1/$2 table that’s $1 and $2. Without blinds, everyone could wait for aces.', 'You:7s 2d'],
        ['Four rounds of betting', '<ol class="lst"><li><b>Before the flop:</b> you have only your two cards.</li><li><b>Flop:</b> three shared cards.</li><li><b>Turn:</b> a fourth card.</li><li><b>River:</b> the fifth and last card.</li></ol>', 'Flop:Kd 9s 4h;Turn:2c;River:Jd'],
        ['Two ways to win', 'Show the best hand after the river, called a <b>showdown</b>. Or bet, and have everyone else fold. Many pots end without a showdown, so the best hand doesn’t always win.', 'You:Jc Tc'],
        ['A full example', 'You raise to $6 with ace-king and the big blind calls. The pot is $13, including the small blind’s dollar. The flop brings a king. They check, you bet $7, they call. You both check the turn. On the river you bet $14 and they fold. You win without showing.', 'You:Ah Kh;Flop:Kd 9s 4h;Turn:2c;River:Jd;=']], q: [
        ['How many of your own two cards must you use?', 'Both, one or none', ['Always both', 'At least one'], 'Your hand is simply the best five cards out of all seven.'],
        ['Why are there blinds?', 'So there’s always something to win', ['To pay the dealer', 'To punish bad players'], 'They give every hand a starting pot worth fighting for.'],
        ['You bet and everyone folds. What happens?', 'You win the pot without showing', ['You must show your cards', 'The pot carries over to the next hand'], 'When everyone else folds, the pot is yours and your cards can stay hidden.']] },
      { id: 'ranks', t: 'Which hand beats which', s: 'The nine hands and how ties break', d: 'win', p: [
        ['The ranking, best first', '<ol class="lst"><li>Straight flush: five in a row, one suit</li><li>Four of a kind</li><li>Full house: three plus a pair</li><li>Flush: five of one suit</li><li>Straight: five in a row</li><li>Three of a kind</li><li>Two pair</li><li>One pair</li><li>High card</li></ol>', 'Best of all:Ts Js Qs Ks As'],
        ['Straights and the ace', 'An ace can be high (10-J-Q-K-A) or low (A-2-3-4-5). It can’t go around the corner, so Q-K-A-2-3 isn’t a straight.', 'You:As 4d;Board:2c 3h 5s Kd 9c;='],
        ['Flush beats straight', 'New players often mix these up. Five cards of one suit are rarer than five in a row, so the flush wins.', 'Hand 1:Ah 7h;Hand 2:Jc Ts;Board:Qh 9h 8h 2d Kc;=='],
        ['Kickers break ties', 'With the same pair, the highest side card decides. It’s called the <b>kicker</b>. Here both have a pair of aces, and the king beats the jack.', 'Hand 1:As Kd;Hand 2:Ac Jh;Board:Ah 9c 5d 3s 8h;=='],
        ['When the pot is split', 'Only five cards count. If both players’ best five match, they split the pot. Suits never break a tie.', 'Hand 1:As 3d;Hand 2:Ac 2h;Board:Ah Kc Qd 9s 8h;==']], q: [
        ['Which wins?', 'Hand 1', ['Hand 2', 'Split pot'], 'A flush beats a straight.', 'Hand 1:5d 4d;Hand 2:Jh Td;Board:Ad 9d 8d Qs 2c'],
        ['Which wins?', 'Split pot', ['Hand 1', 'Hand 2'], 'Both play ace, ace, king, queen, jack. The nine and the four don’t count.', 'Hand 1:As 9d;Hand 2:Ac 4h;Board:Ah Kc Qd Js 8h'],
        ['Which wins?', 'Hand 2', ['Hand 1', 'Split pot'], 'Three sevens and two nines is a full house, which beats an ace-high flush.', 'Hand 1:As Ks;Hand 2:7h 7d;Board:7s 9s 4s 9c 2d']] },
      { id: 'board', t: 'Reading the board', s: 'Spot what’s possible before you bet', d: 'win', p: [
        ['Ask what beats you', 'Each time a card lands, ask two things. What’s my best hand? What better hands are possible? Doing this every time prevents most expensive surprises.', 'You:Kc Kd;Board:Ks 8h 7h 6h 2c;='],
        ['Three of a suit', 'A flush is possible once the board has three cards of one suit. With four of a suit, anyone holding just one more has it.', 'Board:Qh 9h 4h 2s 7h'],
        ['Cards close together', 'Three cards within five ranks allow a straight. Here 10-6 and 6-5 already have one, and so does J-10.', 'Board:9c 8d 7s'],
        ['A paired board', 'Full houses and four of a kind need a pair on the board. If the board pairs when you have a straight or flush, slow down if you face big bets.', 'You:Ah Jh;Board:Kh 9h 4h Ks 4c;='],
        ['When your hand shrinks', 'You had fives and fours, ahead of aces. Then the board paired kings. Now everyone has a pair of kings, your fours don’t count, and aces win. That’s being <b>counterfeited</b>.', 'Hand 1:5s 4s;Hand 2:Ac Ad;Board:5d 4h Kc Ks 9d;=='],
        ['Playing the board', 'Sometimes the best five are all on the table. Then everyone still in splits the pot, unless someone’s own cards improve it.', 'You:2c 2d;Board:Ah Kd Qs Jc Th;=']], q: [
        ['Can anyone have a full house here?', 'No, the board isn’t paired', ['Yes, with any pair', 'Yes, with two pair'], 'A full house needs three of one rank and two of another. That takes a pair on the board.', 'Board:Qh 9h 4h 2s 7c'],
        ['What’s the best possible hand here?', 'A flush', ['A straight', 'Three aces'], 'Three hearts are out, so two more hearts make a flush. No straight flush or full house is possible.', 'Board:Ah 9h 4h Ks 7c'],
        ['What do you have?', 'A straight', ['Two pair', 'Three sixes'], 'Your six completes 5-6-7-8-9. That beats your pair.', 'You:6s 6d;Board:5h 7c 8d 9s Kc']] },
      { id: 'actions', t: 'Your choices and bet sizes', s: 'Check, bet, call, raise, fold, all in', p: [
        ['Nobody has bet yet', 'You can <b>check</b>, which passes for free, or <b>bet</b>. Never fold when you can check. It costs nothing to stay in.', 'You:9d 8d;Flop:Ks 7c 2h'],
        ['Someone has bet', 'You can <b>fold</b> and give up your cards, <b>call</b> and match the bet, or <b>raise</b> and make it bigger. A raise must be at least as big as the last bet or raise.', 'You:Ad Qd;Flop:Qs 8c 3h;='],
        ['Think in pot sizes', '$20 is a big bet into a $20 pot and a tiny one into $200. So players describe bets as a share of the pot. Between a third of the pot and the full pot is normal.', 'You:Ah Kd;Flop:Kc 8s 3d;='],
        ['All in and side pots', 'You can never lose more than the chips in front of you. Say you’re all in for $50 and two others bet $100 each. You can win $50 from each of them. Their extra $50 each goes in a <b>side pot</b> you can’t win.', 'You:Qc Qh'],
        ['Say it or push it, once', 'At a real table, announce your action or move your chips in one motion. Putting in a call and then reaching for more is a <b>string bet</b>, and the raise won’t count.', 'You:Ts 9s']], q: [
        ['Nobody has bet and your hand is terrible. What should you never do?', 'Fold', ['Check', 'Bluff'], 'Checking is free. You might improve, or win with nothing if they check too.'],
        ['You’re all in for $40. Two others put in $100 each. What’s the most you can win from them?', '$80', ['$200', '$100'], 'You can only match $40 from each player. The rest goes in a side pot.'],
        ['The pot is $60. What’s a half-pot bet?', '$30', ['$60', '$15'], 'Half of $60 is $30.']] },
      { id: 'seats', t: 'Why your seat matters', s: 'Acting last is an advantage', d: 'open', p: [
        ['The button moves', 'The dealer <b>button</b> marks the best seat and moves one place left each hand. After the flop, the button always acts last.', 'You:Ks 8s'],
        ['The six seats', '<ul class="lst"><li><b>Under the gun (UTG):</b> first to act before the flop</li><li><b>Hijack (HJ)</b></li><li><b>Cutoff (CO)</b></li><li><b>Button (BTN):</b> last after the flop</li><li><b>Small blind (SB):</b> first after the flop</li><li><b>Big blind (BB)</b></li></ul>', 'You:Ac Jd'],
        ['Acting last tells you more', 'If you act last, you’ve seen everyone else’s choice before you make yours. You can take a free card, bluff when they look weak, or fold when they look strong.', 'You:Jh Th;Flop:Qd 8h 3c'],
        ['Fewer players behind', 'Under the gun, five players can still wake up with a great hand. On the button there are only two. That’s why the chart raises 16% of hands from the first seat and 42% from the button.', 'You:Qd 9d'],
        ['The small blind is the worst seat', 'You act first on every round after the flop, so you’re always guessing. Play fewer hands there, and raise instead of just calling when everyone has folded.', 'You:Kd 7c']], q: [
        ['Who acts last after the flop?', 'The button', ['The big blind', 'Under the gun'], 'The button keeps that advantage on the flop, turn and river.'],
        ['Why play fewer hands from early seats?', 'More players behind you could have better hands', ['You get worse cards there', 'You aren’t allowed to raise'], 'Your cards are just as random. The danger is the number of players still to act.'],
        ['Everyone folds to you on the button with K8 of one suit. The chart says?', 'Raise', ['Fold', 'Call'], 'With only the blinds left, it’s a fine raise. Under the gun it’s a fold.', 'You:Ks 8s']] }] },

    { t: 'Before the flop', s: 'Which hands to play, and how', l: [
      { id: 'groups', t: 'The five types of starting hand', s: 'What each type is good for', d: 'open', p: [
        ['Most hands are folds', 'There are 1,326 two-card hands and most of them lose money. Folding is free, unless you’re in the blinds. Patience is the cheapest skill in poker.', 'You:9d 4c'],
        ['Big pairs', 'Tens through aces are often the best hand without any help. Raise them every time. You’re dealt aces only once in 221 hands.', 'You:Qs Qd'],
        ['Small and middle pairs', 'Twos through nines want to flop a third card, called a <b>set</b>. That happens about 12% of the time, or once in 8 or 9 flops. When it misses, be ready to give up.', 'You:6c 6d;Flop:Ks 6h 2d;='],
        ['Big cards', 'Ace-king down to king-ten usually win by making top pair with a good kicker. Miss the flop and you have only high cards.', 'You:Ac Kd;Flop:Kh 8c 3s;='],
        ['Suited and connected cards', 'Hands like 9-8 of one suit can make straights and flushes that win big pots. Being suited adds only about 3% to your chance of winning, so it helps a good hand but doesn’t rescue a bad one.', 'You:9h 8h'],
        ['The trap hands', 'A-7, K-9 or Q-10 in different suits make pairs that look good but lose to better kickers. You win small pots and lose big ones. Play them only from late seats.', 'Hand 1:Ac 7d;Hand 2:Ah Qs;Board:As Td 5c 9h 2s;==']], q: [
        ['You hold a pair of fives. About how often do you flop a third five?', '12%', ['33%', '50%'], 'Two fives are left among 50 cards. With three cards coming, that’s about 12%.', 'You:5h 5c'],
        ['How much does being suited add to your chance of winning?', 'About 3%', ['About 15%', 'About 30%'], 'It’s a small bonus. A weak suited hand is still weak.'],
        ['What’s the main danger of A-7 in two suits?', 'Another ace with a better kicker', ['It can’t make a pair', 'It can’t win a showdown'], 'When an ace comes, the players who stay often have a better one.', 'You:Ac 7d']] },
      { id: 'open', t: 'Raising first', s: 'When everyone has folded to you', d: 'open', p: [
        ['Raise or fold', 'If nobody has raised, don’t just call. A raise can win the blinds right away, and it makes the pot bigger when you have the better hand. Calling does neither.', 'You:Ad Jd'],
        ['How much', 'Two and a half to three times the big blind is standard. At $1/$2 that’s $5 or $6. Use the same size for every hand, or good players will read your size.', 'You:Th Td'],
        ['How many hands from each seat', '<ul class="lst"><li>Under the gun: 16%</li><li>Hijack: 21%</li><li>Cutoff: 29%</li><li>Button: 42%</li></ul><p style="margin-top:10px">The Hands tab shows every one.</p>', 'You:Ks Td'],
        ['An example that changes', 'K-10 in two suits is a fold under the gun, and a raise from the hijack or later. Same cards, different seat, different answer.', 'You:Ks Td'],
        ['When someone just called', 'Players who call the big blind without raising are called <b>limpers</b>. They’re usually weak. Raise your good hands over them, and add about one big blind for each limper.', 'You:As Qc']], q: [
        ['Everyone folds to you under the gun with K-10 in two suits.', 'Fold', ['Raise', 'Call'], 'Five players are still to act. Wait for a later seat.', 'You:Ks Td'],
        ['Why use the same raise size every time?', 'So your size doesn’t give away your hand', ['The rules require it', 'It wins more often'], 'If big raises always mean big hands, opponents simply fold.'],
        ['Which seat raises the most hands?', 'The button', ['Under the gun', 'The hijack'], 'Only two players are left to act, and you’ll act last after the flop.']] },
      { id: 'facing', t: 'When someone raises first', s: 'Fold, call or raise again', p: [
        ['You need a better hand', 'The first raiser only had to beat hands nobody had shown yet. You have to beat a hand worth raising. So you call with fewer hands than you’d raise yourself.', 'You:Kc Jd'],
        ['Raise again with the best', 'Queens, kings, aces and ace-king are far ahead of most raises. Raise to about three times their bet. This is called a <b>3-bet</b>.', 'You:Kh Kd'],
        ['Call with hands that can grow', 'Pairs, suited high cards and suited connectors can flop something strong. Call when you’re not in the blinds and can act after the raiser.', 'You:Jd Td'],
        ['The dominated hand problem', 'You have ace-ten, they have ace-king. You share an ace, so mostly only a ten helps you. Ace-ten wins only about one time in four. Avoid calling with hands like that.', 'Hand 1:Ac Td;Hand 2:Ah Ks;Board:As 8d 5c 9h 2s;=='],
        ['Two raises before you', 'Now someone is telling you they have a very good hand. Continue with tens or better, ace-king and suited ace-queen. Fold the rest without regret.', 'You:As Qd']], q: [
        ['A tight player raises. You have K-J in two suits on the button.', 'Fold', ['Call', 'Raise'], 'Their raise includes many hands that dominate you, such as A-K, A-J and K-Q.', 'You:Kc Jd'],
        ['Someone raises and you have a pair of kings.', 'Raise again', ['Just call', 'Fold'], 'You’re ahead of everything but aces. Build the pot now.', 'You:Kh Kd'],
        ['What’s a 3-bet?', 'A raise after someone’s first raise', ['A bet of three chips', 'The third betting round'], 'The big blind counts as the first bet, the raise as the second, and the raise after it as the third.']] },
      { id: 'blinds', t: 'Playing the blinds', s: 'A discount that can trick you', p: [
        ['You already paid', 'In the big blind, $2 is already in the pot. Calling a raise to $6 costs you only $4. You’re getting a better price than anyone else.', 'You:Kd 8d'],
        ['The price in numbers', 'They raise to $6 and the small blind folds. The pot is $9 and you call $4. You need to win 4 ÷ 13, about 31% of the time. Most reasonable hands can do that before the flop.', 'You:9s 7s'],
        ['But you act first', 'You’ll play the rest of the hand without knowing what they’ll do. You win less often than the raw odds say, so don’t defend with everything.', 'You:Qc 4d'],
        ['What to defend', 'Against one raise: any pair, any suited ace, most suited high cards, suited connectors, and two high cards. Fold weak cards in two suits.', 'You:Ah 4h'],
        ['The small blind is different', 'You’ve paid half as much, you always act first, and the big blind can still raise. Mostly raise again or fold. Call only with your best suited hands and pairs.', 'You:Ts 9s']], q: [
        ['In the big blind you have 7-2 in two suits and face a raise.', 'Fold', ['Call, you already paid $2', 'Raise'], 'The $2 is gone either way. Don’t add $4 more with the worst hand.', 'You:7h 2c'],
        ['Why can you call more often in the big blind?', 'Part of the price is already paid', ['You act last after the flop', 'You see the flop first'], 'The discount is real, though acting early costs you some of it.'],
        ['The pot is $9 and it’s $4 to call. What win chance do you need?', 'About 31%', ['About 44%', 'About 15%'], '$4 ÷ ($9 + $4) is about 31%.']] },
      { id: 'matchups', t: 'Hand against hand', s: 'How often the favorite really wins', p: [
        ['Pair over pair', 'Aces against kings wins about 82% of the time. That still means losing almost one in five. It isn’t bad luck to be remembered forever. It’s normal.', 'Hand 1:As Ah;Hand 2:Kc Kd'],
        ['Pair against two higher cards', 'Queens against ace-king is close: about 57% for the queens. People call it a <b>coin flip</b>, or a race.', 'Hand 1:Qs Qh;Hand 2:Ac Kd'],
        ['Same high card, better kicker', 'Ace-king against ace-queen wins about 74%. Being dominated is one of the most costly spots in poker.', 'Hand 1:As Kd;Hand 2:Ac Qh'],
        ['Two high against two low', 'Ace-king against 7-6 of one suit wins only about 58%. Even rags win often when all five cards come, so a big favorite before the flop is rare.', 'Hand 1:As Kd;Hand 2:7h 6h'],
        ['More players, smaller chance', 'Aces beat one random hand about 85% of the time. Against five random hands, they win about half. That’s why you raise: to play against fewer people.', 'You:As Ah']], q: [
        ['Queens against ace-king, all in before the flop. Who’s ahead?', 'The queens, slightly', ['Ace-king, slightly', 'The queens, by a lot'], 'About 57% to 43%. Close to a coin flip.', 'Hand 1:Qs Qh;Hand 2:Ac Kd'],
        ['How often do aces lose to kings?', 'Almost one time in five', ['Never', 'One time in fifty'], 'Aces win about 82%.', 'Hand 1:As Ah;Hand 2:Kc Kd'],
        ['Why not let everyone in cheaply when you have aces?', 'Each extra player lowers your chance to win', ['Aces can’t beat two players', 'The pot gets too big'], 'Against five random hands, aces win only about half the time.']] }] },

    { t: 'The maths', s: 'Simple sums that decide most hands', l: [
      { id: 'potodds', t: 'Pot odds', s: 'When a call is worth the price', d: 'call', p: [
        ['The price of a call', 'Divide what you pay by the pot after you’ve called. The pot is $100 and they bet $50. You pay $50 to win a pot of $200. You need to win <b>25%</b> of the time.', 'You:Qh Jh;Flop:Kh 8h 3c'],
        ['Prices worth memorizing', '<ul class="lst"><li>They bet a third of the pot: 20%</li><li>Half the pot: 25%</li><li>Two thirds: 29%</li><li>The full pot: 33%</li><li>Twice the pot: 40%</li></ul>', 'You:Td 9d'],
        ['Compare, then decide', 'If you win more often than the price asks, call. If not, fold. Notice that you never need to be the favorite. With a good price, winning one time in three is enough.', 'You:Ad 5d;Flop:Kd 9d 4s'],
        ['Worked example: call', 'The pot was $60 and they’re all in for $30. You call $30 to win $120, so you need 25%. With a flush draw and two cards to come, you win about 35%. Call.', 'You:Ah 8h;Flop:Kh 7h 2s'],
        ['Worked example: fold', 'Now it’s the turn. The pot is $60 and they bet $60. You need 33%. With one card to come, your flush arrives about 20% of the time. Fold, unless you’d win much more when you hit.', 'You:Ah 8h;Flop:Kh 7h 2s;Turn:Jc'],
        ['Good calls still lose', 'If you need 25% and have 35%, you’ll still lose about two times in three. Judge the decision by the price, never by how it turned out.', 'You:Ah 8h']], q: [
        ['The pot is $40 and they bet $40. What win chance do you need?', '33%', ['50%', '25%'], '$40 ÷ ($40 + $40 + $40) is one third.'],
        ['The pot is $90 and they bet $30. What do you need?', '20%', ['33%', '25%'], '$30 ÷ ($90 + $30 + $30) is 20%.'],
        ['You win 30% of the time and need 25%. What do you do?', 'Call, even though you usually lose', ['Fold, you’re not the favorite', 'Fold, it’s too close'], 'Over many hands, winning more often than the price asks makes money.']] },
      { id: 'outs', t: 'Counting outs', s: 'How often your draw gets there', d: 'odds', p: [
        ['Count the cards that help', 'An <b>out</b> is a card that gives you a winning hand. With four hearts, 13 − 4 = nine hearts are left. That’s nine outs.', 'You:Ah 8h;Flop:Kh 5h 2c'],
        ['Draws to remember', '<ul class="lst"><li>Flush draw: 9 outs</li><li>Open-ended straight draw: 8</li><li>Straight draw with a gap (gutshot): 4</li><li>Flush draw and open-ended: 15</li><li>Two pair to a full house: 4</li></ul>', 'You:9s 8s;Flop:7s 6s 2d'],
        ['Times two, times four', 'With one card to come, multiply your outs by two. With two cards to come, by four. Nine outs is about 18% on the next card, or about 35% from the flop to the river.', 'You:9s 8h;Flop:7d 6c 2s'],
        ['Be careful with the four', 'Use times four only if you’ll see both cards without paying more, such as when someone is all in. Otherwise use times two, because another bet may price you out.', 'You:Js Ts;Flop:Qd 9c 3h'],
        ['Some outs are fake', 'You have a straight draw. The eight of hearts completes it, but puts three hearts on the board, so someone may have a flush. Count doubtful outs as half, or leave them out.', 'You:Tc 9d;Flop:Jh 7h 2s'],
        ['Don’t count twice', 'With a flush draw and a straight draw, two cards often do both jobs. Nine hearts plus eight straight cards is 17, but two are the same cards. So it’s 15.', 'You:9h 8h;Flop:7h 6h 2c']], q: [
        ['How many outs to a straight?', '4', ['8', '9'], 'Only an eight completes 6-7-8-9-10. There are four of them.', 'You:Ts 9h;Flop:7d 6c Ks'],
        ['You have 9 outs on the turn. About how often do you hit on the river?', '20%', ['36%', '9%'], 'Nine out of 46 unseen cards is about 20%. The shortcut, 9 × 2, says 18%.'],
        ['How many outs to a straight or better?', '15', ['17', '12'], 'Nine for the flush and eight for the straight, minus two counted twice.', 'You:Jd Td;Flop:Qd 9d 3s']] },
      { id: 'implied', t: 'Money you win later', s: 'Implied odds, good and bad', d: 'call', p: [
        ['Look past this bet', 'Pot odds count only what’s in the pot now. If you hit, you may win more on later rounds. That extra is your <b>implied odds</b>, and it can turn a fold into a call.', 'You:7h 6h;Flop:Ks 8h 2h'],
        ['How much more you need', 'The turn: they bet $20 into $40. You call $20 to win a pot of $80, so you need 25%. Your flush comes 20% of the time. If you’d win about $22 more on average when you hit, the call breaks even.', 'You:Ah 8h;Flop:Kh 7h 2s;Turn:Jc'],
        ['When it’s good', '<ul class="lst"><li>Your draw is hidden, like a straight or a set</li><li>They have a strong hand they won’t fold</li><li>You both have plenty of chips left</li></ul>', 'You:5c 5d;Flop:As 5h 9d;='],
        ['When it’s bad', 'If the third heart lands, everyone sees it and careful players stop paying. If either of you has few chips left, there’s nothing more to win.', 'You:Ah 8h;Board:Kh 7h 2s Jc 3h;='],
        ['Hitting and still losing', 'Sometimes you make your hand and a better one takes your money. That’s <b>reverse implied odds</b>. A low flush draw or the low end of a straight is worth less than it looks.', 'Hand 1:6h 5h;Hand 2:Ah Jd;Board:Kh 9h 2s 3h Th;=='],
        ['Calling to hit a set', 'You flop a set about one time in 8 or 9, and you don’t always get paid. So with a small pair, call a raise only if you both have at least 15 times that amount left.', 'You:4s 4c']], q: [
        ['Which hand is paid most when it hits?', 'A hidden set', ['A flush with four suited cards showing', 'A pair of aces'], 'Opponents don’t see a set coming, so they pay with worse hands.'],
        ['They raise to $6 and have $30 left. You have a pair of fours and want a set.', 'Fold, there isn’t enough to win', ['Call, sets win big', 'Call, it’s only $6'], '$30 is only 5 times the call. You need at least 15 times.', 'You:4s 4c'],
        ['What are reverse implied odds?', 'Losing more when you hit but still have the worse hand', ['Winning more when you hit', 'Folding too often'], 'Weak flushes and low straights suffer from this most.']] },
      { id: 'ev', t: 'Expected value', s: 'The one number behind every decision', p: [
        ['Average result', '<b>Expected value</b> (EV) is what a choice earns on average if you could repeat it many times. Positive is good, even when this one time goes wrong.', 'You:Ac Qd'],
        ['The sum', 'EV = (chance you win × what you win) − (chance you lose × what you lose).', 'You:Ac Qd;Flop:Qh 8s 3c;='],
        ['A call', 'There’s $60 in the pot, including their bet. You call $20 and win 40% of the time. 0.4 × $60 = $24. 0.6 × $20 = $12. EV is <b>+$12</b>. Folding is always $0, so call.', 'You:Ac Qd;Board:Qh 8s 3c 7d 2s;='],
        ['A bluff', 'The pot is $60 and you bet $30 with nothing. They fold half the time. 0.5 × $60 = $30. 0.5 × $30 = $15. EV is <b>+$15</b>, though your hand can’t win.', 'You:Jc Tc;Board:Kd 8s 4h 2c 2d;='],
        ['Choose the biggest', 'Often several choices make money. The right one makes the most. That’s what the bars in this app show after each mistake.', 'You:Kc Kd;Flop:Ks 8h 3d;='],
        ['Money already in the pot', 'Chips you’ve put in aren’t yours anymore. “I’ve already put in $50” is never a reason to call. Only the pot, the price and your chances matter.', 'You:Ts Th;Flop:As Kd Qh;=']], q: [
        ['The pot holds $80 including their bet. You call $20 and win 25% of the time. What’s the EV?', '+$5', ['−$5', '+$20'], '0.25 × $80 = $20. 0.75 × $20 = $15. The difference is +$5.'],
        ['What’s the EV of folding?', '$0', ['Minus what you’ve put in', 'Minus the blinds'], 'Chips already in the pot are gone. From here on, folding costs nothing.'],
        ['You made a +$12 call and lost the pot. What was it?', 'A good decision', ['A mistake', 'Impossible to say'], 'Judge the choice, not the card that came.']] },
      { id: 'combos', t: 'Counting their hands', s: 'Ranges and combinations', p: [
        ['Don’t guess one hand', 'You can’t know their exact cards. Think of all the hands they’d play this way. That list is their <b>range</b>, and it shrinks with each thing they do.', 'You:Qs Qd;Flop:Kh 8c 3d;='],
        ['Some hands are more common', 'Every pair can be dealt 6 ways. Two different ranks can be dealt 16 ways: 4 suited and 12 in two suits. So ace-king is more than twice as common as aces.', 'Hand 1:Ac Kd;Hand 2:As Ah'],
        ['Cards you see remove some', 'With one king on the flop, only three are left. They can have ace-king in 4 × 3 = 12 ways, and three kings in only 3 ways.', 'Flop:Kh 8c 3d'],
        ['Add them up', 'You have queens and face a bet. Suppose they’d bet these:<ul class="lst"><li>Ace-king: 12 ways, beats you</li><li>King-queen: 6 ways, beats you</li><li>Eights or threes: 6 ways, beat you</li><li>Ace-queen or suited J-10: 12 ways, you beat them</li></ul>', 'You:Qs Qd;Flop:Kh 8c 3d;='],
        ['Turn it into a decision', 'You beat 12 of 36 ways, about 33%. Against a half-pot bet you need 25%, so calling once is fine. If they bet big again, they’ll have fewer bluffs, so fold.', 'You:Qs Qd;Flop:Kh 8c 3d;='],
        ['Your cards block theirs', 'If you hold the ace of spades with three spades on the board, nobody can have the best flush. That’s a <b>blocker</b>. It makes a bluff a little safer.', 'You:As Jd;Board:Ks 9s 4s 2h 7d;=']], q: [
        ['How many ways can someone be dealt a pair of tens?', '6', ['4', '12'], 'Four tens make six different pairs.'],
        ['There’s an ace on the flop and you hold none. How many ways can they have ace-king?', '12', ['16', '9'], 'Three aces are left and four kings. 3 × 4 = 12.', 'Flop:Ad 7c 2s'],
        ['What is a range?', 'All the hands someone could have here', ['The distance between your cards', 'The size of their bet'], 'Good players think about the whole list, not one guess.']] }] },

    { t: 'After the flop', s: 'Betting, bluffing and drawing', l: [
      { id: 'texture', t: 'Dry and wet flops', s: 'How the flop changes your plan', p: [
        ['You usually miss', 'With two different cards, you pair one of them on the flop only about a third of the time. So do they. The player who keeps betting often wins because nobody has anything.', 'You:Ac Qd;Flop:9s 6h 2c'],
        ['Dry flops', 'The cards are far apart and in different suits. Few draws are possible, so the best hand now will usually stay best. Small bets work well.', 'Flop:Ks 7d 2c'],
        ['Wet flops', 'Cards are close together or share a suit. Many draws are possible and the best hand can change quickly. Bet bigger with good hands, so draws pay a bad price.', 'Flop:Jh Th 8c'],
        ['Who does it favor?', 'You raised before the flop, so you have more aces, kings and big pairs. Flops with high cards suit you. Low, connected flops suit the big blind, who calls with more small cards.', 'Flop:Ad Kc 5s'],
        ['The follow-up bet', 'If you raised before the flop, a bet on the flop is called a <b>continuation bet</b>. On a dry, high flop against one player, a small one works often, even when you’ve missed.', 'You:Qh Jh;Flop:Ks 7d 2c'],
        ['More players, more honesty', 'Against three or four players, someone usually has a piece. Bluff much less and bet mostly your real hands.', 'You:Qh Jh;Flop:Ks 7d 2c']], q: [
        ['Which flop is wet?', 'J-10-8 with two hearts', ['K-7-2 in three suits', 'A-8-3 in three suits'], 'Straight and flush draws are everywhere on it.'],
        ['How often do two unpaired cards make a pair or better on the flop?', 'About one time in three', ['About half the time', 'About one time in ten'], 'Roughly a third. Most flops miss most hands.'],
        ['You have top pair on a wet flop. How should you bet?', 'Bigger, so draws pay more', ['Very small', 'Don’t bet'], 'Many cards could hurt you. Charge them for seeing one.', 'You:Ac Jd;Flop:Jh Th 8c']] },
      { id: 'value', t: 'Betting for value', s: 'Get paid by worse hands', p: [
        ['The question to ask', 'Before you bet a good hand, ask: <b>which worse hands will call?</b> If you can name several, bet. This is where most of a winning player’s money comes from.', 'You:As Kd;Flop:Ah 9c 4d;='],
        ['More than half', 'On the river, bet for value if you’re ahead more than half of the times you’re called. It doesn’t matter how often you’re ahead in total. Only the calls count.', 'You:As Kd;Board:Ah 9c 4d 7s 2h;='],
        ['Three rounds of value', 'A strong hand should usually bet the flop, the turn and the river. Half-pot bets on each grow a $13 pot to about $104. Check once and you win far less.', 'You:9s 9d;Board:Ah 9c 4d 7s 2h;='],
        ['Pick a size they’ll pay', 'Against someone who calls a lot, bet big. Against someone careful, a smaller bet keeps worse hands in. Draws on the board are another reason to go big.', 'You:Qc Qh;Flop:Qd 8h 7h;='],
        ['Thin value', 'Sometimes second pair is good enough to bet on the river against a player who calls with anything. It feels risky, and over time it adds up.', 'You:Kc Td;Board:Qs Th 5d 3c 2h;='],
        ['Slow playing', 'Checking a monster to trap is usually a mistake. It gives free cards and keeps the pot small. Do it only if the flop is dry and they like to bluff.', 'You:7s 7d;Flop:Ks 7h 2c;=']], q: [
        ['On the river, worse hands call 60% of the time you’re called. Bet?', 'Yes', ['No, you could lose', 'Only if you’re certain'], 'You win 6 of every 10 calls. That’s profit.'],
        ['You flop three nines. What’s usually best?', 'Bet and keep betting', ['Check until the river', 'Go all in at once'], 'You need three rounds of betting to build a big pot, and worse hands will call.', 'You:9s 9d;Flop:Ah 9c 4d'],
        ['Against a calling station, a strong hand should bet…', 'Bigger', ['Smaller', 'Never'], 'They’ll call either way, so make it count.']] },
      { id: 'bluff', t: 'Bluffing', s: 'When nothing beats something', p: [
        ['A bluff is a price too', 'You risk your bet to win the pot. Divide the bet by the pot plus the bet. That’s how often they must fold.', 'You:Jc Tc;Board:Kd 8s 4h 2c 2d;='],
        ['How often it has to work', '<ul class="lst"><li>A third of the pot: 25%</li><li>Half the pot: 33%</li><li>Two thirds: 40%</li><li>The full pot: 50%</li></ul>', 'You:Jc Tc'],
        ['Tell a believable story', 'Your bets should match a hand you could have. If you checked when the third heart came, a big river bet saying “flush” is hard to believe.', 'Board:Qh 8h 3c 5h 2s'],
        ['The semi-bluff', 'Bet with a draw and you can win two ways: they fold now, or you hit later. It’s the safest bluff there is. Good draws should often bet.', 'You:Ah 5h;Flop:Kh 8h 3c'],
        ['Good bluffing hands', 'Bluff with hands that can’t win a showdown. If you have a middle pair that might be best, check. Turning it into a bluff wastes it.', 'You:8c 7c;Board:Ks 9d 6h 2s 2d;='],
        ['Who not to bluff', 'Don’t bluff players who always call, players who’ve put most of their chips in, or three people at once. A bluff needs someone who can fold.', 'You:Qs 9s']], q: [
        ['You bet the full pot as a bluff. How often must they fold?', 'Half the time', ['A third of the time', 'Three quarters of the time'], 'You risk one pot to win one pot.'],
        ['What’s a semi-bluff?', 'Betting a draw that can still improve', ['Betting half the pot', 'Bluffing only on the flop'], 'You can win when they fold, and when you hit.', 'You:Ah 5h;Flop:Kh 8h 3c'],
        ['Who should you almost never bluff?', 'A calling station', ['A tight player', 'Someone who just checked twice'], 'They don’t fold, and a bluff only works on people who fold.']] },
      { id: 'draws', t: 'Playing your draws', s: 'Call, raise or let go', d: 'call', p: [
        ['First, the price', 'Start with outs and pot odds. If calling makes money by itself, you can’t go far wrong. Then look for something better.', 'You:Kd Jd;Flop:9d 6d 2s'],
        ['Strong draws like to raise', 'With 12 or more outs you’re close to even against one pair on the flop. Raising can win now, and if they call you’re still in good shape.', 'You:Jd Td;Flop:Qd 9d 3s'],
        ['Weak draws like to fold', 'A gutshot has four outs: about 9% on the next card. You need a tiny bet or lots of chips to win later. Most bets are too big.', 'You:Ts 9h;Flop:7d 6c Ks'],
        ['Take the free card', 'If you act last and they check, you can check too and see the next card for nothing. Do that with weak draws. With strong ones, betting is usually better.', 'You:9s 8s;Flop:Ks 6h 5d'],
        ['The turn changes the sum', 'On the flop you had two chances. On the turn you have one, so your odds are cut almost in half, while bets get bigger. Many flop calls become turn folds.', 'You:Ah 8h;Flop:Kh 7h 2s;Turn:Jc'],
        ['When you miss', 'On the river a missed draw is worth nothing. Either bluff because they can fold, or give up. Never call to “keep them honest” with nothing.', 'You:Jd Td;Board:Qd 9d 3s 2c 5h;=']], q: [
        ['You have a gutshot on the turn and they bet the full pot. What do you do?', 'Fold', ['Call', 'Call if you feel lucky'], 'You hit about 9% and need 33%.', 'You:Ts 9h;Flop:7d 6c Ks;Turn:2d'],
        ['Why raise with a draw of 15 outs?', 'They may fold, and you’re fine if they call', ['You’re sure to hit', 'To hide that you’re weak'], 'With two cards to come you hit more than half the time.', 'You:Jd Td;Flop:Qd 9d 3s'],
        ['You have a weak draw, act last, and they check.', 'Check and take the free card', ['Fold', 'Always bet big'], 'A free card costs nothing.']] },
      { id: 'later', t: 'The turn and river', s: 'Where the big money moves', p: [
        ['Bets double in size', 'Each call makes the pot bigger, so the next bet is bigger too. Before you call the flop, ask if you’ll also call the turn. If not, folding now is often cheaper.', 'You:9c 9d;Flop:Kh 8c 3d;='],
        ['A raise on the turn is serious', 'Most players rarely bluff by raising the turn or river. Without a read that says otherwise, believe them and fold one pair.', 'You:As Qd;Flop:Qh 8c 4d;Turn:7s;='],
        ['Scary cards work both ways', 'If a third heart or an ace lands, it may have helped them. It may also scare them. If it fits your story better than theirs, it’s a good card to bluff.', 'You:Kc Qc;Flop:Js 9h 3h;Turn:Ah'],
        ['River: bet or check?', '<ul class="lst"><li><b>Strong hand:</b> bet, worse hands will call</li><li><b>Middle hand:</b> check and hope to show it</li><li><b>Nothing:</b> bluff or give up</li></ul>', 'You:Kc Td;Board:Ks Qd 7h 4c 2s;='],
        ['River: facing a bet', 'No cards are left, so it’s pure price. You don’t have to be sure. Against half the pot, you need to be right one time in four.', 'You:Kc Td;Board:Ks Qd 7h 4c 2s;='],
        ['Don’t pay to find out', '“I had to see it” is the most expensive sentence in poker. If the price is wrong, you don’t need to know what they had.', 'You:Ac Jc;Board:Jh 9s 8d 7c 2s;=']], q: [
        ['You have a middle-strength hand on the river and act last. They check.', 'Check', ['Bet big', 'Fold'], 'Better hands would call and worse ones fold, so a bet gains little.', 'You:9c 8c;Board:Ks Qd 9h 4c 2s'],
        ['They bet half the pot on the river. How often must you win?', '25%', ['50%', '75%'], 'You pay half a pot to win a total of two pots.'],
        ['A quiet player raises your turn bet. You have one pair.', 'Fold', ['Raise again', 'Call and hope'], 'Quiet players who raise the turn nearly always have it.', 'You:As Qd;Flop:Qh 8c 4d;Turn:7s']] },
      { id: 'stacks', t: 'Stack sizes', s: 'How many chips are behind', p: [
        ['Only the smaller stack counts', 'If you have $500 and they have $80, you’re playing for $80. That’s the <b>effective stack</b>. Check it before every big decision.', 'You:Ah Qh'],
        ['Stack compared with pot', 'Divide the effective stack by the pot on the flop. This number, the <b>stack-to-pot ratio</b>, tells you how strong a hand you need to play for everything.', 'You:Ah Qh;Flop:Qd 8s 3c;='],
        ['Low: about 3 or less', 'Top pair is usually good enough to go all in. There isn’t room for anyone to outplay you, and folding gives up too much.', 'You:Ah Kd;Flop:Kc 9s 4h;='],
        ['High: about 10 or more', 'After one raise and a call, you have $194 and the pot is $13. That’s about 15. One pair isn’t enough to risk it all. Save big pots for two pair or better.', 'You:Ah Kd;Flop:Kc 9s 4h;='],
        ['Deep stacks help hidden hands', 'Sets, straights and flushes earn the most when there’s a lot behind. That’s why small pairs and suited cards are better with deep stacks, and high cards with short ones.', 'You:5c 5d;Flop:Kc 9s 5h;='],
        ['Short stacks keep it simple', 'With about 15 big blinds or less, calling to see flops wastes too many chips. Raise all in or fold before the flop with most hands.', 'You:Ad Tc']], q: [
        ['You have $300. They have $50. What’s the most you can lose to them?', '$50', ['$300', '$350'], 'The smaller stack sets the limit.'],
        ['The pot is $40 and you both have $80. You have top pair with an ace kicker.', 'You’re happy to play for it all', ['You should fold to any bet', 'You must check'], 'The ratio is 2. Top pair is strong enough here.', 'You:Ah Kd;Flop:Kc 9s 4h'],
        ['Which hand gains most from deep stacks?', 'A small pair', ['King-ten in two suits', 'Ace-eight in two suits'], 'A set is well hidden and can win a huge pot.']] }] },

    { t: 'The real game', s: 'People, money and staying safe', l: [
      { id: 'types', t: 'Playing the player', s: 'Three types and how to beat them', p: [
        ['Two questions', 'Watch every player, even when you’ve folded. Do they play many hands or few? Do they bet and raise, or just call? Those two answers describe most people.', 'You:Kc Qd'],
        ['The tight player', 'They play few hands and fold a lot. Bluff them often, especially for small pots. When they bet big, believe it and fold your middling hands.', 'You:Kc Kd;Flop:As 8h 3d;='],
        ['The calling station', 'They call with almost anything and rarely raise. Never bluff them. Bet your good hands bigger and more often. When they do raise, run.', 'You:Qs Jd;Flop:Qh 7c 2s;='],
        ['The aggressive player', 'They bet and raise with very little. Call them with hands you’d fold to others, and let them bluff. Don’t try to out-bluff them.', 'You:Ac Td;Board:Ts 7h 4d Kc 2s;='],
        ['One hand proves nothing', 'Anyone can have aces twice in a row. Wait for a pattern, and pay most attention to hands shown at the end. They tell you what a player does with what.', 'You:As Ah'],
        ['Look at yourself', 'Others are reading you too. If you’ve shown two bluffs, your next good hand will be called. If you’ve folded for an hour, your next bluff will work.', 'You:9s 8s']], q: [
        ['A tight player who never bluffs bets big on the river. You have one pair.', 'Fold', ['Call', 'Raise'], 'Their big bets mean big hands.', 'You:Kc Kd;Board:As 8h 3d 8c 5s'],
        ['How do you make money from a calling station?', 'Bet good hands bigger', ['Bluff more', 'Play fewer big hands'], 'They pay too much, so charge them.'],
        ['An aggressive player bets again. You have a middling pair.', 'Call more often than usual', ['Always fold', 'Always raise all in'], 'Much of what they bet is nothing.']] },
      { id: 'mistakes', t: 'Ten costly mistakes', s: 'What most beginners do wrong', d: 'open', p: [
        ['1 and 2: Too many hands, too many calls', 'Playing half your hands is the biggest leak of all. Calling when you should fold is second. If you’re not sure, fold or raise.', 'You:Jc 6d'],
        ['3 and 4: Loving aces, hating folds', 'Any ace isn’t a good ace. And one pair, even aces, is just one pair. If the board is scary and the bets are big, let it go.', 'You:As Ah;Board:9h 8h 7h 6c Kd;='],
        ['5 and 6: Seat and price', 'Calling raises from the first seats with hands that need a late seat. Chasing draws without checking the price. Both feel small and add up every session.', 'You:Qh 9h;Flop:Jh 6h 2c'],
        ['7 and 8: Small bets, big bluffs', 'Betting $5 into $60 with a great hand wins almost nothing. Bluffing your whole stack at someone who never folds loses it all. Most beginners do both.', 'You:8s 8d;Flop:8h 5c 2d;='],
        ['9 and 10: Playing tired or angry', 'After a bad loss, people play worse hands to win it back. That’s <b>tilt</b>. So is playing on because you’re behind. Stop, walk away, come back tomorrow.', 'You:7d 2s']], q: [
        ['What’s the most common beginner mistake?', 'Playing too many hands', ['Folding too much', 'Betting too much'], 'Every weak hand you play puts you behind from the start.'],
        ['You have aces on 9-8-7-6 with three hearts, and face a huge raise.', 'Fold', ['Call, aces are the best pair', 'Raise all in'], 'Any ten, any five and any two hearts beat you. Your hand is one pair.', 'You:As Ad;Board:9h 8h 7h 6c'],
        ['You lost a big pot to a lucky card and feel angry.', 'Take a break', ['Play more hands to win it back', 'Move to a bigger game'], 'Angry decisions cost more than the pot you lost.']] },
      { id: 'money', t: 'Managing your money', s: 'Luck, rake and limits', p: [
        ['Set money aside', 'Your <b>bankroll</b> is money for poker only. Never rent, food or borrowed money. If losing it would hurt, it’s too much.', 'You:2c 2d'],
        ['How many buy-ins', 'A common guide is at least 20 to 30 buy-ins for cash games. For a $20 game, that’s $400 to $600. Tournaments swing more, so many players keep 50 to 100.', 'You:Ac Kc'],
        ['Luck lasts longer than you think', 'Take a strong player who wins 5 big blinds per 100 hands. With normal swings, they still have about a 3 in 10 chance of being behind after 10,000 hands. A good week proves nothing, and neither does a bad one.', 'You:As Ah'],
        ['The house takes a cut', 'Casinos and sites take a <b>rake</b>, often about 5% of each pot up to a limit. You have to beat the other players by more than that. Most players don’t.', 'You:Kh Qd'],
        ['Decide before you sit down', '<ul class="lst"><li>The most you’ll lose today</li><li>The time you’ll stop</li><li>That you won’t buy in again after the limit</li></ul><p style="margin-top:10px">Write it down. It’s much harder to decide fairly while losing.</p>', 'You:Td 9d'],
        ['If it stops being fun', 'Chasing losses, hiding play from family or borrowing to play are warning signs. In the Philippines, PAGCOR runs a self-exclusion program. Talking to someone early helps.', 'You:Qh 8h']], q: [
        ['You play a $20 buy-in cash game. What’s a sensible bankroll?', '$400 or more', ['$20', '$60'], 'At least 20 buy-ins lets you survive normal bad luck.'],
        ['You won three sessions in a row. What does it prove?', 'Very little yet', ['You’re a winning player', 'You should move up'], 'Even 10,000 hands can mislead you.'],
        ['You’ve reached your loss limit but feel you’re about to win.', 'Stop', ['Buy in once more', 'Play higher to recover'], 'The cards don’t know you’ve been losing. The limit is there for this moment.']] },
      { id: 'fair', t: 'Fair play and table manners', s: 'What to know before a real game', d: null, p: [
        ['Wait your turn', 'Acting early gives others information and annoys everyone. Keep your cards on the table, covered with a chip, until it’s your turn.', 'You:Jh Jd'],
        ['One player to a hand', 'Don’t advise anyone during a hand or discuss your folded cards. Don’t ask for help with yours.', 'You:As Td'],
        ['No apps while you play', 'Most poker sites ban help during play, including odds tools and advice from software. They can close your account and keep the balance. Practice here, then play from memory.', 'You:Kh Qd'],
        ['Protect yourself online', 'Use only licensed sites. Never share your password or one-time codes. Anyone selling “winning bots” or sure signals is selling you a loss.', 'You:9c 9h'],
        ['Be easy to play with', 'Don’t celebrate loudly, slow down the game or criticize weak players. They’re free to play how they like, and you want them to stay.', 'You:Ah Ks']], q: [
        ['You’ve folded and a friend asks what to do in the same hand. You…', 'Say nothing until it’s over', ['Tell them quietly', 'Show them your cards'], 'One player to a hand. It’s a basic rule everywhere.'],
        ['When can you use this trainer?', 'Before and after you play', ['During online hands', 'During live hands'], 'Help while playing is banned on most sites.'],
        ['Someone sells a bot that “always wins”.', 'It’s a scam', ['Try the cheap version', 'Use it only for small games'], 'Nothing always wins, and bots get accounts closed.']] }] }];

  var WORDS = [
    ['All in', 'Betting every chip you have.'], ['Bankroll', 'Money set aside only for poker.'], ['Big blind (BB)', 'The larger forced bet. Also a unit: “20 big blinds”.'], ['Blocker', 'A card you hold that makes some of their hands less likely.'], ['Bluff', 'A bet with a hand that can’t win if called.'], ['Board', 'The shared cards on the table.'], ['Button', 'The dealer position. Acts last after the flop.'], ['Call', 'Matching a bet.'], ['Calling station', 'Someone who calls too much.'], ['Check', 'Passing without betting when nobody has bet.'],
    ['Combo', 'One exact two-card hand. Aces have 6 combos.'], ['Connectors', 'Cards next to each other, such as 9-8.'], ['Continuation bet', 'A flop bet by the player who raised before the flop.'], ['Counterfeited', 'When a new board card makes your hand worth less.'], ['Cutoff (CO)', 'The seat just before the button.'], ['Dominated', 'Sharing a card with a hand that has a better kicker.'], ['Draw', 'A hand that needs another card to become strong.'], ['Effective stack', 'The smaller of two players’ stacks.'], ['Equity', 'Your average share of the pot if all cards were dealt.'], ['EV', 'Expected value: what a choice earns on average.'],
    ['Flop', 'The first three shared cards.'], ['Fold', 'Giving up your hand.'], ['Gutshot', 'A straight draw with one gap. Four outs.'], ['Hijack (HJ)', 'Two seats before the button.'], ['Hole cards', 'Your two private cards.'], ['Implied odds', 'Money you can still win later if you hit.'], ['Kicker', 'The side card that breaks ties.'], ['Limp', 'Just calling the big blind instead of raising.'], ['Nuts', 'The best possible hand on this board.'], ['Offsuit', 'Two cards of different suits. Written with an “o”, as in AKo.'],
    ['Open-ended', 'A straight draw that can hit at either end. Eight outs.'], ['Outs', 'Cards that would give you the winning hand.'], ['Overcard', 'A card higher than anything on the board.'], ['Overpair', 'A pair in your hand higher than every board card.'], ['Position', 'Where you act in the order. Later is better.'], ['Pot odds', 'The price of a call compared with the pot.'], ['Rake', 'The house’s cut of each pot.'], ['Range', 'All the hands someone could have.'], ['River', 'The fifth and last shared card.'], ['Semi-bluff', 'Betting a draw that can still improve.'],
    ['Set', 'Three of a kind using a pair in your hand.'], ['Showdown', 'Showing cards after the last bet.'], ['Side pot', 'Extra chips an all-in player can’t win.'], ['Slow play', 'Checking or calling with a very strong hand.'], ['Small blind (SB)', 'The smaller forced bet, left of the button.'], ['Stack', 'The chips in front of you.'], ['Suited', 'Two cards of one suit. Written with an “s”, as in AKs.'], ['3-bet', 'The second raise of a round before the flop.'], ['Tilt', 'Playing badly because you’re upset.'], ['Top pair', 'Pairing the highest card on the board.'],
    ['Turn', 'The fourth shared card.'], ['Under the gun (UTG)', 'The first seat to act before the flop.'], ['Value bet', 'A bet that wants worse hands to call.']];

  var api = { LEVELS: LEVELS, WORDS: WORDS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PokerLessons = api;
})(this);
