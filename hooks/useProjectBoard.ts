import { useEffect, useMemo, useState } from "react";
import {
  addColumn as fbAddColumn,
  addTask as fbAddTask,
  deleteColumnCascade as fbDeleteColumn,
  deleteTask as fbDeleteTask,
  moveColumnLeftRight as fbMoveColumn,
  moveTaskToColumn as fbMoveTaskToColumn,
  renameColumn as fbRenameColumn,
  setTaskAssignee as fbSetTaskAssignee,
  setTaskCompleted as fbSetTaskCompleted,
  updateTask as fbUpdateTask,
  listenColumns,
  listenTasks,
} from "../lib/fbBoard";
import type { ColumnDoc, ID, TaskDoc, UID } from "../types/firestore";

export function useProjectBoard(projectId: ID | null) {
  const [columns, setColumns] = useState<ColumnDoc[]>([]);
  const [tasks, setTasks] = useState<TaskDoc[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!projectId) return;
    setLoading(true);
    const unsubCols = listenColumns(projectId, (c) => { setColumns(c); setLoading(false); });
    const unsubTasks = listenTasks(projectId, (t) => setTasks(t));
    return () => { unsubCols?.(); unsubTasks?.(); };
  }, [projectId]);

  const tasksByColumn = useMemo(() => {
    const map: Record<string, TaskDoc[]> = {};
    for (const t of tasks) (map[t.columnId] ||= []).push(t);
    return map;
  }, [tasks]);

  return {
    columns, tasks, tasksByColumn, loading,

    // columns
    addColumn: (title: string) => projectId ? fbAddColumn(projectId, title) : Promise.resolve(),
    renameColumn: (colId: ID, title: string) => projectId ? fbRenameColumn(projectId, colId, title) : Promise.resolve(),
    moveColumn: (colId: ID, dir: "left" | "right") => projectId ? fbMoveColumn(projectId, colId, dir) : Promise.resolve(),
    deleteColumn: (colId: ID) => projectId ? fbDeleteColumn(projectId, colId) : Promise.resolve(),

    // tasks
    addTask: (colId: ID, uid: UID, title: string) => projectId ? fbAddTask(projectId, colId, uid, title) : Promise.resolve(),
    updateTask: (taskId: ID, patch: Partial<TaskDoc>) => projectId ? fbUpdateTask(projectId, taskId, patch) : Promise.resolve(),
    moveTaskToColumn: (taskId: ID, toColId: ID) => projectId ? fbMoveTaskToColumn(projectId, taskId, toColId) : Promise.resolve(),
    deleteTask: (taskId: ID) => projectId ? fbDeleteTask(projectId, taskId) : Promise.resolve(),

    // NEW
    setTaskCompleted: (taskId: ID, completed: boolean, actorUid: UID) =>
      projectId ? fbSetTaskCompleted(projectId, taskId, completed, actorUid) : Promise.resolve(),
    setTaskAssignee: (taskId: ID, assigneeId: UID | null) =>
      projectId ? fbSetTaskAssignee(projectId, taskId, assigneeId) : Promise.resolve(),
  };
}
