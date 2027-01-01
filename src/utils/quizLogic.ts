import type { ClassroomMember, Question, QuestionDraft, QuizResponse } from '../types/quiz';

export const SCORE_PER_AUTO_STAR = 100;

export const FIELD_LIMITS = {
  NAME_MAX: 80,
  EMAIL_MAX: 120,
  CLASSROOM_NAME_MAX: 100,
  QUESTION_TEXT_MAX: 1000,
  CODE_SNIPPET_MAX: 4000,
  OPTION_MAX: 300,
  POINTS_MIN: 1,
  POINTS_MAX: 1000,
  TIMER_MIN: 5,
  TIMER_MAX: 600,
} as const;

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_CODE_REGEX = /^[A-Z0-9]{6}$/;

/**
 * Generates a 6-character uppercase room code avoiding ambiguous characters (0/O, 1/I).
 */
export function generateRoomCode(randomFn: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    const idx = Math.floor(randomFn() * ROOM_CODE_ALPHABET.length);
    code += ROOM_CODE_ALPHABET[idx];
  }
  return code;
}

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export function isValidRoomCode(code: string): boolean {
  return ROOM_CODE_REGEX.test(code);
}

/**
 * Every 100 points earned automatically awards 1 Auto Star.
 */
export function calculateAutoStars(score: number): number {
  if (!Number.isFinite(score) || score <= 0) return 0;
  return Math.floor(score / SCORE_PER_AUTO_STAR);
}

export function calculateTotalStars(member: Pick<ClassroomMember, 'autoStars' | 'bonusStars'>): number {
  return Math.max(0, member.autoStars) + Math.max(0, member.bonusStars);
}

/**
 * Deterministic response ID guarantees one submission per student per question round.
 */
export function buildResponseId(questionId: string, attemptRound: number, userId: string): string {
  return `${questionId}_${Math.floor(attemptRound)}_${userId}`;
}

export interface RankedMember extends ClassroomMember {
  rank: number;
  totalStars: number;
}

/**
 * Sorts leaderboard members by Total Score (desc), Total Stars (desc), then name (asc).
 * Assigns standard competition ranking (1, 2, 2, 4) for ties.
 */
export function sortLeaderboard(members: ClassroomMember[]): RankedMember[] {
  const sorted = [...members].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const totalStarsA = calculateTotalStars(a);
    const totalStarsB = calculateTotalStars(b);
    if (totalStarsB !== totalStarsA) return totalStarsB - totalStarsA;
    return a.name.localeCompare(b.name);
  });

  return sorted.map((member, index) => {
    const totalStars = calculateTotalStars(member);
    if (index === 0) {
      return { ...member, rank: 1, totalStars };
    }
    const prev = sorted[index - 1];
    const prevStars = calculateTotalStars(prev);
    const isTie = member.score === prev.score && totalStars === prevStars;
    const rank = isTie ? -1 : index + 1;
    return { ...member, rank, totalStars };
  }).reduce<RankedMember[]>((acc, item, index) => {
    if (item.rank === -1 && index > 0) {
      acc.push({ ...item, rank: acc[index - 1].rank });
    } else {
      acc.push(item);
    }
    return acc;
  }, []);
}

export type HistoryOutcome = 'correct' | 'incorrect' | 'missed';

export interface QuestionHistoryItem {
  question: Question;
  latestResponse: QuizResponse | null;
  outcome: HistoryOutcome;
}

/**
 * Builds the student's Past & Missed Questions revision list.
 * Draft questions are hidden from students; only open/closed questions appear.
 */
export function buildQuestionHistory(
  questions: Question[],
  responses: QuizResponse[],
  userId: string,
): QuestionHistoryItem[] {
  const latestByQuestion = new Map<string, QuizResponse>();

  for (const resp of responses) {
    if (resp.userId !== userId) continue;
    const existing = latestByQuestion.get(resp.questionId);
    if (!existing || resp.attemptRound > existing.attemptRound) {
      latestByQuestion.set(resp.questionId, resp);
    } else if (resp.attemptRound === existing.attemptRound) {
      const existingMs = existing.submittedAt?.toMillis() ?? 0;
      const currentMs = resp.submittedAt?.toMillis() ?? 0;
      if (currentMs >= existingMs) {
        latestByQuestion.set(resp.questionId, resp);
      }
    }
  }

  return questions
    .filter((q) => q.status !== 'draft')
    .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0))
    .map((question) => {
      const latestResponse = latestByQuestion.get(question.id) ?? null;
      let outcome: HistoryOutcome = 'missed';
      if (latestResponse) {
        outcome = latestResponse.isCorrect ? 'correct' : 'incorrect';
      }
      return { question, latestResponse, outcome };
    });
}

