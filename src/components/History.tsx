import { useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, Clock, XCircle } from 'lucide-react';
import type { Question, QuizResponse } from '../types/quiz';
import { buildQuestionHistory, OPTION_LABELS } from '../utils/quizLogic';
import { CodeBlock } from './CodeBlock';

interface HistoryProps {
  questions: Question[];
  responses: QuizResponse[];
  userId: string;
  isTeacher?: boolean;
}

type FilterMode = 'all' | 'review' | 'missed' | 'incorrect' | 'correct';

export function History({ questions, responses, userId, isTeacher = false }: HistoryProps) {
  const [filter, setFilter] = useState<FilterMode>(isTeacher ? 'all' : 'review');

  const items = useMemo(
    () => buildQuestionHistory(questions, responses, userId),
    [questions, responses, userId],
  );

  const responseCountByQuestion = useMemo(() => {
    const map = new Map<string, { total: number; correct: number }>();
    for (const r of responses) {
      const current = map.get(r.questionId) ?? { total: 0, correct: 0 };
      map.set(r.questionId, {
        total: current.total + 1,
        correct: current.correct + (r.isCorrect ? 1 : 0),
      });
    }
    return map;
  }, [responses]);

  const counts = useMemo(() => {
    let missed = 0;
    let incorrect = 0;
    let correct = 0;
    for (const item of items) {
      if (item.outcome === 'missed') missed += 1;
      else if (item.outcome === 'incorrect') incorrect += 1;
      else correct += 1;
    }
    return { all: items.length, review: missed + incorrect, missed, incorrect, correct };
  }, [items]);

  const filteredItems = useMemo(() => {
    if (isTeacher || filter === 'all') return items;
    if (filter === 'review') return items.filter((i) => i.outcome !== 'correct');
    return items.filter((i) => i.outcome === filter);
  }, [items, filter, isTeacher]);

  if (items.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
        <BookOpen className="w-8 h-8 text-slate-300 mx-auto mb-3" />
        <h3 className="text-base font-semibold text-slate-900">No past questions yet</h3>
        <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">
          Once questions are launched in this classroom, they will appear here with answers for revision.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {!isTeacher && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {(
              [
                { id: 'review', label: `Needs review (${counts.review})` },
                { id: 'missed', label: `Not attended (${counts.missed})` },
                { id: 'incorrect', label: `Incorrect (${counts.incorrect})` },
                { id: 'correct', label: `Correct (${counts.correct})` },
                { id: 'all', label: `All (${counts.all})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[34px] ${
                  filter === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-500 tabular-nums">
            Showing {filteredItems.length} of {items.length} questions
          </p>
        </div>
      )}

      {filteredItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
          <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-900">Nothing matches this filter</p>
          <p className="text-xs text-slate-500 mt-1">
            Switch to All to review every past question in this classroom.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredItems.map(({ question, latestResponse, outcome }) => {
            const teacherStats = responseCountByQuestion.get(question.id);
            const outcomeMeta =
              outcome === 'correct'
                ? {
                    label: 'Answered correctly',
                    icon: CheckCircle2,
                    textColor: 'text-emerald-700',
                    borderColor: 'border-slate-200',
                  }
                : outcome === 'incorrect'
                  ? {
                      label: 'Incorrect answer',
                      icon: XCircle,
                      textColor: 'text-rose-700',
                      borderColor: 'border-rose-200',
                    }
                  : {
                      label: 'Not attended',
                      icon: Clock,
                      textColor: 'text-amber-700',
                      borderColor: 'border-amber-200',
                    };
            const StatusIcon = outcomeMeta.icon;

            return (
              <article
                key={question.id}
                className={`bg-white border rounded-2xl p-5 space-y-4 ${
                  isTeacher ? 'border-slate-200' : outcomeMeta.borderColor
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  {isTeacher ? (
                    <span className="text-slate-600 font-medium tabular-nums">
                      {question.status === 'open' ? 'Open now' : 'Closed'} · {question.points} pts ·{' '}
                      {teacherStats?.total ?? 0} submissions ({teacherStats?.correct ?? 0} correct)
                    </span>
                  ) : (
                    <span className={`inline-flex items-center gap-1.5 font-semibold ${outcomeMeta.textColor}`}>
                      <StatusIcon className="w-4 h-4 shrink-0" />
                      {outcomeMeta.label}
                    </span>
                  )}
                  <span className="text-slate-500 tabular-nums">
                    {question.points} pts · {question.timerSeconds}s
                    {question.reopenCount > 0 ? ` · Reopened ${question.reopenCount}x` : ''}
                  </span>
                </div>

                <h3 className="text-base font-semibold text-slate-900 leading-snug">
                  {question.text}
                </h3>

                {question.codeSnippet && <CodeBlock code={question.codeSnippet} compact />}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {question.options.map((opt, idx) => {
                    const isCorrectOpt = idx === question.correctOption;
                    const isSelectedOpt = latestResponse?.selectedOption === idx;

                    let cardClass = 'border-slate-200 bg-slate-50/50 text-slate-700';
                    let note: string | null = null;

                    if (isCorrectOpt) {
                      cardClass = 'border-emerald-300 bg-emerald-50 text-emerald-900';
                      note = 'Correct answer';
                    } else if (!isTeacher && isSelectedOpt && !latestResponse?.isCorrect) {
                      cardClass = 'border-rose-300 bg-rose-50 text-rose-900';
                      note = 'Your answer';
                    }

                    return (
                      <div
                        key={idx}
                        className={`rounded-xl border px-3.5 py-2.5 text-sm flex items-start justify-between gap-3 ${cardClass}`}
                      >
                        <span className="flex items-start gap-2 min-w-0">
                          <span className="font-mono font-semibold shrink-0">{OPTION_LABELS[idx]}.</span>
                          <span className="break-words">{opt}</span>
                        </span>
                        {note && (
                          <span className="text-[11px] font-semibold whitespace-nowrap shrink-0 mt-0.5">
                            {note}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
