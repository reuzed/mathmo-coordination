from __future__ import annotations

from typing import Dict, List, Literal, Optional

from pydantic import BaseModel, Field


class AnswerGroup(BaseModel):
    id: str
    label: str
    aliases: List[str] = Field(default_factory=list)


class Question(BaseModel):
    id: str
    category_id: str
    category: str
    prompt: str
    answer_groups: List[AnswerGroup] = Field(default_factory=list)


class Category(BaseModel):
    id: str
    label: str
    questions: List[Question] = Field(default_factory=list)


class Player(BaseModel):
    id: str
    name: str
    connected: bool = True


class Submission(BaseModel):
    player_id: str
    raw_answer: str
    normalized_answer: str
    group_id: str
    group_label: str


class GroupResult(BaseModel):
    group_id: str
    group_label: str
    player_ids: List[str] = Field(default_factory=list)


class RoundState(BaseModel):
    id: str
    question: Question
    status: Literal["pending", "active", "revealing", "finalized"] = "pending"
    start_time: Optional[float] = None
    duration_seconds: int = 10
    submissions: Dict[str, Submission] = Field(default_factory=dict)
    groups: Dict[str, GroupResult] = Field(default_factory=dict)
    scores: Dict[str, int] = Field(default_factory=dict)
    adjustments: Dict[str, str] = Field(default_factory=dict)


class RoomState(BaseModel):
    id: str
    host_id: str
    players: Dict[str, Player] = Field(default_factory=dict)
    categories: List[Category] = Field(default_factory=list)
    questions: List[Question] = Field(default_factory=list)
    selected_category_ids: List[str] = Field(default_factory=list)
    order_mode: Literal["sequential", "random"] = "sequential"
    rounds: Dict[str, RoundState] = Field(default_factory=dict)
    current_round_id: Optional[str] = None
    leaderboard: Dict[str, int] = Field(default_factory=dict)


class CreateRoomRequest(BaseModel):
    host_name: str
    selected_category_ids: List[str] = Field(default_factory=list)
    order_mode: Literal["sequential", "random"] = "sequential"


class JoinRoomRequest(BaseModel):
    name: str


class SelectCategoriesRequest(BaseModel):
    category_ids: List[str] = Field(default_factory=list)


class StartRoundRequest(BaseModel):
    question_id: Optional[str] = None
    duration_seconds: Optional[int] = None


class SubmitAnswerRequest(BaseModel):
    player_id: str
    answer: str


class FinalizeRoundRequest(BaseModel):
    force: bool = False


class AdjustGroupsRequest(BaseModel):
    adjustments: Dict[str, str] = Field(default_factory=dict)
