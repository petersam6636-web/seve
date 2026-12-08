"use client";

import { useEffect, useRef } from "react";
import { Clock3, ShieldCheck } from "lucide-react";

const MIN_MINUTES = 5;
const MAX_MINUTES = 7 * 24 * 60;
const ROW_HEIGHT = 40;

type ExpireSelectorProps = {
  valueMinutes: number;
  onChange: (minutes: number) => void;
  disabled?: boolean;
  isDark: boolean;
};

type WheelColumnProps = {
  label: string;
  value: number;
  max: number;
  isDark: boolean;
  disabled: boolean;
  onChange: (value: number) => void;
};

function WheelColumn({
  label,
  value,
  max,
  isDark,
  disabled,
  onChange,
}: WheelColumnProps) {
  const wheelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (wheelRef.current) {
      wheelRef.current.scrollTo({
        top: value * ROW_HEIGHT,
        behavior: "auto",
      });
    }
  }, [value]);

  const updateFromScroll = (scrollTop: number) => {
    const nextValue = Math.min(
      max,
      Math.max(0, Math.round(scrollTop / ROW_HEIGHT))
    );
    if (nextValue !== value) onChange(nextValue);
  };

  return (
    <div className="min-w-0 flex-1 text-center">
      <p className={`mb-2 text-[10px] font-bold uppercase tracking-[0.16em] ${
        isDark ? "text-[#AAA3BB]" : "text-[#706B80]"
      }`}>
        {label}
      </p>
      <div className="relative">
        <div
          ref={wheelRef}
          role="listbox"
          aria-label={label}
          aria-valuenow={value}
          aria-valuemin={0}
          aria-valuemax={max}
          tabIndex={disabled ? -1 : 0}
          onScroll={(event) => updateFromScroll(event.currentTarget.scrollTop)}
          onKeyDown={(event) => {
            const direction =
              event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
            if (!direction) return;
            event.preventDefault();
            onChange(Math.min(max, Math.max(0, value + direction)));
          }}
          className={`mobile-hide-scrollbars h-40 snap-y snap-mandatory overflow-y-auto overscroll-contain rounded-2xl border py-[60px] outline-none focus-visible:ring-2 focus-visible:ring-[#7C3AED] ${
            isDark
              ? "border-[#302844] bg-[#090714]"
              : "border-[#E8E2F0] bg-[#F8F7FC]"
          }`}
        >
          {Array.from({ length: max + 1 }, (_, option) => (
            <button
              key={option}
              type="button"
              role="option"
              aria-selected={value === option}
              tabIndex={value === option ? 0 : -1}
              disabled={disabled}
              onClick={() => onChange(option)}
              className={`flex h-10 w-full snap-center items-center justify-center text-lg font-semibold tabular-nums transition disabled:cursor-not-allowed ${
                option === value
                  ? isDark
                    ? "bg-[#302844]/70 text-[#F5F3FF]"
                    : "bg-[#F1EDFA] text-[#4C1D95]"
                  : isDark
                    ? "text-[#706B80] hover:text-[#AAA3BB]"
                    : "text-[#AAA3BB] hover:text-[#706B80]"
              }`}
            >
              {String(option).padStart(2, "0")}
            </button>
          ))}
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-1 top-1/2 h-10 -translate-y-1/2 rounded-xl border border-[#A78BFA]/40"
        />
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
  const expirationDate = new Date(Date.now() + safeValue * 60_000);

  const updateDuration = (
    unit: "days" | "hours" | "minutes",
    nextValue: number
  ) => {
    const nextDays = unit === "days" ? nextValue : days;
    const nextHours = unit === "hours" ? nextValue : hours;
    const nextMinutes = unit === "minutes" ? nextValue : minutes;
    const total = nextDays * 1440 + nextHours * 60 + nextMinutes;
    onChange(Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, total)));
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
            Scroll each wheel to set how long it stays visible.
          </p>
        </div>
        <ShieldCheck className="ml-auto text-[#7C3AED] dark:text-[#A78BFA]" size={19} />
      </div>

      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <WheelColumn
          label="Days"
          value={days}
          max={7}
          isDark={isDark}
          disabled={disabled}
          onChange={(value) => updateDuration("days", value)}
        />
        <WheelColumn
          label="Hours"
          value={hours}
          max={23}
          isDark={isDark}
          disabled={disabled}
          onChange={(value) => updateDuration("hours", value)}
        />
        <WheelColumn
          label="Minutes"
          value={minutes}
          max={59}
          isDark={isDark}
          disabled={disabled}
          onChange={(value) => updateDuration("minutes", value)}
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
          {expirationDate.toLocaleString(undefined, {
            dateStyle: "medium",
            timeStyle: "short",
          })}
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
