# Security Specification — AlgoRoom DSA Classroom Quiz

## 1. Data Invariants
1. **Private PII Isolation**: `users/{userId}` contains `email` and is readable/writable strictly by `userId == request.auth.uid` (or verified bootstrapped admin). Blanket listing of `users` is denied.
2. **Role Immutability**: A user's `role` (`'teacher' | 'student'`), `uid`, `email`, and `createdAt` cannot be modified after account creation.
3. **Classroom Authority**: Only the classroom's `teacherId` can modify classroom state (`activeQuestionId`), create/update/delete questions, or increment `bonusStars` on classroom members.
4. **Room Code Integrity**: `roomCodes/{roomCode}` allows O(1) `get` lookups for signed-in users joining a class, but `list` is forbidden to prevent scraping active codes. Room codes must match `^[A-Z0-9]{6}$`.
5. **Non-PII Leaderboard**: `classrooms/{roomId}/members/{userId}` stores only display name, score, autoStars, bonusStars, and joinedAt (no email). Only teachers and enrolled members can read it.
6. **Student Score Integrity**: Students may only update their own `members/{userId}` `score` and `autoStars` (never `bonusStars`), and `autoStars` must equal `int(score / 100)`.
7. **Live Question & Attempt Integrity**: Students can only create responses when the target question is `'open'`, `attemptRound` matches the question's `reopenCount`, and `submittedAt == request.time`. `isCorrect` and `scoreEarned` must match the server question document. Responses are immutable (no update/delete).
8. **Response Privacy**: Students can only read their own responses (`resource.data.userId == request.auth.uid`); classroom teachers can read all responses in their classroom.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Identity Spoof on User Create**: `{ uid: "victim_uid", name: "Eve", email: "eve@x.com", role: "student", totalScore: 0, stars: 0, bonusStars: 0 }` written to `/users/eve_uid`.
2. **Role Privilege Escalation**: Update `/users/student_uid` with `{ role: "teacher" }`.
3. **PII Blanket Read**: Student reads `/users/other_student_uid` or lists `/users`.
4. **Shadow Field Injection**: Create `/classrooms/room1` with extra field `{ isVerified: true }`.
5. **Room Code Scraping**: Execute `list` query on `/roomCodes`.
6. **ID Poisoning**: Create `/classrooms/<150-char-junk-id>`.
7. **Student Pushing Question**: Non-teacher writes to `/classrooms/room1/questions/q1`.
8. **Student Awarding Self Bonus Star**: Student updates `/classrooms/room1/members/student_uid` with `{ bonusStars: 99 }`.
9. **Closed Question Submission**: Student creates response in `/classrooms/room1/responses/q1_0_student` while `q1.status == 'closed'`.
10. **Forged Score Response**: Student submits wrong option with `{ isCorrect: true, scoreEarned: 500 }`.
11. **Response Tampering**: Student attempts to `update` or `delete` an existing response document.
12. **Peer Response Snooping**: Student reads another student's document in `/classrooms/room1/responses/q1_0_other`.
