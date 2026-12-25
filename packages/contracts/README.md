# API contracts

Mandatory bodies are fixed by the problem statement. Everything else in this package is the project contract. Handlers in later phases must parse input and serialise output with these Zod schemas.

`since` is exclusive. `GET /api/matches/:id/balls?since=10` and `/ws?matchId=demo&since=10` both mean sequence numbers greater than 10, ascending, with no gaps and no duplicates.

## Status codes

| Situation | Status | Body |
|---|---|---|
| Success | 200 | Endpoint schema below |
| Invalid JSON or schema | 400 | `{ "error": string }` |
| Missing or invalid token | 401 | `{ "error": string }` |
| Fan calling simulate | 403 | `{ "error": string }` |
| Unknown match or route | 404 | `{ "error": string }` |
| Duplicate prediction, or prediction after the over has started | 409 | `{ "error": string }` |
| Abusive chat. The message is not stored | 422 | `{ "error": string }` |
| More than 5 chat messages for that user on that match in 10 seconds | 429 | `{ "error": string }` |
| Unexpected failure | 500 | `{ "error": "Internal server error" }` |

Signup always creates a `FAN`. The admin user is seeded from `ADMIN_EMAIL` and `ADMIN_PASSWORD`. Passwords are 8 to 72 characters on signup because bcrypt only uses the first 72 bytes.

## Endpoints

### `GET /api/health`

```json
{ "status": "ok" }
```

This reports that the process is up. It does not query PostgreSQL.

### `POST /api/auth/signup`

Request: `{ "email", "password", "name" }`

```json
{
  "token": "<jwt>",
  "user": { "id": "<id>", "email": "<email>", "name": "<name>", "role": "FAN" }
}
```

### `POST /api/auth/login`

Request: `{ "email", "password" }`

Response shape matches signup. `role` is `FAN` or `ADMIN`.

### `GET /api/matches`

```json
{
  "matches": [
    {
      "id": "demo",
      "teamA": "Emerald XI",
      "teamB": "Charcoal XI",
      "venue": "Krikbuzz Ground",
      "format": "T20",
      "status": "LIVE"
    }
  ]
}
```

`status` is `SCHEDULED`, `LIVE`, or `COMPLETED`.

### `GET /api/matches/:id/balls?since=<seq>`

```json
{ "balls": [Ball] }
```

`Ball`:

| Field | Meaning |
|---|---|
| `seq` | Monotonic delivery number. Starts at 1. Wides and no-balls consume a sequence number. |
| `innings` | Innings number, starting at 1. |
| `over` | Over number, starting at 1. |
| `ballInOver` | `1`–`6` for a legal delivery. `null` for a wide or no-ball. |
| `legal` | `false` only for `WIDE` and `NOBALL`. Byes and leg-byes are legal. |
| `extraType` | `NONE`, `WIDE`, `NOBALL`, `BYE`, or `LEGBYE`. |
| `runsBat` | Runs off the bat. |
| `extras` | Extra runs, including the penalty run on a wide or no-ball. |
| `totalRuns` | `runsBat + extras`. |
| `wicket` | Whether a batter was dismissed. |
| `dismissal` | Dismissal text when `wicket` is true, otherwise `null`. |
| `striker`, `nonStriker`, `bowler` | Names stored with the delivery. |
| `commentary` | `null` until asynchronous commentary is saved. |
| `createdAt` | ISO-8601 timestamp. |

Overs on the scoreboard count legal deliveries only.

### WebSocket `/ws?matchId=<id>&since=<seq>`

Each delivery is one JSON message:

```json
{ "type": "ball", "seq": 1, "...": "same fields as Ball" }
```

Replay of missed balls is sent in `seq` order before live messages.

### `POST /api/matches/:id/predictions`

Request:

```json
{ "innings": 1, "over": 1, "bucket": "6-10" }
```

Buckets, in order: `"0-5"`, `"6-10"`, `"11+"`.

A prediction locks when the first delivery of that innings and over is stored. One prediction per user, match, innings, and over.

```json
{
  "prediction": {
    "id": "<id>",
    "innings": 1,
    "over": 1,
    "bucket": "6-10",
    "status": "OPEN",
    "points": 0
  }
}
```

`status` is `OPEN`, `LOCKED`, or `SCORED`.

Points after the over completes (six legal balls):

- Exact bucket: 10
- Adjacent bucket: 3 (`0-5` with `6-10`, `6-10` with either neighbour, `11+` with `6-10`)
- Any other bucket: 0

### `GET /api/matches/:id/leaderboard`

```json
{
  "leaderboard": [
    { "rank": 1, "userId": "<id>", "name": "<name>", "points": 10 }
  ]
}
```

Sorted by `points` descending, then `name` ascending. `rank` is the 1-based position after that sort.

### `POST /api/matches/:id/chat`

Request: `{ "text": "..." }` (1–280 characters after trim).

```json
{
  "message": {
    "id": "<id>",
    "text": "...",
    "createdAt": "<iso>",
    "user": { "id": "<id>", "name": "<name>" }
  }
}
```

Rate limit: 5 stored messages per user per match per 10 seconds.

### `POST /api/matches/:id/ask`

Request: `{ "question": "..." }`

Response: `{ "answer": "..." }`

The answer may only use statistics computed from stored deliveries. If the database does not contain a fact, the answer says so.

### `POST /api/matches/:id/simulate`

Admin only. No request body.

```json
{ "status": "running", "matchId": "demo" }
```

The simulator also starts with the API. This endpoint is idempotent: a second call does not start a second loop.
