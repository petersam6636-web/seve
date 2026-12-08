
"use client";

import {
  ChevronDown,
  ChevronUp,
  Clock3,
  ShieldCheck,
} from "lucide-react";

const MIN_MINUTES = 5;
const MAX_MINUTES = 7 * 24 * 60;

type ExpireSelectorProps = {
  valueMinutes: number;
  onChange: (minutes: number) => void;
  disabled?: boolean;
  isDark: boolean;
};

type PickerColumnProps = {
  label: string;
  value: number;
  step: number;
  total: number;
  onUp: () => void;
  onDown: () => void;
  upDisabled: boolean;
  downDisabled: boolean;
  isDark: boolean;
};

function PickerColumn({
  label,
  value,
  step,
  total,
  onUp,
  onDown,
  upDisabled,
  downDisabled,
  isDark,
}: PickerColumnProps) {
  const previous = Math.max(0, value - 1);
  const next = Math.min(total, value + 1);

  return (
    <div className="flex min-w-0 flex-1 flex-col items-center">
      <span className={`mb-3 text-[10px] font-bold uppercase tracking-[0.2em] ${isDark ? "text-slate-500" : "text-[#706B80]"}`}>
        {label}
      </span>

      <div className={`flex w-full flex-col items-center rounded-2xl border px-2 py-2 ${
        isDark
          ? "border-white/[0.07] bg-[#070B13]/80"
          : "border-[#E8E2F0] bg-[#F8F7FC]"
      }`}>
        <button
          type="button"
          onClick={onUp}
          disabled={upDisabled}
          aria-label={`Increase ${label.toLowerCase()}`}
          className={`flex h-9 w-full items-center justify-center rounded-xl transition disabled:cursor-not-allowed disabled:opacity-20 ${
            isDark
              ? "text-slate-500 hover:bg-white/[0.05] hover:text-white"
              : "text-[#706B80] hover:bg-[#F1EDFA] hover:text-[#191329]"
          }`}
        >
          <ChevronUp size={19} />
        </button>

        <span className={`my-1 text-sm font-semibold tabular-nums ${isDark ? "text-slate-600" : "text-[#AAA3BB]"}`}>
          {String(previous).padStart(2, "0")}
        </span>

        <span className={`my-1 flex h-14 w-full items-center justify-center rounded-xl border text-3xl font-bold tabular-nums shadow-[0_0_25px_rgba(59,130,246,0.08)] ${
          isDark
            ? "border-blue-400/20 bg-blue-500/[0.09] text-white"
            : "border-[#C4B5FD] bg-[#F1EDFA] text-[#4C1D95]"
        }`}>
          {String(value).padStart(2, "0")}
        </span>

        <span className={`my-1 text-sm font-semibold tabular-nums ${isDark ? "text-slate-600" : "text-[#AAA3BB]"}`}>
          {String(next).padStart(2, "0")}
        </span>

        <button
          type="button"
          onClick={onDown}
          disabled={downDisabled}
          aria-label={`Decrease ${label.toLowerCase()}`}
          className={`flex h-9 w-full items-center justify-center rounded-xl transition disabled:cursor-not-allowed disabled:opacity-20 ${
            isDark
              ? "text-slate-500 hover:bg-white/[0.05] hover:text-white"
              : "text-[#706B80] hover:bg-[#F1EDFA] hover:text-[#191329]"
          }`}
        >
          <ChevronDown size={19} />
        </button>
      </div>

      <span className={`mt-2 text-[10px] ${isDark ? "text-slate-600" : "text-[#AAA3BB]"}`}>
        {step === 1440 ? "24-hour steps" : step === 60 ? "60-minute steps" : "1-minute steps"}
      </span>
    </div>
  );
}

