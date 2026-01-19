from __future__ import annotations

import asyncio
from typing import Dict

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from .state import store

router = APIRouter()


class WebSocketManager:
    def __init__(self) -> None:
        self._connections: Dict[str, Dict[str, WebSocket]] = {}
        self._lock = asyncio.Lock()

    async def connect(self, room_id: str, player_id: str, websocket: WebSocket) -> None:
        await websocket.accept()
        async with self._lock:
            self._connections.setdefault(room_id, {})[player_id] = websocket
        room = await store.set_player_connected(room_id, player_id, True)
        await self.broadcast_room(room_id, {"type": "room_update", "room": room.model_dump()})

    async def disconnect(self, room_id: str, player_id: str) -> None:
        async with self._lock:
            room_connections = self._connections.get(room_id, {})
            room_connections.pop(player_id, None)
            if not room_connections:
                self._connections.pop(room_id, None)
        room = await store.set_player_connected(room_id, player_id, False)
        await self.broadcast_room(room_id, {"type": "room_update", "room": room.model_dump()})

    async def broadcast_room(self, room_id: str, payload: dict) -> None:
        async with self._lock:
            connections = list(self._connections.get(room_id, {}).values())
        for websocket in connections:
            await websocket.send_json(payload)

    async def send_room_snapshot(self, room_id: str, websocket: WebSocket) -> None:
        room = await store.get_room(room_id)
        await websocket.send_json({"type": "room_snapshot", "room": room.model_dump()})


manager = WebSocketManager()


@router.websocket("/ws/{room_id}/{player_id}")
async def room_socket(websocket: WebSocket, room_id: str, player_id: str) -> None:
    await manager.connect(room_id, player_id, websocket)
    await manager.send_room_snapshot(room_id, websocket)
    try:
        while True:
            message = await websocket.receive_json()
            if message.get("type") == "ping":
                await websocket.send_json({"type": "pong"})
    except WebSocketDisconnect:
        await manager.disconnect(room_id, player_id)
