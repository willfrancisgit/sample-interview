import type { CriterionStatus } from "@/lib/schema";

const STYLES: Record<CriterionStatus, string> = {
  met: "bg-emerald-100 text-emerald-800 border-emerald-300",
  "not-met": "bg-red-100 text-red-800 border-red-300",
  unclear: "bg-amber-100 text-amber-800 border-amber-300",
};

export function StatusBadge({ status }: { status: CriterionStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${STYLES[status]}`}
    >
      {status}
    </span>
  );
}
