import type { RigValidationReport } from "@syntheframe/dsl";
import { AlertTriangle, CheckCircle2 } from "lucide-react";

export interface LayerValidatorProps {
  report: RigValidationReport;
  uploadedCount?: number;
  compact?: boolean;
}

interface CheckItem {
  label: string;
  ok: boolean;
  hint: string;
  severity: "error" | "warning";
}

export function LayerValidator({
  report,
  uploadedCount,
  compact = false,
}: LayerValidatorProps) {
  const checks: CheckItem[] = [
    {
      label: "torso",
      ok: report.hasTorso,
      hint: "Базовий шар тіла",
      severity: "warning",
    },
    {
      label: "head",
      ok: report.hasHead,
      hint: "Обов'язковий шар голови",
      severity: "error",
    },
    {
      label: "eyes_blink",
      ok: report.hasEyesBlink,
      hint: "Стан закритих очей",
      severity: "warning",
    },
    {
      label: report.hasMouthAll
        ? "mouth_A..X"
        : `mouth (-${report.missingVisemes.join(",")})`,
      ok: report.hasMouthAll,
      hint: "Повний набір візем ліпсінку",
      severity: report.hasMouthClosed ? "warning" : "error",
    },
  ];

  return (
    <div
      className={`rounded-2xl border p-3 text-xs ${
        report.valid
          ? "border-success/25 bg-success-container/30"
          : "border-warning/35 bg-warning-container/35"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-semibold">
          {report.valid ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5 text-success" />
              <span className="text-on-success-container">
                Риг повністю валідний
              </span>
            </>
          ) : (
            <>
              <AlertTriangle className="h-3.5 w-3.5 text-warning" />
              <span className="text-warning">
                Є попередження по шарах
              </span>
            </>
          )}
        </span>
        {typeof uploadedCount === "number" && (
          <span className="tabular-timecode text-[10px] text-on-surface-variant">
            Файлів: {uploadedCount}
          </span>
        )}
      </div>

      <div className={`mt-2 flex flex-wrap gap-1.5 ${compact ? "" : "pt-0.5"}`}>
        {checks.map((item) => (
          <span
            key={item.label}
            title={item.hint}
            className={`tabular-timecode inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
              item.ok
                ? "bg-success-container text-on-success-container"
                : item.severity === "error"
                  ? "bg-error-container text-error"
                  : "bg-warning-container text-warning"
            }`}
          >
            <span>{item.ok ? "✓" : "!"}</span>
            <span>{item.label}</span>
          </span>
        ))}
      </div>

      {!compact && report.brokenParents.length > 0 && (
        <p className="mt-2 text-[10px] text-error">
          Розірвані зв&apos;язки parent: {report.brokenParents.join(", ")}
        </p>
      )}
    </div>
  );
}
