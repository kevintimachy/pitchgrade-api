# PitchGrade API

REST API for youth football academies. Coaches upload post-match stats as CSV files. The API matches each row to a player, stores the stats and calculates a position-weighted **1.0–10.0 performance rating** for each player in each match.

Built with **Node.js, Express 5, MongoDB (Mongoose) and JWT auth**. One deployment serves many academies, and each academy's data is kept separate.

---

## Contents
- [Features](#features)
- [Tech Stack](#tech-stack)
- [Getting Started](#getting-started)
- [Project Structure](#project-structure)
- [Architecture](#architecture)
- [Data Model](#data-model)
- [Authentication & Roles](#authentication--roles)
- [API Reference](#api-reference)
- [CSV Upload Format](#csv-upload-format)
- [Rating Algorithm](#rating-algorithm)
- [Errors](#errors)
- [Known Limitations](#known-limitations)

---

## Features
- **Multiple academies on one deployment.** Every document is scoped by `academyId`, which comes from the signed JWT.
- **Role-based access** for `admin`, `coach` and `staff`. A coach can only manage the teams they are assigned to.
- **Invite-code onboarding.** An admin creates a single-use, expiring code tied to one email address and one role.
- **CSV stats import.** The file is read as a stream, checked row by row and logged in an `Upload` record. Uploading the same file again updates the existing stats instead of duplicating them.
- **Automatic player creation.** Players are matched by normalized name. A name the API hasn't seen before creates a new player.
- **Fair rating engine.** Every action is worth the same for every position, and each player is compared with what is normal for their role and minutes. An average game rates 6.5 for any position. Each rating comes with a breakdown of where it came from.
- **Ready for a frontend.** Performance results include player, team and match names. Player summaries and team leaderboards are calculated in MongoDB. `GET /auth/me` restores a session after a page refresh, and upload history is available.
- **Filtering and paging** on the players, performances and uploads endpoints.

## Tech Stack
| Concern | Library |
|---|---|
| HTTP server | `express` v5 (rejected promises go to the error handler automatically) |
| Database | `mongoose` v9 / MongoDB |
| Auth | `jsonwebtoken`, `bcryptjs` |
| File upload | `multer` (saves to disk in `uploads/`) |
| CSV parsing | `csv-parse` (streaming) |
| Dev | `nodemon` |

---

## Getting Started

### 1. Install
```bash
npm install
```

### 2. Configure
Create a `.env` file in the project root:

| Variable | Required | Example | Notes |
|---|:---:|---|---|
| `MONGO_URI` | ✅ | `mongodb://127.0.0.1:27017/pitchgrade` | MongoDB connection string |
| `JWT_SECRET` | ✅ | `a-long-random-string` | Signs and verifies JWTs |
| `PORT` | ❌ | `8000` | Defaults to `8000` |
| `NODE_ENV` | ❌ | `production` | In production, the details of 500 errors are hidden |

### 3. Run
```bash
npm run dev   # nodemon, restarts on file changes
npm start     # plain node
```

Health check: `GET /` returns `{ "message": "PitchGrade API running" }`

### 4. Quick tour with curl
```bash
# Register an academy and its admin
curl -X POST localhost:8000/api/auth/register -H "Content-Type: application/json" \
  -d '{"name":"Riverside FC Academy","email":"admin@riverside.test","password":"secret123","firstName":"Sam","lastName":"Lee"}'

TOKEN=<token from response>

# Create a team
curl -X POST localhost:8000/api/teams -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"name":"U16 Boys","ageGroup":"U16","competitionCategory":"male","league":"Regional Premier"}'

# Create a match
curl -X POST localhost:8000/api/matches -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"teamId":"<teamId>","opponent":"Northside United","matchDate":"2026-03-14","isHome":true}'

# Upload match stats
curl -X POST localhost:8000/api/upload/csv -H "Authorization: Bearer $TOKEN" \
  -F "file=@match-stats.csv" -F "matchId=<matchId>"

# See the ratings
curl "localhost:8000/api/performances?matchId=<matchId>" -H "Authorization: Bearer $TOKEN"
```

---

## Project Structure
```
API/
├── app.js                  Entry point: env, DB connection, middleware, route mounting, error handler
├── config/
│   └── db.js               Mongoose connection (exits the process on failure)
├── middleware/
│   ├── auth.js             Checks the Bearer JWT and sets req.academyId / req.userId / req.userRole
│   └── errorHandler.js     Last middleware; maps Mongoose, Multer and JSON errors to 4xx, everything else to 500
├── routes/                 Route files: path + auth middleware + controller function
├── controllers/            Request logic: role checks, validation, academy-scoped queries
├── models/                 Mongoose schemas and indexes
├── services/
│   ├── ratingService.js    calculateRating() + updateRatingsForMatch()
│   └── statsService.js     Aggregation stages that add names to performances, player summary, team leaderboard
├── utils/
│   ├── queryParams.js      Shared parsing for date ranges, paging and ObjectId query values
│   ├── validateCoach.js    resolveCoachId(): checks that a coachId is a coach in the caller's academy
│   └── fileCleanup.js      safeDeleteFile(): removes temporary upload files
└── uploads/                Temporary storage for multer (files are deleted after processing)
```

## Architecture

```
Client
  │  Authorization: Bearer <JWT>
  ▼
cors → express.json → /api/<resource> router
  ▼
auth middleware ── decodes the JWT → req.academyId, req.userId, req.userRole
  ▼
controller
  1. role / ownership check (admin? coach of this team?)
  2. input validation (ObjectIds, dates, numbers, allowed fields)
  3. query scoped to { academyId: req.academyId }
  4. JSON response
  ▼
errorHandler (anything thrown or passed to next(err))
```

**Design notes**
- **Routes stay thin.** Each route file only lists the path, the `auth` middleware and the controller function. All logic, including permission checks, lives in the controllers.
- **Data is scoped by academy.** `academyId` always comes from the token, never from the request body. Every read and write filters on it, or compares it against the loaded document.
- **Ratings are calculated, never entered.** Clients cannot set `rating`. It is recalculated after every CSV import (in bulk for the whole match) and after every `PATCH` to a performance.
- **Stats are calculated in the database.** Summaries and leaderboards are MongoDB aggregation pipelines, so the client never downloads raw rows to work out averages.
- **Responses only add fields.** Joined display data (`player`, `team`, `match`, `uploadedBy`) appears alongside the original `*Id` fields, never in place of them.

---

## Data Model

```
Academy
 ├── User          admin | coach | staff | player
 ├── InviteCode    single-use code → creates a User with a set role
 ├── Team          coachId → User(coach)
 │    └── Match
 │         ├── Upload        one CSV import (status, row counts, per-row errors)
 │         └── Performance   one per (player, match), holds the stats and the rating
 └── Player        matched by normalizedName within the academy
```

| Model | Key fields | Notes |
|---|---|---|
| **Academy** | `name`, `slug` (unique), `ownerUserId`, `status` | Created by `register` |
| **User** | `email` (unique, global), `passwordHash`, `role`, `status` | Only `active` users can log in |
| **InviteCode** | `code`, `role` (`coach`/`staff`), `invitedEmail`, `expiresAt`, `isActive` | Only one active code can have a given value |
| **Team** | `name` (unique per academy), `ageGroup`, `competitionCategory` (`male`/`female`), `league`, `coachId`, `archivedAt` | Deleting a team sets `archivedAt` (soft delete) |
| **Match** | `teamId`, `opponent`, `matchDate`, `competition`, `isHome` | The same team, opponent and date is rejected as a duplicate |
| **Player** | `name`, `normalizedName`, `dateOfBirth`, `isActive`, `userId` | `normalizedName` is set automatically before validation |
| **Upload** | `matchId`, `status` (`processing`/`processed`/`failed`), `totalRows`, `successRows`, `failedRows`, `processingErrors[]` | Audit trail for each import |
| **Performance** | `playerId`, `matchId`, `teamId`, `uploadId`, `position` (`GK`/`DEF`/`MID`/`FWD`), 18 stat fields, `rating` (`null` when the player had 0 minutes) | `(academyId, playerId, matchId)` is unique |

---

## Authentication & Roles

Send the token returned by register, login or invite redemption with every request:
```
Authorization: Bearer <JWT>
```
Tokens last **7 days**. The token payload holds `academyId`, `userId`, `role`, `firstName` and `lastName`. A missing, invalid or expired token gets a `401`.

**Restoring a session in a frontend:** store the token, and on app load call `GET /api/auth/me`. A `401` means the token has expired, so send the user to login. Otherwise the response contains the user, the academy and (for coaches) the teams they coach.

| Capability | admin | coach | staff |
|---|:---:|:---:|:---:|
| Create invites, manage users | ✅ | | |
| Create / update / archive teams | ✅ | | |
| View teams and matches | ✅ | ✅ | ✅ |
| Create / update matches | ✅ | own teams | |
| Upload CSV | ✅ | own teams | |
| View upload history | ✅ | own teams | |
| View players | ✅ | ✅ | |
| View performances, player summaries, team leaderboards | ✅ | ✅ | ✅ |
| Edit performances | ✅ | own teams | |
| View / edit own user account | ✅ | ✅ | ✅ |

"Own teams" means teams where `team.coachId` is the caller's user ID.

**Onboarding flow**
1. `POST /api/auth/register` creates the academy and its first admin.
2. The admin calls `POST /api/invites` with `{ role, email, expiresAt }` and gets back an 8-character code.
3. The invited person calls `POST /api/invites/redeem` with `{ code, email, password }`. That creates their account and logs them in.

---

## API Reference

All paths start with `/api`. 🔒 means a JWT is required.

### Auth
| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/auth/register` | `name`*, `email`*, `password`*, `slug`, `firstName`, `lastName` | `{ token, academy, user }` |
| POST | `/auth/login` | `email`*, `password`* | `{ token, user }` |
| GET | `/auth/me` 🔒 | — | `{ user, academy, coachedTeams }` |

`/auth/me` example:
```json
{
  "user": { "id": "…", "email": "coach@riverside.test", "role": "coach", "status": "active", "firstName": "Cora", "lastName": "Ch", "academyId": "…", "lastLoginAt": "…" },
  "academy": { "id": "…", "name": "Riverside FC Academy", "slug": "riverside-fc-academy", "status": "active" },
  "coachedTeams": [{ "_id": "…", "name": "U16 Boys", "ageGroup": "U16", "competitionCategory": "male", "league": "Regional", "isActive": true }]
}
```
`coachedTeams` is always an empty array for users who aren't coaches. Archived teams are left out.

If you leave out `slug`, it is built from `name` (with `-2`, `-3`… added on a clash). A `slug` you supply yourself must be free.

### Invites
| Method | Path | Access | Body |
|---|---|---|---|
| POST | `/invites` 🔒 | admin | `role`* (`coach`\|`staff`), `email`*, `expiresAt`* |
| POST | `/invites/redeem` | public | `code`*, `email`*, `password`*, `firstName`, `lastName` |

### Users 🔒
| Method | Path | Access | Notes |
|---|---|---|---|
| GET | `/users` | admin | Query: `role`, `status` |
| GET | `/users/:id` | admin or self | |
| PATCH | `/users/:id` | self only | `firstName`, `lastName`, `email`, `password` |
| DELETE | `/users/:id` | admin | Admins can't delete themselves. Deleting a coach removes them as coach from their teams |

### Teams 🔒
| Method | Path | Access | Notes |
|---|---|---|---|
| POST | `/teams` | admin | `name`*, `ageGroup`*, `competitionCategory`*, `league`*, `coachId`, `isActive` |
| GET | `/teams` | any | Query: `isActive`, `competitionCategory`, `ageGroup`. Archived teams are left out |
| GET | `/teams/:id` | any | |
| GET | `/teams/:id/leaderboard` | admin, coach, staff | Each player's totals for the team, ranked. See below |
| PATCH | `/teams/:id` | admin | Any create field, plus `archivedAt`. Send `coachId: null` to unassign the coach |
| DELETE | `/teams/:id` | admin | Archives the team (`archivedAt` set, `isActive=false`) |

**Leaderboard query parameters:**

| Param | Default | Notes |
|---|---|---|
| `sortBy` | `averageRating` | `averageRating`, `goals`, `assists`, `matchesPlayed` or `minutesPlayed`. Ties are broken by average rating |
| `minMatches` | `1` | Leaves out players with fewer appearances. Useful so one great cameo doesn't top the table |
| `limit` | `10` | Max 100 |
| `from` / `to` | — | Match date range (`YYYY-MM-DD` covers the whole UTC day) |

```json
{
  "team": { "_id": "…", "name": "U16 Boys", "ageGroup": "U16" },
  "sortBy": "averageRating",
  "minMatches": 1,
  "count": 3,
  "players": [
    { "rank": 1, "playerId": "…", "name": "Alex Moore", "matchesPlayed": 2, "minutesPlayed": 180, "averageRating": 9.25,
      "bestRating": 9.8, "goals": 1, "assists": 1, "keyPasses": 7, "tacklesWon": 5, "interceptions": 3, "yellowCards": 0, "redCards": 0 }
  ]
}
```

### Matches 🔒
| Method | Path | Access | Notes |
|---|---|---|---|
| POST | `/matches` | admin / team coach | `teamId`*, `opponent`*, `matchDate`*, `isHome` (default `true`), `competition` |
| GET | `/matches` | any | Query: `teamId`, `opponent` (case-insensitive partial match), `fromDate`, `toDate` |
| GET | `/matches/:id` | any | |
| PATCH | `/matches/:id` | admin / team coach | `opponent`, `matchDate`, `competition`, `isHome` |

### Players 🔒 (admin, coach)
Players are created automatically by CSV uploads. There is no `POST /players` endpoint.

| Method | Path | Notes |
|---|---|---|
| GET | `/players` | See the query parameters below. Returns `{ total, count, players }` |
| GET | `/players/:id` | |
| GET | `/players/:id/summary` | Totals and averages for one player. Staff can use this one too. See below |

Query parameters for `/players`: `q` (name search), `isActive`, `userId`, `hasUser`, `dobFrom` / `dobTo` (`YYYY-MM-DD`, both ends included), `limit` (default 50, max 200), `offset` (default 0).

**Summary query parameters:** `teamId` (only matches for that team), `from` / `to` (match date range), `recent` (number of recent matches to include, default 5, max 20).

```json
{
  "player": { "_id": "…", "name": "Jordan Smith", "dateOfBirth": "2010-04-22T00:00:00.000Z", "isActive": true },
  "matchesPlayed": 2,
  "minutesPlayed": 170,
  "rating": { "average": 7.45, "best": 9.1, "worst": 5.8 },
  "totals": { "goals": 2, "assists": 1, "passesCompleted": 35, "passesAttempted": 47, "…": "every stat field, summed" },
  "per90": { "goals": 1.06, "assists": 0.53, "keyPasses": 1.59, "shotsTotal": 3.71, "dribblesSuccessful": 2.12, "tacklesWon": 0, "interceptions": 0, "recoveries": 2.65 },
  "rates": { "passAccuracy": 0.745, "tackleSuccess": null, "duelSuccess": 0.412, "shotAccuracy": 0.571 },
  "positions": [{ "position": "FWD", "count": 2 }],
  "recentForm": [
    { "_id": "…", "matchId": "…", "teamId": "…", "position": "FWD", "rating": 5.8, "minutesPlayed": 80, "goals": 0, "assists": 0,
      "match": { "opponent": "Eastfield", "matchDate": "2026-03-08T00:00:00.000Z", "isHome": false } }
  ]
}
```
- A rate is `null` when there were no attempts (for example, no tackles attempted).
- `recentForm` lists the newest match first, so reverse it to plot a form chart.
- A player with no matches in the range gets `matchesPlayed: 0` and `null` ratings, not a 404.

### Performances 🔒
| Method | Path | Access | Notes |
|---|---|---|---|
| GET | `/performances` | admin, coach, staff | See the query parameters below. Returns `{ total, count, performances }`, newest match first |
| GET | `/performances/:id` | admin, coach, staff | Includes `ratingBreakdown` (see [Rating Algorithm](#rating-algorithm)) |
| PATCH | `/performances/:id` | admin / team coach | `position` and any stat field. `rating` is recalculated, and the response includes `ratingBreakdown` |

Query parameters: `playerId`, `teamId`, `matchId`, `from` / `to` (match date; a `YYYY-MM-DD` value covers the whole UTC day). Paging (`limit` default 50, max 200, and `offset`) only applies when one of the two is supplied. Otherwise all matching results are returned.

Every performance returned by the list, get-by-ID and `PATCH` endpoints includes the display info a UI needs. The original ID fields are still there:
```json
{
  "_id": "…", "playerId": "…", "teamId": "…", "matchId": "…", "uploadId": "…",
  "position": "MID", "minutesPlayed": 90, "goals": 1, "…": "all stat fields", "rating": 9.8,
  "player": { "_id": "…", "name": "Alex Moore" },
  "team":   { "_id": "…", "name": "U16 Boys", "ageGroup": "U16" },
  "match":  { "_id": "…", "opponent": "Eastfield", "matchDate": "2026-03-08T00:00:00.000Z", "isHome": false, "competition": null }
}
```

### Uploads 🔒
| Method | Path | Access | Notes |
|---|---|---|---|
| POST | `/upload/csv` | admin / team coach | `multipart/form-data`: `file`* (CSV), `matchId`* |
| GET | `/upload` | admin / team coach | Upload history, newest first. See below |
| GET | `/upload/:id` | admin / team coach | One upload, including its full `processingErrors` list |

Coaches only see uploads for teams they coach. Filtering by another team's `teamId` gets a `403`.

**History query parameters:** `teamId`, `matchId`, `status` (`received`, `processing`, `processed` or `failed`), `limit` (default 50, max 200), `offset`.

The list endpoint leaves out `processingErrors` to keep responses small. Use `GET /upload/:id` to show the errors for one import. Both endpoints add the match, team and uploader details:
```json
{
  "total": 3, "count": 3,
  "uploads": [{
    "_id": "…", "status": "processed", "originalName": "stats.csv", "totalRows": 5, "successRows": 3, "failedRows": 2,
    "errorSummary": "2 row(s) had errors", "startedAt": "…", "completedAt": "…",
    "matchId": "…", "match": { "_id": "…", "opponent": "Northside", "matchDate": "…", "isHome": true },
    "teamId": "…", "team": { "_id": "…", "name": "U16 Boys", "ageGroup": "U16" },
    "uploadedByUserId": "…", "uploadedBy": { "_id": "…", "firstName": "Cora", "lastName": "Ch", "email": "coach@riverside.test" }
  }]
}
```

`POST /upload/csv` response:
```json
{
  "upload": { "_id": "…", "status": "processed", "totalRows": 18, "successRows": 17, "failedRows": 1, "…": "…" },
  "successRows": 17,
  "failedRows": 1,
  "errors": [{ "rowNumber": 9, "message": "Invalid dateOfBirth", "code": "INVALID_DOB" }]
}
```

---

## CSV Upload Format

The first row must be this header, with the columns **in this exact order**:
```text
name,position,dateOfBirth,minutesPlayed,goals,assists,passesCompleted,passesAttempted,keyPasses,tacklesWon,tacklesAttempted,interceptions,recoveries,duelsWon,duelsTotal,shotsOnTarget,shotsTotal,dribblesSuccessful,foulsCommitted,yellowCards,redCards
```

Example row:
```text
Jordan Smith,MID,2010-04-22,90,0,1,48,55,3,2,4,1,6,5,9,0,1,2,1,0,0
```

How rows are handled:
- **Player matching.** `name` is trimmed, lowercased and its spaces collapsed, then looked up within the academy. If no player matches, a new one is created, and `dateOfBirth` must then be a valid date.
- **Position.** Must be `GK`, `DEF`, `MID` or `FWD`. An empty value becomes `MID`.
- **Stats.** Values that aren't numbers become `0`.
- **Uploading again.** Performances are upserted on `(player, match)`, so uploading a corrected file overwrites the stats.
- **Row errors** (`NO_NAME`, `INVALID_DOB`, `PLAYER_CREATE`, `PERF_SAVE`) are recorded without stopping the import. The upload is marked `failed` only if every row fails.
- **Header mismatch** rejects the whole file with a `400`.
- After the import, ratings for **every player in the match** are recalculated in one bulk write.

---

## Rating Algorithm
Source: [`services/ratingService.js`](services/ratingService.js). Every weight and benchmark is a named constant at the top of that file.

### Fairness rules
1. **Same action, same value.** A goal is worth +1.0 whether a striker or a centre-back scores it. The same goes for every other action.
2. **Judged against the role.** Each position has an expected output for its minutes. Doing more than expected raises the rating, and doing less lowers it. **An average game for any position rates exactly 6.5**, so no position is favoured by the formula.
3. **Fair to substitutes.** Expectations scale with minutes played, so a substitute isn't punished for doing less in less time. Per-90 extrapolation would inflate short appearances, so it isn't used.
4. **Success rates count with volume.** Pass, tackle and duel success rates count in proportion to how many were attempted, so 2/2 passes isn't treated like 50/55.
5. **Short appearances are weighted cautiously.** Under 45 minutes, the performance part of the rating is pulled partway toward 6.5, never below 50% weight. A 10-minute scorer and a 90-minute scorer end up level, with the sub no longer ahead.
6. **Discipline is never scaled down.** A card costs the same for a starter and a substitute.
7. **No minutes, no rating.** A player with 0 minutes gets `rating: null` and is left out of summaries and leaderboards, so unused subs don't distort averages.

### Formula
```
for each action:  value × (actual − expectedPer90[position] × minutes / 90)
for each rate:    (successRate − benchmark[position]) × weight × min(1, attempts / fullVolume)
performance    =  sum of the above × evidenceWeight
evidenceWeight =  min(1, 0.5 + 0.5 × minutes / 45)
raw            =  6.5 + performance + discipline
rating         =  softCap(raw), clamped to 1.0–10.0, rounded to 0.1
```
`softCap` leaves scores up to 9.0 unchanged and squeezes anything above that toward 10, so a 10.0 needs a truly exceptional game. A raw score of about 12 or more is needed.

**Value of each action (all positions):**

| Action | Value | | Action | Value |
|---|---|---|---|---|
| Goal | +1.00 | | Tackle won | +0.15 |
| Assist | +0.70 | | Interception | +0.15 |
| Key pass | +0.25 | | Recovery | +0.05 |
| Shot on target | +0.15 | | Yellow card | −0.50 |
| Successful dribble | +0.10 | | Red card | −2.00 |
| | | | Foul committed | −0.10 |

**Success rates:**

| Rate | Weight | Full volume at |
|---|---|---|
| Pass accuracy | 4.0 | 40 attempts |
| Tackle success | 1.5 | 6 attempts |
| Duel success | 2.0 | 10 duels |

**Expectations by position** (per 90 minutes, set at youth level):

| | Goals | Assists | Key passes | Shots on target | Dribbles | Tackles won | Interceptions | Recoveries | Pass % | Tackle % | Duel % |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **GK** | 0 | 0 | 0.05 | 0 | 0 | 0.1 | 0.5 | 4.0 | 70% | 50% | 60% |
| **DEF** | 0.05 | 0.05 | 0.3 | 0.1 | 0.3 | 2.0 | 2.0 | 6.0 | 82% | 65% | 58% |
| **MID** | 0.15 | 0.2 | 1.2 | 0.5 | 1.0 | 1.5 | 1.0 | 5.0 | 80% | 60% | 50% |
| **FWD** | 0.45 | 0.2 | 1.0 | 1.2 | 1.5 | 0.5 | 0.3 | 2.5 | 70% | 55% | 45% |

### Example ratings
| Performance | Rating |
|---|---|
| Exactly average game, any position | 6.5 |
| FWD, 90 min, quiet (no shots on target, poor duels) | 4.6 |
| FWD, 90 min, 1 goal | 7.1 |
| FWD, 10-minute sub, 1 goal | 7.1 |
| FWD, hat-trick + assist | 9.8 |
| MID, 3 goals | 9.3 |
| MID, dominant without scoring (62/66 passes, 4 key passes, 4/5 tackles) | 9.2 |
| MID, 2/2 passes in 90 min, nothing else | 5.2 |
| DEF, 5/5 tackles, 5 interceptions, 50/54 passes | 8.8 |
| DEF, goal + assist + solid defending | 8.7 |
| DEF, red card after 55 min | 4.6 |
| GK, accurate distribution + sweeping | 7.6 |
| Unused sub (0 min) | `null` |

### Rating breakdown
`GET /performances/:id` and `PATCH /performances/:id` include a `ratingBreakdown` showing where the rating came from. A UI can use it to explain a rating. This example is a midfielder with a hat-trick and a yellow card:
```json
"ratingBreakdown": {
  "rating": 8.9, "position": "MID", "baseline": 6.5, "evidenceWeight": 1, "rawScore": 8.91,
  "categories": { "attacking": 3.13, "creativity": -0.19, "passing": 0, "defending": -0.03, "duels": 0, "discipline": -0.5 }
}
```

### Changing the formula
Edit the constants in `ratingService.js`, then recalculate every stored rating:
```bash
npm run ratings:recalc
```
The script only rewrites ratings whose value has changed, so it's safe to run more than once.

---

## Errors
Every error response has a `message`, so a UI can always show `body.message`:
```json
{ "message": "Human-readable description" }
```

When a request breaks a schema rule, the response also says which fields failed, so forms can mark them:
```json
{
  "message": "Validation failed",
  "errors": { "league": "Path `league` is required." }
}
```

| Status | Meaning |
|---|---|
| 400 | Validation failure: missing or invalid field (`errors` lists the fields), bad ObjectId, bad date, malformed JSON, CSV header mismatch, upload problem |
| 401 | Missing, invalid or expired token (`"Invalid token"` / `"Token expired"`), or wrong login details |
| 403 | Wrong role, not the team's coach, or the resource belongs to another academy |
| 404 | Resource not found in your academy |
| 409 | Duplicate (team name, match, email). Unique-index clashes also include `fields` |
| 500 | Unexpected server error. When `NODE_ENV=production` the message is replaced by `"Server Error"` so internal details aren't exposed |

---

## Known Limitations
- **Players are identified by name.** Two players with the same name in one academy are treated as the same player.
- **No goalkeeper-specific stats.** The schema has no saves or goals-conceded fields, so GK ratings rely on distribution, duels and sweeping actions.
- **Expectations are fixed estimates.** The per-position expectations are educated guesses for youth football, not measured from your data. Calculating them from each academy's own averages would make ratings fit that academy's level better.
- **Some actions aren't captured.** There are no clearances, blocks, aerial duels or crosses, so a defender whose game is mostly clearing headers may be underrated.
- **Players can't be edited.** Players are only created through CSV uploads. There are no endpoints to edit, deactivate or merge them.
- **Uploads are processed during the request.** Very large CSV files keep the request open until processing finishes.
- **No tests yet.** `npm test` is a placeholder.

## License
MIT © Kevin Timachy
