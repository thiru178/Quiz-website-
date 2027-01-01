import { Award, Star, Trophy } from 'lucide-react';
import type { ClassroomMember } from '../types/quiz';
import { sortLeaderboard } from '../utils/quizLogic';

interface LeaderboardProps {
  members: ClassroomMember[];
  currentUserId?: string;
  onAwardStar?: (studentId: string) => void;
  awardingId?: string | null;
}

export function Leaderboard({
  members,
  currentUserId,
  onAwardStar,
  awardingId,
}: LeaderboardProps) {
  const ranked = sortLeaderboard(members);
  const topThree = ranked.slice(0, 3);

  if (ranked.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
        <Trophy className="w-8 h-8 text-slate-300 mx-auto mb-3" />
        <h3 className="text-base font-semibold text-slate-900">No students joined yet</h3>
        <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">
          Share the 6-character room code with your class. Rankings and stars update live as students answer.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {topThree.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {topThree.map((entry) => {
            const isFirst = entry.rank === 1;
            const isSecond = entry.rank === 2;
            const rankLabel = isFirst ? '1st place' : isSecond ? '2nd place' : '3rd place';
            const surfaceClass = isFirst
              ? 'bg-amber-50/70 border-amber-200'
              : isSecond
                ? 'bg-slate-50 border-slate-300'
                : 'bg-orange-50/50 border-orange-200';
            const iconColor = isFirst
              ? 'text-amber-600'
              : isSecond
                ? 'text-slate-600'
                : 'text-orange-600';

            return (
              <div
                key={entry.userId}
                className={`rounded-2xl border p-5 transition-colors ${surfaceClass}`}
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className={`text-xs font-semibold ${iconColor}`}>{rankLabel}</span>
                  <Award className={`w-4 h-4 ${iconColor}`} />
                </div>
                <p className="text-base font-bold text-slate-900 truncate">
                  {entry.name}
                  {entry.userId === currentUserId ? ' (You)' : ''}
                </p>
                <div className="mt-3 flex items-baseline justify-between gap-2 text-sm tabular-nums">
                  <span className="font-mono font-semibold text-slate-900">{entry.score} pts</span>
                  <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                    {entry.totalStars}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1 tabular-nums">
                  {entry.autoStars} auto · {entry.bonusStars} bonus
                </p>
              </div>
            );
          })}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                <th className="py-3 pl-5 pr-3 w-16">Rank</th>
                <th className="py-3 px-3">Student</th>
                <th className="py-3 px-3 text-right">Score</th>
                <th className="py-3 px-3 text-right">Auto Stars</th>
                <th className="py-3 px-3 text-right">Bonus Stars</th>
                <th className="py-3 px-3 text-right">Total Stars</th>
                {onAwardStar && <th className="py-3 pl-3 pr-5 text-right w-40">Reward</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {ranked.map((entry) => {
                const isYou = entry.userId === currentUserId;
                return (
                  <tr
                    key={entry.userId}
                    className={`transition-colors ${
                      isYou ? 'bg-blue-50/50' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <td className="py-3.5 pl-5 pr-3 font-mono font-semibold text-slate-700 tabular-nums">
                      #{entry.rank}
                    </td>
                    <td className="py-3.5 px-3 font-medium text-slate-900">
                      <span className="truncate block max-w-[200px]">
                        {entry.name}
                        {isYou ? <span className="text-blue-700 font-normal"> · You</span> : null}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                      {entry.score}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono text-slate-600 tabular-nums">
                      {entry.autoStars}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono text-amber-700 font-medium tabular-nums">
                      {entry.bonusStars}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                      <span className="inline-flex items-center justify-end gap-1">
                        <Star
                          className={`w-3.5 h-3.5 ${
                            entry.totalStars > 0
                              ? 'fill-amber-400 text-amber-500 animate-star-pop'
                              : 'text-slate-300'
                          }`}
                        />
                        {entry.totalStars}
                      </span>
                    </td>
                    {onAwardStar && (
                      <td className="py-3.5 pl-3 pr-5 text-right">
                        <button
                          type="button"
                          disabled={awardingId === entry.userId}
                          onClick={() => onAwardStar(entry.userId)}
                          className="inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 min-h-[36px]"
                        >
                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                          {awardingId === entry.userId ? 'Adding…' : '+1 Bonus Star'}
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
