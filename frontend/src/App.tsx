import { useEffect, useMemo, useState } from "react";
import {
  adjustRound,
  createRoom,
  getCategories,
  joinRoom,
  startRound,
  submitAnswer,
} from "./lib/api";
import { createRoomSocket } from "./lib/ws";
import type { Category, RoomState, RoundState } from "./types";

function getCurrentRound(room: RoomState | null): RoundState | null {
  if (!room?.current_round_id) {
    return null;
  }
  return room.rounds[room.current_round_id] ?? null;
}

function formatSeconds(value: number | null) {
  if (value === null) {
    return "--";
  }
  const minutes = Math.floor(value / 60);
  const seconds = value % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function App() {
  const [room, setRoom] = useState<RoomState | null>(null);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [lobbyMode, setLobbyMode] = useState<"choose" | "create" | "join">(
    "choose",
  );
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [hostName, setHostName] = useState("");
  const [joinName, setJoinName] = useState("");
  const [joinRoomId, setJoinRoomId] = useState("");
  const [answer, setAnswer] = useState("");
  const [duration, setDuration] = useState(10);
  const [orderMode, setOrderMode] = useState<"sequential" | "random">(
    "sequential",
  );
  const [adjustments, setAdjustments] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [isInitializing, setIsInitializing] = useState(true);

  const currentRound = getCurrentRound(room);
  const isHost = room?.host_id === playerId;
  const player = room && playerId ? room.players[playerId] : null;
  const showResults = currentRound?.status === "finalized";
  const submission =
    currentRound && playerId ? currentRound.submissions[playerId] : null;

  useEffect(() => {
    let mounted = true;
    getCategories()
      .then((data) => {
        if (mounted) {
          setCategories(data);
          setSelectedCategoryIds(data.map((category) => category.id));
        }
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => {
        if (mounted) {
          setIsInitializing(false);
        }
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!room || !playerId) {
      return;
    }
    const { cleanup } = createRoomSocket(room.id, playerId, {
      onRoomUpdate: setRoom,
      onError: (message) => setError(message),
    });
    return cleanup;
  }, [room?.id, playerId]);

  useEffect(() => {
    if (room) {
      setSelectedCategoryIds(room.selected_category_ids);
    }
  }, [room?.selected_category_ids?.join("|")]);

  const timeLeft = useMemo(() => {
    if (!currentRound?.start_time) {
      return null;
    }
    const elapsed = Math.floor(now / 1000 - currentRound.start_time);
    return Math.max(0, currentRound.duration_seconds - elapsed);
  }, [currentRound?.start_time, currentRound?.duration_seconds, now]);

  const groupOptions = useMemo(() => {
    const options = new Map<string, string>();
    if (currentRound?.groups) {
      Object.values(currentRound.groups).forEach((group) => {
        options.set(group.group_id, group.group_label);
      });
    }
    if (currentRound?.submissions) {
      Object.values(currentRound.submissions).forEach((submission) => {
        options.set(submission.group_id, submission.group_label);
      });
    }
    return Array.from(options.entries());
  }, [currentRound?.groups, currentRound?.submissions]);

  const handleCreateRoom = async () => {
    setError(null);
    try {
      const result = await createRoom(
        hostName.trim(),
        selectedCategoryIds,
        orderMode,
      );
      setRoom(result.room);
      setPlayerId(result.player_id);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleJoinRoom = async () => {
    setError(null);
    try {
      const result = await joinRoom(joinRoomId.trim(), joinName.trim());
      setRoom(result.room);
      setPlayerId(result.player_id);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleStartRound = async () => {
    if (!room) {
      return;
    }
    setError(null);
    try {
      const result = await startRound(room.id, null, duration);
      setRoom(result.room);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleSubmit = async () => {
    if (!room || !currentRound || !playerId) {
      return;
    }
    if (!answer.trim()) {
      return;
    }
    setError(null);
    try {
      const result = await submitAnswer(room.id, currentRound.id, playerId, answer);
      setRoom(result.room);
      setAnswer("");
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleAdjust = async () => {
    if (!room || !currentRound) {
      return;
    }
    setError(null);
    try {
      const result = await adjustRound(room.id, currentRound.id, adjustments);
      setRoom(result.room);
      setAdjustments({});
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const leaderboard = room
    ? Object.entries(room.leaderboard).sort((a, b) => b[1] - a[1])
    : [];

  if (isInitializing) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#1A202E]">
        <div className="flex flex-col items-center gap-6">
          <div className="relative">
            <div className="h-16 w-16 animate-spin rounded-full border-4 border-[#DFD5A5]/20 border-t-[#DBAD6A]" />
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="h-8 w-8 rounded-full bg-[#1A202E]" />
            </div>
          </div>
          <div className="text-center">
            <h1 className="text-xl font-semibold tracking-wide text-[#DFD5A5]">
              Mathmo Coordination
            </h1>
            <p className="mt-2 text-sm text-[#DBAD6A]">
              Waking up the server...
            </p>
            <p className="mt-1 text-xs text-[#DFD5A5]/50">
              This may take a moment on first load
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-full bg-[#DFD5A5]">
      <header className="border-b border-[#CF995F]/40 bg-[#1A202E]">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-4 text-[#DFD5A5] sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-5">
          <div>
            <h1 className="text-xl font-semibold tracking-wide text-[#DFD5A5]">
              Mathmo Coordination
            </h1>
            <p className="text-sm text-[#DBAD6A]">
              Try and guess the same as everyone else.
            </p>
          </div>
          <div className="text-sm text-[#DFD5A5]/80">
            {room ? (
              <div className="flex items-center gap-4">
                <span>Room: {room.id}</span>
                <span>{player ? `You: ${player.name}` : "Not joined"}</span>
              </div>
            ) : (
              <span>Not connected</span>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        {error ? (
          <div className="mb-6 rounded-lg border border-[#DBAD6A] bg-[#1A202E] px-4 py-3 text-sm text-[#DFD5A5]">
            {error}
          </div>
        ) : null}

        {!room && lobbyMode === "choose" ? (
          <section className="grid gap-6 md:grid-cols-2">
            <button
              type="button"
              onClick={() => setLobbyMode("create")}
              className="rounded-2xl border border-[#CF995F]/60 bg-[#DFD5A5] p-8 text-left shadow-[0_12px_30px_rgba(26,32,46,0.12)] transition hover:-translate-y-1 hover:border-[#628395]"
            >
              <h2 className="text-xl font-semibold text-[#1A202E]">
                Create a room
              </h2>
              <p className="mt-2 text-sm text-[#628395]">
                Host a game and pick the topics you want to include.
              </p>
            </button>
            <button
              type="button"
              onClick={() => setLobbyMode("join")}
              className="rounded-2xl border border-[#CF995F]/60 bg-[#DFD5A5] p-8 text-left shadow-[0_12px_30px_rgba(26,32,46,0.12)] transition hover:-translate-y-1 hover:border-[#628395]"
            >
              <h2 className="text-xl font-semibold text-[#1A202E]">
                Join a room
              </h2>
              <p className="mt-2 text-sm text-[#628395]">
                Enter a room code and jump straight into a live round.
              </p>
            </button>
          </section>
        ) : null}

        {!room && lobbyMode === "create" ? (
          <section className="grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-[#CF995F]/50 bg-[#DFD5A5] p-6 shadow-[0_12px_30px_rgba(26,32,46,0.12)]">
              <button
                type="button"
                onClick={() => setLobbyMode("choose")}
                className="text-xs font-semibold text-[#628395] hover:text-[#1A202E]"
              >
                ← Back
              </button>
              <h2 className="text-xl font-semibold text-[#1A202E]">Create room</h2>
              <p className="mt-1 text-sm text-[#628395]">
                Start a room and select the categories you want to play.
              </p>
              <label className="mt-4 block text-sm font-medium text-[#1A202E]">
                Host name
              </label>
              <input
                value={hostName}
                onChange={(event) => setHostName(event.target.value)}
                className="mt-1 w-full rounded-lg border border-[#96897B] bg-[#DFD5A5] px-3 py-2 text-sm text-[#1A202E] shadow-sm focus:border-[#628395] focus:outline-none"
                placeholder="Ada Lovelace"
              />
              <div className="mt-4">
                <p className="text-sm font-medium text-[#1A202E]">
                  Categories to include
                </p>
                <div className="mt-2 space-y-2">
                  {categories.map((category) => (
                    <button
                      key={category.id}
                      type="button"
                      aria-pressed={selectedCategoryIds.includes(category.id)}
                      onClick={() => {
                        setSelectedCategoryIds((prev) =>
                          prev.includes(category.id)
                            ? prev.filter((id) => id !== category.id)
                            : [...prev, category.id],
                        );
                      }}
                      className="flex w-full items-center justify-between gap-3 rounded-lg border border-[#96897B]/60 bg-[#DFD5A5] px-3 py-2 text-left text-sm text-[#1A202E] transition hover:border-[#628395]"
                    >
                      <span className="flex items-center gap-3">
                        <span
                          className={`flex h-5 w-5 items-center justify-center rounded-md border ${
                            selectedCategoryIds.includes(category.id)
                              ? "border-[#1A202E] bg-[#1A202E] text-[#DFD5A5]"
                              : "border-[#96897B] bg-[#DFD5A5] text-transparent"
                          }`}
                        >
                          ✓
                        </span>
                        <span>
                          {category.label} ({category.questions.length} questions)
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-4">
                <p className="text-sm font-medium text-[#1A202E]">
                  Question order
                </p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {[
                    {
                      key: "sequential",
                      label: "In topic order",
                      hint: "Follow the topic list order",
                    },
                    {
                      key: "random",
                      label: "Random mix",
                      hint: "Shuffle across all selected topics",
                    },
                  ].map((option) => (
                    <button
                      key={option.key}
                      type="button"
                      onClick={() =>
                        setOrderMode(option.key as "sequential" | "random")
                      }
                      className={`rounded-xl border px-3 py-2 text-left text-sm transition ${
                        orderMode === option.key
                          ? "border-[#1A202E] bg-[#1A202E] text-[#DFD5A5]"
                          : "border-[#96897B] bg-[#DFD5A5] text-[#1A202E] hover:border-[#628395]"
                      }`}
                    >
                      <span className="block font-semibold">{option.label}</span>
                      <span className="block text-xs opacity-80">
                        {option.hint}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
              <button
                onClick={handleCreateRoom}
                className="mt-5 rounded-lg bg-[#1A202E] px-4 py-2 text-sm font-medium text-[#DFD5A5] shadow-sm transition hover:bg-[#628395]"
                disabled={!hostName.trim() || selectedCategoryIds.length === 0}
              >
                Create room
              </button>
            </div>

          </section>
        ) : null}

        {!room && lobbyMode === "join" ? (
          <section className="grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-[#CF995F]/50 bg-[#DFD5A5] p-6 shadow-[0_12px_30px_rgba(26,32,46,0.12)]">
              <button
                type="button"
                onClick={() => setLobbyMode("choose")}
                className="text-xs font-semibold text-[#628395] hover:text-[#1A202E]"
              >
                ← Back
              </button>
              <h2 className="text-xl font-semibold text-[#1A202E]">Join room</h2>
              <p className="mt-1 text-sm text-[#628395]">
                Enter a room code and name to join a live game.
              </p>
              <label className="mt-4 block text-sm font-medium text-[#1A202E]">
                Room code
              </label>
              <input
                value={joinRoomId}
                onChange={(event) => setJoinRoomId(event.target.value)}
                className="mt-1 w-full rounded-lg border border-[#96897B] bg-[#DFD5A5] px-3 py-2 text-sm uppercase tracking-widest text-[#1A202E] shadow-sm focus:border-[#628395] focus:outline-none"
                placeholder="e.g. 7f83a2c1"
              />
              <label className="mt-4 block text-sm font-medium text-[#1A202E]">
                Your name
              </label>
              <input
                value={joinName}
                onChange={(event) => setJoinName(event.target.value)}
                className="mt-1 w-full rounded-lg border border-[#96897B] bg-[#DFD5A5] px-3 py-2 text-sm text-[#1A202E] shadow-sm focus:border-[#628395] focus:outline-none"
                placeholder="Emmy Noether"
              />
              <button
                onClick={handleJoinRoom}
                className="mt-5 rounded-lg border border-[#1A202E] bg-[#DFD5A5] px-4 py-2 text-sm font-medium text-[#1A202E] shadow-sm transition hover:border-[#628395] hover:text-[#628395]"
                disabled={!joinRoomId.trim() || !joinName.trim()}
              >
                Join room
              </button>
            </div>
          </section>
        ) : null}

        {room ? (
          <section className="grid gap-6 lg:grid-cols-3">
            <div className="rounded-2xl border border-[#CF995F]/50 bg-[#DFD5A5] p-6 shadow-[0_12px_30px_rgba(26,32,46,0.12)] lg:col-span-2">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-semibold text-[#1A202E]">
                    Current round
                  </h2>
                  <p className="text-sm text-[#628395]">
                    {currentRound?.question.prompt ?? "No active round"}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-[#628395]">Time left</p>
                  <p className="text-2xl font-semibold text-[#1A202E]">
                    {formatSeconds(timeLeft)}
                  </p>
                </div>
              </div>

              {currentRound ? (
                <div className="mt-4 space-y-4">
                  {submission ? (
                    <div className="rounded-xl border border-[#96897B]/70 bg-[#DBAD6A]/40 px-4 py-3 text-sm text-[#1A202E]">
                      <p className="font-semibold">Answer locked in</p>
                      <p className="mt-1 text-[#628395]">
                        You submitted:{" "}
                        <span className="font-semibold text-[#1A202E]">
                          {submission.raw_answer || "(no answer)"}
                        </span>
                      </p>
                    </div>
                  ) : (
    <>
      <div>
                        <label className="text-sm font-medium text-[#1A202E]">
                          Your answer
                        </label>
                        <input
                          value={answer}
                          onChange={(event) => setAnswer(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              handleSubmit();
                            }
                          }}
                          className="mt-1 w-full rounded-lg border border-[#96897B] bg-[#DFD5A5] px-3 py-2 text-sm text-[#1A202E] shadow-sm focus:border-[#628395] focus:outline-none"
                          placeholder="Type your guess"
                        />
                      </div>
                      <button
                        onClick={handleSubmit}
                        disabled={!answer.trim() || timeLeft === 0}
                        className="rounded-lg bg-[#1A202E] px-4 py-2 text-sm font-medium text-[#DFD5A5] shadow-sm transition hover:bg-[#628395] disabled:opacity-50"
                      >
                        Submit answer
                      </button>
                    </>
                  )}
                  {timeLeft === 0 ? (
                    <p className="text-sm text-[#628395]">
                      Time is up. Results will appear shortly.
                    </p>
                  ) : null}
                </div>
              ) : (
                <p className="mt-4 text-sm text-[#628395]">
                  Waiting for the host to start the next question.
                </p>
              )}

              {isHost ? (
                <div className="mt-8 rounded-xl border border-[#96897B]/60 bg-[#DFD5A5]/60 p-4">
                  <h3 className="text-sm font-semibold text-[#1A202E]">
                    Host controls
                  </h3>
                  <div className="mt-3 grid gap-3 md:grid-cols-2">
                    <div className="rounded-lg border border-[#96897B]/60 bg-[#DFD5A5] px-3 py-2 text-xs text-[#1A202E]">
                      <p className="font-semibold">Order mode</p>
                      <p className="mt-1 text-[#628395]">
                        {room?.order_mode === "random"
                          ? "Random mix across selected topics"
                          : "In order within each topic"}
                      </p>
                    </div>
                    <div>
                      <label className="text-xs font-medium text-[#628395]">
                        Duration (seconds)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={duration}
                        onChange={(event) => {
                          const next = event.target.value.trim();
                          if (next === "") {
                            setDuration(10);
                            return;
                          }
                          const parsed = Number(next);
                          if (!Number.isNaN(parsed)) {
                            setDuration(parsed);
                          }
                        }}
                        className="mt-1 w-full rounded-lg border border-[#96897B] bg-[#DFD5A5] px-3 py-2 text-sm text-[#1A202E]"
                      />
                    </div>
      </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      onClick={handleStartRound}
                      className="rounded-lg bg-[#1A202E] px-4 py-2 text-sm font-medium text-[#DFD5A5] shadow-sm transition hover:bg-[#628395]"
                    >
                      Start round
        </button>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="space-y-6">
              <div className="rounded-2xl border border-[#CF995F]/50 bg-[#DFD5A5] p-6 shadow-[0_12px_30px_rgba(26,32,46,0.12)]">
                <h3 className="text-sm font-semibold text-[#1A202E]">
                  Leaderboard
                </h3>
                <ul className="mt-3 space-y-2 text-sm text-[#1A202E]">
                  {leaderboard.map(([playerKey, score]) => (
                    <li
                      key={playerKey}
                      className="flex items-center justify-between"
                    >
                      <span>{room?.players[playerKey]?.name ?? playerKey}</span>
                      <span className="font-semibold text-[#1A202E]">{score}</span>
                    </li>
                  ))}
                  {leaderboard.length === 0 ? (
                    <li className="text-xs text-[#628395]">No scores yet.</li>
                  ) : null}
                </ul>
              </div>
              {showResults ? (
                <div className="mt-8 border-t border-[#CF995F]/50 pt-6">
                  <div>
                    <h3 className="text-sm font-semibold text-[#1A202E]">
                      Round results
                    </h3>
                    <p className="text-sm text-[#628395]">
                      {currentRound?.question.prompt ?? "No round to show."}
                    </p>
                  </div>
                  {currentRound?.groups ? (
                    <div className="mt-4 grid gap-4 md:grid-cols-2">
                      {Object.values(currentRound.groups).map((group) => (
                        <div
                          key={group.group_id}
                          className="rounded-xl border border-[#96897B]/60 bg-[#DFD5A5] p-4"
                        >
                          <h4 className="text-sm font-semibold text-[#1A202E]">
                            {group.group_label}
                          </h4>
                          <p className="text-xs text-[#628395]">
                            {group.player_ids.length} players
                          </p>
                          <ul className="mt-3 space-y-1 text-sm text-[#1A202E]">
                            {group.player_ids.map((id) => (
                              <li key={id}>
                                {room?.players[id]?.name ?? id}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-4 text-sm text-[#628395]">
                      No results yet.
                    </p>
                  )}

                  <div className="mt-6 rounded-xl border border-[#CF995F]/50 bg-[#DBAD6A]/40 p-4">
                    <h4 className="text-sm font-semibold text-[#1A202E]">
                      Adjust groupings
                    </h4>
                    <p className="text-xs text-[#1A202E]/70">
                      Anyone can move answers into the right group once the
                      timer ends.
                    </p>
                    {currentRound?.submissions ? (
                      <div className="mt-4 space-y-3">
                        {Object.values(currentRound.submissions).map(
                          (submission) => (
                            <div
                              key={submission.player_id}
                              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#96897B]/60 bg-[#DFD5A5] p-3"
                            >
                              <div>
                                <p className="text-sm font-medium text-[#1A202E]">
                                  {room?.players[submission.player_id]?.name ??
                                    submission.player_id}
                                </p>
                                <p className="text-xs text-[#628395]">
                                  Answer: {submission.raw_answer || "(no answer)"}
        </p>
      </div>
                              <div className="flex flex-wrap items-center gap-2">
                                {groupOptions.map(([id, label]) => {
                                  const selected =
                                    (adjustments[submission.player_id] ??
                                      submission.group_id) === id;
                                  return (
                                    <button
                                      key={id}
                                      type="button"
                                      onClick={() =>
                                        setAdjustments((prev) => ({
                                          ...prev,
                                          [submission.player_id]: id,
                                        }))
                                      }
                                      className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                                        selected
                                          ? "border-[#1A202E] bg-[#1A202E] text-[#DFD5A5]"
                                          : "border-[#96897B] bg-[#DFD5A5] text-[#1A202E] hover:border-[#628395]"
                                      }`}
                                    >
                                      {label}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ),
                        )}
                        <button
                          onClick={handleAdjust}
                          className="rounded-lg bg-[#1A202E] px-4 py-2 text-sm font-medium text-[#DFD5A5] shadow-sm transition hover:bg-[#628395]"
                        >
                          Apply adjustments
                        </button>
                      </div>
                    ) : (
                      <p className="mt-3 text-sm text-[#628395]">
                        No submissions to adjust yet.
                      </p>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          </section>
        ) : null}
      </main>
    </div>
  );
}

export default App;
