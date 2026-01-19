import { useEffect, useMemo, useState } from "react";
import {
  adjustRound,
  createRoom,
  finalizeRound,
  getQuestions,
  joinRoom,
  selectQuestions,
  startRound,
  submitAnswer,
} from "./lib/api";
import { createRoomSocket } from "./lib/ws";
import type { Question, RoomState, RoundState } from "./types";

type View = "lobby" | "game" | "results" | "admin";

const views: View[] = ["lobby", "game", "results", "admin"];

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
  const [view, setView] = useState<View>("lobby");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<string[]>([]);
  const [hostName, setHostName] = useState("");
  const [joinName, setJoinName] = useState("");
  const [joinRoomId, setJoinRoomId] = useState("");
  const [answer, setAnswer] = useState("");
  const [duration, setDuration] = useState(45);
  const [questionId, setQuestionId] = useState<string | null>(null);
  const [adjustments, setAdjustments] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  const currentRound = getCurrentRound(room);
  const isHost = room?.host_id === playerId;
  const player = room && playerId ? room.players[playerId] : null;

  useEffect(() => {
    let mounted = true;
    getQuestions()
      .then((data) => {
        if (mounted) {
          setQuestions(data);
          setSelectedQuestionIds(data.map((question) => question.id));
        }
      })
      .catch((err: Error) => setError(err.message));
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
      setSelectedQuestionIds(room.selected_question_ids);
    }
  }, [room?.selected_question_ids?.join("|")]);

  useEffect(() => {
    if (!currentRound) {
      return;
    }
    if (currentRound.status === "finalized") {
      setView("results");
    }
  }, [currentRound?.status]);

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
      const result = await createRoom(hostName.trim(), selectedQuestionIds);
      setRoom(result.room);
      setPlayerId(result.player_id);
      setView("game");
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
      setView("game");
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleSelectQuestions = async () => {
    if (!room) {
      return;
    }
    setError(null);
    try {
      const result = await selectQuestions(room.id, selectedQuestionIds);
      setRoom(result.room);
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
      const result = await startRound(room.id, questionId, duration);
      setRoom(result.room);
      setView("game");
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleSubmit = async () => {
    if (!room || !currentRound || !playerId) {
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

  const handleFinalize = async () => {
    if (!room || !currentRound) {
      return;
    }
    setError(null);
    try {
      const result = await finalizeRound(room.id, currentRound.id);
      setRoom(result.room);
      setView("results");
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

  const players = room ? Object.values(room.players) : [];
  const leaderboard = room
    ? Object.entries(room.leaderboard).sort((a, b) => b[1] - a[1])
    : [];

  return (
    <div className="min-h-full bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div>
            <h1 className="text-lg font-semibold text-slate-900">
              Mathmo Coordination
            </h1>
            <p className="text-sm text-slate-500">
              Clean coordination game for mathematicians
            </p>
          </div>
          <div className="text-sm text-slate-500">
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

      <main className="mx-auto max-w-6xl px-6 py-8">
        {error ? (
          <div className="mb-6 rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        ) : null}

        <div className="mb-6 flex flex-wrap gap-2">
          {views.map((item) => (
            <button
              key={item}
              onClick={() => setView(item)}
              className={`rounded-full border px-4 py-1 text-sm ${
                view === item
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:border-slate-400"
              }`}
            >
              {item}
            </button>
          ))}
        </div>

        {view === "lobby" ? (
          <section className="grid gap-6 md:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-white p-6">
              <h2 className="text-lg font-semibold text-slate-900">Create room</h2>
              <p className="mt-1 text-sm text-slate-500">
                Start a room and select question themes before inviting others.
              </p>
              <label className="mt-4 block text-sm font-medium text-slate-700">
                Host name
              </label>
              <input
                value={hostName}
                onChange={(event) => setHostName(event.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm"
                placeholder="Ada Lovelace"
              />
              <div className="mt-4">
                <p className="text-sm font-medium text-slate-700">
                  Questions to include
                </p>
                <div className="mt-2 space-y-2">
                  {questions.map((question) => (
                    <label
                      key={question.id}
                      className="flex items-center gap-2 text-sm text-slate-600"
                    >
                      <input
                        type="checkbox"
                        checked={selectedQuestionIds.includes(question.id)}
                        onChange={() => {
                          setSelectedQuestionIds((prev) =>
                            prev.includes(question.id)
                              ? prev.filter((id) => id !== question.id)
                              : [...prev, question.id],
                          );
                        }}
                      />
                      <span>{question.category}: {question.prompt}</span>
                    </label>
                  ))}
                </div>
              </div>
              <button
                onClick={handleCreateRoom}
                className="mt-4 rounded-md bg-slate-900 px-4 py-2 text-sm text-white"
                disabled={!hostName.trim()}
              >
                Create room
              </button>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-6">
              <h2 className="text-lg font-semibold text-slate-900">Join room</h2>
              <p className="mt-1 text-sm text-slate-500">
                Enter a room code and name to join a live game.
              </p>
              <label className="mt-4 block text-sm font-medium text-slate-700">
                Room code
              </label>
              <input
                value={joinRoomId}
                onChange={(event) => setJoinRoomId(event.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm uppercase tracking-widest"
                placeholder="e.g. 7f83a2c1"
              />
              <label className="mt-4 block text-sm font-medium text-slate-700">
                Your name
              </label>
              <input
                value={joinName}
                onChange={(event) => setJoinName(event.target.value)}
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm"
                placeholder="Emmy Noether"
              />
              <button
                onClick={handleJoinRoom}
                className="mt-4 rounded-md border border-slate-900 px-4 py-2 text-sm text-slate-900"
                disabled={!joinRoomId.trim() || !joinName.trim()}
              >
                Join room
              </button>
            </div>
          </section>
        ) : null}

        {view === "game" ? (
          <section className="grid gap-6 lg:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-white p-6 lg:col-span-2">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    Current round
                  </h2>
                  <p className="text-sm text-slate-500">
                    {currentRound?.question.prompt ?? "No active round"}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500">Time left</p>
                  <p className="text-lg font-semibold text-slate-900">
                    {formatSeconds(timeLeft)}
                  </p>
                </div>
              </div>

              {currentRound ? (
                <div className="mt-4 space-y-4">
                  <div>
                    <label className="text-sm font-medium text-slate-700">
                      Your answer
                    </label>
                    <input
                      value={answer}
                      onChange={(event) => setAnswer(event.target.value)}
                      className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm"
                      placeholder="Type your guess"
                    />
                  </div>
                  <button
                    onClick={handleSubmit}
                    disabled={!answer.trim()}
                    className="rounded-md bg-slate-900 px-4 py-2 text-sm text-white"
                  >
                    Submit answer
                  </button>
                </div>
              ) : (
                <p className="mt-4 text-sm text-slate-500">
                  Waiting for the host to start the next question.
                </p>
              )}

              {isHost ? (
                <div className="mt-8 rounded-md border border-slate-200 bg-slate-50 p-4">
                  <h3 className="text-sm font-semibold text-slate-700">
                    Host controls
                  </h3>
                  <div className="mt-3 grid gap-3 md:grid-cols-2">
                    <div>
                      <label className="text-xs font-medium text-slate-600">
                        Question
                      </label>
                      <select
                        value={questionId ?? ""}
                        onChange={(event) =>
                          setQuestionId(event.target.value || null)
                        }
                        className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm"
                      >
                        <option value="">Next selected question</option>
                        {questions.map((question) => (
                          <option key={question.id} value={question.id}>
                            {question.category}: {question.prompt}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-medium text-slate-600">
                        Duration (seconds)
                      </label>
                      <input
                        type="number"
                        min={10}
                        value={duration}
                        onChange={(event) => setDuration(Number(event.target.value))}
                        className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      onClick={handleStartRound}
                      className="rounded-md bg-slate-900 px-4 py-2 text-sm text-white"
                    >
                      Start round
                    </button>
                    {room ? (
                      <button
                        onClick={handleSelectQuestions}
                        className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700"
                      >
                        Save question list
                      </button>
                    ) : null}
                    {currentRound ? (
                      <button
                        onClick={handleFinalize}
                        className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700"
                      >
                        Finalize round
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>

            <div className="space-y-6">
              <div className="rounded-lg border border-slate-200 bg-white p-6">
                <h3 className="text-sm font-semibold text-slate-700">
                  Players ({players.length})
                </h3>
                <ul className="mt-3 space-y-2 text-sm text-slate-600">
                  {players.map((item) => (
                    <li key={item.id} className="flex items-center justify-between">
                      <span>{item.name}</span>
                      <span className="text-xs text-slate-400">
                        {item.connected ? "online" : "offline"}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-6">
                <h3 className="text-sm font-semibold text-slate-700">
                  Leaderboard
                </h3>
                <ul className="mt-3 space-y-2 text-sm text-slate-600">
                  {leaderboard.map(([playerKey, score]) => (
                    <li
                      key={playerKey}
                      className="flex items-center justify-between"
                    >
                      <span>{room?.players[playerKey]?.name ?? playerKey}</span>
                      <span className="font-semibold text-slate-900">{score}</span>
                    </li>
                  ))}
                  {leaderboard.length === 0 ? (
                    <li className="text-xs text-slate-400">No scores yet.</li>
                  ) : null}
                </ul>
              </div>
            </div>
          </section>
        ) : null}

        {view === "results" ? (
          <section className="rounded-lg border border-slate-200 bg-white p-6">
            <div className="flex items-center justify-between">
      <div>
                <h2 className="text-lg font-semibold text-slate-900">Results</h2>
                <p className="text-sm text-slate-500">
                  {currentRound?.question.prompt ?? "No round to show."}
                </p>
      </div>
              {isHost && currentRound ? (
                <button
                  onClick={handleFinalize}
                  className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700"
                >
                  Recompute groups
        </button>
              ) : null}
            </div>
            {currentRound?.groups ? (
              <div className="mt-6 grid gap-4 md:grid-cols-2">
                {Object.values(currentRound.groups).map((group) => (
                  <div
                    key={group.group_id}
                    className="rounded-md border border-slate-200 p-4"
                  >
                    <h3 className="text-sm font-semibold text-slate-900">
                      {group.group_label}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {group.player_ids.length} players
                    </p>
                    <ul className="mt-3 space-y-1 text-sm text-slate-600">
                      {group.player_ids.map((id) => (
                        <li key={id}>{room?.players[id]?.name ?? id}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-4 text-sm text-slate-500">No results yet.</p>
            )}
          </section>
        ) : null}

        {view === "admin" ? (
          <section className="rounded-lg border border-slate-200 bg-white p-6">
            <h2 className="text-lg font-semibold text-slate-900">
              Manual grouping
            </h2>
            <p className="text-sm text-slate-500">
              Adjust player groupings if the automatic normalization missed the
              intent.
            </p>
            {currentRound?.submissions ? (
              <div className="mt-6 space-y-4">
                {Object.values(currentRound.submissions).map((submission) => (
                  <div
                    key={submission.player_id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 p-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-slate-900">
                        {room?.players[submission.player_id]?.name ??
                          submission.player_id}
                      </p>
                      <p className="text-xs text-slate-500">
                        Answer: {submission.raw_answer || "(no answer)"}
        </p>
      </div>
                    <select
                      value={
                        adjustments[submission.player_id] ??
                        submission.group_id
                      }
                      onChange={(event) =>
                        setAdjustments((prev) => ({
                          ...prev,
                          [submission.player_id]: event.target.value,
                        }))
                      }
                      className="rounded-md border border-slate-200 px-3 py-2 text-sm"
                    >
                      {groupOptions.map(([id, label]) => (
                        <option key={id} value={id}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
                {isHost ? (
                  <button
                    onClick={handleAdjust}
                    className="rounded-md bg-slate-900 px-4 py-2 text-sm text-white"
                  >
                    Apply adjustments
                  </button>
                ) : null}
              </div>
            ) : (
              <p className="mt-4 text-sm text-slate-500">
                No submissions to adjust yet.
              </p>
            )}
          </section>
        ) : null}
      </main>
    </div>
  );
}

export default App;
