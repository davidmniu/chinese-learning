import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Flame, Info, RotateCcw, Target, TrendingUp } from 'lucide-react';
import { formatShareSummary, type StudySnapshot } from '../lib/queue';
import { ShareProgressButton } from './ShareProgressButton';

interface DashboardProps {
  snapshot: StudySnapshot;
  totalPoolSize: number;
  dailyNewCap: number;
  onChangeDailyNewCap: (cap: number) => void;
  onResetProgress: () => void;
}

export function Dashboard({
  snapshot,
  totalPoolSize,
  dailyNewCap,
  onChangeDailyNewCap,
  onResetProgress,
}: DashboardProps) {
  const [forecastHovered, setForecastHovered] = useState(false);
  const [forecastPinned, setForecastPinned] = useState(false);
  const forecastInfoRef = useRef<HTMLDivElement | null>(null);
  const showForecastInfo = forecastHovered || forecastPinned;

  useEffect(() => {
    if (!forecastPinned) return;
    const onPointerDown = (event: PointerEvent) => {
      if (
        forecastInfoRef.current &&
        !forecastInfoRef.current.contains(event.target as Node)
      ) {
        setForecastPinned(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [forecastPinned]);

  const maxForecast = Math.max(1, ...snapshot.forecast7d.map((b) => b.count));
  const target90DayTotal = Math.min(1500, totalPoolSize);
  const expectedPaceByDay = Math.round((target90DayTotal * snapshot.dayNumber) / 90);
  const literacyPercent =
    target90DayTotal > 0
      ? Math.min(100, Math.round((snapshot.masteredTotal / target90DayTotal) * 100))
      : 0;
  const pacePercent =
    target90DayTotal > 0
      ? Math.min(100, Math.round((expectedPaceByDay / target90DayTotal) * 100))
      : 0;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Backlog Governor Alert */}
      {snapshot.throttleReason !== 'none' && (
        <div
          className={
            snapshot.throttleReason === 'paused'
              ? 'flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900'
              : 'flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900'
          }
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">
              {snapshot.throttleReason === 'paused'
                ? 'Backlog Governor: New Cards Paused'
                : 'Backlog Governor: New Cards Downshifted'}
            </p>
            <p className="mt-0.5 text-xs opacity-90">
              {snapshot.throttleReason === 'paused'
                ? `Overdue reviews exceeded 80 (${snapshot.remainingDue} due). Daily new cards are paused until your backlog drops below 30.`
                : `Overdue reviews exceeded 50 (${snapshot.remainingDue} due). Daily new cap is automatically throttled to 5/day to prevent review overload.`}
            </p>
          </div>
        </div>
      )}

      {/* Top Queue Metrics */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium text-stone-500">Due Reviews</p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-stone-900">
            {snapshot.remainingDue}
          </p>
          <p className="mt-1 text-xs text-stone-400">Ready now</p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium text-stone-500">New Pending</p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-amber-600">
            {snapshot.newPending}
          </p>
          <p className="mt-1 text-xs text-stone-400">
            {snapshot.newIntroducedToday}/{snapshot.effectiveNewCap} started today
          </p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium text-stone-500">Completed Today</p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-emerald-600">
            {snapshot.completedToday}
          </p>
          <p className="mt-1 text-xs text-stone-400">Reviews logged</p>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium text-stone-500">30-Day Retention</p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-stone-900">
            {snapshot.retention30d !== null ? `${snapshot.retention30d}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-stone-400">Good vs total reviews</p>
        </div>
      </div>

      {/* 90-Day Trajectory & Literacy Breakdown */}
      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Target className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-stone-900">
                90-Day Trajectory & Total Literacy
              </h2>
              <p className="text-xs text-stone-500">
                Day {snapshot.dayNumber} of 90 · Seed pool currently has {totalPoolSize} characters
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <ShareProgressButton
              shareText={formatShareSummary(snapshot, totalPoolSize)}
              label="Share"
              variant="compact"
            />
            <div className="text-right">
              <span className="text-2xl font-bold text-stone-900">
                {snapshot.masteredTotal}
              </span>
              <span className="text-sm text-stone-500"> / {target90DayTotal}</span>
            </div>
          </div>
        </div>

        {/* Progress Bar with Pace Marker */}
        <div className="relative mt-5 h-4 w-full overflow-hidden rounded-full bg-stone-100">
          <div
            className="h-full rounded-full bg-emerald-500 transition-all duration-300"
            style={{ width: `${literacyPercent}%` }}
          />
          <div
            title={`Day ${snapshot.dayNumber} target pace (${expectedPaceByDay})`}
            className="absolute top-0 bottom-0 w-0.5 bg-stone-900/70"
            style={{ left: `${pacePercent}%` }}
          />
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-stone-100 pt-4 text-xs sm:grid-cols-4 sm:gap-4">
          <div className="flex flex-col justify-between">
            <span className="text-stone-500">
              <span className="sm:hidden">Matured</span>
              <span className="hidden sm:inline">Matured (S &gt; 21d)</span>
            </span>
            <p className="mt-1 text-base font-semibold text-stone-900">
              {snapshot.maturedCount}
            </p>
          </div>
          <div className="flex flex-col justify-between">
            <span className="text-stone-500">Marked Known</span>
            <p className="mt-1 text-base font-semibold text-stone-900">
              {snapshot.knownCount}
            </p>
          </div>
          <div className="flex flex-col justify-between">
            <span className="text-stone-500">
              <span className="sm:hidden">Learning</span>
              <span className="hidden sm:inline">Active Learning</span>
            </span>
            <p className="mt-1 text-base font-semibold text-stone-900">
              {snapshot.learningCount}
            </p>
          </div>
          <div className="flex flex-col justify-between">
            <span className="text-stone-500">Study Streak</span>
            <p className="mt-1 flex items-baseline gap-1.5 text-base font-semibold text-stone-900">
              <span className={snapshot.reviewedToday ? 'text-amber-600' : 'text-stone-900'}>
                {snapshot.currentStreak}d
              </span>
              <span className="text-[11px] font-normal text-stone-400">
                (Best {snapshot.longestStreak}d)
              </span>
            </p>
          </div>
        </div>
      </div>

      {/* 7-Day Workload Forecast & Settings */}
      <div className="grid gap-6 md:grid-cols-3">
        <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-xs md:col-span-2">
          <div
            ref={forecastInfoRef}
            className="relative flex items-center gap-2"
          >
            <TrendingUp className="h-4 w-4 text-stone-500" />
            <h2 className="text-base font-semibold text-stone-900">
              7-Day Workload Forecast
            </h2>
            <div
              className="relative flex items-center"
              onMouseEnter={() => setForecastHovered(true)}
              onMouseLeave={() => setForecastHovered(false)}
            >
              <button
                type="button"
                aria-label="How 7-day workload forecast works"
                aria-expanded={showForecastInfo}
                onClick={() => setForecastPinned((v) => !v)}
                className="inline-flex h-5 w-5 items-center justify-center rounded-full text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-stone-400"
              >
                <Info className="h-3.5 w-3.5" />
              </button>
            </div>

            {showForecastInfo && (
              <div
                role="tooltip"
                onMouseEnter={() => setForecastHovered(true)}
                onMouseLeave={() => setForecastHovered(false)}
                className="absolute top-full left-0 z-20 mt-2 w-72 max-w-[calc(100vw-4rem)] rounded-2xl border border-stone-200 bg-stone-900 p-3 text-xs leading-relaxed text-stone-100 shadow-lg"
              >
                Counts only cards already in your active deck based on their current due date. Future new cards and repeated reviews aren&apos;t simulated yet, so later days fill in as you study.
              </div>
            )}
          </div>
          <p className="mt-1 text-xs text-stone-500">
            Scheduled active reviews due each day
          </p>

          <div className="mt-6 flex h-40 items-end justify-between gap-2">
            {snapshot.forecast7d.map((bucket) => {
              const heightPct = Math.round((bucket.count / maxForecast) * 100);
              return (
                <div
                  key={bucket.label}
                  className="flex flex-1 flex-col items-center gap-2"
                >
                  <span className="text-xs font-medium text-stone-600">
                    {bucket.count}
                  </span>
                  <div className="flex h-24 w-full items-end justify-center rounded-lg bg-stone-50 px-1.5">
                    <div
                      className="w-full rounded-t-md bg-stone-800 transition-all duration-300"
                      style={{
                        height: bucket.count > 0 ? `${Math.max(10, heightPct)}%` : '0%',
                      }}
                    />
                  </div>
                  <span className="text-[11px] font-medium text-stone-500">
                    {bucket.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Study Pacing Settings */}
        <div className="flex flex-col justify-between rounded-3xl border border-stone-200 bg-white p-6 shadow-xs">
          <div>
            <div className="flex items-center gap-2">
              <Flame className="h-4 w-4 text-amber-500" />
              <h2 className="text-base font-semibold text-stone-900">
                Daily Pacing
              </h2>
            </div>
            <p className="mt-1 text-xs text-stone-500">
              Recommended: 12–17 new characters/day for a 90-day 1,000–1,500 character goal.
            </p>

            <div className="mt-5">
              <div className="flex items-center justify-between text-xs font-medium">
                <label htmlFor="daily-cap" className="text-stone-700">
                  Daily New Card Cap
                </label>
                <span className="font-semibold text-stone-900">{dailyNewCap}/day</span>
              </div>
              <input
                id="daily-cap"
                type="range"
                min={5}
                max={30}
                step={1}
                value={dailyNewCap}
                onChange={(e) => onChangeDailyNewCap(Number(e.target.value))}
                className="mt-2 w-full accent-stone-900"
              />
              <div className="relative mt-1 h-4 text-[10px] text-stone-400">
                <span className="absolute left-0">5</span>
                <span
                  className="absolute -translate-x-1/2"
                  style={{ left: 'calc(40% + 2px)' }}
                >
                  15
                </span>
                <span className="absolute right-0">30</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onResetProgress}
            className="mt-6 inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-200 px-3 py-2 text-xs font-medium text-stone-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Local Progress
          </button>
        </div>
      </div>
    </div>
  );
}
