import type { RoomState } from "../types";

const WS_BASE = import.meta.env.VITE_WS_BASE ?? "ws://localhost:8000";

export type RoomSocketHandlers = {
  onRoomUpdate: (room: RoomState) => void;
  onError?: (message: string) => void;
};

export function createRoomSocket(
  roomId: string,
  playerId: string,
  handlers: RoomSocketHandlers,
) {
  const socket = new WebSocket(`${WS_BASE}/ws/${roomId}/${playerId}`);

  socket.onmessage = (event) => {
    const payload = JSON.parse(event.data);
    if (payload.type === "room_snapshot" || payload.type === "room_update") {
      handlers.onRoomUpdate(payload.room as RoomState);
    } else if (payload.type === "error") {
      handlers.onError?.(payload.message ?? "Socket error");
    }
  };

  socket.onerror = () => {
    handlers.onError?.("Socket connection failed.");
  };

  const pingInterval = window.setInterval(() => {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: "ping" }));
    }
  }, 20000);

  const cleanup = () => {
    window.clearInterval(pingInterval);
    socket.close();
  };

  return { socket, cleanup };
}
