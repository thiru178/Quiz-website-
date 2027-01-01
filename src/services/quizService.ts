import {
  collection,
  doc,
  getDoc,
  serverTimestamp,
  Timestamp,
  updateDoc,
  writeBatch,
  increment,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { Classroom, Question, QuestionDraft, UserProfile } from '../types/quiz';
import {
  buildResponseId,
  calculateAutoStars,
  FIELD_LIMITS,
  generateRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
} from '../utils/quizLogic';

/**
 * Creates a new classroom and its unique O(1) roomCodes lookup document atomically.
 * Retries room code generation up to 5 times if a code already exists.
 */
export async function createClassroom(
  teacher: Pick<UserProfile, 'uid' | 'name'>,
  rawName: string,
): Promise<{ roomId: string; roomCode: string }> {
  const name = rawName.trim().slice(0, FIELD_LIMITS.CLASSROOM_NAME_MAX);
  if (!name) {
    throw new Error('Classroom name is required.');
  }

  let roomCode = '';
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const candidate = generateRoomCode();
    try {
      const codeSnap = await getDoc(doc(db, 'roomCodes', candidate));
      if (!codeSnap.exists()) {
        roomCode = candidate;
        break;
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `roomCodes/${candidate}`);
    }
  }

  if (!roomCode) {
    throw new Error('Could not generate a unique room code. Please try again.');
  }

  const roomRef = doc(collection(db, 'classrooms'));
  const roomId = roomRef.id;
  const codeRef = doc(db, 'roomCodes', roomCode);

  const batch = writeBatch(db);
  batch.set(roomRef, {
    id: roomId,
    name,
    roomCode,
    teacherId: teacher.uid,
    teacherName: teacher.name.slice(0, FIELD_LIMITS.NAME_MAX),
    activeQuestionId: null,
    createdAt: serverTimestamp(),
  });
  batch.set(codeRef, {
    roomId,
    roomCode,
    name,
    teacherId: teacher.uid,
    teacherName: teacher.name.slice(0, FIELD_LIMITS.NAME_MAX),
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { roomId, roomCode };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `classrooms/${roomId}`);
  }
}

/**
 * Looks up a classroom by its 6-character room code and enrolls the student atomically
 * in both `classrooms/{roomId}/members/{uid}` and `users/{uid}/enrollments/{roomId}`.
 */
