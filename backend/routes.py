from __future__ import annotations

import asyncio

from fastapi import APIRouter, HTTPException

from .models import (
    AdjustGroupsRequest,
    CreateRoomRequest,
    FinalizeRoundRequest,
    JoinRoomRequest,
    SelectCategoriesRequest,
    StartRoundRequest,
    SubmitAnswerRequest,
)
from .state import store
from .ws import manager

router = APIRouter(prefix="/api")


@router.get("/health")
async def health_check() -> dict:
    return {"status": "ok"}


@router.get("/questions")
async def list_questions() -> dict:
    questions = await store.get_questions()
    return {"questions": questions}


@router.get("/categories")
async def list_categories() -> dict:
    # TESTING: Simulate cold start delay - remove before deploying!
    # await asyncio.sleep(3)
    categories = await store.get_categories()
    return {"categories": categories}


@router.post("/rooms")
async def create_room(payload: CreateRoomRequest) -> dict:
    room, host_id = await store.create_room(
        payload.host_name, payload.selected_category_ids, payload.order_mode
    )
    await manager.broadcast_room(room.id, {"type": "room_update", "room": room.model_dump()})
    return {"room": room, "player_id": host_id}


@router.get("/rooms/{room_id}")
async def get_room(room_id: str) -> dict:
    try:
        room = await store.get_room(room_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return {"room": room}


@router.post("/rooms/{room_id}/join")
async def join_room(room_id: str, payload: JoinRoomRequest) -> dict:
    try:
        room, player_id = await store.join_room(room_id, payload.name)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    await manager.broadcast_room(room_id, {"type": "room_update", "room": room.model_dump()})
    return {"room": room, "player_id": player_id}


@router.post("/rooms/{room_id}/categories")
async def select_categories(room_id: str, payload: SelectCategoriesRequest) -> dict:
    try:
        room = await store.select_categories(room_id, payload.category_ids)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    await manager.broadcast_room(room_id, {"type": "room_update", "room": room.model_dump()})
    return {"room": room}


@router.post("/rooms/{room_id}/rounds/start")
async def start_round(room_id: str, payload: StartRoundRequest) -> dict:
    try:
        round_state = await store.start_round(
            room_id, payload.question_id, payload.duration_seconds
        )
        room = await store.get_room(room_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await manager.broadcast_room(room_id, {"type": "room_update", "room": room.model_dump()})
    asyncio.create_task(_auto_finalize_round(room_id, round_state.id, round_state.duration_seconds))
    return {"round": round_state, "room": room}


@router.post("/rooms/{room_id}/rounds/{round_id}/submit")
async def submit_answer(
    room_id: str, round_id: str, payload: SubmitAnswerRequest
) -> dict:
    try:
        round_state = await store.submit_answer(
            room_id, round_id, payload.player_id, payload.answer
        )
        room = await store.get_room(room_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await manager.broadcast_room(room_id, {"type": "room_update", "room": room.model_dump()})
    return {"round": round_state, "room": room}


@router.post("/rooms/{room_id}/rounds/{round_id}/finalize")
async def finalize_round(
    room_id: str, round_id: str, payload: FinalizeRoundRequest
) -> dict:
    try:
        round_state = await store.finalize_round(room_id, round_id)
        room = await store.get_room(room_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await manager.broadcast_room(room_id, {"type": "room_update", "room": room.model_dump()})
    return {"round": round_state, "room": room}


@router.post("/rooms/{room_id}/rounds/{round_id}/adjust")
async def adjust_round(
    room_id: str, round_id: str, payload: AdjustGroupsRequest
) -> dict:
    try:
        round_state = await store.adjust_round(
            room_id, round_id, payload.adjustments
        )
        room = await store.get_room(room_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await manager.broadcast_room(room_id, {"type": "room_update", "room": room.model_dump()})
    return {"round": round_state, "room": room}


async def _auto_finalize_round(room_id: str, round_id: str, duration_seconds: int) -> None:
    await asyncio.sleep(duration_seconds)
    round_state = await store.finalize_if_active(room_id, round_id)
    room = await store.get_room(room_id)
    if round_state.status == "finalized":
        await manager.broadcast_room(room_id, {"type": "room_update", "room": room.model_dump()})
