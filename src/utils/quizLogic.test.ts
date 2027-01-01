import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildQuestionHistory,
  buildResponseId,
  calculateAutoStars,
  computeRemainingSeconds,
  computeTimerProgress,
  formatCountdown,
  generateRoomCode,
  isQuestionLocked,
  isValidRoomCode,
  normalizeRoomCode,
  sortLeaderboard,
  validateQuestionDraft,
} from './quizLogic';
import type { ClassroomMember, Question, QuizResponse } from '../types/quiz';

test('generateRoomCode produces valid 6-char uppercase code', () => {
  const code = generateRoomCode(() => 0.25);
  assert.equal(code.length, 6);
  assert.equal(isValidRoomCode(code), true);
  assert.equal(normalizeRoomCode('dsa-101x'), 'DSA101');
  assert.equal(isValidRoomCode('DSA10'), false);
  assert.equal(isValidRoomCode('dsa101'), false);
});

test('calculateAutoStars grants 1 star per 100 points', () => {
  assert.equal(calculateAutoStars(-50), 0);
  assert.equal(calculateAutoStars(0), 0);
  assert.equal(calculateAutoStars(99), 0);
  assert.equal(calculateAutoStars(100), 1);
  assert.equal(calculateAutoStars(250), 2);
  assert.equal(calculateAutoStars(400), 4);
});

test('buildResponseId formats deterministic composite key', () => {
  assert.equal(buildResponseId('q1', 0, 'u1'), 'q1_0_u1');
  assert.equal(buildResponseId('q1', 2, 'u1'), 'q1_2_u1');
});

test('sortLeaderboard orders by score desc, total stars desc, then name asc with tie ranks', () => {
  const members: ClassroomMember[] = [
    { userId: 'u1', name: 'Zara', score: 120, autoStars: 1, bonusStars: 2, lastResponseId: null, joinedAt: null },
    { userId: 'u2', name: 'Arjun', score: 120, autoStars: 1, bonusStars: 2, lastResponseId: null, joinedAt: null },
    { userId: 'u3', name: 'Maya', score: 120, autoStars: 1, bonusStars: 0, lastResponseId: null, joinedAt: null },
    { userId: 'u4', name: 'Dev', score: 200, autoStars: 2, bonusStars: 1, lastResponseId: null, joinedAt: null },
  ];

  const ranked = sortLeaderboard(members);
  assert.deepEqual(
    ranked.map((r) => ({ id: r.userId, rank: r.rank, totalStars: r.totalStars })),
    [
      { id: 'u4', rank: 1, totalStars: 3 },
      { id: 'u2', rank: 2, totalStars: 3 },
      { id: 'u1', rank: 2, totalStars: 3 },
      { id: 'u3', rank: 4, totalStars: 1 },
    ],
  );
});

test('buildQuestionHistory hides drafts and labels correct, incorrect, and missed', () => {
  const makeQuestion = (id: string, status: Question['status']): Question => ({
    id,
    text: `Q ${id}`,
    codeSnippet: '',
    options: ['A', 'B', 'C', 'D'],
    correctOption: 1,
    points: 20,
    timerSeconds: 30,
    status,
    reopenCount: 0,
    endTime: null,
    createdAt: null,
    updatedAt: null,
  });

  const makeResponse = (questionId: string, attemptRound: number, isCorrect: boolean): QuizResponse => ({
    id: `${questionId}_${attemptRound}_s1`,
    questionId,
    userId: 's1',
    userName: 'Student',
    selectedOption: isCorrect ? 1 : 0,
    isCorrect,
    scoreEarned: isCorrect ? 20 : 0,
    attemptRound,
    submittedAt: null,
  });

  const history = buildQuestionHistory(
    [makeQuestion('q1', 'closed'), makeQuestion('q2', 'closed'), makeQuestion('q3', 'open'), makeQuestion('q4', 'draft')],
    [makeResponse('q1', 0, false), makeResponse('q1', 1, true), makeResponse('q2', 0, false)],
    's1',
  );

  assert.equal(history.length, 3);
  assert.equal(history.find((h) => h.question.id === 'q1')?.outcome, 'correct');
  assert.equal(history.find((h) => h.question.id === 'q2')?.outcome, 'incorrect');
  assert.equal(history.find((h) => h.question.id === 'q3')?.outcome, 'missed');
});

test('validateQuestionDraft catches missing text, empty options, and out-of-range timer', () => {
  const valid = {
    text: 'Time complexity of merge sort?',
    codeSnippet: '',
    options: ['O(n)', 'O(n log n)', 'O(n^2)', 'O(log n)'] as [string, string, string, string],
    correctOption: 1,
    points: 20,
    timerSeconds: 30,
  };
  assert.equal(validateQuestionDraft(valid), null);
  assert.ok(validateQuestionDraft({ ...valid, text: '   ' }));
  assert.ok(validateQuestionDraft({ ...valid, options: ['A', '', 'C', 'D'] }));
  assert.ok(validateQuestionDraft({ ...valid, timerSeconds: 2 }));
  assert.ok(validateQuestionDraft({ ...valid, points: 0 }));
});

test('timer helpers compute remaining seconds, lock status, progress, and countdown format', () => {
  const now = 10_000;
  assert.equal(computeRemainingSeconds(25_500, now), 16);
  assert.equal(computeRemainingSeconds(9_000, now), 0);
  assert.equal(computeTimerProgress(15, 30), 50);
  assert.equal(computeTimerProgress(-5, 30), 0);
  assert.equal(formatCountdown(75), '1:15');
  assert.equal(formatCountdown(5), '0:05');
  assert.equal(isQuestionLocked('closed', 25_000, now), true);
  assert.equal(isQuestionLocked('open', 9_000, now), true);
  assert.equal(isQuestionLocked('open', 25_000, now), false);
});
