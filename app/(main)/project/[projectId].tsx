import ProjectFiles from "@/components/project/ProjectFiles";
import { useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import TopTabs from "../../../components/dashboard/TopTabs";
import KanbanBoard from "../../../components/project/KanbanBoard";
import ProjectCalendar from "../../../components/project/ProjectCalendar";
import ProjectHeader from "../../../components/project/ProjectHeader";
import ProjectInsights from "../../../components/project/ProjectInsights";
import TaskDrawer from "../../../components/project/TaskDrawer";
import { UserContext } from "../../../context/UserContext";
import { useProjectBoard } from "../../../hooks";
import { listenProject } from "../../../lib/fbBoard";
import type { ProjectDoc, TaskDoc, UID } from "../../../types/firestore";
import type { KanbanColumn, KanbanTask } from "../../../types/kanban";

const toISO = (t: TaskDoc["dueAt"]) => {
  // @ts-ignore
  if (t && typeof t?.toDate === "function") return t.toDate().toISOString();
  if (typeof t === "string") return t;
  if (typeof t === "number") return new Date(t).toISOString();
  return null;
};

type TabKey = "board" | "files" | "calendar" | "insights";

export default function ProjectScreen() {
  const { projectId } = useLocalSearchParams<{ projectId: string }>();
  const { user } = React.useContext(UserContext);

  const {
    columns, tasks, tasksByColumn,
    addColumn, renameColumn, moveColumn, deleteColumn,
    addTask, updateTask, moveTaskToColumn, deleteTask,
    setTaskCompleted,
  } = useProjectBoard(projectId ?? null);

  const [active, setActive] = useState<TabKey>("board");
  const [proj, setProj] = useState<ProjectDoc | null>(null);

  // Task drawer
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const openTask: TaskDoc | null = useMemo(
    () => (openTaskId ? tasks.find((t) => t.id === openTaskId) ?? null : null),
    [openTaskId, tasks]
  );

  // project members (names/photos) for assign dropdown
  const [members, setMembers] = useState<Array<{ uid: UID; name: string; photoURL: string | null }>>([]);

  useEffect(() => {
    if (!projectId) return;
    const unsub = listenProject(projectId, (p) => setProj(p));
    return () => unsub?.();
  }, [projectId]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      if (!proj?.members?.length) { if (mounted) setMembers([]); return; }
      // fetch user profiles
      const arr = await Promise.all(
        proj.members.map(async (uid) => {
          const { getUserProfile } = await import("../../../lib/services/users");
          const prof = await getUserProfile(uid);
          return { uid, name: prof?.displayName ?? uid, photoURL: prof?.photoURL ?? null };
        })
      );
      if (mounted) setMembers(arr);
    })();
    return () => { mounted = false; };
  }, [proj?.members?.join("|")]);

  if (!projectId) {
    return (
      <View style={styles.center}>
        <Text style={{ color: "#E8ECEF", fontSize: 16 }}>Project not found.</Text>
      </View>
    );
  }

  const uiColumns: KanbanColumn[] = useMemo(
    () => columns.map((c) => ({
      id: c.id,
      title: c.title,
      taskIds: (tasksByColumn[c.id] ?? []).map((t) => t.id),
    })),
    [columns, tasksByColumn]
  );

  const uiTasks: Record<string, KanbanTask> = useMemo(() => {
    const map: Record<string, KanbanTask> = {};
    tasks.forEach((t) => {
      map[t.id] = {
        id: t.id,
        title: t.title,
        description: t.description ?? null,
        dueAt: toISO(t.dueAt),
        completed: !!t.completed,
        assigneeId: t.assigneeId ?? null,
      };
    });
    return map;
  }, [tasks]);

  return (
    <View style={styles.screen}>
      <View style={styles.inner}>
        <View style={styles.tabsRow}>
          <TopTabs
            active={active}
            onChange={(k) => setActive(k as TabKey)}
            tabs={[
              { key: "board", label: "Board" },
              { key: "calendar", label: "Calendar" },
              { key: "files", label: "Files" },
              { key: "insights", label: "Insights" },
            ]}
          />
          <ProjectHeader />
        </View>

        <View style={{ height: 8 }} />

        {active === "board" && (
          <KanbanBoard
            columns={uiColumns}
            tasks={uiTasks}
            onAddTask={(colId, title) => user && addTask(colId, user.uid, title)}
            onAddColumn={(title) => addColumn(title)}
            onRenameColumn={(colId, title) => renameColumn(colId, title)}
            onDeleteColumn={(colId) => deleteColumn(colId)}
            onMoveTask={(taskId, fromColId, toColId) => moveTaskToColumn(taskId, toColId)}
            onDeleteTask={(taskId) => deleteTask(taskId)}
            onUpdateTask={(taskId, patch) => updateTask(taskId, patch as any)}
            onMoveColumn={(colId, dir) => moveColumn(colId, dir)}
            onOpenTask={(taskId) => setOpenTaskId(taskId)}
            onToggleComplete={(taskId, value) => user && setTaskCompleted(taskId, value, user.uid)}
          />
        )}

        {active === "files" && (
          <ProjectFiles projectId={projectId} tasks={tasks} />
        )}

        {active === "calendar" && (
          <ProjectCalendar
            tasks={tasks}
            onOpenTask={(task) => setOpenTaskId(task.id)}
            onSetDueDate={(task, date) => {
              // keep TaskDoc shape: Firestore Timestamp-like or null
              updateTask(task.id, { dueAt: date ?? null });
            }}
            onToggleComplete={(task, completed) => {
              if (!user) return;
              setTaskCompleted(task.id, completed, user.uid);
            }}
          />
        )}

        {active === "insights" && (
          <ProjectInsights
            tasks={tasks}
            members={members.map((m) => ({ uid: m.uid, name: m.name }))}
          />
        )}
      </View>

      {/* Task Drawer */}
      <TaskDrawer
        visible={!!openTaskId}
        onClose={() => setOpenTaskId(null)}
        projectId={projectId}
        task={openTask}
        members={members}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#111315" },
  inner: {
    flex: 1,
    minHeight: 0,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
  },
  tabsRow: {
    flexDirection: "row", alignItems: "center", gap: 12,
    justifyContent: "space-between", flexWrap: "wrap",
  },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 16 },
  empty: {
    backgroundColor: "#1D2125",
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    marginTop: 12,
  },
});
