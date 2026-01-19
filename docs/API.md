# Mathmo Coordination API

## Base URLs
- REST: `http://localhost:8000/api`
- WS: `ws://localhost:8000/ws/{room_id}/{player_id}`

## Core Data Structures (Pydantic)
- `Question`: `{ id, category, prompt, answer_groups[] }`
- `AnswerGroup`: `{ id, label, aliases[] }`
- `RoomState`: `{ id, host_id, players{}, questions[], selected_question_ids[], rounds{}, current_round_id, leaderboard{} }`
- `RoundState`: `{ id, question, status, start_time, duration_seconds, submissions{}, groups{}, scores{}, adjustments{} }`
- `Submission`: `{ player_id, raw_answer, normalized_answer, group_id, group_label }`
- `GroupResult`: `{ group_id, group_label, player_ids[] }`

## REST Endpoints
- `GET /health` -> `{ status }`
- `GET /questions` -> `{ questions[] }`
- `POST /rooms` body `{ host_name, selected_question_ids[] }` -> `{ room, player_id }`
- `GET /rooms/{room_id}` -> `{ room }`
- `POST /rooms/{room_id}/join` body `{ name }` -> `{ room, player_id }`
- `POST /rooms/{room_id}/questions` body `{ question_ids[] }` -> `{ room }`
- `POST /rooms/{room_id}/rounds/start` body `{ question_id?, duration_seconds? }` -> `{ room, round }`
- `POST /rooms/{room_id}/rounds/{round_id}/submit` body `{ player_id, answer }` -> `{ room, round }`
- `POST /rooms/{room_id}/rounds/{round_id}/finalize` body `{ force }` -> `{ room, round }`
- `POST /rooms/{room_id}/rounds/{round_id}/adjust` body `{ adjustments{player_id:group_id} }` -> `{ room, round }`

## WebSocket Messages
- Outgoing (server → client)
  - `room_snapshot`: `{ type, room }`
  - `room_update`: `{ type, room }`
- Incoming (client → server)
  - `ping`: `{ type: "ping" }`

## Notes
- MVP state is in-memory only (reset on server restart).
- Auto-finalize runs after `duration_seconds` if still active.