function formatDuration(totalMinutes: number) {
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;

  const parts: string[] = [];

  if (days > 0) {
    parts.push(`${days} ${days === 1 ? "day" : "days"}`);
  }

  if (hours > 0) {
    parts.push(`${hours} ${hours === 1 ? "hour" : "hours"}`);
  }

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

  const hours = Math.floor(
    (safeValue % 1440) / 60
  );

  const minutes = safeValue % 60;

  const adjust = (amount: number) => {
    onChange(
      Math.min(
        MAX_MINUTES,
        Math.max(MIN_MINUTES, safeValue + amount)
      )
    );
  };

  const presets = [
    { label: "5 min", value: 5 },
    { label: "1 hour", value: 60 },
    { label: "6 hours", value: 360 },
    { label: "24 hours", value: 1440 },
    { label: "3 days", value: 4320 },
    { label: "7 days", value: 10080 },
  ];

  const expirationDate = new Date(
    Date.now() + safeValue * 60_000
  );

  return (
    <div className={`w-full space-y-5 rounded-3xl border p-4 sm:p-5 ${
      isDark
        ? "border-white/[0.08] bg-[#0B1220]"
        : "border-[#E8E2F0] bg-white"
    }`}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-500/10 text-blue-400">
            <Clock3 size={20} />
          </div>

          <div>
            <h3 className={`text-sm font-bold ${isDark ? "text-white" : "text-[#191329]"}`}>
              Status expiration
            </h3>

            <p className={`text-xs ${isDark ? "text-slate-500" : "text-[#706B80]"}`}>
              Choose how long your status stays visible
            </p>
          </div>
        </div>

        <ShieldCheck
          size={19}
          className="text-blue-400"
        />
      </div>

      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <PickerColumn
          label="Days"
          value={days}
          step={1440}
          total={7}
          onUp={() => adjust(1440)}
          onDown={() => adjust(-1440)}
          upDisabled={safeValue + 1440 > MAX_MINUTES || disabled}
          downDisabled={safeValue - 1440 < MIN_MINUTES || disabled}
          isDark={isDark}
        />

        <PickerColumn
          label="Hours"
          value={hours}
          step={60}
          total={23}
          onUp={() => adjust(60)}
          onDown={() => adjust(-60)}
          upDisabled={safeValue + 60 > MAX_MINUTES || disabled}
          downDisabled={safeValue - 60 < MIN_MINUTES || disabled}
          isDark={isDark}
        />

        <PickerColumn
          label="Minutes"
          value={minutes}
          step={1}
          total={59}
          onUp={() => adjust(1)}
          onDown={() => adjust(-1)}
          upDisabled={safeValue >= MAX_MINUTES || disabled}
          downDisabled={safeValue <= MIN_MINUTES || disabled}
          isDark={isDark}
        />
      </div>

      <div className={`rounded-2xl border p-4 ${
        isDark
          ? "border-blue-400/15 bg-blue-500/[0.06]"
          : "border-[#DDD6FE] bg-[#F8F7FC]"
      }`}>
        <span className={`text-[10px] font-bold uppercase tracking-[0.18em] ${isDark ? "text-blue-300/70" : "text-[#6D28D9]"}`}>
          Your status will expire in
        </span>

        <p className={`mt-1 text-xl font-bold ${isDark ? "text-white" : "text-[#191329]"}`}>
          {formatDuration(safeValue)}
        </p>

        <p className={`mt-2 text-xs ${isDark ? "text-slate-400" : "text-[#706B80]"}`}>
          {expirationDate.toLocaleString(undefined, {
            dateStyle: "medium",
            timeStyle: "short",
          })}
        </p>
      </div>

      <div className="space-y-3">
        <p className={`text-[10px] font-bold uppercase tracking-[0.18em] ${isDark ? "text-slate-500" : "text-[#706B80]"}`}>
          Quick select
        </p>

        <div className="flex flex-wrap gap-2">
          {presets.map((preset) => {
            const active = safeValue === preset.value;

            return (
              <button
                key={preset.value}
                type="button"
                disabled={disabled}
                onClick={() => onChange(preset.value)}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:opacity-40 ${
                  active
                    ? "border-blue-400/50 bg-blue-500/15 text-blue-300"
                    : isDark
                      ? "border-white/[0.08] bg-white/[0.025] text-slate-400 hover:border-blue-400/30 hover:text-white"
                      : "border-[#E8E2F0] bg-white text-[#706B80] hover:border-[#A78BFA] hover:text-[#4C1D95]"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      <p className={`text-[11px] leading-5 ${isDark ? "text-slate-500" : "text-[#706B80]"}`}>
        Minimum: 5 minutes. Maximum: 7 days. Every new status
        gets its own expiration time.
      </p>
    </div>
  );
}
