import type { Category, Question, RoomState } from "../types";

const API_BASE = import.meta.env.VITE_API_BASE ?? "http://localhost:8000/api";

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers ?? {}),
    },
    ...options,
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.detail ?? "Request failed");
  }
  return response.json() as Promise<T>;
}

export async function getQuestions(): Promise<Question[]> {
  const data = await request<{ questions: Question[] }>("/questions");
  return data.questions;
}

export async function getCategories(): Promise<Category[]> {
  const data = await request<{ categories: Category[] }>("/categories");
  return data.categories;
}

export async function createRoom(
  hostName: string,
  categoryIds: string[],
  orderMode: "sequential" | "random",
) {
  return request<{ room: RoomState; player_id: string }>("/rooms", {
    method: "POST",
    body: JSON.stringify({
      host_name: hostName,
      selected_category_ids: categoryIds,
      order_mode: orderMode,
    }),
  });
}

export async function joinRoom(roomId: string, name: string) {
  return request<{ room: RoomState; player_id: string }>(`/rooms/${roomId}/join`, {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}

export async function getRoom(roomId: string) {
  return request<{ room: RoomState }>(`/rooms/${roomId}`);
}

export async function selectCategories(roomId: string, categoryIds: string[]) {
  return request<{ room: RoomState }>(`/rooms/${roomId}/categories`, {
    method: "POST",
    body: JSON.stringify({ category_ids: categoryIds }),
  });
}

export async function startRound(
  roomId: string,
  questionId: string | null,
  durationSeconds: number | null,
) {
  return request<{ room: RoomState }>(`/rooms/${roomId}/rounds/start`, {
    method: "POST",
    body: JSON.stringify({
      question_id: questionId,
      duration_seconds: durationSeconds,
    }),
  });
}

export async function submitAnswer(
  roomId: string,
  roundId: string,
  playerId: string,
  answer: string,
) {
  return request<{ room: RoomState }>(`/rooms/${roomId}/rounds/${roundId}/submit`, {
    method: "POST",
    body: JSON.stringify({ player_id: playerId, answer }),
  });
}

export async function finalizeRound(roomId: string, roundId: string) {
  return request<{ room: RoomState }>(`/rooms/${roomId}/rounds/${roundId}/finalize`, {
    method: "POST",
    body: JSON.stringify({ force: true }),
  });
}

export async function adjustRound(
  roomId: string,
  roundId: string,
  adjustments: Record<string, string>,
) {
  return request<{ room: RoomState }>(`/rooms/${roomId}/rounds/${roundId}/adjust`, {
    method: "POST",
    body: JSON.stringify({ adjustments }),
  });
}
