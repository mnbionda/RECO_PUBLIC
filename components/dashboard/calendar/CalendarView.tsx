// components/dashboard/calendar/CalendarView.tsx
import DateTimePicker from "@react-native-community/datetimepicker";
import { useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";

import type { DashboardCalTask } from "@/hooks/useCalendarTasks";

/** CONFIG */
const DESKTOP_BREAKPOINT = 1024; // >= this width, all 7 columns fit
const DAY_COL_HEIGHT = 640;
const TASK_BLOCK_HEIGHT = 56;
const OVERLAP_WINDOW_MIN = 45;

type Props = {
  tasks?: DashboardCalTask[];
  weekStart: Date; // controlled by parent
  onCreateTask?: (data: { title: string; project: string | null; when: Date }) => Promise<void> | void;

  // ✅ new for source === "calendar"
  onUpdateCalendarTask?: (
    rawId: string,
    patch: { title: string; project: string | null; when: Date | null }
  ) => Promise<void> | void;
  onDeleteCalendarTask?: (rawId: string) => Promise<void> | void;
};

function toDateFromISO(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function toInputValueLocal(dt: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  const yyyy = dt.getFullYear();
  const mm = pad(dt.getMonth() + 1);
  const dd = pad(dt.getDate());
  const hh = pad(dt.getHours());
  const ii = pad(dt.getMinutes());
  return `${yyyy}-${mm}-${dd}T${hh}:${ii}`;
}

function fmtLocal(dt: Date) {
  return dt.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function displayProjectLikeName(task: DashboardCalTask | null) {
  if (!task) return "General";
  // Prefer explicit names if your DashboardCalTask provides them
  const anyTask = task as any;
  return (
    anyTask.groupName ??
    anyTask.projectName ??
    anyTask.sourceName ??
    task.project ??
    (task.source === "group" ? "Group" : task.source === "project" ? "Project" : "General")
  );
}

function getSourceId(task: DashboardCalTask | null): string | null {
  if (!task) return null;
  const anyTask = task as any;
  return task.sourceId ?? anyTask.groupId ?? anyTask.projectId ?? null;
}

export default function CalendarView({
  tasks = [],
  weekStart,
  onCreateTask,
  onUpdateCalendarTask,
  onDeleteCalendarTask,
}: Props) {
  const router = useRouter();

  const [items, setItems] = useState<DashboardCalTask[]>(tasks);

  // keep in sync with real incoming tasks
  useEffect(() => {
    setItems(tasks);
  }, [tasks]);

  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);

  const positioned = useMemo(() => {
    const start = weekStart.getTime();
    const end = addDays(weekStart, 7).getTime();

    const byDay: Record<string, DashboardCalTask[]> = {};
    for (const t of items) {
      if (!t.dueAt) continue;
      const d0 = startOfDay(new Date(t.dueAt));
      const ms = d0.getTime();
      if (ms >= start && ms < end) {
        const key = keyForDay(d0);
        (byDay[key] ||= []).push(t);
      }
    }

    const result: Record<string, Array<DashboardCalTask & { minute: number; lane: number; lanes: number }>> = {};
    weekDays.forEach((d) => {
      const key = keyForDay(d);
      const list = (byDay[key] || [])
        .slice()
        .sort((a, b) => {
          const ma = minutesOfDay(a.dueAt!);
          const mb = minutesOfDay(b.dueAt!);
          if (ma !== mb) return ma - mb;
          return (a.title ?? "").localeCompare(b.title ?? "");
        });

      const placed: Array<{ end: number }[]> = [];
      const withPos = list.map((t) => {
        const m = minutesOfDay(t.dueAt!);
        const endM = m + OVERLAP_WINDOW_MIN;

        let lane = 0;
        for (; lane < placed.length; lane++) {
          const lastEnd = placed[lane][placed[lane].length - 1].end;
          if (lastEnd <= m) {
            placed[lane].push({ end: endM });
            break;
          }
        }
        if (lane === placed.length) placed.push([{ end: endM }]);

        return { ...t, minute: m, lane, lanes: placed.length };
      });

      result[key] = withPos;
    });

    return result;
  }, [items, weekStart, weekDays]);

  const today = startOfDay(new Date());
  const { width } = useWindowDimensions();
  const isDesktop = width >= DESKTOP_BREAKPOINT;

  // Create Task modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftProject, setDraftProject] = useState("");
  const [draftWhen, setDraftWhen] = useState<Date>(today);
  const [timeText, setTimeText] = useState<string>("");

  // ✅ Select by id so modal survives list updates
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedTask = useMemo(
    () => (selectedId ? items.find((t) => t.id === selectedId) ?? null : null),
    [selectedId, items]
  );

  // ✅ Edit state for calendar tasks
  const [editTitle, setEditTitle] = useState("");
  const [editProject, setEditProject] = useState("");
  const [editDue, setEditDue] = useState<Date | null>(null);
  const [editWebDueStr, setEditWebDueStr] = useState("");
  const [showEditDatePicker, setShowEditDatePicker] = useState(false);
  const [showEditTimePicker, setShowEditTimePicker] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingEdit, setDeletingEdit] = useState(false);

  useEffect(() => {
    if (!selectedTask || selectedTask.source !== "calendar") return;
    setEditTitle(selectedTask.title ?? "");
    setEditProject(selectedTask.project ?? "");
    const d = toDateFromISO(selectedTask.dueAt);
    setEditDue(d);
    setEditWebDueStr(d ? toInputValueLocal(d) : "");
    setSavingEdit(false);
    setDeletingEdit(false);
  }, [selectedTask?.id]);

  const openCreateAt = (day: Date, approxMinutes?: number) => {
    const base = new Date(day);
    const m = approxMinutes ?? 12 * 60;
    base.setHours(Math.floor(m / 60), m % 60, 0, 0);

    setDraftWhen(base);
    setTimeText(formatTimeInput(base));
    setDraftTitle("");
    setDraftProject("");
    setCreateOpen(true);
  };

  const commitTime = (txt: string) => {
    const parsed = parseTimeInput(txt);
    if (parsed) {
      const d = new Date(draftWhen);
      d.setHours(parsed.h, parsed.m, 0, 0);
      setDraftWhen(d);
      setTimeText(formatTimeInput(d));
      return true;
    }
    setTimeText(formatTimeInput(draftWhen));
    return false;
  };

  const saveTask = async () => {
    commitTime(timeText);

    const title = (draftTitle || "").trim() || "Untitled task";
    const proj = (draftProject || "").trim() || null;
    const when = draftWhen;

    try {
      await onCreateTask?.({ title, project: proj, when });
      setCreateOpen(false);
    } catch {
      // keep modal open if parent persistence fails
    }
  };

  const goOpen = () => {
    if (!selectedTask) return;
    const id = getSourceId(selectedTask);
    setSelectedId(null);

    if (selectedTask.source === "group" && id) {
      router.push({ pathname: "/group/[groupId]", params: { groupId: id } });
    } else if (selectedTask.source === "project" && id) {
      router.push({ pathname: "/project/[projectId]", params: { projectId: id } });
    }
  };

  const saveCalendarEdits = async () => {
    if (!selectedTask || selectedTask.source !== "calendar" || !(selectedTask as any).rawId) return;

    const rawId = (selectedTask as any).rawId as string;
    const cleanTitle = editTitle.trim() || "Untitled task";
    const cleanProject = editProject.trim() || null;

    setSavingEdit(true);
    try {
      await onUpdateCalendarTask?.(rawId, { title: cleanTitle, project: cleanProject, when: editDue });
      setSelectedId(null);
    } finally {
      setSavingEdit(false);
    }
  };

  const deleteCalendar = async () => {
    if (!selectedTask || selectedTask.source !== "calendar" || !(selectedTask as any).rawId) return;

    const rawId = (selectedTask as any).rawId as string;
    setDeletingEdit(true);
    try {
      await onDeleteCalendarTask?.(rawId);
      setSelectedId(null);
    } finally {
      setDeletingEdit(false);
    }
  };

  const grid = (
    <View style={[styles.grid, !isDesktop && styles.gridNarrow]}>
      {weekDays.map((day) => {
        const k = keyForDay(day);
        const list = positioned[k] || [];
        const isToday = keyForDay(day) === keyForDay(today);
        const lanes = Math.max(1, Math.max(...list.map((t) => t.lanes), 1));
        const laneWidthPct = 100 / lanes;

        return (
          <View
            key={k}
            style={[styles.col, isDesktop ? styles.colDesktop : styles.colNarrow, isToday && styles.colToday]}
          >
            <View style={styles.colHeader}>
              <Text style={styles.dow}>{formatDow(day)}</Text>
              <Text style={[styles.date, isToday && styles.dateToday]}>{day.getDate()}</Text>
            </View>

            <View style={styles.timeRail}>
              {/* hour ticks from 02:00 to 22:00 */}
              {Array.from({ length: 11 }, (_, i) => (i + 1) * 2).map((hr) => {
                const top = (hr / 24) * DAY_COL_HEIGHT;
                return (
                  <View key={hr} style={[styles.tick, { top }]}>
                    <Text style={styles.tickLabel}>{hr}:00</Text>
                    <View style={styles.tickLine} />
                  </View>
                );
              })}

              {/* CLICK-TO-CREATE overlay (behind tasks so task clicks don't bubble) */}
              <Pressable
                style={[StyleSheet.absoluteFill, { zIndex: 1 }]}
                onPress={(e) => {
                  const y = e?.nativeEvent?.locationY ?? DAY_COL_HEIGHT / 2;
                  const minutes = Math.round((y / DAY_COL_HEIGHT) * 24 * 60);
                  const rounded = roundTo(minutes, 15);
                  openCreateAt(day, clamp(rounded, 0, 1439));
                }}
              />

              {/* Positioned tasks (above overlay) */}
              {list.map((t) => {
                const top = (t.minute / (24 * 60)) * DAY_COL_HEIGHT;
                const leftPct = t.lane * laneWidthPct;
                const widthPct = laneWidthPct - 2;

                return (
                  <Pressable
                    key={t.id}
                    style={[
                      styles.taskBlock,
                      {
                        top: clamp(top - TASK_BLOCK_HEIGHT / 2, 0, DAY_COL_HEIGHT - TASK_BLOCK_HEIGHT),
                        left: `${leftPct}%`,
                        width: `${widthPct}%`,
                        zIndex: 2,
                      },
                    ]}
                    onPress={(e) => {
                      // prevent the create overlay from also triggering on web
                      // @ts-ignore
                      e?.stopPropagation?.();
                      setSelectedId(t.id);
                    }}
                  >
                    <View style={styles.dot} />
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={styles.taskTitle}>
                        {t.title}
                      </Text>
                      <Text numberOfLines={1} style={styles.taskMeta}>
                        {(t.project as any) ?? "General"} • {formatTime(t.dueAt!)}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        );
      })}
    </View>
  );

  return (
    <ScrollView style={{ paddingBottom: 40 }}
      showsVerticalScrollIndicator={false}
      nestedScrollEnabled
    >
      <View style={styles.wrap}>
        {isDesktop ? (
          // Desktop: all 7 columns fit, no horizontal scroll
          grid
        ) : (
          // Mobile/tablet: horizontal scroll with min column width
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hScroll}>
            {grid}
          </ScrollView>
        )}

        {/* Create Task Modal */}
        <Modal transparent visible={createOpen} animationType="fade" onRequestClose={() => setCreateOpen(false)}>
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>Create task</Text>

              <Text style={styles.label}>Title</Text>
              <TextInput
                placeholder="Task title"
                placeholderTextColor="#9AA4AE"
                value={draftTitle}
                onChangeText={setDraftTitle}
                style={styles.input}
              />

              <Text style={styles.label}>Project (optional)</Text>
              <TextInput
                placeholder="Project name"
                placeholderTextColor="#9AA4AE"
                value={draftProject}
                onChangeText={setDraftProject}
                style={styles.input}
              />

              <Text style={styles.label}>Time (HH:MM)</Text>
              <TextInput
                placeholder="HH:MM"
                placeholderTextColor="#9AA4AE"
                value={timeText}
                onChangeText={setTimeText}
                onBlur={() => commitTime(timeText)}
                onSubmitEditing={() => commitTime(timeText)}
                style={styles.input}
                keyboardType={
                  Platform.select({
                    ios: "numbers-and-punctuation",
                    android: "numeric",
                    default: "default",
                  }) as any
                }
              />

              <View style={{ height: 12 }} />
              <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
                <TouchableOpacity style={[styles.btn, styles.btnGhost]} onPress={() => setCreateOpen(false)}>
                  <Text style={styles.btnGhostText}>Cancel</Text>
                </TouchableOpacity>
                <View style={{ width: 10 }} />
                <TouchableOpacity style={[styles.btn, styles.btnPrimary]} onPress={saveTask}>
                  <Text style={styles.btnText}>Create</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        {/* ✅ Task Details Modal with branching behavior */}
        <Modal transparent visible={!!selectedTask} animationType="fade" onRequestClose={() => setSelectedId(null)}>
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>Task details</Text>

              {selectedTask?.source === "calendar" ? (
                <>
                  <Text style={styles.label}>Title</Text>
                  <TextInput
                    value={editTitle}
                    onChangeText={setEditTitle}
                    style={styles.input}
                    placeholder="Title"
                    placeholderTextColor="#9AA4AE"
                  />

                  <Text style={styles.label}>Project</Text>
                  <TextInput
                    value={editProject}
                    onChangeText={setEditProject}
                    style={styles.input}
                    placeholder="Project"
                    placeholderTextColor="#9AA4AE"
                  />

                  <Text style={styles.label}>Due date</Text>

                  {Platform.OS !== "web" ? (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
                      <TouchableOpacity style={styles.btnGhostPill} onPress={() => setShowEditDatePicker(true)}>
                        <Text style={styles.btnGhostText}>{editDue ? fmtLocal(editDue) : "Pick date & time"}</Text>
                      </TouchableOpacity>

                      {!!editDue && (
                        <TouchableOpacity style={styles.btnGhostPill} onPress={() => setEditDue(null)}>
                          <Text style={styles.btnGhostText}>Clear</Text>
                        </TouchableOpacity>
                      )}

                      {showEditDatePicker && (
                        <DateTimePicker
                          mode="date"
                          value={editDue ?? new Date()}
                          onChange={(_, d) => {
                            setShowEditDatePicker(false);
                            if (d) {
                              const base = new Date(d);
                              const h = editDue ? editDue.getHours() : 9;
                              const m = editDue ? editDue.getMinutes() : 0;
                              base.setHours(h, m, 0, 0);
                              setEditDue(base);
                              setShowEditTimePicker(true);
                            }
                          }}
                        />
                      )}

                      {showEditTimePicker && (
                        <DateTimePicker
                          mode="time"
                          value={editDue ?? new Date()}
                          is24Hour
                          onChange={(_, d) => {
                            setShowEditTimePicker(false);
                            if (d) {
                              const base = new Date(editDue ?? new Date());
                              base.setHours(d.getHours(), d.getMinutes(), 0, 0);
                              setEditDue(base);
                            }
                          }}
                        />
                      )}
                    </View>
                  ) : (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
                      <input
                        type="datetime-local"
                        value={editWebDueStr}
                        onChange={(e: any) => {
                          const v = e.target.value as string;
                          setEditWebDueStr(v);
                          if (!v) {
                            setEditDue(null);
                            return;
                          }
                          const dt = new Date(v);
                          if (!Number.isNaN(dt.getTime())) setEditDue(dt);
                        }}
                        style={{
                          padding: 10,
                          borderRadius: 10,
                          border: "1px solid rgba(255,255,255,0.16)",
                          background: "#2A2F34",
                          color: "#E8ECEF",
                          outline: "none",
                          flexGrow: 1,
                          minWidth: 220,
                        }}
                      />

                      {!!editDue && (
                        <TouchableOpacity
                          style={styles.btnGhostPill}
                          onPress={() => {
                            setEditDue(null);
                            setEditWebDueStr("");
                          }}
                        >
                          <Text style={styles.btnGhostText}>Clear</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  )}

                  {/* bottom-left Save/Delete, bottom-right Close */}
                  <View style={styles.footerRow}>
                    <View style={{ flexDirection: "row", gap: 10 }}>
                      <TouchableOpacity
                        style={[styles.btn, styles.btnPrimary, savingEdit && { opacity: 0.6 }]}
                        onPress={saveCalendarEdits}
                        disabled={savingEdit}
                      >
                        <Text style={styles.btnText}>{savingEdit ? "Saving…" : "Save"}</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[styles.btn, styles.btnDanger, deletingEdit && { opacity: 0.6 }]}
                        onPress={deleteCalendar}
                        disabled={deletingEdit}
                      >
                        <Text style={styles.btnText}>{deletingEdit ? "Deleting…" : "Delete"}</Text>
                      </TouchableOpacity>
                    </View>

                    <TouchableOpacity style={[styles.btn, styles.btnGhost]} onPress={() => setSelectedId(null)}>
                      <Text style={styles.btnGhostText}>Close</Text>
                    </TouchableOpacity>
                  </View>
                </>
              ) : (
                <>
                  <DetailRow label="Title" value={selectedTask?.title ?? ""} />

                  {/* ✅ group/project: show group/project name "under Project" */}
                  <DetailRow label="Project" value={displayProjectLikeName(selectedTask)} />

                  <DetailRow
                    label="Due"
                    value={
                      selectedTask?.dueAt
                        ? new Date(selectedTask.dueAt).toLocaleString(undefined, {
                            weekday: "short",
                            month: "short",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : "—"
                    }
                  />

                  {/* bottom-left Open, bottom-right Close */}
                  <View style={styles.footerRow}>
                    <TouchableOpacity style={[styles.btn, styles.btnPrimary]} onPress={goOpen}>
                      <Text style={styles.btnText}>Open</Text>
                    </TouchableOpacity>

                    <TouchableOpacity style={[styles.btn, styles.btnGhost]} onPress={() => setSelectedId(null)}>
                      <Text style={styles.btnGhostText}>Close</Text>
                    </TouchableOpacity>
                  </View>
                </>
              )}
            </View>
          </View>
        </Modal>
      </View>
    </ScrollView>
  );
}

/* small detail row component */
function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ marginBottom: 10 }}>
      <Text style={styles.label}>{label}</Text>
      <Text style={{ color: "#E8ECEF", fontWeight: "700" }}>{value}</Text>
    </View>
  );
}

/* utils */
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
function keyForDay(d: Date) {
  return d.toISOString().slice(0, 10);
}
function formatDow(d: Date) {
  return d.toLocaleDateString(undefined, { weekday: "short" });
}
function formatTime(iso: string) {
  const dt = new Date(iso);
  return dt.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}
function minutesOfDay(iso: string) {
  const dt = new Date(iso);
  return dt.getHours() * 60 + dt.getMinutes();
}
function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}
function roundTo(n: number, step: number) {
  return Math.round(n / step) * step;
}
function formatTimeInput(d: Date) {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
function parseTimeInput(s: string): { h: number; m: number } | null {
  const m = s.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = +m[1],
    mm = +m[2];
  if (h > 23 || mm > 59) return null;
  return { h, m: mm };
}

/* styles */
const styles = StyleSheet.create({
  wrap: { backgroundColor: "#111315", borderRadius: 12 },

  // grid
  grid: { flexDirection: "row", gap: 8 },
  gridNarrow: { gap: 0 }, // inside horizontal scroll
  hScroll: { paddingRight: 12 },

  // columns
  col: {
    backgroundColor: "#1D2125",
    borderRadius: 12,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
  },
  colDesktop: {
    flex: 1, // 7 equal-width columns
    minWidth: 0,
  },
  colNarrow: {
    minWidth: 200,
    marginRight: 8,
  },
  colToday: { borderColor: "#63E6BE" },

  colHeader: { flexDirection: "row", alignItems: "baseline", gap: 8, marginBottom: 10 },
  dow: { color: "#AEB7BF", fontWeight: "700" },
  date: { color: "#E8ECEF", fontSize: 18, fontWeight: "800" },
  dateToday: { color: "#63E6BE" },

  timeRail: {
    position: "relative",
    height: DAY_COL_HEIGHT,
    borderRadius: 10,
    backgroundColor: "#15191C",
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
  },

  // hour ticks (no 0:00 / 24:00 labels)
  tick: { position: "absolute", left: 8, right: 8, height: 1, alignItems: "center" },
  tickLabel: { position: "absolute", left: 0, top: -10, color: "#55606A", fontSize: 10 },
  tickLine: { position: "absolute", left: 40, right: 0, height: 1, backgroundColor: "rgba(255,255,255,0.06)" },

  taskBlock: {
    position: "absolute",
    height: TASK_BLOCK_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: "#2A2F34",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#63E6BE" },
  taskTitle: { color: "#E8ECEF", fontWeight: "700" },
  taskMeta: { color: "#9AA4AE", fontSize: 12, marginTop: 2 },

  // modal shared
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  modalCard: {
    width: 520,
    maxWidth: "100%",
    backgroundColor: "#1D2125",
    borderRadius: 12,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
  },
  modalTitle: { color: "#E8ECEF", fontSize: 18, fontWeight: "700", marginBottom: 12 },
  label: { color: "#9AA4AE", marginBottom: 6 },
  input: {
    backgroundColor: "#121518",
    color: "#E8ECEF",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: Platform.select({ web: 10, default: 12 }),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
    marginBottom: 10,
  },

  footerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 12,
  },

  btn: { paddingVertical: 12, paddingHorizontal: 16, borderRadius: 10 },
  btnPrimary: { backgroundColor: "#245C49" },
  btnDanger: { backgroundColor: "#8A3232" },
  btnText: { color: "white", fontWeight: "700" },
  btnGhost: {
    backgroundColor: "transparent",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.16)",
  },
  btnGhostText: { color: "#E8ECEF", fontWeight: "700" },

  // small pill used in native date/time row
  btnGhostPill: {
    backgroundColor: "transparent",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.16)",
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
});