export async function joinClassroomByCode(
  student: Pick<UserProfile, 'uid' | 'name'>,
  rawCode: string,
): Promise<{ roomId: string; name: string; roomCode: string; alreadyJoined: boolean }> {
  const roomCode = normalizeRoomCode(rawCode);
  if (!isValidRoomCode(roomCode)) {
    throw new Error('Enter a valid 6-character room code (e.g., DSA101).');
  }

  const codePath = `roomCodes/${roomCode}`;
  let lookupSnap;
  try {
    lookupSnap = await getDoc(doc(db, 'roomCodes', roomCode));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, codePath);
  }

  if (!lookupSnap.exists()) {
    throw new Error(`No classroom found with code "${roomCode}". Check the code and try again.`);
  }

  const data = lookupSnap.data() as {
    roomId: string;
    roomCode: string;
    name: string;
    teacherName: string;
  };

  // Prevent overwriting existing member progress if the student already joined
  const enrollmentRef = doc(db, 'users', student.uid, 'enrollments', data.roomId);
  try {
    const enrollmentSnap = await getDoc(enrollmentRef);
    if (enrollmentSnap.exists()) {
      return {
        roomId: data.roomId,
        name: data.name,
        roomCode: data.roomCode,
        alreadyJoined: true,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${student.uid}/enrollments/${data.roomId}`);
  }

  const memberRef = doc(db, 'classrooms', data.roomId, 'members', student.uid);
  const batch = writeBatch(db);
  batch.set(memberRef, {
    userId: student.uid,
    name: student.name.slice(0, FIELD_LIMITS.NAME_MAX),
    score: 0,
    autoStars: 0,
    bonusStars: 0,
    lastResponseId: null,
    joinedAt: serverTimestamp(),
  });
  batch.set(enrollmentRef, {
    roomId: data.roomId,
    roomCode: data.roomCode,
    name: data.name,
    teacherName: data.teacherName,
    joinedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return {
      roomId: data.roomId,
      name: data.name,
      roomCode: data.roomCode,
      alreadyJoined: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `classrooms/${data.roomId}/members/${student.uid}`);
  }
}

/**
 * Creates a question inside the classroom. When `pushImmediately` is true, it sets
 * status to `'open'`, computes `endTime`, and updates `classroom.activeQuestionId`
 * in the same atomic batch so students receive it instantaneously via `onSnapshot`.
 */
export async function createQuestion(
  roomId: string,
  draft: QuestionDraft,
  pushImmediately: boolean,
): Promise<string> {
  const qRef = doc(collection(db, 'classrooms', roomId, 'questions'));
  const roomRef = doc(db, 'classrooms', roomId);
  const timerSeconds = Math.round(draft.timerSeconds);
  const endTime = pushImmediately
    ? Timestamp.fromMillis(Date.now() + timerSeconds * 1000)
    : null;

  const batch = writeBatch(db);
  batch.set(qRef, {
    id: qRef.id,
    text: draft.text.trim().slice(0, FIELD_LIMITS.QUESTION_TEXT_MAX),
    codeSnippet: draft.codeSnippet.trimEnd().slice(0, FIELD_LIMITS.CODE_SNIPPET_MAX),
    options: draft.options.map((opt) => opt.trim().slice(0, FIELD_LIMITS.OPTION_MAX)),
    correctOption: draft.correctOption,
    points: Math.round(draft.points),
    timerSeconds,
    status: pushImmediately ? 'open' : 'draft',
    reopenCount: 0,
    endTime,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (pushImmediately) {
    batch.update(roomRef, {
      activeQuestionId: qRef.id,
    });
  }

  try {
    await batch.commit();
    return qRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `classrooms/${roomId}/questions/${qRef.id}`);
  }
}

/**
 * Launches a previously drafted question live to all connected students.
 */
export async function launchQuestion(roomId: string, question: Question): Promise<void> {
  const qRef = doc(db, 'classrooms', roomId, 'questions', question.id);
  const roomRef = doc(db, 'classrooms', roomId);
  const endTime = Timestamp.fromMillis(Date.now() + Math.round(question.timerSeconds) * 1000);

  const batch = writeBatch(db);
  batch.update(qRef, {
    status: 'open',
    endTime,
    updatedAt: serverTimestamp(),
  });
  batch.update(roomRef, {
    activeQuestionId: question.id,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `classrooms/${roomId}/questions/${question.id}`);
  }
}

/**
 * Immediately locks an active question so no further student selections are accepted.
 */
export async function closeQuestion(roomId: string, questionId: string): Promise<void> {
  const qPath = `classrooms/${roomId}/questions/${questionId}`;
  try {
    await updateDoc(doc(db, 'classrooms', roomId, 'questions', questionId), {
      status: 'closed',
      endTime: null,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, qPath);
  }
}

/**
 * Reopens a closed/expired question with a fresh countdown timer and incremented
 * `reopenCount` so students can submit a new attempt while old round responses remain preserved.
 */
export async function reopenQuestion(
  roomId: string,
  question: Question,
  overrideSeconds?: number,
): Promise<void> {
  const duration = Math.round(overrideSeconds ?? question.timerSeconds);
  const endTime = Timestamp.fromMillis(Date.now() + duration * 1000);
  const qRef = doc(db, 'classrooms', roomId, 'questions', question.id);
  const roomRef = doc(db, 'classrooms', roomId);

  const batch = writeBatch(db);
  batch.update(qRef, {
    status: 'open',
    reopenCount: question.reopenCount + 1,
    timerSeconds: duration,
    endTime,
    updatedAt: serverTimestamp(),
  });
  batch.update(roomRef, {
    activeQuestionId: question.id,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `classrooms/${roomId}/questions/${question.id}`);
  }
}

/**
 * Teacher action: awards +1 Bonus Star directly to a student's classroom member document.
 * Firestore real-time listeners immediately reflect the new total on the leaderboard.
 */
export async function awardBonusStar(roomId: string, studentId: string): Promise<void> {
  const memberPath = `classrooms/${roomId}/members/${studentId}`;
  try {
    await updateDoc(doc(db, 'classrooms', roomId, 'members', studentId), {
      bonusStars: increment(1),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, memberPath);
  }
}

/**
 * Atomically submits a student's answer for the current question round.
 * If the answer is correct, increments the student's classroom score and recalculates
 * `autoStars` in the exact same write batch (verified server-side by Firestore rules via `getAfter`).
 */
export async function submitQuizAnswer(params: {
  roomId: string;
  question: Question;
  userId: string;
  userName: string;
  selectedOption: number;
  currentScore: number;
}): Promise<{ isCorrect: boolean; scoreEarned: number; responseId: string }> {
  const { roomId, question, userId, userName, selectedOption, currentScore } = params;
  const isCorrect = selectedOption === question.correctOption;
  const scoreEarned = isCorrect ? question.points : 0;
  const responseId = buildResponseId(question.id, question.reopenCount, userId);

  const responseRef = doc(db, 'classrooms', roomId, 'responses', responseId);
  const memberRef = doc(db, 'classrooms', roomId, 'members', userId);

  const batch = writeBatch(db);
  batch.set(responseRef, {
    questionId: question.id,
    userId,
    userName: userName.slice(0, FIELD_LIMITS.NAME_MAX),
    selectedOption,
    isCorrect,
    scoreEarned,
    attemptRound: question.reopenCount,
    submittedAt: serverTimestamp(),
  });

  if (scoreEarned > 0) {
    const newScore = currentScore + scoreEarned;
    batch.update(memberRef, {
      score: newScore,
      autoStars: calculateAutoStars(newScore),
      lastResponseId: responseId,
    });
  }

  try {
    await batch.commit();
    return { isCorrect, scoreEarned, responseId };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `classrooms/${roomId}/responses/${responseId}`);
  }
}

/**
 * Keeps the user's private profile summary synchronized with their classroom stats
 * without exposing email or private fields to other classroom members.
 */
export async function syncUserProfileTotals(
  userId: string,
  totalScore: number,
  stars: number,
  bonusStars: number,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', userId), {
      totalScore,
      stars,
      bonusStars,
    });
  } catch {
    // Non-blocking profile summary sync; classroom member stats remain authoritative.
  }
}

export type ClassroomSummary = Pick<Classroom, 'id' | 'name' | 'roomCode' | 'teacherName'>;
