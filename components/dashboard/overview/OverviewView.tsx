// components/dashboard/overview/OverviewView.tsx
import React, { useContext, useMemo } from "react";
import { Platform, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";

import FeedList from "../overview/FeedList";
import TaskList, { Task } from "../overview/TaskList";
import WorkspacesWidget, { Workspace } from "../overview/WorkspacesWidget";

import { UserContext } from "@/context/UserContext";
import { useDashboardCalendarTasks } from "@/hooks/useCalendarTasks";
import { useDashboardFeed } from "@/hooks/useDashboardFeed";
import { useMyWorkspaces } from "@/hooks/useWorkspaces";

export default function OverviewView() {
  const { user } = useContext(UserContext);
  const uid = user?.uid ?? null;

  const calTasks = useDashboardCalendarTasks(uid);

  const tasks: Task[] = useMemo(() => {
    return calTasks.slice(0, 8).map((t) => ({
      id: t.id,
      title: t.title,
      project: t.project ?? null,
      dueAt: t.dueAt,
      completed: false,
    }));
  }, [calTasks]);

  const ws = useMyWorkspaces(uid, 4);
  const workspaces: Workspace[] = useMemo(
    () =>
      ws.map((w) => ({
        id: w.id,
        kind: w.kind,
        name: w.name,
        description: w.description ?? null,
      })),
    [ws]
  );

  const feed = useDashboardFeed(user?.uid ?? null, { maxItems: 100 });

  const { width } = useWindowDimensions();
  const isNarrow = width < 920;

  const showWorkspaces = Platform.OS === "web";

  return (
    <ScrollView 
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
    >
      <View style={[styles.grid, isNarrow && styles.gridStack]}>
        <View style={[styles.col, styles.colLeft, isNarrow && styles.colStack]}>
          <TaskList tasks={tasks} />
          {showWorkspaces ? <WorkspacesWidget workspaces={workspaces} /> : null}
        </View>

        <View style={[styles.col, styles.colRight, isNarrow && styles.colStack]}>
          <FeedList posts={feed} viewerUid={uid} />
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", gap: 16 },
  gridStack: { flexDirection: "column" },
  col: { flex: 1, gap: 16 },
  colLeft: { flex: 3 },
  colRight: { flex: 2 },
  colStack: { flex: undefined },
});
