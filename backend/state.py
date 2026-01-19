from __future__ import annotations

import asyncio
import re
import time
import uuid
from typing import Dict, List, Optional, Tuple

from .models import (
    AnswerGroup,
    GroupResult,
    Player,
    Question,
    RoomState,
    RoundState,
    Submission,
)

_NON_WORD_RE = re.compile(r"[^\w\s]+", re.UNICODE)
_MULTI_SPACE_RE = re.compile(r"\s+")


def normalize_answer(text: str) -> str:
    cleaned = text.strip().lower()
    cleaned = _NON_WORD_RE.sub(" ", cleaned)
    cleaned = _MULTI_SPACE_RE.sub(" ", cleaned).strip()
    return cleaned or "(no answer)"


def build_alias_map(question: Question) -> Dict[str, Tuple[str, str]]:
    alias_map: Dict[str, Tuple[str, str]] = {}
    for group in question.answer_groups:
        candidates = [group.label, *group.aliases]
        for alias in candidates:
            alias_map[normalize_answer(alias)] = (group.id, group.label)
    return alias_map


def resolve_group(question: Question, normalized: str) -> Tuple[str, str]:
    alias_map = build_alias_map(question)
    if normalized in alias_map:
        return alias_map[normalized]
    return normalized, normalized


def compute_groups(round_state: RoundState) -> Dict[str, GroupResult]:
    groups: Dict[str, GroupResult] = {}
    for submission in round_state.submissions.values():
        group = groups.get(submission.group_id)
        if not group:
            group = GroupResult(
                group_id=submission.group_id,
                group_label=submission.group_label,
                player_ids=[],
            )
            groups[submission.group_id] = group
        group.player_ids.append(submission.player_id)
    return groups


def compute_scores(groups: Dict[str, GroupResult]) -> Dict[str, int]:
    scores: Dict[str, int] = {}
    for group in groups.values():
        group_size = len(group.player_ids)
        for player_id in group.player_ids:
            scores[player_id] = group_size
    return scores


def sample_questions() -> List[Question]:
    return [
        Question(
            id="numbers-01",
            category="Integers",
            prompt="Pick a whole number.",
            answer_groups=[],
        ),
        Question(
            id="group-01",
            category="Group Theory",
            prompt="Name a group.",
            answer_groups=[
                AnswerGroup(
                    id="trivial-group",
                    label="Trivial group",
                    aliases=[
                        "trivial",
                        "trivial group",
                        "the trivial group",
                        "unit group",
                        "group with one element",
                    ],
                )
            ],
        ),
        Question(
            id="topology-01",
            category="Topology",
            prompt="Name a topological space.",
            answer_groups=[
                AnswerGroup(
                    id="real-line",
                    label="Real line",
                    aliases=["R", "real numbers", "the real line", "reals"],
                )
            ],
        ),
    ]


