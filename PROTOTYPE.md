# Settled, prototype

A clickable prototype of the whole v1 with dummy data. Built so most of it can be moved into the real app unchanged.

## Structure

| Folder | What | In the real app |
|---|---|---|
| `shared/` | All game logic as pure functions: `handle(state, msg, ctx)`, the quiz generator, scoring, awards, `buildView()` | Copied as is. The Durable Object loads state from SQLite, calls `handle()`, saves, broadcasts `buildView()` per connection and sets an alarm at `alarm`. |
| `app/` | React components (htm instead of JSX, so no build step) | Converted to JSX. Logic unchanged. `fileToImage()` returns a blob that is uploaded to R2. |
| `proto/` | Mock room (stands in for the Durable Object and PartySocket), bots, dev toolbar | Thrown away. `room.connect()` is replaced by `new PartySocket({ room: eventId, query: { role, device_token } })`. |
| `test/simulate.mjs` | Runs a whole event without UI | Keep as a test. `node test/simulate.mjs` |

## Protocol

Client to server: `join`, `submit`, `edit_questions`, `control` (close, reopen, drop_round, start, delete), `screen` (pause, resume, next), `guess`, `tick`.
Server to client: only `{type:'state', view}` (filtered per connection) and `{type:'error', message}`.

The prototype uses a filtered snapshot after every change instead of the separate message types in the spec. It is simpler and small enough for groups of friends.

## Deviations from the spec

- State lives in one JSON object in the prototype. In the Durable Object it can be split into the SQLite tables in the spec, or kept as one JSON value to begin with.
- The `dev` message (quiz speed) only exists in the prototype.