export function validateQuestionDraft(draft: QuestionDraft): string | null {
  const trimmedText = draft.text.trim();
  if (!trimmedText) return 'Enter a question prompt before continuing.';
  if (trimmedText.length > FIELD_LIMITS.QUESTION_TEXT_MAX) {
    return `Question prompt must be ${FIELD_LIMITS.QUESTION_TEXT_MAX} characters or fewer.`;
  }
  if (draft.codeSnippet.length > FIELD_LIMITS.CODE_SNIPPET_MAX) {
    return `Code snippet must be ${FIELD_LIMITS.CODE_SNIPPET_MAX} characters or fewer.`;
  }
  for (let i = 0; i < 4; i += 1) {
    const opt = draft.options[i]?.trim() ?? '';
    if (!opt) return `Option ${String.fromCharCode(65 + i)} cannot be empty.`;
    if (opt.length > FIELD_LIMITS.OPTION_MAX) {
      return `Option ${String.fromCharCode(65 + i)} must be ${FIELD_LIMITS.OPTION_MAX} characters or fewer.`;
    }
  }
  if (!Number.isInteger(draft.correctOption) || draft.correctOption < 0 || draft.correctOption > 3) {
    return 'Select one valid correct option (A–D).';
  }
  if (!Number.isFinite(draft.points) || draft.points < FIELD_LIMITS.POINTS_MIN || draft.points > FIELD_LIMITS.POINTS_MAX) {
    return `Points must be between ${FIELD_LIMITS.POINTS_MIN} and ${FIELD_LIMITS.POINTS_MAX}.`;
  }
  if (!Number.isFinite(draft.timerSeconds) || draft.timerSeconds < FIELD_LIMITS.TIMER_MIN || draft.timerSeconds > FIELD_LIMITS.TIMER_MAX) {
    return `Timer duration must be between ${FIELD_LIMITS.TIMER_MIN} and ${FIELD_LIMITS.TIMER_MAX} seconds.`;
  }
  return null;
}

export function computeRemainingSeconds(endTimeMs: number | null, nowMs: number = Date.now()): number {
  if (endTimeMs === null) return 0;
  const diff = Math.ceil((endTimeMs - nowMs) / 1000);
  return diff > 0 ? diff : 0;
}

export function computeTimerProgress(remainingSeconds: number, totalSeconds: number): number {
  if (totalSeconds <= 0) return 0;
  const pct = (remainingSeconds / totalSeconds) * 100;
  return Math.max(0, Math.min(100, pct));
}

export function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function isQuestionLocked(
  status: Question['status'],
  endTimeMs: number | null,
  nowMs: number = Date.now(),
): boolean {
  if (status !== 'open') return true;
  if (endTimeMs === null) return false;
  return nowMs >= endTimeMs;
}

export function formatFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password. Please try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in.';
    case 'auth/weak-password':
      return 'Use a password with at least 6 characters.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a moment and try again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in was cancelled before finishing.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Console. Enable it under Authentication → Sign-in method, or use Continue with Google.';
    default:
      if (error instanceof Error) {
        return error.message;
      }
      return 'Authentication failed. Please try again.';
  }
}

export const OPTION_LABELS = ['A', 'B', 'C', 'D'] as const;

export const SAMPLE_DSA_PRESETS: QuestionDraft[] = [
  {
    text: 'What is the time complexity of searching for a target in a sorted array using this binary search implementation?',
    codeSnippet: `function binarySearch(arr, target) {
  let left = 0, right = arr.length - 1;
  while (left <= right) {
    const mid = Math.floor((left + right) / 2);
    if (arr[mid] === target) return mid;
    if (arr[mid] < target) left = mid + 1;
    else right = mid - 1;
  }
  return -1;
}`,
    options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
    correctOption: 1,
    points: 20,
    timerSeconds: 30,
  },
  {
    text: 'Which data structure is used internally to perform a standard Breadth-First Search (BFS) traversal on a graph?',
    codeSnippet: `bfs(start):
  visited.add(start)
  ds.push(start)
  while not ds.empty():
    node = ds.pop_front()
    for nbr in adj[node]: ...`,
    options: ['Stack (LIFO)', 'Queue (FIFO)', 'Min-Heap', 'Union-Find'],
    correctOption: 1,
    points: 10,
    timerSeconds: 15,
  },
  {
    text: 'What will this recursive Fibonacci function output for fib(5)?',
    codeSnippet: `function fib(n) {
  if (n <= 1) return n;
  return fib(n - 1) + fib(n - 2);
}`,
    options: ['3', '5', '8', '13'],
    correctOption: 1,
    points: 30,
    timerSeconds: 30,
  },
];
