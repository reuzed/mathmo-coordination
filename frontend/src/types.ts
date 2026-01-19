export type AnswerGroup = {
  id: string;
  label: string;
  aliases: string[];
};

export type Question = {
  id: string;
  category: string;
  prompt: string;
  answer_groups: AnswerGroup[];
};

export type Player = {
  id: string;
  name: string;
  connected: boolean;
};

export type Submission = {
  player_id: string;
  raw_answer: string;
  normalized_answer: string;
  group_id: string;
  group_label: string;
};

export type GroupResult = {
  group_id: string;
  group_label: string;
  player_ids: string[];
};

export type RoundState = {
  id: string;
  question: Question;
  status: "pending" | "active" | "revealing" | "finalized";
  start_time: number | null;
  duration_seconds: number;
  submissions: Record<string, Submission>;
  groups: Record<string, GroupResult>;
  scores: Record<string, number>;
  adjustments: Record<string, string>;
};

export type RoomState = {
  id: string;
  host_id: string;
  players: Record<string, Player>;
  questions: Question[];
  selected_question_ids: string[];
  rounds: Record<string, RoundState>;
  current_round_id: string | null;
  leaderboard: Record<string, number>;
};
