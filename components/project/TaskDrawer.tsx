import DateTimePicker from "@react-native-community/datetimepicker"; // 👈 NEW
import * as DocumentPicker from "expo-document-picker";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { UserContext } from "../../context/UserContext";
import { deleteTask, setTaskAssignee, updateTask } from "../../lib/fbBoard";
import {
  deleteTaskAttachment,
  listTaskAttachments,
  uploadTaskAttachment,
  type LocalFile,
} from "../../lib/taskFiles";
import type { ID, TaskAttachmentDoc, TaskDoc, UID } from "../../types/firestore";

type Member = { uid: UID; name: string; photoURL: string | null };

type Props = {
  visible: boolean;
  onClose: () => void;
  projectId: ID;
  task: TaskDoc | null;
  members: Member[]; // from project doc + user profiles
};

function toDate(val: any): Date | null {
  if (!val) return null;
  // Firestore Timestamp
  // @ts-ignore
  if (val?.toDate) return val.toDate();
  if (typeof val === "number") return new Date(val);
  if (typeof val === "string") return new Date(val);
  if (val instanceof Date) return val;
  return null;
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
// HTML datetime-local expects "YYYY-MM-DDTHH:mm" (local time)
function toInputValueLocal(dt: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  const yyyy = dt.getFullYear();
  const mm = pad(dt.getMonth() + 1);
  const dd = pad(dt.getDate());
  const hh = pad(dt.getHours());
  const ii = pad(dt.getMinutes());
  return `${yyyy}-${mm}-${dd}T${hh}:${ii}`;
}


export default function TaskDrawer({ visible, onClose, projectId, task, members }: Props) {
  const { user } = React.useContext(UserContext);
  const [title, setTitle] = useState<string>("");
  const [desc, setDesc] = useState<string>("");
  const [assignee, setAssignee] = useState<UID | null>(null);
  const [due, setDue] = useState<Date | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [webDueStr, setWebDueStr] = useState<string>(""); // for web <input>

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [files, setFiles] = useState<TaskAttachmentDoc[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const allowAssign = members.length > 1;

  // dropdown
  const [assigneeOpen, setAssigneeOpen] = useState(false);

  useEffect(() => {
    setTitle(task?.title ?? "");
    setDesc(task?.description ?? "");
    setAssignee(task?.assigneeId ?? null);
    const d = toDate(task?.dueAt) ?? null;
    setDue(d);
    setWebDueStr(d ? toInputValueLocal(d) : "");
    setAssigneeOpen(false);
    if (task && visible) void refreshFiles();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task?.id, visible]);

  async function refreshFiles() {
    if (!task) return;
    setLoadingFiles(true);
    try {
      const list = await listTaskAttachments(projectId, task.id);
      setFiles(list);
    } finally {
      setLoadingFiles(false);
    }
  }

  const onSave = async () => {
    if (!task) return;
    setSaving(true);
    try {
      await updateTask(projectId, task.id, {
        title: title.trim() || "Untitled Task",
        description: desc.trim() || null,
        dueAt: due ? new Date(due) : null, // 👈 persist due date
      });
      if (assignee !== task.assigneeId) {
        await setTaskAssignee(projectId, task.id, assignee ?? null);
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const onDeleteTask = async () => {
    if (!task) return;
    setDeleting(true);
    try {
      await deleteTask(projectId, task.id);
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  const addFiles = async () => {
    if (!task || !user?.uid) return;
    const res = await DocumentPicker.getDocumentAsync({
      multiple: true,
      copyToCacheDirectory: true,
    });
    if (res.canceled) return;
    for (const a of res.assets) {
      const local: LocalFile = { uri: a.uri, name: a.name || null, mime: a.mimeType || null };
      await uploadTaskAttachment(projectId, task.id, local, user.uid);
    }
    await refreshFiles();
  };

  const removeAttachment = async (attachId: ID) => {
    if (!task) return;
    await deleteTaskAttachment(projectId, task.id, attachId);
    await refreshFiles();
  };

  const assigneeName = (uid: UID | null) =>
    uid ? (members.find((m) => m.uid === uid)?.name || uid) : "Unassigned";

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {/* Backdrop closes modal on press */}
      <Pressable style={S.backdrop} onPress={onClose}>
        {/* Sheet consumes press so inside touches don't bubble to backdrop */}
        <Pressable style={S.sheet} onPress={() => {}}>
          {!task ? (
            <View style={S.center}>
              <ActivityIndicator color="#E8ECEF" />
            </View>
          ) : (
            <ScrollView contentContainerStyle={{ paddingBottom: 16 }}>
              <Text style={S.title}>Task Details</Text>

              <Text style={S.label}>Title</Text>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="Task title"
                placeholderTextColor="#9AA4AE"
                style={S.input}
              />

              <Text style={S.label}>Description</Text>
              <TextInput
                value={desc}
                onChangeText={setDesc}
                placeholder="Optional description"
                placeholderTextColor="#9AA4AE"
                style={[S.input, { height: 100 }]}
                multiline
              />

              {/* DUE DATE */}
              <Text style={S.label}>Due date</Text>

              {/* Native picker: pick date, then time */}
              {Platform.OS !== "web" ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <TouchableOpacity style={S.btnGhost} onPress={() => setShowDatePicker(true)}>
                    <Text style={S.btnGhostText}>{due ? fmtLocal(due) : "Pick date & time"}</Text>
                  </TouchableOpacity>
                  {!!due && (
                    <TouchableOpacity style={S.btnGhost} onPress={() => { setDue(null); }}>
                      <Text style={S.btnGhostText}>Clear</Text>
                    </TouchableOpacity>
                  )}

                  {showDatePicker && (
                    <DateTimePicker
                      mode="date"
                      value={due ?? new Date()}
                      onChange={(e, d) => {
                        setShowDatePicker(false);
                        if (d) {
                          const base = new Date(d);
                          // keep time if exists; else default 09:00
                          const h = due ? due.getHours() : 9;
                          const m = due ? due.getMinutes() : 0;
                          base.setHours(h, m, 0, 0);
                          setDue(base);
                          setShowTimePicker(true);
                        }
                      }}
                    />
                  )}

                  {showTimePicker && (
                    <DateTimePicker
                      mode="time"
                      value={due ?? new Date()}
                      is24Hour
                      onChange={(e, d) => {
                        setShowTimePicker(false);
                        if (d) {
                          const base = new Date(due ?? new Date());
                          base.setHours(d.getHours(), d.getMinutes(), 0, 0);
                          setDue(base);
                        }
                      }}
                    />
                  )}
                </View>
              ) : (
                // Web: HTML5 datetime-local
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>

                  <input
                    type="datetime-local"
                    value={webDueStr}
                    onChange={(e: any) => {
                      const v = e.target.value as string;
                      setWebDueStr(v);
                      if (!v) { setDue(null); return; }
                      // value is local time, safe to new Date(v)
                      const dt = new Date(v);
                      if (!isNaN(dt.getTime())) setDue(dt);
                    }}
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      border: "1px solid rgba(255,255,255,0.16)",
                      background: "#2A2F34",
                      color: "#E8ECEF",
                      outline: "none",
                    }}
                  />
                  {!!due && (
                    <TouchableOpacity style={S.btnGhost} onPress={() => { setDue(null); setWebDueStr(""); }}>
                      <Text style={S.btnGhostText}>Clear</Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}

              {allowAssign && (
                <>
                  <Text style={S.label}>Assignee</Text>

                  {/* 👇 wrapper with high zIndex when open */}
                  <View style={[S.dropWrap, assigneeOpen && { zIndex: 40, elevation: 40 }]}>
                    {/* When open, render an overlay INSIDE the sheet to block clicks under the menu */}
                    {assigneeOpen && (
                      <Pressable
                        style={S.sheetOverlay}
                        onPress={() => setAssigneeOpen(false)}
                      />
                    )}

                    {/* Dropdown button */}
                    <TouchableOpacity
                      style={S.dropBtn}
                      onPress={() => setAssigneeOpen((v) => !v)}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <Image
                          source={{ uri: members.find((m) => m.uid === assignee)?.photoURL || "https://i.pravatar.cc/60" }}
                          style={S.optAvatar}
                        />
                        <Text style={S.dropBtnText}>{assigneeName(assignee)}</Text>
                      </View>
                      <Text style={[S.dropBtnText, { opacity: 0.7 }]}>▾</Text>
                    </TouchableOpacity>

                    {/* Dropdown menu */}
                    {assigneeOpen && (
                      <View style={S.menu}>
                        {members.map((m) => (
                          <TouchableOpacity
                            key={m.uid}
                            style={S.menuItem}
                            onPress={() => {
                              setAssignee(m.uid);
                              setAssigneeOpen(false);
                            }}
                          >
                            <Image source={{ uri: m.photoURL || "https://i.pravatar.cc/60" }} style={S.optAvatar} />
                            <Text style={S.menuText}>{m.name}</Text>
                          </TouchableOpacity>
                        ))}
                        <View style={S.menuDivider} />
                        <TouchableOpacity
                          style={S.menuItem}
                          onPress={() => {
                            setAssignee(null);
                            setAssigneeOpen(false);
                          }}
                        >
                          <View style={S.optAvatar} />
                          <Text style={S.menuText}>Unassigned</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>

                  <Text style={S.subtle}>Current: {assigneeName(assignee)}</Text>
                </>
              )}

              <View style={{ height: 12 }} />
              <Text style={S.label}>Attachments</Text>
              {loadingFiles ? (
                <View style={S.center}>
                  <ActivityIndicator color="#E8ECEF" />
                </View>
              ) : files.length === 0 ? (
                 <TouchableOpacity style={S.btnGhost} onPress={addFiles}>
                  <Text style={S.btnGhostText}>Attach files</Text>
                </TouchableOpacity>
              ) : (
                <View style={{ gap: 8 }}>
                  {files.map((f) => (
                    <View key={f.id} style={S.fileRow}>
                      <Text style={{ color: "#E8ECEF", flex: 1 }} numberOfLines={1}>
                        {f.name}
                      </Text>
                      <TouchableOpacity onPress={() => removeAttachment(f.id)} style={S.btnDanger}>
                        <Text style={S.btnText}>Remove</Text>
                      </TouchableOpacity>
                    </View>
                  ))}
                  <TouchableOpacity style={S.btnGhost} onPress={addFiles}>
                    <Text style={S.btnGhostText}>Attach files</Text>
                  </TouchableOpacity>
                </View>
              )}

              <View style={{ height: 18 }} />
              <View style={S.row}>
                <TouchableOpacity style={S.btnPrimary} onPress={onSave} disabled={saving}>
                  <Text style={S.btnText}>{saving ? "Saving…" : "Save"}</Text>
                </TouchableOpacity>
                <View style={{ flex: 1 }} />
                <TouchableOpacity onPress={onDeleteTask} style={S.btnDanger} disabled={deleting}>
                  <Text style={S.btnText}>{deleting ? "Deleting…" : "Delete Task"}</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const S = StyleSheet.create({
  // wrapper for the dropdown area
  dropWrap: {
    position: "relative", // needed for absolute menu
  },

  // FULL sheet overlay to prevent click-through while the menu is open
  sheetOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 15,           // below menu, above other content
    // opaque to pointer events, visually transparent
    backgroundColor: "transparent",
  },

  // dropdown button (unchanged)
  dropBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    backgroundColor: "#2A2F34",
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.10)",
    paddingHorizontal: 10, paddingVertical: 10,
  },
  dropBtnText: { color: "#E8ECEF", fontWeight: "700" },

  // dropdown menu (bumped zIndex + elevation)
  menu: {
    position: "absolute",
    top: "100%",
    left: 0,
    right: 0,
    zIndex: 40,               // above overlay
    elevation: 40,            // native
    backgroundColor: "#23282d",
    borderRadius: 10,
    marginTop: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.10)",
    overflow: "hidden",
    // optional shadow on iOS/web
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
  },
  menuItem: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 10, paddingHorizontal: 10 },
  menuText: { color: "#E8ECEF", fontWeight: "700" },
  menuDivider: { height: StyleSheet.hairlineWidth, backgroundColor: "rgba(255,255,255,0.10)" },

  optAvatar: { width: 18, height: 18, borderRadius: 9, backgroundColor: "#333" },

  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center", padding: 16 },
  sheet: { width: "100%", maxWidth: 560, backgroundColor: "#1D2125", borderRadius: 16, padding: 16, borderWidth: 1, borderColor: "#2A3137" },
  center: { alignItems: "center", justifyContent: "center", paddingVertical: 28 },
  title: { color: "#E8ECEF", fontWeight: "800", fontSize: 16, marginBottom: 10 },
  label: { color: "#AEB7BF", marginTop: 8, marginBottom: 6 },
  subtle: { color: "#9AA4AE", marginTop: 4 },
  input: {
    backgroundColor: "#121518", color: "#E8ECEF", borderRadius: 10, marginHorizontal: StyleSheet.hairlineWidth,
    paddingHorizontal: 12, paddingVertical: Platform.select({ web: 10, default: 12 }),
    borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.08)",
  },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  btnPrimary: { backgroundColor: "#245C49", paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, alignSelf: "flex-start" },
  btnDanger:  { backgroundColor: "#8A3232", paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, alignSelf: "flex-start" },
  btnGhost:   {
    backgroundColor: "transparent", paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, alignSelf: "flex-start",
    borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.16)",
  },
  btnText: { color: "#fff", fontWeight: "700" },
  btnGhostText: { color: "#E8ECEF", fontWeight: "700" },

  fileRow: {
    flexDirection: "row", alignItems: "center", gap: 10,
    backgroundColor: "#2A2F34", padding: 10, borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.06)",
  },
});
