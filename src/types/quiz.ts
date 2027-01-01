import { Timestamp } from 'firebase/firestore';

export type UserRole = 'teacher' | 'student';

export type QuestionStatus = 'draft' | 'open' | 'closed';

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  totalScore: number;
  stars: number;
  bonusStars: number;
  createdAt: Timestamp | null;
}

export interface Enrollment {
  roomId: string;
  roomCode: string;
  name: string;
  teacherName: string;
  joinedAt: Timestamp | null;
}

export interface RoomCodeLookup {
  roomId: string;
  roomCode: string;
  name: string;
  teacherId: string;
  teacherName: string;
  createdAt: Timestamp | null;
}

export interface Classroom {
  id: string;
  name: string;
  roomCode: string;
  teacherId: string;
  teacherName: string;
  activeQuestionId: string | null;
  createdAt: Timestamp | null;
}

export interface ClassroomMember {
  userId: string;
  name: string;
  score: number;
  autoStars: number;
  bonusStars: number;
  lastResponseId: string | null;
  joinedAt: Timestamp | null;
}

export interface Question {
  id: string;
  text: string;
  codeSnippet: string;
  options: [string, string, string, string];
  correctOption: number;
  points: number;
  timerSeconds: number;
  status: QuestionStatus;
  reopenCount: number;
  endTime: Timestamp | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface QuizResponse {
  id: string;
  questionId: string;
  userId: string;
  userName: string;
  selectedOption: number;
  isCorrect: boolean;
  scoreEarned: number;
  attemptRound: number;
  submittedAt: Timestamp | null;
}

export interface QuestionDraft {
  text: string;
  codeSnippet: string;
  options: [string, string, string, string];
  correctOption: number;
  points: number;
  timerSeconds: number;
}
