# Mathmo Coordination Architecture

## Overview
- FastAPI backend provides REST for room lifecycle and WebSockets for realtime sync.
- React frontend connects via REST for actions and a WebSocket for live updates.
- In-memory store holds rooms, rounds, submissions, and scores (MVP only).

## Data Flow
1. Client creates or joins a room via REST.
2. Client opens a WebSocket for room updates.
3. Host starts a round (REST), backend broadcasts state.
4. Players submit answers (REST), backend normalizes and groups.
5. Round auto-finalizes on timer or when all submit; backend broadcasts results.
6. Host can adjust groups (REST), backend recalculates scores and broadcasts.

## Realtime Messages
- `room_snapshot`: sent on connect with the full room state.
- `room_update`: broadcast on any state change (join, submit, finalize, adjust).

## Normalization & Grouping
- Answers are lowercased, stripped of punctuation, and collapsed whitespace.
- Question-specific `answer_groups` map aliases to a canonical label.

## Scoring
- Each player receives points equal to the size of their final group.
- Scores accumulate on the room leaderboard.
