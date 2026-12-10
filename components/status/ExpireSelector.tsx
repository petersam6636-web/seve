"use client";

import { Minus, Plus, Clock3, ShieldCheck } from "lucide-react";

const MIN_MINUTES = 5;
const MAX_MINUTES = 7 * 24 * 60;
type ExpireSelectorProps = {
  valueMinutes: number;
  onChange: (minutes: number) => void;
  disabled?: boolean;
  isDark: boolean;
};

type TimeUnitStepperProps = {
  label: string;
  value: number;
  isDark: boolean;
  disabled: boolean;
  canDecrease: boolean;
  canIncrease: boolean;
  onChange: (change: number) => void;
};

function TimeUnitStepper({
  label,
  value,
  isDark,
  disabled,
  canDecrease,
  canIncrease,
  onChange,
}: TimeUnitStepperProps) {
  return (
    <div className={`min-w-0 rounded-2xl border p-3 text-center ${
      isDark ? "border-[#302844] bg-[#090714]" : "border-[#E8E2F0] bg-[#F8F7FC]"
    }`}>
      <p className={`mb-3 text-[10px] font-bold uppercase tracking-[0.16em] ${
        isDark ? "text-[#AAA3BB]" : "text-[#706B80]"
      }`}>
        {label}
      </p>
      <div role="group" aria-label={`${label} duration`} className="flex items-center justify-between gap-1">
        <button
          type="button"
          aria-label={`Decrease ${label.toLowerCase()}`}
          title={`Decrease ${label.toLowerCase()}`}
          disabled={disabled || !canDecrease}
          onClick={() => onChange(-1)}
          className={`grid size-9 shrink-0 place-items-center rounded-xl transition disabled:cursor-not-allowed disabled:opacity-35 ${
            isDark
              ? "text-[#C4B5FD] hover:bg-[#201A35]"
              : "text-[#6D28D9] hover:bg-[#E9DDFB]"
          }`}
        >
          <Minus size={17} />
        </button>
        <span
          aria-live="polite"
          aria-label={`${value} ${label.toLowerCase()}`}
          className={`min-w-0 flex-1 text-2xl font-bold tabular-nums ${
            isDark ? "text-[#F5F3FF]" : "text-[#191329]"
          }`}
        >
          {String(value).padStart(2, "0")}
        </span>
        <button
          type="button"
          aria-label={`Increase ${label.toLowerCase()}`}
          title={`Increase ${label.toLowerCase()}`}
          disabled={disabled || !canIncrease}
          onClick={() => onChange(1)}
          className={`grid size-9 shrink-0 place-items-center rounded-xl transition disabled:cursor-not-allowed disabled:opacity-35 ${
            isDark
              ? "text-[#C4B5FD] hover:bg-[#201A35]"
              : "text-[#6D28D9] hover:bg-[#E9DDFB]"
          }`}
        >
          <Plus size={17} />
        </button>
      </div>
    </div>
  );
}

function formatDuration(totalMinutes: number) {
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;

  const parts: string[] = [];

  if (days > 0) parts.push(`${days} ${days === 1 ? "day" : "days"}`);
  if (hours > 0) parts.push(`${hours} ${hours === 1 ? "hour" : "hours"}`);
  if (minutes > 0) {
    parts.push(`${minutes} ${minutes === 1 ? "minute" : "minutes"}`);
  }

  return parts.join(", ");
}

