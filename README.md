# PitchGrade API

Node/Express + MongoDB API for managing academies, users, teams, matches, players, CSV performance uploads, and performance ratings.

## Tech Stack
- Node.js (CommonJS)
- Express v5
- MongoDB + Mongoose
- JWT auth

## Getting Started

### 1) Install
```bash
npm install
```

### 2) Configure environment
Create a `.env` file with:

| Variable | Required | Example | Notes |
|---|---:|---|---|
| `MONGO_URI` | ✅ | `mongodb://127.0.0.1:27017/pitchgrade` | Mongo connection string |
| `JWT_SECRET` | ✅ | `super-secret` | Used to sign/verify JWTs |
| `PORT` | ❌ | `8000` | Defaults to `8000` |

### 3) Run
```bash
npm run dev
# or
npm start
```

Health check:
- `GET /` → `{ "message": "PitchGrade API running" }`

## Auth
Most routes require:
- `Authorization: Bearer <JWT>`

JWT is returned by:
- `POST /api/auth/register`
- `POST /api/auth/login`

## Roles (high-level)
Roles used in the API include: `admin`, `coach`, `staff`, `player`.

Route-level rules are documented below per endpoint.

## API Routes

### Auth
- `POST /api/auth/register`
  - Creates an academy + initial admin user
  - Returns `{ token, academy, user }`
- `POST /api/auth/login`
  - Returns `{ token, user }`

### Invites
- `POST /api/invites` (admin only)
  - Create an invite code for a role/email with expiry
- `POST /api/invites/redeem`
  - Redeem an invite code and create the user

### Users
- `GET /api/users` (admin only)
  - Query: `role`, `status`
- `GET /api/users/:id` (admin or the user themselves)
- `PATCH /api/users/:id` (user themselves)
  - Updatable: `firstName`, `lastName`, `email`, `password`
- `DELETE /api/users/:id` (admin only)

### Teams
- `POST /api/teams` (admin only)
- `GET /api/teams`
  - Query: `isActive=true|false`, `competitionCategory`, `ageGroup`
- `GET /api/teams/:id`
- `PATCH /api/teams/:id` (admin only)
- `DELETE /api/teams/:id` (admin only)
  - Archives the team (soft delete)

### Matches
- `POST /api/matches` (admin or that team’s coach)
- `GET /api/matches`
  - Query: `teamId`, `opponent`, `fromDate`, `toDate`
- `GET /api/matches/:id`
- `PATCH /api/matches/:id` (admin or that team’s coach)

### Players
Access: `admin` and `coach` only.
- `GET /api/players`
  - Query:
    - `q` (name search)
    - `isActive=true|false`
    - `userId=<ObjectId>`
    - `hasUser=true|false`
    - `dobFrom=YYYY-MM-DD` / `dobTo=YYYY-MM-DD` (inclusive range)
    - `limit` (default 50, max 200), `offset` (default 0)
  - Returns: `{ total, count, players }`
- `GET /api/players/:id`

### Performance
Read access: `admin`, `coach`, `staff`.
- `GET /api/performance`
  - Query:
    - `playerId=<ObjectId>`
    - `teamId=<ObjectId>`
    - `matchId=<ObjectId>`
    - `from` / `to` (match date range; `YYYY-MM-DD` treated as UTC day bounds)
    - Optional paging: `limit` (default 50, max 200), `offset` (default 0)
  - Returns: `{ total, count, performances }`
- `GET /api/performance/:id`
- `PATCH /api/performance/:id`
  - Access:
    - `admin`: can update any performance in academy
    - `coach`: can update only performances for teams they coach
  - Allowed fields:
    - `position` (`GK|DEF|MID|FWD`)
    - `minutesPlayed`, `goals`, `assists`, `passesCompleted`, `passesAttempted`, `keyPasses`,
      `tacklesWon`, `tacklesAttempted`, `interceptions`, `recoveries`, `duelsWon`, `duelsTotal`,
      `shotsOnTarget`, `shotsTotal`, `dribblesSuccessful`, `foulsCommitted`, `yellowCards`, `redCards`
  - Notes:
    - `rating` is recalculated server-side after updates

### Uploads (CSV)
- `POST /api/upload/csv` (admin or that team’s coach)
  - `multipart/form-data`:
    - `file`: CSV file
    - `matchId`: match ObjectId

#### CSV format
Must include a header row with these fields in this exact order:
```text
name,position,dateOfBirth,minutesPlayed,goals,assists,passesCompleted,passesAttempted,keyPasses,tacklesWon,tacklesAttempted,interceptions,recoveries,duelsWon,duelsTotal,shotsOnTarget,shotsTotal,dribblesSuccessful,foulsCommitted,yellowCards,redCards
```

## Ratings
Performance ratings are computed from the uploaded/edited stats (see `services/ratingService.js`) and stored on each `Performance` document.

## Error Responses
Errors are returned as JSON:
```json
{ "message": "..." }
```

## License
MIT

