import { ArrowRight } from 'lucide-react';

interface AboutProps {
  onStartStudying: () => void;
}

export function About({ onStartStudying }: AboutProps) {
  return (
    <div className="mx-auto max-w-xl rounded-2xl border border-stone-200 bg-white p-6 shadow-xs sm:rounded-3xl sm:p-10">
      <p className="text-xs font-semibold uppercase tracking-widest text-amber-600">
        1point5acres
      </p>

      <h2 className="mt-3 text-2xl font-bold tracking-tight text-stone-900 sm:text-3xl">
        Read the Chinese you already speak.
      </h2>

      <div className="mt-5 space-y-4 text-base leading-relaxed text-stone-600">
        <p>
          If you grew up speaking Mandarin at home, the hard part is already done.
          You just need to put faces to the words you already know out loud.
        </p>
        <p>
          1,500 characters covers most everyday reading. At 15 new cards a day,
          that takes 90 days, and probably less once you skip the ones you
          already know.
        </p>
      </div>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-stone-100 pt-6">
        <button
          type="button"
          onClick={onStartStudying}
          className="inline-flex items-center gap-2 rounded-xl bg-stone-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-stone-800"
        >
          <span>Start studying</span>
          <ArrowRight className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-4 text-xs text-stone-400">
          <a href="/privacy.html" className="transition hover:text-stone-700">
            Privacy Policy
          </a>
          <a href="/terms.html" className="transition hover:text-stone-700">
            Terms of Service
          </a>
        </div>
      </div>
    </div>
  );
}
