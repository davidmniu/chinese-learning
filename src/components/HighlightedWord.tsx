interface HighlightedWordProps {
  hanzi: string;
  targetChar: string;
  size?: 'lg' | 'sm';
}

export function HighlightedWord({
  hanzi,
  targetChar,
  size = 'lg',
}: HighlightedWordProps) {
  const boxClass =
    size === 'sm'
      ? 'inline-flex items-center justify-center rounded-lg border border-amber-400 bg-amber-50 px-1.5 py-0.5 text-stone-950'
      : 'inline-flex items-center justify-center rounded-2xl border-2 border-amber-500 bg-amber-50 px-3 py-1 text-stone-950 shadow-xs';
  const plainClass =
    size === 'sm'
      ? 'inline-flex items-center justify-center px-0.5 text-stone-500'
      : 'inline-flex items-center justify-center px-1 text-stone-600';

  return (
    <>
      {Array.from(hanzi).map((ch, idx) => (
        <span key={`${ch}-${idx}`} className={ch === targetChar ? boxClass : plainClass}>
          {ch}
        </span>
      ))}
    </>
  );
}
