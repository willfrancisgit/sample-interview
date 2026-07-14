export type StepKey = "upload" | "analysis";

const STEPS: Array<{ key: StepKey; label: string }> = [
  { key: "upload", label: "Upload" },
  { key: "analysis", label: "Analysis" },
];

export function Stepper({
  current,
  completed,
  unlocked,
  onNavigate,
}: {
  current: StepKey;
  completed: Set<StepKey>;
  unlocked: Set<StepKey>;
  onNavigate: (step: StepKey) => void;
}) {
  return (
    <ol className="flex items-center gap-2 text-sm">
      {STEPS.map((step, i) => {
        const isCurrent = step.key === current;
        const isDone = completed.has(step.key);
        const isReachable = unlocked.has(step.key);
        return (
          <li key={step.key} className="flex items-center gap-2">
            {i > 0 && <span className="text-neutral-300">/</span>}
            <button
              type="button"
              disabled={!isReachable}
              aria-current={isCurrent ? "step" : undefined}
              onClick={() => onNavigate(step.key)}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1 font-medium transition-colors ${
                isCurrent
                  ? "bg-indigo-600 text-white"
                  : isDone
                    ? "bg-indigo-50 text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                    : isReachable
                      ? "bg-neutral-100 text-neutral-700 hover:bg-neutral-200 cursor-pointer"
                      : "text-neutral-400 cursor-default"
              }`}
            >
              <span
                className={`inline-flex h-4 w-4 items-center justify-center rounded-full text-[10px] ${
                  isCurrent
                    ? "bg-white text-indigo-600"
                    : isDone
                      ? "bg-indigo-600 text-white"
                      : "bg-neutral-200 text-neutral-500"
                }`}
              >
                {isDone && !isCurrent ? "✓" : i + 1}
              </span>
              {step.label}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
