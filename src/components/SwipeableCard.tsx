import { useEffect, useRef, useState, type ReactNode } from 'react';

export const SWIPE_DISTANCE_THRESHOLD = 85;
export const SWIPE_VELOCITY_THRESHOLD = 0.45;
export const SWIPE_MIN_VELOCITY_DISTANCE = 35;

export function evaluateSwipe(
  offsetX: number,
  velocityX: number
): 'left' | 'right' | null {
  const absX = Math.abs(offsetX);
  const fastFlick =
    absX >= SWIPE_MIN_VELOCITY_DISTANCE &&
    Math.abs(velocityX) >= SWIPE_VELOCITY_THRESHOLD &&
    Math.sign(offsetX) === Math.sign(velocityX);

  if (absX >= SWIPE_DISTANCE_THRESHOLD || fastFlick) {
    return offsetX > 0 ? 'right' : 'left';
  }
  return null;
}

interface SwipeableCardProps {
  enabled: boolean;
  leftLabel: string;
  rightLabel: string;
  leftTone?: 'rose' | 'stone';
  onSwipeLeft: () => void;
  onSwipeRight: () => void;
  className?: string;
  children: ReactNode;
}

export function SwipeableCard({
  enabled,
  leftLabel,
  rightLabel,
  leftTone = 'rose',
  onSwipeLeft,
  onSwipeRight,
  className = '',
  children,
}: SwipeableCardProps) {
  const [offsetX, setOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [exiting, setExiting] = useState(false);

  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const startTimeRef = useRef(0);
  const axisLockRef = useRef<'x' | 'y' | null>(null);
  const suppressClickUntilRef = useRef(0);
  const committingRef = useRef(false);
  const exitTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
    };
  }, []);

  const resetTouchState = () => {
    axisLockRef.current = null;
    setIsDragging(false);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!enabled || committingRef.current || e.touches.length !== 1) return;
    const touch = e.touches[0];
    startXRef.current = touch.clientX;
    startYRef.current = touch.clientY;
    startTimeRef.current = performance.now();
    axisLockRef.current = null;
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!enabled || committingRef.current || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dx = touch.clientX - startXRef.current;
    const dy = touch.clientY - startYRef.current;

    if (axisLockRef.current === null) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
      if (Math.abs(dy) > Math.abs(dx)) {
        axisLockRef.current = 'y';
        return;
      }
      axisLockRef.current = 'x';
      setIsDragging(true);
    }

    if (axisLockRef.current === 'x') {
      setOffsetX(dx);
    }
  };

  const handleTouchEnd = () => {
    if (axisLockRef.current !== 'x') {
      resetTouchState();
      return;
    }

    if (Math.abs(offsetX) > 10) {
      suppressClickUntilRef.current = performance.now() + 80;
    }

    const elapsed = Math.max(1, performance.now() - startTimeRef.current);
    const velocityX = offsetX / elapsed;
    const direction = evaluateSwipe(offsetX, velocityX);

    resetTouchState();

    if (!direction) {
      setOffsetX(0);
      return;
    }

    committingRef.current = true;
    setExiting(true);
    setOffsetX(direction === 'right' ? 280 : -280);

    exitTimerRef.current = window.setTimeout(() => {
      if (direction === 'right') {
        onSwipeRight();
      } else {
        onSwipeLeft();
      }
    }, 140);
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (performance.now() < suppressClickUntilRef.current) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const progress = Math.min(1, Math.abs(offsetX) / SWIPE_DISTANCE_THRESHOLD);
  const isRight = offsetX > 16;
  const isLeft = offsetX < -16;

  const activeBorderClass = isRight
    ? 'border-emerald-400 ring-2 ring-emerald-200/70'
    : isLeft
      ? leftTone === 'rose'
        ? 'border-rose-400 ring-2 ring-rose-200/70'
        : 'border-stone-400 ring-2 ring-stone-200/80'
      : '';

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={() => {
        resetTouchState();
        if (!committingRef.current) setOffsetX(0);
      }}
      onClickCapture={handleClickCapture}
      style={{
        touchAction: 'pan-y',
        transform: `translateX(${offsetX}px) rotate(${(offsetX * 0.035).toFixed(2)}deg)`,
        opacity: exiting ? 0 : 1 - progress * 0.12,
      }}
      className={`relative select-none sm:select-auto ${
        isDragging ? 'transition-none' : 'transition-all duration-150 ease-out'
      } ${className} ${activeBorderClass}`}
    >
      {/* Quizlet-style floating direction stamp */}
      {isRight && (
        <div
          style={{ opacity: Math.min(1, progress * 1.15) }}
          className="pointer-events-none absolute top-4 left-4 z-20 -rotate-6 rounded-xl border-2 border-emerald-500 bg-emerald-50/95 px-3 py-1 text-xs font-bold tracking-wide text-emerald-700 uppercase shadow-xs"
        >
          {rightLabel}
        </div>
      )}

      {isLeft && (
        <div
          style={{ opacity: Math.min(1, progress * 1.15) }}
          className={`pointer-events-none absolute top-4 right-4 z-20 rotate-6 rounded-xl border-2 px-3 py-1 text-xs font-bold tracking-wide uppercase shadow-xs ${
            leftTone === 'rose'
              ? 'border-rose-500 bg-rose-50/95 text-rose-700'
              : 'border-stone-500 bg-stone-100/95 text-stone-700'
          }`}
        >
          {leftLabel}
        </div>
      )}

      {children}
    </div>
  );
}
