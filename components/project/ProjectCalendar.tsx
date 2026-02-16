// components/project/ProjectCalendar.tsx
import React, { useMemo } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import type { TaskDoc } from "../../types/firestore";
import { useCalendar } from "../dashboard/calendar/useCalendar";

type Props = {
  tasks: TaskDoc[];
  onOpenTask?: (task: TaskDoc) => void;
  onSetDueDate?: (task: TaskDoc, newDate: Date | null) => void;
  onToggleComplete?: (task: TaskDoc, completed: boolean) => void;
};

type DayBucket = {
  date: Date;
  tasks: TaskDoc[];
};

export default function ProjectCalendar({
  tasks,
  onOpenTask,
  onSetDueDate,
  onToggleComplete,
}: Props) {
  const { width } = useWindowDimensions();
  const isNarrow = width < 900;

  const { weekStart, weekDays, rangeLabel, goPrev, goNext, goToday } =
    useCalendar(true);

  const buckets: DayBucket[] = useMemo(() => {
    const days: DayBucket[] = weekDays.map((d) => ({ date: d, tasks: [] }));

    const start = startOfDay(weekStart);
    const end = addDays(start, 7); // [start, end)

    for (const t of tasks) {
      const due = toDate(t.dueAt);
      if (!due) continue;
      const ms = due.getTime();
      if (ms < start.getTime() || ms >= end.getTime()) continue;

      const idx = diffInDays(start, startOfDay(due));
      if (idx >= 0 && idx < days.length) {
        days[idx].tasks.push(t);
      }
    }

    // Sort by time, then title
    for (const day of days) {
      day.tasks.sort((a, b) => {
        const da = toDate(a.dueAt);
        const db = toDate(b.dueAt);
        if (da && db) {
          const diff = da.getTime() - db.getTime();
          if (diff !== 0) return diff;
        }
        return (a.title || "").localeCompare(b.title || "");
      });
    }

    return days;
  }, [tasks, weekStart, weekDays]);

  const today = startOfDay(new Date());

  const handleOpen = (task: TaskDoc) => {
    if (onOpenTask) onOpenTask(task);
  };

  const shiftDueDate = (task: TaskDoc, offsetDays: number) => {
    if (!onSetDueDate) return;
    const current = toDate(task.dueAt);
    if (!current) return;
    const next = addDays(current, offsetDays);
    onSetDueDate(task, next);
  };

  const toggleComplete = (task: TaskDoc) => {
    if (!onToggleComplete) return;
    const next = !(task.completed === true);
    onToggleComplete(task, next);
  };

  return (
    <View style={styles.wrap}>
      {/* Header controls */}
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.headerLabel}>Week</Text>
          <Text style={styles.headerRange}>{rangeLabel}</Text>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity style={styles.headerBtn} onPress={goPrev}>
            <Text style={styles.headerBtnText}>Prev</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.headerBtn} onPress={goToday}>
            <Text style={styles.headerBtnText}>Today</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.headerBtn} onPress={goNext}>
            <Text style={styles.headerBtnText}>Next</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Days grid */}
      <ScrollView
        horizontal={isNarrow}
        style={styles.daysScroll}
        contentContainerStyle={[
          styles.daysRow,
          isNarrow && { paddingRight: 16 },
        ]}
        showsHorizontalScrollIndicator={false}
      >
        {buckets.map((day, idx) => {
          const isToday = isSameDay(day.date, today);
          return (
            <View
              key={day.date.toISOString()}
              style={[
                styles.dayCard,
                isToday && styles.dayCardToday,
                isNarrow && styles.dayCardNarrow,
              ]}
            >
              <View style={styles.dayHeader}>
                <Text style={styles.dayName}>
                  {day.date.toLocaleDateString(undefined, {
                    weekday: "short",
                  })}
                </Text>
                <View style={styles.dayDateRow}>
                  <Text
                    style={[
                      styles.dayDate,
                      isToday && styles.dayDateTodayText,
                    ]}
                  >
                    {day.date.getDate()}
                  </Text>
                  {isToday && (
                    <View style={styles.todayPill}>
                      <Text style={styles.todayPillText}>Today</Text>
                    </View>
                  )}
                </View>
                {day.tasks.length === 0 ? (
                  <Text style={styles.dayCount}>No tasks</Text>
                ) : (
                  <Text style={styles.dayCount}>
                    {day.tasks.length} task{day.tasks.length === 1 ? "" : "s"}
                  </Text>
                )}
              </View>

              <View style={styles.dayBody}>
                {day.tasks.length > 0 && (
                  day.tasks.map((task) => {
                    const due = toDate(task.dueAt);
                    const timeLabel = due
                      ? due.toLocaleTimeString(undefined, {
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : "No time";
                    const completed = task.completed === true;

                    return (
                      <TouchableOpacity
                        key={task.id}
                        style={[
                          styles.taskCard,
                          completed && styles.taskCardCompleted,
                        ]}
                        onPress={() => handleOpen(task)}
                        activeOpacity={0.8}
                      >
                        <View style={styles.taskHeaderRow}>
                          <Text
                            style={[
                              styles.taskTitle,
                              completed && styles.taskTitleCompleted,
                            ]}
                            numberOfLines={2}
                          >
                            {task.title || "Untitled task"}
                          </Text>
                          {completed && (
                            <View style={styles.statusPillDone}>
                              <Text style={styles.statusPillDoneText}>
                                Done
                              </Text>
                            </View>
                          )}
                        </View>

                        <Text style={styles.taskMeta}>
                          {timeLabel}
                        </Text>

                        <View style={styles.taskActionsRow}>
                          <TouchableOpacity
                            style={[
                              styles.completeBtn,
                              completed && styles.completeBtnCompleted,
                            ]}
                            onPress={() => toggleComplete(task)}
                          >
                            <Text
                              style={[
                                styles.completeBtnText,
                                completed && styles.completeBtnTextCompleted,
                              ]}
                            >
                              {completed ? "Undo" : "Mark done"}
                            </Text>
                          </TouchableOpacity>
                          
                        <View style={{ flex: 1 }} />
                          <TouchableOpacity
                            style={styles.smallGhostBtn}
                            onPress={() => shiftDueDate(task, -1)}
                          >
                            <Text style={styles.smallGhostBtnText}>←</Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={styles.smallGhostBtn}
                            onPress={() => shiftDueDate(task, +1)}
                          >
                            <Text style={styles.smallGhostBtnText}>→</Text>
                          </TouchableOpacity>
                        </View>
                      </TouchableOpacity>
                    );
                  })
                )}
              </View>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

/* ---------- helpers ---------- */

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function diffInDays(a: Date, b: Date): number {
  const MS = 24 * 60 * 60 * 1000;
  return Math.round((b.getTime() - a.getTime()) / MS);
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

// Handle Firestore Timestamp, Date, number, string
function toDate(value: any | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value === "number") return new Date(value);
  if (typeof value === "string") {
    const d = new Date(value);
    return isNaN(d.getTime()) ? null : d;
  }
  if (typeof value === "object" && typeof value.toDate === "function") {
    try {
      const d = value.toDate();
      return d instanceof Date && !isNaN(d.getTime()) ? d : null;
    } catch {
      return null;
    }
  }
  return null;
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 24,
    borderRadius: 14,
    backgroundColor: "#1D2125",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  headerLabel: {
    fontSize: 12,
    color: "#9CA3AF",
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  headerRange: {
    fontSize: 16,
    fontWeight: "600",
    color: "#F9FAFB",
    marginTop: 2,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginRight: 10,
  },
  headerBtn: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#374151",
  },
  headerBtnText: {
    color: "#E5E7EB",
    fontWeight: "700",
    fontSize: 14,
  },
  daysScroll: {
    flex: 1,
  },
  daysRow: {
    flexDirection: "row",
  },
  dayCard: {
    flex: 1,
    minWidth: 180,
    marginRight: 12,
    borderRadius: 14,
    backgroundColor: "#2A2F34",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#1F2933",
    overflow: "hidden",
  },
  dayCardNarrow: {
    maxWidth: 260,
  },
  dayCardToday: {
    borderColor: "#4ADE80",
    shadowColor: "#4ADE80",
    shadowOpacity: 0.4,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
  },
  dayHeader: {
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#111827",
  },
  dayName: {
    fontSize: 12,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.8,
    color: "#9CA3AF",
  },
  dayDateRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 4,
  },
  dayDate: {
    fontSize: 20,
    fontWeight: "700",
    color: "#F9FAFB",
  },
  dayDateTodayText: {
    color: "#4ADE80",
  },
  todayPill: {
    marginLeft: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: "rgba(74, 222, 128, 0.12)",
  },
  todayPillText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#4ADE80",
  },
  dayCount: {
    marginTop: 4,
    fontSize: 12,
    color: "#9CA3AF",
  },
  dayBody: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
  },
  emptyText: {
    fontSize: 12,
    color: "#6B7280",
  },
  taskCard: {
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: "#2A2F34",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#7a7f86ff",
  },
  taskCardCompleted: {
    borderColor: "#4ADE80",
    backgroundColor: "#022C22",
  },
  taskHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  taskTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
    color: "#F9FAFB",
  },
  taskTitleCompleted: {
    textDecorationLine: "line-through",
    color: "#BBF7D0",
  },
  statusPillDone: {
    marginLeft: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: "rgba(74, 222, 128, 0.18)",
  },
  statusPillDoneText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#4ADE80",
  },
  taskMeta: {
    marginTop: 4,
    fontSize: 12,
    color: "#9CA3AF",
  },
  taskActionsRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 8,
  },
  smallGhostBtn: {
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#bdc1c7d0",
    marginLeft: 5,
  },
  smallGhostBtnText: {
    fontSize: 11,
    fontWeight: "500",
    color: "#D1D5DB",
  },
  completeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "#22C55E",
  },
  completeBtnCompleted: {
    backgroundColor: "transparent",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#50C878",
  },
  completeBtnText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#022C22",
  },
  completeBtnTextCompleted: {
    color: "#4ADE80",
  },
});
