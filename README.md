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
- **Rating engine.** Stats are converted to per-90-minute values and weighted by position. Short appearances are pulled back toward the baseline.
- **Filtering and paging** on the players and performances endpoints.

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
│   └── errorHandler.js     Last middleware; turns thrown errors into { message } JSON
├── routes/                 Route files: path + auth middleware + controller function
├── controllers/            Request logic: role checks, validation, academy-scoped queries
├── models/                 Mongoose schemas and indexes
├── services/
│   └── ratingService.js    calculateRating() + updateRatingsForMatch()
├── utils/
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
| **Performance** | `playerId`, `matchId`, `teamId`, `uploadId`, `position` (`GK`/`DEF`/`MID`/`FWD`), 18 stat fields, `rating` | `(academyId, playerId, matchId)` is unique |

---

## Authentication & Roles

Send the token returned by register, login or invite redemption with every request:
```
Authorization: Bearer <JWT>
```
Tokens last **7 days**. The token payload holds `academyId`, `userId`, `role`, `firstName` and `lastName`. A missing, invalid or expired token gets a `401`.

| Capability | admin | coach | staff |
|---|:---:|:---:|:---:|
| Create invites, manage users | ✅ | | |
| Create / update / archive teams | ✅ | | |
| View teams and matches | ✅ | ✅ | ✅ |
| Create / update matches | ✅ | own teams | |
| Upload CSV | ✅ | own teams | |
| View players | ✅ | ✅ | |
| View performances | ✅ | ✅ | ✅ |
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
| PATCH | `/teams/:id` | admin | Any create field, plus `archivedAt`. Send `coachId: null` to unassign the coach |
| DELETE | `/teams/:id` | admin | Archives the team (`archivedAt` set, `isActive=false`) |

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

Query parameters: `q` (name search), `isActive`, `userId`, `hasUser`, `dobFrom` / `dobTo` (`YYYY-MM-DD`, both ends included), `limit` (default 50, max 200), `offset` (default 0).

### Performances 🔒
| Method | Path | Access | Notes |
|---|---|---|---|
| GET | `/performances` | admin, coach, staff | See the query parameters below. Returns `{ total, count, performances }`, newest match first |
| GET | `/performances/:id` | admin, coach, staff | |
| PATCH | `/performances/:id` | admin / team coach | `position` and any stat field. `rating` is recalculated |

Query parameters: `playerId`, `teamId`, `matchId`, `from` / `to` (match date; a `YYYY-MM-DD` value covers the whole UTC day). Paging (`limit` default 50, max 200, and `offset`) only applies when one of the two is supplied. Otherwise all matching results are returned.

### Uploads 🔒
| Method | Path | Access | Body (`multipart/form-data`) |
|---|---|---|---|
| POST | `/upload/csv` | admin / team coach | `file`* (CSV), `matchId`* |

Response:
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
Source: [`services/ratingService.js`](services/ratingService.js)

1. **Baseline:** every player starts at **6.0**. A player with 0 minutes stays at 6.0.
2. **Per-90 normalization:** counting stats are scaled as `value / minutes × 90`.
3. **Position weighting:**

| Position | What moves the rating |
|---|---|
| **FWD** | Goals (×1.4 per 90), assists (×0.9), dribbles (×0.15), shot accuracy against a 40% benchmark, −0.6 for no goal contribution over more than 70 minutes |
| **MID** | Pass accuracy against 85% (×6), key passes (×0.7), assists (×0.8), duel win % against 50%, recoveries |
| **DEF** | Tackle % against 70%, duel % against 60%, interceptions (×0.3), recoveries (×0.15), pass accuracy against 85% |
| **GK** | Distribution (pass %) against 75%, duel % against 60%, recoveries (×0.15), interceptions (×0.3) |

4. **Discipline:** −0.8 per yellow card, −4.0 per red card, −0.3 per foul.
5. **Minutes confidence:** `rating = 6 + (rating − 6) × min(1, minutes / 60)`. Players with fewer than 60 minutes are pulled toward the baseline.
6. **Clamp:** the result is kept between **1.0** and **9.9**. A raw score of 10.5 or more becomes a perfect **10.0**. It is rounded to 1 decimal place.

When a success rate has no attempts (for example 0 shots), the benchmark is used, so it has no effect on the rating.

---

## Errors
Every error response has the same shape:
```json
{ "message": "Human-readable description" }
```
| Status | Meaning |
|---|---|
| 400 | Validation failure (bad ObjectId, missing field, bad date, CSV header mismatch) |
| 401 | Missing, invalid or expired token, or wrong login details |
| 403 | Wrong role, not the team's coach, or the resource belongs to another academy |
| 404 | Resource not found in your academy |
| 409 | Duplicate (team name, match, email) |
| 500 | Unexpected server error |

---

## Known Limitations
- **Players are identified by name.** Two players with the same name in one academy are treated as the same player.
- **No goalkeeper-specific stats.** The schema has no saves or goals-conceded fields, so GK ratings rely on distribution, duels and sweeping actions.
- **Uploads are processed during the request.** Very large CSV files keep the request open until processing finishes.
- **No tests yet.** `npm test` is a placeholder.

## License
MIT © Kevin Timachy
