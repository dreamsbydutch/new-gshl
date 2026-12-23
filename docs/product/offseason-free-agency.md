# Offseason free agency

Free Agency in the Locker Room and League Office uses the same UFA market.
Teams handle RFAs during re-signing. After the final signing day in Toronto,
eligible unsigned players become UFAs until the next draft starts. Both dates
must be configured. A contract's future RFA expiry does not restrict the
current UFA offer.

The market opens on skaters. Select G for goalies. Search by name or NHL
abbreviation and sort by annual salary, overall rating, or NHL stats.
NHL stats default to the latest season with data. Choosing an earlier year
changes only the stat columns. A dash means no recorded value for that season.
Owners see players with at least one affordable term by default. Clear **Fits
my cap** to include players over budget. Use the roster tiles to filter by
position, or the compact buttons when there are no tiles. Select **Offer** to
replace that player's stats with the term picker and offer review. Choose one,
two, or three years at 125% of salary. **Close** restores the stats.
The first offer starts a shared seven-day matching period. Expand active
negotiations to see deadlines, competing offers, and odds.

## Market calendar and preview

The Locker Room shows Waivers through the season's last Toronto calendar day.
Free Agency takes its place the next day, with offers closed during re-signing.
Waivers returns on the next season's start date. Saved tabs follow the calendar.

On a preview deployment, choose **Preview offseason** from Waivers, or open
`/lockerroom?view=freeAgency&preview=offseason` while signed in. The preview
uses projected unsigned players and current cap data. Owners can choose terms
and review an offer. Submission is disabled. **Exit preview** restores the
live calendar without changing league dates.

## Locker Room access

Market requires an active account with the owner or commissioner role linked
to an active owner and franchise. Opening any Market tab switches to that
owner's team, even from a saved link to another team. The team heading stays
locked. Owners can still choose a trade partner and browse other teams
outside Market. Ineligible visitors land on the roster.

Convex checks the active fantasy season and its Toronto start and end dates
before returning waiver candidates or assigning a player. The offseason
preview cannot change those dates or open a transaction window.

Only the recipient can accept or decline a trade proposal. Acceptance
rechecks both franchises, the sending rosters, draft picks and cap space.
An accepted trade or a commissioner-recorded trade expires other open offers
involving the transferred assets. The navigation badge reads an incoming
count without loading player or contract details.