export default function ExpireSelector({
  valueMinutes,
  onChange,
  disabled = false,
  isDark,
}: ExpireSelectorProps) {
  const safeValue = Math.min(
    MAX_MINUTES,
    Math.max(MIN_MINUTES, valueMinutes)
  );
  const days = Math.floor(safeValue / 1440);
  const hours = Math.floor((safeValue % 1440) / 60);
  const minutes = safeValue % 60;

  const updateDuration = (
    unit: "days" | "hours" | "minutes",
    change: number
  ) => {
    const currentValue = unit === "days" ? days : unit === "hours" ? hours : minutes;
    const maximum = unit === "days" ? 7 : unit === "hours" ? 23 : 59;
    const nextValue = Math.min(maximum, Math.max(0, currentValue + change));
    const nextDays = unit === "days" ? nextValue : days;
    const nextHours = unit === "hours" ? nextValue : hours;
    const nextMinutes = unit === "minutes" ? nextValue : minutes;
    const total = nextDays * 1440 + nextHours * 60 + nextMinutes;
    onChange(Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, total)));
  };

  const canDecrease = (unit: "days" | "hours" | "minutes") => {
    const unitValue = unit === "days" ? days : unit === "hours" ? hours : minutes;
    return unitValue > 0 && safeValue > MIN_MINUTES;
  };

  const canIncrease = (unit: "days" | "hours" | "minutes") => {
    const unitValue = unit === "days" ? days : unit === "hours" ? hours : minutes;
    const unitMax = unit === "days" ? 7 : unit === "hours" ? 23 : 59;
    const step = unit === "days" ? 1440 : unit === "hours" ? 60 : 1;
    return unitValue < unitMax && safeValue + step <= MAX_MINUTES;
  };

  return (
    <section
      aria-label="Status expiration"
      className={`w-full rounded-3xl border p-4 sm:p-5 ${
        isDark
          ? "border-[#302844] bg-[#151225]"
          : "border-[#E8E2F0] bg-white"
      }`}
    >
      <div className="mb-5 flex items-center gap-3">
        <div className="flex size-10 items-center justify-center rounded-2xl bg-[#F1EDFA] text-[#7C3AED] dark:bg-[#201A35] dark:text-[#C4B5FD]">
          <Clock3 size={20} />
        </div>
        <div>
          <h3 className={`text-sm font-bold ${
            isDark ? "text-[#F5F3FF]" : "text-[#191329]"
          }`}>
            Choose expiry
          </h3>
          <p className={`text-xs ${
            isDark ? "text-[#AAA3BB]" : "text-[#706B80]"
          }`}>
            Use plus and minus to set how long it stays visible.
          </p>
        </div>
        <ShieldCheck className="ml-auto text-[#7C3AED] dark:text-[#A78BFA]" size={19} />
      </div>

      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <TimeUnitStepper
          label="Days"
          value={days}
          isDark={isDark}
          disabled={disabled}
          canDecrease={canDecrease("days")}
          canIncrease={canIncrease("days")}
          onChange={(change) => updateDuration("days", change)}
        />
        <TimeUnitStepper
          label="Hours"
          value={hours}
          isDark={isDark}
          disabled={disabled}
          canDecrease={canDecrease("hours")}
          canIncrease={canIncrease("hours")}
          onChange={(change) => updateDuration("hours", change)}
        />
        <TimeUnitStepper
          label="Minutes"
          value={minutes}
          isDark={isDark}
          disabled={disabled}
          canDecrease={canDecrease("minutes")}
          canIncrease={canIncrease("minutes")}
          onChange={(change) => updateDuration("minutes", change)}
        />
      </div>

      <div className={`mt-5 rounded-2xl border p-4 ${
        isDark
          ? "border-[#302844] bg-[#090714]"
          : "border-[#DDD6FE] bg-[#F8F7FC]"
      }`}>
        <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#7C3AED] dark:text-[#C4B5FD]">
          Expires in
        </p>
        <p className={`mt-1 text-lg font-bold ${
          isDark ? "text-[#F5F3FF]" : "text-[#191329]"
        }`}>
          {formatDuration(safeValue)}
        </p>
        <p className={`mt-1 text-xs ${
          isDark ? "text-[#AAA3BB]" : "text-[#706B80]"
        }`}>
          Countdown begins when you share the status.
        </p>
      </div>
      <p className={`mt-4 text-[11px] ${
        isDark ? "text-[#AAA3BB]" : "text-[#706B80]"
      }`}>
        Minimum: 5 minutes. Maximum: 7 days.
      </p>
    </section>
  );
}
