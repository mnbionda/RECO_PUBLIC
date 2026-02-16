// app(main)/dashboard/index.tsx
import { useRouter } from "expo-router";
import React, { useContext, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import { useDashboardCalendarTasks } from "@/hooks/useCalendarTasks";
import { createCalendarTask, deleteCalendarTask, updateCalendarTask } from "@/lib/fbCalendar";

import TopTabs from "../../../components/dashboard/TopTabs";
import CalendarControls from "../../../components/dashboard/calendar/CalendarControls";
import CalendarView from "../../../components/dashboard/calendar/CalendarView";
import { useCalendar } from "../../../components/dashboard/calendar/useCalendar";
import GroupsView from "../../../components/dashboard/groups/GroupsView";
import OverviewView from "../../../components/dashboard/overview/OverviewView";
import ProjectsView from "../../../components/dashboard/projects/ProjectsView";
import { UserContext } from "../../../context/UserContext";

import { createProject } from "../../../lib/fbBoard";
import { createGroup } from "../../../lib/fbGroups";

type TabKey = "overview" | "projects" | "groups" | "calendar";

const persistTab = false;

export default function DashboardIndex() {
  const router = useRouter();
  const { user } = useContext(UserContext);

  const [active, setActive] = useState<TabKey>(() => {
    if (persistTab && typeof window !== "undefined") {
      const v = window.localStorage.getItem("dashTab") as TabKey | null;
      if (v) return v;
    }
    return "overview";
  });

  const uid = user?.uid ?? null;

  // ✅ Keep full tasks (incl. source/sourceId/rawId/etc). Do NOT map/discard metadata.
  const calTasks = useDashboardCalendarTasks(uid);

  useEffect(() => {
    if (persistTab && typeof window !== "undefined") {
      window.localStorage.setItem("dashTab", active);
    }
  }, [active]);

  const { weekStart, rangeLabel, goPrev, goNext, goToday } = useCalendar(true);

  // ✅ Separate modals
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const [createGroupOpen, setCreateGroupOpen] = useState(false);

  // Project form
  const [projName, setProjName] = useState("");
  const [projDesc, setProjDesc] = useState("");
  const [projSubmitting, setProjSubmitting] = useState(false);
  const [projError, setProjError] = useState<string | null>(null);

  // Group form
  const [groupTitle, setGroupTitle] = useState("");
  const [groupDesc, setGroupDesc] = useState("");
  const [groupVisibility, setGroupVisibility] = useState<"public" | "private">("public");
  const [groupSubmitting, setGroupSubmitting] = useState(false);
  const [groupError, setGroupError] = useState<string | null>(null);

  const resetProjectCreate = () => {
    setProjName("");
    setProjDesc("");
    setProjError(null);
  };

  const resetGroupCreate = () => {
    setGroupTitle("");
    setGroupDesc("");
    setGroupVisibility("public");
    setGroupError(null);
  };

  const onCreateProject = async () => {
    if (!user?.uid) {
      setProjError("You must be signed in.");
      return;
    }
    const trimmed = projName.trim();
    if (!trimmed) {
      setProjError("Please enter a name.");
      return;
    }

    setProjSubmitting(true);
    setProjError(null);
    try {
      const id = await createProject(user.uid, {
        name: trimmed,
        description: projDesc.trim() || null,
      });

      setCreateProjectOpen(false);
      resetProjectCreate();

      router.push({ pathname: "/project/[projectId]", params: { projectId: id } });
    } catch (e: any) {
      setProjError(e?.message || "Failed to create project");
    } finally {
      setProjSubmitting(false);
    }
  };

  const onCreateGroup = async () => {
    if (!user?.uid) {
      setGroupError("You must be signed in.");
      return;
    }
    const clean = groupTitle.trim();
    if (!clean) {
      setGroupError("Please enter a title.");
      return;
    }

    setGroupSubmitting(true);
    setGroupError(null);
    try {
      const groupId = await createGroup(user.uid, {
        title: clean,
        description: groupDesc.trim() || null,
        visibility: groupVisibility,
      });

      setCreateGroupOpen(false);
      resetGroupCreate();

      router.push({ pathname: "/group/[groupId]", params: { groupId } });
    } catch (e: any) {
      setGroupError(e?.message || "Failed to create group");
    } finally {
      setGroupSubmitting(false);
    }
  };

  return (
    <View style={styles.screen}>
      <View style={styles.inner}>
        <View style={styles.tabsBar}>
          <TopTabs
            active={active}
            onChange={(k) => setActive(k as TabKey)}
            tabs={[
              { key: "overview", label: "Overview" },
              { key: "projects", label: "Projects" },
              { key: "groups", label: "Groups" },
              { key: "calendar", label: "Calendar" },
            ]}
          />

          {active === "calendar" && (
            <View style={styles.controlsWrap}>
              <CalendarControls rangeLabel={rangeLabel} onPrev={goPrev} onNext={goNext} onToday={goToday} />
            </View>
          )}
        </View>

        <View style={{ height: 8 }} />

        {active === "overview" && <OverviewView />}

        {active === "projects" && <ProjectsView onCreate={() => setCreateProjectOpen(true)} />}

        {/* ✅ Groups now opens GROUP modal */}
        {active === "groups" && <GroupsView onCreate={() => setCreateGroupOpen(true)} />}

        {active === "calendar" && (
          <CalendarView
            weekStart={weekStart}
            tasks={calTasks} // ✅ pass full items (source/sourceId/rawId)
            onCreateTask={async ({ title, project, when }) => {
              if (!uid) return;
              await createCalendarTask(uid as any, {
                title,
                projectName: project ?? null,
                dueAt: when,
              });
            }}
            onUpdateCalendarTask={async (taskId, patch) => {
              await updateCalendarTask(taskId as any, {
                title: patch.title,
                projectName: patch.project ?? null,
                dueAt: patch.when,
              });
            }}
            onDeleteCalendarTask={async (taskId) => {
              await deleteCalendarTask(taskId as any);
            }}
          />
        )}
      </View>

      {/* ✅ PROJECT MODAL */}
      <Modal
        visible={createProjectOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setCreateProjectOpen(false);
          resetProjectCreate();
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Create a new project</Text>

            <TextInput
              placeholder="Name"
              placeholderTextColor="#9AA4AE"
              style={styles.input}
              value={projName}
              onChangeText={setProjName}
            />
            <TextInput
              placeholder="Description"
              placeholderTextColor="#9AA4AE"
              style={[styles.input, { height: 90 }]}
              multiline
              value={projDesc}
              onChangeText={setProjDesc}
            />

            {!!projError && <Text style={{ color: "#ff8a8a", marginTop: 4 }}>{projError}</Text>}

            <View style={{ height: 12 }} />
            <View style={styles.row}>
              <TouchableOpacity
                style={[styles.btn, styles.btnGhost]}
                onPress={() => {
                  setCreateProjectOpen(false);
                  resetProjectCreate();
                }}
                disabled={projSubmitting}
              >
                <Text style={styles.btnGhostText}>Cancel</Text>
              </TouchableOpacity>
              <View style={{ width: 10 }} />
              <TouchableOpacity
                style={[styles.btn, styles.btnPrimary, projSubmitting && { opacity: 0.7 }]}
                onPress={onCreateProject}
                disabled={projSubmitting}
              >
                {projSubmitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Create</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ✅ GROUP MODAL (based on your GroupsAccordion) */}
      <Modal
        visible={createGroupOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setCreateGroupOpen(false);
          resetGroupCreate();
        }}
      >
        <View style={styles.modalBackdrop}>
          {/* optional click-outside */}
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setCreateGroupOpen(false)} />

          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Create group</Text>

            <Text style={styles.label}>Title</Text>
            <TextInput
              value={groupTitle}
              onChangeText={setGroupTitle}
              style={styles.input}
              placeholder="Group title"
              placeholderTextColor="#9AA4AE"
              autoFocus
            />

            <Text style={styles.label}>Description (optional)</Text>
            <TextInput
              value={groupDesc}
              onChangeText={setGroupDesc}
              style={[styles.input, { height: 90 }]}
              multiline
              placeholder="Short summary…"
              placeholderTextColor="#9AA4AE"
            />

            <Text style={styles.label}>Visibility</Text>
            <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
              <Chip active={groupVisibility === "public"} label="Public" onPress={() => setGroupVisibility("public")} />
              <Chip
                active={groupVisibility === "private"}
                label="Private"
                onPress={() => setGroupVisibility("private")}
              />
            </View>

            {!!groupError && <Text style={{ color: "#ff8a8a", marginTop: 8 }}>{groupError}</Text>}

            <View style={{ height: 12 }} />
            <View style={styles.row}>
              <TouchableOpacity
                style={[styles.btn, styles.btnGhost]}
                onPress={() => {
                  setCreateGroupOpen(false);
                  resetGroupCreate();
                }}
                disabled={groupSubmitting}
              >
                <Text style={styles.btnGhostText}>Cancel</Text>
              </TouchableOpacity>
              <View style={{ width: 10 }} />
              <TouchableOpacity
                style={[
                  styles.btn,
                  styles.btnPrimary,
                  (!groupTitle.trim() || !user?.uid || groupSubmitting) && { opacity: 0.7 },
                ]}
                onPress={onCreateGroup}
                disabled={!groupTitle.trim() || !user?.uid || groupSubmitting}
              >
                {groupSubmitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Create</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity onPress={onPress} style={[styles.chip, active && styles.chipOn]} activeOpacity={0.85}>
      <Text style={active ? styles.chipTextOn : styles.chipText}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#111315" },

  // ✅ add flex + minHeight
  inner: {
    flex: 1,
    minHeight: 0,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
  },


  tabsBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
  },
  controlsWrap: { alignSelf: "flex-end" },

  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  modalCard: {
    width: 560,
    maxWidth: "100%",
    backgroundColor: "#1D2125",
    borderRadius: 12,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
  },
  modalTitle: { color: "#E8ECEF", fontSize: 18, fontWeight: "700", marginBottom: 12 },

  label: { color: "#9AA4AE", marginBottom: 6, marginTop: 8 },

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

  row: { flexDirection: "row", justifyContent: "flex-end" },
  btn: { paddingVertical: 12, paddingHorizontal: 16, borderRadius: 10 },
  btnPrimary: { backgroundColor: "#245C49" },
  btnText: { color: "white", fontWeight: "700" },
  btnGhost: {
    backgroundColor: "transparent",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.16)",
  },
  btnGhostText: { color: "#E8ECEF", fontWeight: "700" },

  chip: {
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: "transparent",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.16)",
  },
  chipOn: { borderColor: "rgba(99,230,190,0.45)", backgroundColor: "rgba(99,230,190,0.08)" },
  chipText: { color: "#E8ECEF", fontWeight: "800" },
  chipTextOn: { color: "#63E6BE", fontWeight: "900" },
});
