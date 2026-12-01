import React, { useState } from 'react';
import {
  DailyStudyPoint,
  HeatmapCell,
  SubjectAnalyticsSummary,
} from '../../services/analytics/studyAnalytics';
import { SUBJECT_COLOR_CLASSES } from '../../services/subjects/subjectService';
import { formatFocusedDuration } from '../../utils/dateUtils';
import { SubjectColorToken } from '../../types';
import { ProgressMeter } from '../ui/Common';

const SUBJECT_HEX: Record<SubjectColorToken, string> = {
  teal: '#0F766E',
  lime: '#65A30D',
  amber: '#D97706',
  sky: '#0284C7',
  indigo: '#4F46E5',
  rose: '#E11D48',
  slate: '#475569',
};

interface DailyFocusBarChartProps {
  data: DailyStudyPoint[];
  heightPx?: number;
}

export const DailyFocusBarChart: React.FC<DailyFocusBarChartProps> = ({
  data,
  heightPx = 156,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const maxSeconds = Math.max(1, ...data.map((d) => d.focusedSeconds));
  const totalSeconds = data.reduce((sum, d) => sum + d.focusedSeconds, 0);

  if (data.length === 0 || totalSeconds === 0) {
    return (
      <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
        No focused study time recorded in this period yet. Start a timer session to populate daily trends.
      </div>
    );
  }

  const labelStep = data.length > 16 ? 4 : data.length > 9 ? 2 : 1;
  const activePoint = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs min-h-[20px]">
        {activePoint ? (
          <div className="font-mono text-slate-800 dark:text-slate-200 tabular-nums">
            <strong>{activePoint.dateKey}</strong>: {formatFocusedDuration(activePoint.focusedSeconds)} (
            {activePoint.sessionCount} session{activePoint.sessionCount === 1 ? '' : 's'})
          </div>
        ) : (
          <span className="text-slate-500 dark:text-slate-400">
            Hover or focus any bar to inspect daily duration
          </span>
        )}
        <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
          Peak: {formatFocusedDuration(maxSeconds)}
        </span>
      </div>

      <div
        role="img"
        aria-label={`Daily study focus bar chart totaling ${formatFocusedDuration(totalSeconds)} across ${data.length} days`}
        className="w-full"
      >
        <div
          className="flex items-end gap-1 sm:gap-1.5 border-b border-[#E5E1D6] dark:border-[#1E2F47] pb-2"
          style={{ height: `${heightPx}px` }}
        >
          {data.map((pt, idx) => {
            const ratio = pt.focusedSeconds / maxSeconds;
            const barHeightPct = pt.focusedSeconds > 0 ? Math.max(6, Math.round(ratio * 100)) : 0;
            const isHovered = hoveredIdx === idx;
            return (
              <button
                key={pt.dateKey}
                type="button"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onFocus={() => setHoveredIdx(idx)}
                onBlur={() => setHoveredIdx(null)}
                aria-label={`${pt.shortLabel}: ${formatFocusedDuration(pt.focusedSeconds)}`}
                className="flex-1 h-full flex flex-col justify-end items-center group focus:outline-none cursor-pointer"
              >
                <div
                  className={`w-full max-w-[34px] rounded-t-md transition-all ${
                    pt.focusedSeconds === 0
                      ? 'bg-[#EFECE3] dark:bg-[#16263D] h-[3px]'
                      : isHovered
                      ? 'bg-teal-500 dark:bg-teal-400'
                      : 'bg-teal-700/85 dark:bg-teal-500/80'
                  }`}
                  style={pt.focusedSeconds > 0 ? { height: `${barHeightPct}%` } : undefined}
                />
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 pt-1.5">
          {data.map((pt, idx) => (
            <div
              key={pt.dateKey}
              className="flex-1 text-center text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate tabular-nums"
            >
              {idx % labelStep === 0 || idx === data.length - 1 ? pt.shortLabel : ''}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

interface SubjectDistributionChartProps {
  subjects: SubjectAnalyticsSummary[];
  totalFocusedSeconds: number;
}

export const SubjectDistributionChart: React.FC<SubjectDistributionChartProps> = ({
  subjects,
  totalFocusedSeconds,
}) => {
  const nonZero = subjects.filter((s) => s.periodFocusedSeconds > 0);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;

  if (subjects.length === 0) {
    return (
      <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
        No subjects registered yet. Add a subject or start a focus session to see subject analytics.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
      {/* SVG Donut */}
      <div className="md:col-span-4 flex flex-col items-center justify-center">
        <div className="relative w-36 h-36 flex items-center justify-center">
          <svg
            viewBox="0 0 110 110"
            className="w-full h-full -rotate-90"
            role="img"
            aria-label={`Subject distribution donut chart totaling ${formatFocusedDuration(totalFocusedSeconds)}`}
          >
            <circle
              cx="55"
              cy="55"
              r={radius}
              fill="transparent"
              stroke="currentColor"
              strokeWidth="12"
              className="text-[#EFECE3] dark:text-[#16263D]"
            />
            {totalFocusedSeconds > 0 &&
              nonZero.map((s) => {
                const fraction = s.periodFocusedSeconds / totalFocusedSeconds;
                const segmentLen = fraction * circumference;
                const dashArray = `${segmentLen} ${circumference - segmentLen}`;
                const dashOffset = -cumulativeOffset;
                cumulativeOffset += segmentLen;
                return (
                  <circle
                    key={s.subjectId}
                    cx="55"
                    cy="55"
                    r={radius}
                    fill="transparent"
                    stroke={SUBJECT_HEX[s.colorToken] || SUBJECT_HEX.teal}
                    strokeWidth="12"
                    strokeDasharray={dashArray}
                    strokeDashoffset={dashOffset}
                  />
                );
              })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
            <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Focused
            </span>
            <span className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {formatFocusedDuration(totalFocusedSeconds)}
            </span>
          </div>
        </div>
      </div>

      {/* Breakdown Rows */}
      <div className="md:col-span-8 space-y-3">
        {subjects.map((subj) => {
          const colors =
            SUBJECT_COLOR_CLASSES[subj.colorToken] || SUBJECT_COLOR_CLASSES.teal;
          return (
            <div
              key={subj.subjectId}
              className="p-3 rounded-xl bg-[#F7F5EF] dark:bg-[#16263D] border border-[#E5E1D6] dark:border-[#1E2F47] space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${colors.dot}`} />
                  <span className="font-bold text-slate-900 dark:text-slate-100 truncate">
                    {subj.subjectName}
                  </span>
                  {subj.archived && (
                    <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                      (Archived)
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  <strong>{formatFocusedDuration(subj.periodFocusedSeconds)}</strong>
                  <span className="text-slate-400">&middot;</span>
                  <span>{subj.sharePercent}%</span>
                  <span className="text-slate-400">&middot;</span>
                  <span>
                    {subj.sessionCount} sess
                    {subj.averageSessionSeconds > 0
                      ? ` (avg ${formatFocusedDuration(subj.averageSessionSeconds)})`
                      : ''}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                <span>Today: {formatFocusedDuration(subj.todayFocusedSeconds)}</span>
                <span>&middot;</span>
                <span>7d: {formatFocusedDuration(subj.weeklyFocusedSeconds)}</span>
                <span>&middot;</span>
                <span>30d: {formatFocusedDuration(subj.monthlyFocusedSeconds)}</span>
              </div>

              {subj.goalCompletionPercent !== null && (
                <div className="space-y-1 pt-0.5">
                  <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                    <span>
                      Goal Progress (
                      {subj.weeklyGoalMinutes
                        ? `${subj.weeklyGoalMinutes}m/wk`
                        : `${subj.dailyGoalMinutes}m/day`}
                      )
                    </span>
                    <span className="font-mono font-bold">{subj.goalCompletionPercent}%</span>
                  </div>
                  <ProgressMeter
                    value={subj.goalCompletionPercent}
                    tone={subj.goalCompletionPercent >= 100 ? 'lime' : 'teal'}
                    label={`${subj.subjectName} study goal`}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface StudyHeatmapCalendarProps {
  cells: HeatmapCell[];
}

export const StudyHeatmapCalendar: React.FC<StudyHeatmapCalendarProps> = ({ cells }) => {
  const [selectedCell, setSelectedCell] = useState<HeatmapCell | null>(null);

  // Group into 12 columns of 7 days (84 days)
  const columns: HeatmapCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    columns.push(cells.slice(i, i + 7));
  }

  const levelClass: Record<HeatmapCell['level'], string> = {
    0: 'bg-[#EFECE3] dark:bg-[#16263D]',
    1: 'bg-teal-200 dark:bg-teal-900/70',
    2: 'bg-teal-400 dark:bg-teal-700',
    3: 'bg-teal-600 dark:bg-teal-500',
    4: 'bg-lime-500 dark:bg-lime-400',
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="font-mono text-slate-600 dark:text-slate-300 tabular-nums min-h-[18px]">
          {selectedCell ? (
            <>
              <strong>{selectedCell.dateKey}</strong>:{' '}
              {selectedCell.focusedSeconds > 0
                ? `${formatFocusedDuration(selectedCell.focusedSeconds)} focused`
                : 'No focus logged'}
            </>
          ) : (
            'Last 12 weeks (84 days) · Select any day to view focus duration'
          )}
        </div>

        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          <span>Less</span>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <span
              key={lvl}
              className={`w-3 h-3 rounded-[3px] inline-block border border-[#E5E1D6]/70 dark:border-[#1E2F47] ${levelClass[lvl]}`}
            />
          ))}
          <span>More</span>
        </div>
      </div>

      <div
        className="overflow-x-auto pb-1"
        role="region"
        aria-label="84-day study consistency heatmap"
      >
        <div className="inline-flex gap-1.5">
          {columns.map((col, colIdx) => (
            <div key={colIdx} className="flex flex-col gap-1.5">
              {col.map((cell) => (
                <button
                  key={cell.dateKey}
                  type="button"
                  onMouseEnter={() => setSelectedCell(cell)}
                  onFocus={() => setSelectedCell(cell)}
                  aria-label={`${cell.dateKey}: ${
                    cell.focusedSeconds > 0
                      ? formatFocusedDuration(cell.focusedSeconds)
                      : '0m'
                  }`}
                  className={`w-4 h-4 rounded-[3px] border border-[#E5E1D6]/60 dark:border-[#1E2F47] transition-transform hover:scale-110 focus:outline-none focus:ring-2 focus:ring-teal-500 cursor-pointer ${
                    levelClass[cell.level]
                  }`}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