class GameStateStore:
    def __init__(self) -> None:
        self._rooms: Dict[str, RoomState] = {}
        self._questions: List[Question] = sample_questions()
        self._lock = asyncio.Lock()

    async def create_room(
        self, host_name: str, selected_question_ids: Optional[List[str]] = None
    ) -> Tuple[RoomState, str]:
        async with self._lock:
            room_id = self._new_id()
            host_id = self._new_id()
            questions = self._questions
            question_ids = selected_question_ids or [q.id for q in questions]
            room = RoomState(
                id=room_id,
                host_id=host_id,
                players={},
                questions=questions,
                selected_question_ids=question_ids,
                rounds={},
                leaderboard={},
            )
            room.players[host_id] = Player(id=host_id, name=host_name, connected=True)
            room.leaderboard[host_id] = 0
            self._rooms[room_id] = room
            return room, host_id

    async def join_room(self, room_id: str, name: str) -> Tuple[RoomState, str]:
        async with self._lock:
            room = self._get_room(room_id)
            player_id = self._new_id()
            room.players[player_id] = Player(id=player_id, name=name, connected=True)
            room.leaderboard.setdefault(player_id, 0)
            return room, player_id

    async def get_room(self, room_id: str) -> RoomState:
        async with self._lock:
            return self._get_room(room_id)

    async def get_questions(self) -> List[Question]:
        async with self._lock:
            return list(self._questions)

    async def set_player_connected(
        self, room_id: str, player_id: str, connected: bool
    ) -> RoomState:
        async with self._lock:
            room = self._get_room(room_id)
            player = room.players.get(player_id)
            if player:
                player.connected = connected
            return room

    async def select_questions(self, room_id: str, question_ids: List[str]) -> RoomState:
        async with self._lock:
            room = self._get_room(room_id)
            room.selected_question_ids = question_ids
            return room

    async def start_round(
        self,
        room_id: str,
        question_id: Optional[str] = None,
        duration_seconds: Optional[int] = None,
    ) -> RoundState:
        async with self._lock:
            room = self._get_room(room_id)
            question = self._resolve_question(room, question_id)
            round_id = self._new_id()
            round_state = RoundState(
                id=round_id,
                question=question,
                status="active",
                start_time=time.time(),
                duration_seconds=duration_seconds or 45,
            )
            room.rounds[round_id] = round_state
            room.current_round_id = round_id
            return round_state

    async def submit_answer(
        self, room_id: str, round_id: str, player_id: str, answer: str
    ) -> RoundState:
        async with self._lock:
            room = self._get_room(room_id)
            round_state = self._get_round(room, round_id)
            if round_state.status != "active":
                raise ValueError("Round is not active.")
            if round_state.start_time:
                elapsed = time.time() - round_state.start_time
                if elapsed > round_state.duration_seconds:
                    self._finalize_round_locked(room, round_state)
                    raise ValueError("Round has ended.")
            normalized = normalize_answer(answer)
            group_id, group_label = resolve_group(round_state.question, normalized)
            round_state.submissions[player_id] = Submission(
                player_id=player_id,
                raw_answer=answer,
                normalized_answer=normalized,
                group_id=group_id,
                group_label=group_label,
            )
            if len(round_state.submissions) >= len(room.players):
                self._finalize_round_locked(room, round_state)
            return round_state

    async def finalize_round(self, room_id: str, round_id: str) -> RoundState:
        async with self._lock:
            room = self._get_room(room_id)
            round_state = self._get_round(room, round_id)
            self._finalize_round_locked(room, round_state)
            return round_state

    async def adjust_round(
        self, room_id: str, round_id: str, adjustments: Dict[str, str]
    ) -> RoundState:
        async with self._lock:
            room = self._get_room(room_id)
            round_state = self._get_round(room, round_id)
            round_state.adjustments.update(adjustments)
            for player_id, group_id in round_state.adjustments.items():
                submission = round_state.submissions.get(player_id)
                if not submission:
                    continue
                submission.group_id = group_id
                submission.group_label = group_id
            round_state.groups = compute_groups(round_state)
            round_state.scores = compute_scores(round_state.groups)
            self._update_leaderboard(room, round_state)
            round_state.status = "finalized"
            return round_state

    async def finalize_if_active(self, room_id: str, round_id: str) -> RoundState:
        async with self._lock:
            room = self._get_room(room_id)
            round_state = self._get_round(room, round_id)
            if round_state.status == "active":
                self._finalize_round_locked(room, round_state)
            return round_state

    def _update_leaderboard(self, room: RoomState, round_state: RoundState) -> None:
        for player_id, score in round_state.scores.items():
            room.leaderboard[player_id] = room.leaderboard.get(player_id, 0) + score

    def _finalize_round_locked(self, room: RoomState, round_state: RoundState) -> None:
        round_state.groups = compute_groups(round_state)
        round_state.scores = compute_scores(round_state.groups)
        self._update_leaderboard(room, round_state)
        round_state.status = "finalized"

    def _resolve_question(self, room: RoomState, question_id: Optional[str]) -> Question:
        if question_id:
            for question in room.questions:
                if question.id == question_id:
                    return question
            raise ValueError("Question not found.")
        for question in room.questions:
            if question.id in room.selected_question_ids:
                if not any(
                    round_state.question.id == question.id
                    for round_state in room.rounds.values()
                ):
                    return question
        if room.questions:
            return room.questions[0]
        raise ValueError("No questions available.")

    def _get_room(self, room_id: str) -> RoomState:
        room = self._rooms.get(room_id)
        if not room:
            raise ValueError("Room not found.")
        return room

    def _get_round(self, room: RoomState, round_id: str) -> RoundState:
        round_state = room.rounds.get(round_id)
        if not round_state:
            raise ValueError("Round not found.")
        return round_state

    def _new_id(self) -> str:
        return uuid.uuid4().hex[:8]


store = GameStateStore()
