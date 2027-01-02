# How Hockey Talent works

Hockey Talent says how good an NHL player is right now. NHL games go in at one end. Five numbers come out at the other: **offense, defense, power play, penalty kill and overall**. Goalies get defense, penalty kill and overall.

Everything runs in one pass through [hockey_engine.py](../../scripts/python/nhl_rating/hockey_engine.py), about a minute and a half for ten finished seasons plus this one. The [season rating](#the-season-rating) comes from the same pass. Nothing is stored between steps. [Versions 2 to 3.6](hockey-v36.md) explain how each rule was chosen, and their pages are history.

## The six steps

| Step | In | Out |
| --- | --- | --- |
| 1. Evidence | Every shift, shot, goal, assist and penalty since 2016–17 | What each player did and what happened with him on the ice |
| 2. Credit | That evidence | Raw credit for attack, defense, power play, penalty kill and goaltending |
| 3. Bonus | Credit, and how his club does without him | The same credit, never lower |
| 4. Ratings | Credit | Offense, defense, power play, penalty kill |
| 5. Overall | The four ratings and ice time | One number per player |
| 6. Scale | That number | Positions lined up, then the scale people see |

**1. Evidence.** A game counts half after 500 days, or two years for what goalies save, and fades a little every day. Skaters were at two years until January 2, 2027. The shorter time forecasts better and follows players on the rise. Goalies keep two years, because their results take longer to show and a faster fade cost injured starters several points. Shifts are judged against the opponents, the score and where play started. There are two readings of a player's shifts. The plain one is how the club did with him on the ice. The shared one splits that among the five teammates.

**2. Credit.** Nobody decides by hand that an assist is worth so much. For every month since 2017–18, the engine checks which evidence went with better results in later games, and weighs it that way. At five-on-five, results there mean goals alone. On special teams they mean goals for three quarters of each lesson and scoring chances for the rest, because goals there are few. Until January 2, 2027 five-on-five used the same mix, which gave too much to forwards who are on the ice for many chances and too little to those who produce goals. For the same reason chances created with a player on the ice no longer count toward offense at five-on-five, and goals scored with him on the ice are held four times as firmly as his own goals and assists. Linemates share those. Together with the shorter memory this left game forecasts level (.2880 before, .2877 after). Chances allowed with him on the ice are also his teammates' doing, so they are held eight times as firmly. That leaves more of defense to the minutes coaches trust him with, and forecasts stayed about level (.2852 before, .2848 after).

A skater whose surroundings outdo him is being carried. When the chances and goals around him stand further above average than his own goals and assists, the gap costs him offense (`CARRIED`). Producing more than his surroundings earns nothing extra. The owner asked for this. Forecasts cannot show it, and fall to about .285, because such players mostly keep their linemates. In 2019–26, 25 forwards with a wide gap changed clubs: next season goals around them fell about .14 an hour further, and their own points about .2, than for other forwards who moved. That is a small group, and it set the size of the cost. Credit has no meaning as a number: step 4 turns it into rating points, and nothing after that is in goals or wins. Goals and everything related to them are evidence here, never the unit of a rating.

**3. Bonus.** Ratings start from the plain reading. If a club clearly declines without a player and the shared reading gives him more, he gets some of the difference. It is never a penalty. Each extra step is worth less, and the attacking part counts half for defensemen. From January 2, 2027 the slowing is set in rating points, 5 on every rating, instead of in goals. Forwards differ little in defense, so the same credit used to move that rating three times as far as offense: Luke Evangelista's defense got 18 points from the bonus, and now gets 7. Game forecasts barely changed (correlation .2851, was .2855).

**4. Ratings.** On each one, 50 is an average regular at the position and the usual best reads about 100, before the display scale. [How fast a rating climbs above average](#forwards-and-defensemen-near-the-top) depends on the position. Penalties drawn beyond those taken count as offense, and the reverse costs defense, both at 35% of what they are worth in goals. The owner judged full weight too much on January 2, 2027: it gave Connor McDavid 20 points of offense. The average regular, the usual best, the rating where playing more starts to help and the typical total were fitted again for it. The position curves were only shifted to keep defensemen and goalies where they stood as groups. Until the same day offense and defense were also multiplied by the share of a player's ice time spent at even strength. Overall already counts minutes in each phase, so that counted them twice: it lowered stars who play special teams and raised forwards who do not. It is gone. With the slower bonus, all of this moved game forecasts from .2855 to .2863. Special teams are rated from about 57 seconds a game, which is 20% of an average club's time in that phase.

**5. Overall.** Only these go in, and a test enforces it: the four ratings, ice time at five-on-five, on the power play and on the penalty kill, the average regular's ice time in each, and position. In every phase it is how good a player is there times how much he plays there.

All of it is one sum, with the same calculation for every phase and every position:

> worth of the phase × (rating − the rating where playing more starts to help) × ice time against the norm

| | Five-on-five | Power play | Penalty kill |
| --- | --- | ---: | ---: |
| Worth | 1 for forwards. For defensemen and goalies .645 up to 58, then .86. For defensemen .56 past 68 | .13 for forwards, .164 for defensemen | .075 |
| Rating | Offense and defense, [blended](#offense-against-defense) | Power play | Penalty kill |
| Starts to help at | 31.5 for forwards, 2 for defensemen, 23.3 for goalies | 20 for forwards, 35 for defensemen | 20 |

For defensemen, each point of the five-on-five blend past 2 earns .645, past 58 it earns .86, and past 68 .56, so the best two do not run away. At regular minutes, a blend of 40 earns 24.5 points, 50 earns 31.0, 60 earns 37.8 and 75 earns 48.6. Zero minutes earn nothing. The separate offense and defense ratings stay intact. Rank never enters the calculation.

Special-team time goes to better and more trusted players, so it only ever adds.

**Ice time** is what a player gets when healthy. Recent games count most, missed games cost nothing, and a short record pulls it down. In each phase it is measured against the average regular at the position, which is 1. Minutes past that count less and less. For defensemen the model takes the cube root of the five-on-five ratio and raises the special-team ratios to the power .45. Forwards use .8 and goalies use .4.

| Average regular, minutes a game | Five-on-five | Power play | Penalty kill |
| --- | ---: | ---: | ---: |
| Forward | 13.1 | 2.2 | 1.6 |
| Defenseman | 17.2 | 2.2 | 2.0 |

Big minutes say less about a defenseman. Among teammates, from 2018–19 to 2026–27, opening-day offense and defense explained 54% of the differences in forwards' five-on-five minutes over the coming season, and 30% for defensemen.

Special-team averages are over regulars who get a real share. [Goalies](#goalies) have only defense, penalty kill and their share of the net.

**6. Scale.** Each position has one curve, set over eight seasons together so that the mix near the top is about 5 forwards per defenseman and 10.5 skaters per goalie. It is a rough baseline, not a quota, and should move when it pulls overall away from the four ratings. The display scale then puts an average regular near 73, stars in the 90s and the best above 100, with no top.

## What moves overall

Points of overall, before display, for a player at 65 in everything:

| Player | Ten more: offense | Defense | Power play | Penalty kill | No power-play time | No penalty-kill time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Forward, 15 + 3 + 2 minutes | 5.6 | 1.5 | 1.2 | .6 | −5.2 | −2.9 |
| Defenseman, 19 + 3 + 2.5 minutes | 3.4 | 4.5 | 2.0 | .9 | −6.1 | −3.9 |

## Forwards and defensemen near the top

The owner judged that good defensemen were rated too high in every phase, a little on offense and the power play and by a wide margin on defense and the penalty kill. Good forwards were a little low on offense and defense, clearly low on the penalty kill, and right on the power play. Average and weaker players were right. So only ratings above an average regular changed, and the change grows the better the player is. `BEST` in the engine holds the numbers. They are a judgment, not a measurement. Order within a position and phase never changes.

| The usual best, before the display scale | Offense | Defense | Power play | Penalty kill |
| --- | ---: | ---: | ---: | ---: |
| Forward | 105 | 105 | 100 | 115 |
| Defenseman | 85 | 75 | 91 | 81 |
| [Goalie](#goalies) | | 80 | | 75 |

Overall used to be fitted to 3.5 forwards per defenseman. Kept there, the fit stretched defensemen back out and lifted the best attacking ones above where they started. At 5, the lowest of the ratios tried (4, 4.5 and 5) where no leading defenseman gains, the top 100 on January 1, 2027 holds 72 forwards, 16 defensemen and 12 goalies. It held 68, 21 and 11 before. With no fitting at all, defensemen would average 11 over eight seasons.

The best of all positions still reads about 100 in overall, so lifting forwards' phases changes their order and not their level.

Defensemen were lowered twice. The first numbers, 95, 85, 95 and 85, still left them too high. The second time the position curves were left alone, so the cut reaches overall in full: the top 100 on January 1, 2027 holds 74 forwards, 13 defensemen and 13 goalies, and eight past seasons average 9 defensemen. Fitting the curves again would undo that.

On January 2, 2027 the owner found the best five defensemen a little low and most behind them too high: defensemen were a fifth of the early list and well over a third further down. The cause was inside overall. Five-on-five play earned a defenseman credit from a rating of zero, where a forward starts at 31.5, so ordinary defensemen got a great deal for being on the ice at all. They were moved to start at 28 with each point worth more, and power-play work starts to help at 35 instead of 20 but then gains faster. The top five rose about 1 as displayed, 6 to 12 held, 13 to 30 fell 2 to 3 and those behind them 3 to 4.

That went a little too far. Later that day the owner wanted defensemen from about the 10th on slightly higher, and the weakest ones higher still. So they now start to earn at 16, and each point is worth .86 instead of 1.12. The two meet at a blend of 68, where the elite begin, so the top ten did not move. As displayed, 10 to 15 rose .4, 16 to 40 about 1, 41 to 100 about 2 and the rest 1 to 2.

The owner then wanted those from about the 50th on a little higher again. Below a blend of 58, about where the 40th defenseman stands, a point is now worth a quarter less, .645 against .86, so an ordinary defenseman loses less for each point he is short of a good one. Earning starts at 2 as a result. The top 40 did not move, 50 to 64 rose .3 as displayed, 65 to 100 about .7 and the rest about 1. Nothing is adjusted after the rating.

| Share of defensemen | Top 50 | 100 | 200 | 300 | 400 | 500 | 600 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| January 1, 2027, before | 24% | 30% | 36% | 38% | 35% | 34% | 35% |
| Start at 28 | 24% | 20% | 22% | 23% | 24% | 23% | 26% |
| January 1, 2027, now | 24% | 22% | 26% | 30% | 30% | 29% | 30% |
| Eight past seasons, now | 18% | 21% | 27% | 30% | 30% | 30% | 29% |

It has to rise in the end, because 31% of everyone who plays is a defenseman. The four ratings did not move in any of these steps, nor did any forward.

## Goalies

| Rating | What it covers | Part of overall |
| --- | --- | ---: |
| Defense | Saves at five-on-five | 78% |
| Penalty kill | Saves with his club a skater or two short | 22% |

The parts match the chances goalies have faced since 2016–17. The total is then multiplied by his share of the net when healthy. Too many straight games without him to be rest for a goalie with his share are read as an absence and left out, and a long absence does not make him a newcomer. Every goalie has to kill penalties, so unlike a skater he gets nothing for doing it, and a poor rating there costs him.

There is no offense, and no power play: a goalie sees about three goals a season there, and the differences between goalies are no bigger than luck. Overtime, empty nets and penalty shots are left out too.

Both are goals prevented against what the chances were worth. Each rests mostly on his record in that situation and partly on the other, by as much as past seasons say. The penalty kill has few chances, so luck is allowed for more there and the other record matters more: for every point of his own record the other counts about .6, against .3 at five-on-five.

Above average, goalies' two ratings climb slower than forwards'. At first the best read 100 before the display scale like forwards, which put Sorokin at 136 and 145 when no forward passed 108 on defense. The owner called that grossly overrated. He now reads about 102 and 98, and goalies at or below average did not change.

Goalies have their own fixed numbers, fitted to 10.5 skaters per goalie near the top. When the two ratings were lowered, the goalie curve was set to keep every goalie's overall where it was, within 2 points. On January 2, 2027 the whole group still read a touch high overall, so the goalie curve came down 3 points: about 3 as displayed for the best and 1.5 for an average starter. Their defense and penalty kill ratings did not move. Skaters' numbers were not touched, so a new fit may differ from all of these by a few points.

Later that day the owner found the top goalies still high, and wanted them further apart with the middle of the group a little higher. Overall paid too much for being a workhorse: a heavy share of the net now counts to the power .4 instead of .7, and a goalie starts to earn at 39.5 instead of 41. The top five fell 1.2 to 2.7 as displayed, the next seven about .2, and the rest rose about .5 to 1. Their defense and penalty kill ratings did not move.

The owner then wanted goalies from about the 10th on slightly higher, and the weakest ones higher still. A goalie was moved to start earning at 32 instead of 39.5, with each point worth .86 instead of 1. The two meet at 85, which only the very best pass. As displayed, the top three moved less than 1, 4 to 9 rose about 1, 10 to 15 about 2, 16 to 64 about 3 and the last ones 4 to 5. With the same change for defensemen, game forecasts went from .2864 to .2873.

Next the owner wanted goalies from about the 18th on higher still. They follow the same rule as defensemen: below 58 a point is worth .645 instead of .86, and earning starts at 23.3. The top 15 did not move, 18 to 22 rose .6, 23 to 32 about 1, 33 to 80 nearly 2 and the last few 4 to 5. Over eight past seasons goalies are 9% of the top 100, 11% of the top 200 and 13% of the top 500, more than the baseline mix further down. Game forecasts went from .2873 to .2883.

## Goalies with few games

Both ratings count in full only once a goalie has the games to back them up. Until then he sits near a backup's level, about 68. Both what counts and how fast depend on recent hours, where a game counts half after two years, and on age.

| Share of his own results that counts | 10 games | 20 | 35 | 60 | 80 | 100 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Under 23 | 7% | 26% | 62% | 100% | 100% | 100% |
| 25 | 4% | 16% | 41% | 84% | 100% | 100% |
| 27 and older | 3% | 10% | 28% | 65% | 90% | 100% |

Before this he got the same credit for every game up to 75, whatever his age, so 20 good games already earned 27%. That came on top of the allowance for luck in step 2, which still applies and depends on shots faced and not only on a rate.

Since 2017–18, goalies with fewer than 20 recent hours went on to allow about .07 goals an hour more than chance quality says, and the engine expected .03. So the harder hold fits. The faster path for young goalies is the owner's judgment: too few of them have played to test it.

Birth dates come from the NHL's player pages. `goalie-births.json` holds everyone through December 2026 and the nightly job adds newer ones. Without one, a goalie is treated as 27.

The baseline mix was 9.25 skaters per goalie. Kept there, the fit lifted the proven goalies to fill the places the unproven ones left. The season rating ignores history and age, and uses 75 hours for everyone.

## Offense against defense

A player equally good at both is split 80% offense for forwards and 60% defense for defensemen. The better he is at one side, the more that side counts. Everyone plays at both ends of the ice, so neither side ever counts for less than 15%. Improving either side always helps. Offense's share of the next point among the top 200 on January 1, 2027:

| | Most defensive 5% | Middle player | Most offensive 5% |
| --- | ---: | ---: | ---: |
| Forwards | 65% or less | 81% | 84% or more |
| Defensemen | 27% or less | 46% | 62% or more |

The 60% for defensemen is the owner's figure. Forwards were at 70%, a judgment between the owner's 60% and what coaches do, until January 2, 2027. The owner then found scorers such as Kyle Connor and Cutter Gauthier too low and checkers such as Shane Pinto and Blake Coleman too high. At 80%, learning from goals alone, game forecasts improved from .2863 to .2880, and the split follows a player's strengths faster, so a clearly defensive forward is still mostly defense. The forward curve was lowered so the very best stay where they were. Among teammates, ratings on opening day were compared with five-on-five minutes over the coming season, 2018–19 to 2026–27. Coaches' minutes followed offense almost alone for forwards, and about 60% offense for defensemen, where anything from 40% to 80% matched almost as well. Coaches' minutes are not the same as talent, so this guided the choice and did not make it.

## What changed from version 3.6

Version 3.6 was correct but ran through seven earlier versions, each patching the last.

| Part | Now |
| --- | --- |
| Offense and defense added up in goals, with half of a weakness covered | **Replaced** by the blend above |
| Fixed special-team percentages that took from five-on-five, by share of the club's time | **Replaced** by rating times ice time in each phase, added on top |
| Separate measures of ice time: total minutes, share of special teams, and a longer memory for injured players | **Replaced** by one estimate for all three phases |
| Ice time as evidence of offense | **Removed.** Ice time already counts in overall |
| Defenseman stretch from version 3.3, light-use correction from version 3.2 | **Removed.** The position curves do this |
| Group weights from version 3.4 | **Removed.** Left over from a different formula |
| Club-decline bonus, ice time as evidence of defense, holding back goalies with few games ([now harder](#goalies-with-few-games)) | Kept |

Two more repairs:

- The opponent adjustment used version 3.2's ratings. It now uses this engine's own.
- Overall is computed from the four ratings. Before, both were computed side by side from the same numbers.

## The season rating

How good a player's season has been, from that season alone. It is the same calculation on the same scale, with four differences:

| | Talent | Season |
| --- | --- | --- |
| Games | All since 2016–17, fading | This season's only, all counting the same |
| Missed games | Cost nothing | Earn nothing: a player's total is multiplied by his share of the club's games |
| What evidence is worth | Learned from earlier months | The same lessons as today's talent, since one season is too short to learn from |
| Opponents | Judged by their talent at the time | The same |

A goalie's games reach him through his share of the net. A season in progress reads as a full one at the same pace.

It is in the nightly files, and the app does not show it. These counts are from before the second cut to defensemen. Through December 31, 2026, the top five were McDavid 115, Jackson Blake 100, Draisaitl 99, Quinn Hughes 97 and Kaprizov 96. The top 100 held 72 forwards, 19 defensemen and 9 goalies, and the seasons ending 2019 to 2027 average 72, 17 and 11. Before [forwards and defensemen were moved](#forwards-and-defensemen-near-the-top), among players with more than 25 games it correlated .95 with the season rating it replaces and .85 with talent.

One season says much less than several, especially for goalies, who are held closer to average.

## What keeps it safe

The engine takes season files in and gives ratings out. It saves nothing, changes nothing it was given, and the same games always give the same ratings, in whatever order they are listed.

- **Before rating**, every season file is checked. A missing number, a player or game listed twice, a count below zero, a player on the ice who did not dress or a game from before the season stops the run and names the season. Nothing is repaired or dropped quietly.
- **After rating**, every player must have overall and the ratings his position needs, or the run stops. An empty power play or penalty kill for a skater is normal: he does not play it enough.
- **Later games never reach back.** Ratings for an earlier day use only games before it. Only his listed position comes from the whole season.
- **Opening night works**, even with one game and no goals, power plays or penalty kills.

`test_hockey_pipeline.py` proves each of these on a small made-up league that goes through the whole calculation. It also holds the ratings of six made-up players, so any change to a number fails a test until the new ones are copied in on purpose.

On January 2, 2027 these checks were added and four faults on rare days were fixed: a crash and goalie season ratings of 160 after a single game, a lost power-play record if opening night had no power play, a crash on a player without a name, and time at a club counted wrongly for someone who left and came back in one season. That last one had happened to two players in ten seasons. No current rating moved.

## Limits

- No single test says whether a version is right. Past results, coaches' use, the mix of positions and the players who move are all checks. None of them is what the rating measures.
- The penalty-kill rating rests mostly on five-on-five chances prevented and use. Penalty-kill results are too noisy.
- Ice time is also evidence in defense and special teams, because it shows who coaches trust in hard minutes. Without it, sheltered third-pair defensemen rate like stars, so it stays.
- Typical errors for overall, measured on earlier versions before the display scale, are about 4 points for top forwards, 5 for top defensemen and 7 for top goalies.

## Changing it

1. Change the step that owns the idea. Do not add a correction after it.
2. `python scripts/python/nhl_rating/hockey_fit.py .local-data/nhl-rating fit` prints new fixed numbers for `SCALE`.
3. `backtest` in place of `fit` shows how well ratings line up with past games. Use it as one check, never as the unit of the rating.
4. Run `test_hockey_engine.py` and `test_hockey_pipeline.py`, copy in the new numbers the second one prints, then install the [nightly job](../operations/hockey-nightly.md) into a separate folder and compare before publishing.
