# Nightly hockey ratings

Every morning one job downloads the latest NHL games and rebuilds [Hockey Talent](../product/hockey-engine.md), which says how good each player is now, and the [season rating](../product/hockey-engine.md#the-season-rating), which says how good his season has been. It runs on this computer and writes only files on it, unless it is told to [share them with the app](#in-the-app). It never touches the production database or the 05:00 [production ratings job](../../scripts/README.md#nightly-2026-27-ratings).

## Where things are

Results are in `.local-data/nhl-rating/nightly`:

| File                 | What it holds                                                           |
| -------------------- | ----------------------------------------------------------------------- |
| talent.csv           | Talent for every player, latest games included                          |
| season.csv           | The season rating for everyone who has played this season               |
| daily/2026-12-30.csv | Both ratings as they stood after that day's games                       |
| app.json             | What the app shows for this season                                      |
| status.json          | How current the ratings are, and what went wrong if the last run failed |
| log.txt              | One line per run                                                        |

The job itself is in the `GSHL-hockey-nightly` folder of the Windows user profile. It holds a fixed copy of the code and of the finished seasons 2017 to 2026, plus downloaded games. Editing the code in this repository changes nothing until the next install. The folder is outside AppData because Python from the Microsoft Store quietly redirects new files there, and outside OneDrive so that working files are not synced.

## What a run does

1. Stop at once if today is already done with the installed code.
2. Check every installed file against its fingerprint.
3. Download all 32 club schedules, and every report for games less than three days old when last downloaded. The NHL still corrects those. Older reports are reused. It also gets the birth date of any goalie it has not seen before. Games the shift feed gets wrong are rebuilt from the NHL's official shift reports when those agree with the box score.
4. Stop if nothing changed since the last published ratings.
5. Rebuild the season from its first game and the ratings from scratch. Nothing is carried over from the night before, so a bad night cannot linger.
6. Check the result, then replace the files.

Rebuilding takes about two minutes, plus the download. The first one, on December 31, 2026, used 639 of 641 games. The pages for versions up to 3.5 used 632, because seven games needed official shift reports that had not been downloaded. Most ratings differ by less than a point for that reason, and the largest by about 4.

## When a run holds

The last good ratings stay in place, with the reason in status.json and log.txt, if any of these happens:

- the NHL has not finished a game from an earlier day, or a download fails
- an installed file changed
- a finished game is missing, or there are fewer games or players than before
- at least three new games, and more than a quarter of them, fail the report checks
- a season file has a missing number, a player or game listed twice, or anything else [the engine refuses](../product/hockey-engine.md#what-keeps-it-safe)
- a player has no rating
- 1 in 20 players moved more than 3 points for talent or 5 for the season, for each day since the last update
- anyone with 20 games moved more than 30 points, for each day since the last update

The movement limits come from replaying eight nights in December 2026 (on the internal 50/100 scale, the busiest night moved 1 in 20 players by 0.9 points, and the furthest anyone with 20 games moved was 4.4; on the display scale, top-end slope reaches 1.45×, so the single-player limit is 30). On the last two nights of December, 1 in 20 season ratings moved by up to 0.6 points on the display scale, and the furthest anyone with 20 games moved was 2.8.

The task tries again every hour until 12:15. After the first success the later tries stop immediately. A missed start runs when the computer is next available, and the next success catches up on every missed day.

To publish after reviewing a held result, run the job by hand with `--accept`.

A new formula moves many ratings at once, so the first run after installing one is normally held. Review it, then use `--accept` that one time.

## In the app

The app shows Hockey Talent on Best-on-Best rosters and on every player's NHL tab, where skaters also get offense, defense, power play and penalty kill. Files without those four still work. App versions from before January 1, 2027 refuse files that have them, so release the app first and install the job second. It comes from `nhl-hockey-ratings.json` on the public `ratings-data` branch, which is a copy of app.json. It also carries the season rating, which the app ignores. The browser checks for a newer one every hour. The job puts it there only when run with `--share dreamsbydutch/new-gshl`, using the signed-in GitHub command line. Without that option nothing leaves this computer and the app keeps showing the last shared ratings.

Sharing reads the file back, and refuses to replace newer ratings with older ones. If it fails, the ratings on this computer are still updated, the reason goes to log.txt and the next hourly try shares without rebuilding.

## By hand

```powershell
$nightly = "$env:USERPROFILE\GSHL-hockey-nightly"
python "$nightly\code\hockey_nightly.py" run --home $nightly --out .local-data\nhl-rating\nightly
```

Add `--offline --date 2026-12-20 --out SOME_FOLDER` to see the ratings as of an earlier day from downloaded games. Offline runs can go side by side if each has its own output folder.

After changing any rating code, test it, then install again from the repository root. Downloaded games are kept, and the next run rebuilds even without new games.

```powershell
python scripts\python\nhl_rating\hockey_nightly.py install --source .local-data\nhl-rating --home $nightly
```

Install also needs the finished seasons' files in `.local-data/nhl-rating/hockey-evidence`, which the product pages explain how to build. Season files from before January 2, 2027 lack goalies' saves by situation (`nets`). Rebuild them with `hockey_games.py` first.

## The scheduled task

`GSHL-Hockey-Ratings-2026-27` starts at 06:15 every day through June 30, 2027. Pause it with `Disable-ScheduledTask -TaskName GSHL-Hockey-Ratings-2026-27` and resume it with `Enable-ScheduledTask`. You must be signed in to Windows, and the task can wake the computer from sleep.

The hourly repeat is part of the schedule on purpose. Windows' own restart setting does not rerun a script that ends with an error.

Next season needs a new setup: 2026–27 joins the finished seasons, the season number in hockey_games.py moves on, and the ratings are reviewed.
