from __future__ import annotations

import asyncio
import random
import re
import time
import uuid
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import yaml

from .models import (
    Category,
    GroupResult,
    Player,
    Question,
    RoomState,
    RoundState,
    Submission,
)

_NON_WORD_RE = re.compile(r"[^\w\s]+", re.UNICODE)
_MULTI_SPACE_RE = re.compile(r"\s+")
_NUMBER_RE = re.compile(r"^[+-]?\d+(?:\.\d+)?$")
_STOP_WORDS = {"the", "and", "or"}


def _canonicalize_number(text: str) -> str:
    candidate = text.replace(",", "")
    if not _NUMBER_RE.match(candidate):
        return text
    try:
        value = Decimal(candidate)
    except InvalidOperation:
        return text
    if value == value.to_integral():
        return str(int(value))
    normalized = format(value.normalize(), "f")
    if "." in normalized:
        normalized = normalized.rstrip("0").rstrip(".")
    return normalized


def normalize_answer(text: str) -> str:
    cleaned = text.strip().lower()
    cleaned = _NON_WORD_RE.sub(" ", cleaned)
    cleaned = _MULTI_SPACE_RE.sub(" ", cleaned).strip()
    if cleaned:
        parts = cleaned.split()
        while parts and parts[0] in _STOP_WORDS:
            parts.pop(0)
        cleaned = " ".join(parts)
    cleaned = _canonicalize_number(cleaned)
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


def _slugify(text: str) -> str:
    cleaned = normalize_answer(text)
    cleaned = cleaned.replace(" ", "-")
    cleaned = re.sub(r"[^a-z0-9\-]+", "", cleaned)
    return cleaned or uuid.uuid4().hex[:6]


def _unique_id(base: str, existing: set[str]) -> str:
    candidate = base
    counter = 1
    while candidate in existing:
        counter += 1
        candidate = f"{base}-{counter}"
    existing.add(candidate)
    return candidate


def load_categories() -> Tuple[List[Category], List[Question]]:
    data_path = Path(__file__).resolve().parent / "data" / "questions.yml"
    payload = yaml.safe_load(data_path.read_text(encoding="utf-8"))
    categories: List[Category] = []
    questions: List[Question] = []
    category_ids: set[str] = set()
    question_ids: set[str] = set()
    group_ids: set[str] = set()
    for category in payload.get("categories", []):
        label = category["label"]
        category_id = _unique_id(_slugify(label), category_ids)
        category_questions: List[Question] = []
        for item in category.get("questions", []):
            question_id = _unique_id(_slugify(item["prompt"]), question_ids)
            answer_groups = []
            for group in item.get("answer_groups", []):
                group_id = _unique_id(_slugify(group["label"]), group_ids)
                answer_groups.append(
                    {
                        "id": group_id,
                        "label": group["label"],
                        "aliases": group.get("aliases", []),
                    }
                )
            question = Question(
                id=question_id,
                category_id=category_id,
                category=label,
                prompt=item["prompt"],
                answer_groups=answer_groups,
            )
            category_questions.append(question)
            questions.append(question)
        categories.append(Category(id=category_id, label=label, questions=category_questions))
    return categories, questions


class GameStateStore:
    def __init__(self) -> None:
        self._rooms: Dict[str, RoomState] = {}
        self._categories: List[Category]
        self._questions: List[Question]
        self._categories, self._questions = load_categories()
        self._lock = asyncio.Lock()

    async def create_room(
        self,
        host_name: str,
        selected_category_ids: Optional[List[str]] = None,
        order_mode: str = "sequential",
    ) -> Tuple[RoomState, str]:
        async with self._lock:
            room_id = self._new_id()
            host_id = self._new_id()
            questions = self._questions
            category_ids = selected_category_ids or [c.id for c in self._categories]
            room = RoomState(
                id=room_id,
                host_id=host_id,
                players={},
                categories=self._categories,
                questions=questions,
                selected_category_ids=category_ids,
                order_mode=order_mode if order_mode in {"sequential", "random"} else "sequential",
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

    async def get_categories(self) -> List[Category]:
        async with self._lock:
            return list(self._categories)

    async def set_player_connected(
        self, room_id: str, player_id: str, connected: bool
    ) -> RoomState:
        async with self._lock:
            room = self._get_room(room_id)
            player = room.players.get(player_id)
            if player:
                player.connected = connected
            return room

    async def select_categories(self, room_id: str, category_ids: List[str]) -> RoomState:
        async with self._lock:
            room = self._get_room(room_id)
            room.selected_category_ids = category_ids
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
                duration_seconds=duration_seconds or 10,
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
            if player_id in round_state.submissions:
                raise ValueError("Answer already submitted.")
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
        available = [
            question
            for question in room.questions
            if question.category_id in room.selected_category_ids
            and not any(
                round_state.question.id == question.id
                for round_state in room.rounds.values()
            )
        ]
        if not available:
            available = [
                question
                for question in room.questions
                if question.category_id in room.selected_category_ids
            ]
        if not available:
            raise ValueError("No questions available.")
        if room.order_mode == "random":
            return random.choice(available)
        return available[0]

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
