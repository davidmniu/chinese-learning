import { Undo2, X } from 'lucide-react';

interface UndoToastProps {
  char: string | null;
  onUndo: () => void;
  onDismiss: () => void;
}

export function UndoToast({ char, onUndo, onDismiss }: UndoToastProps) {
  if (!char) return null;

  return (
    <div className="fixed top-[4.25rem] left-1/2 z-50 -translate-x-1/2">
      <div className="flex items-center gap-3 whitespace-nowrap rounded-2xl bg-stone-900 px-4 py-2.5 text-sm text-white shadow-lg">
        <span>
          Character <span className="font-hanzi font-semibold text-amber-300">{char}</span> marked as known
        </span>
        <button
          type="button"
          onClick={onUndo}
          className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-xs font-semibold text-stone-950 transition hover:bg-amber-300"
        >
          <Undo2 className="h-3.5 w-3.5" />
          Undo
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="rounded-lg p-1 text-stone-400 transition hover:bg-stone-800 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
