import { updateSettings } from "../../stores/settingsStore";
import { Button } from "../ui/Button";
import { Select } from "../ui/Menu";

const ADJUSTMENT_MINUTES = [1, 2, 5, 10, 15, 30, 60] as const;
const ADJUSTMENT_OPTIONS = ADJUSTMENT_MINUTES.map((value) => ({
  value,
  label: `${value} ${value === 1 ? "minute" : "minutes"}`,
}));

export interface TimeAdjustmentProps {
  /** Current adjustment interval from the persistent General setting. */
  minutes: number;
  /** Calls the Rust timer engine with a signed adjustment direction. */
  onAdjust?: (delta: -1 | 1) => void;
  /** Holds the buttons while a command is in flight or the timer is not adjustable. */
  disabled?: boolean;
}

export function TimeAdjustment({ minutes, onAdjust, disabled = false }: TimeAdjustmentProps) {
  const label = `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  const canAdjust = !disabled && Boolean(onAdjust);

  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-inset px-4 py-3">
      <div className="min-w-0">
        <p className="text-[13px] font-medium text-text">Adjust time</p>
        <p className="text-[12px] text-text-muted">Adds or subtracts time while the timer runs.</p>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <Button
          size="sm"
          className="h-8 w-8 px-0 text-[15px]"
          aria-label={`Decrease remaining time by ${label}`}
          title={`Decrease remaining time by ${label}`}
          disabled={!canAdjust}
          onClick={() => onAdjust?.(-1)}
        >
          −
        </Button>

        <Select
          aria-label="Adjustment duration"
          value={minutes}
          options={ADJUSTMENT_OPTIONS}
          size="sm"
          align="end"
          className="w-[116px]"
          onChange={(value) =>
            updateSettings("general", { timerAdjustmentMinutes: Number(value) })
          }
        />

        <Button
          size="sm"
          className="h-8 w-8 px-0 text-[15px]"
          aria-label={`Increase remaining time by ${label}`}
          title={`Increase remaining time by ${label}`}
          disabled={!canAdjust}
          onClick={() => onAdjust?.(1)}
        >
          +
        </Button>
      </div>
    </div>
  );
}
