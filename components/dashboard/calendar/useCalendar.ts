import { useMemo, useState } from "react";

export function useCalendar(weekStartsOnMonday = true) {
  const today = startOfDay(new Date());
  const [weekStart, setWeekStart] = useState<Date>(startOfWeek(today, weekStartsOnMonday));

  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart]
  );

  const rangeLabel = `${formatMonthDay(weekDays[0])} – ${formatMonthDay(weekDays[6])}`;

  const goPrev = () => setWeekStart((d) => addDays(d, -7));
  const goNext = () => setWeekStart((d) => addDays(d, 7));
  const goToday = () => setWeekStart(startOfWeek(today, weekStartsOnMonday));

  return { weekStart, setWeekStart, weekDays, rangeLabel, goPrev, goNext, goToday };
}

/* date utils */
function startOfDay(d: Date) { const x = new Date(d); x.setHours(0,0,0,0); return x; }
function addDays(d: Date, n: number) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
function startOfWeek(d: Date, monday = true) {
  const day = d.getDay(); // 0=Sun..6=Sat
  const diff = monday ? (day === 0 ? -6 : 1 - day) : -day;
  return startOfDay(addDays(d, diff));
}
function formatMonthDay(d: Date) { return d.toLocaleDateString(undefined, { month: "short", day: "numeric" }); }
