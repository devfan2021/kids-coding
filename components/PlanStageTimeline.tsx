import type { ParentPlanStageView } from "@/lib/view/parent-plan";

interface Props {
  stages: ParentPlanStageView[];
}

export function PlanStageTimeline({ stages }: Props) {
  return (
    <ol className="mt-3 space-y-3">
      {stages.map((stage) => (
        <li
          key={stage.id}
          className={[
            "rounded-2xl border p-4 md:p-5",
            stage.current
              ? "border-brand/40 bg-white shadow-[0_0_0_1px_rgba(75,63,227,0.06)]"
              : "border-line bg-white",
          ].join(" ")}
        >
          <div className="flex gap-3">
            <span
              className={[
                "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-medium tabular-nums",
                stage.current
                  ? "bg-brand text-white"
                  : "border border-line bg-page text-muted",
              ].join(" ")}
            >
              {String(stage.no).padStart(2, "0")}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-medium leading-5">{stage.period}</h3>
                {stage.current && (
                  <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] text-brand">
                    当前阶段
                  </span>
                )}
              </div>
              {stage.title && (
                <p className="mt-0.5 text-xs text-brand">{stage.title}</p>
              )}
              <p className="mt-1.5 text-sm leading-6 text-ink">{stage.focus}</p>
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}
