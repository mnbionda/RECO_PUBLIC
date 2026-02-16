// components/project/KanbanBoard.tsx
import React from "react";
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import type { KanbanColumn, KanbanTask } from "../../types/kanban";

// ✅ Native DnD (Expo Go) – keep web HTML5 DnD as you already have
import { DraxProvider, DraxScrollView, DraxView } from "react-native-drax";

type Props = {
  columns: KanbanColumn[];
  tasks: Record<string, KanbanTask>;

  onAddTask: (columnId: string, title: string) => void;
  onAddColumn: (title: string) => void;
  onRenameColumn: (columnId: string, title: string) => void;
  onDeleteColumn: (columnId: string) => void;

  onMoveTask: (taskId: string, fromColumnId: string, toColumnId: string) => void;
  onDeleteTask: (taskId: string) => void; // reserved for drawer
  onUpdateTask: (taskId: string, patch: Partial<KanbanTask>) => void; // reserved
  onMoveColumn: (columnId: string, dir: "left" | "right") => void;

  onOpenTask?: (taskId: string) => void;
  onToggleComplete?: (taskId: string, value: boolean) => void;
};

/** ---------- Web-only helpers (HTML5 DnD) ---------- */
type DragPayload = { taskId: string; fromColId: string };

function WebDraggableCard({
  taskId,
  fromColId,
  children,
}: {
  taskId: string;
  fromColId: string;
  children: React.ReactNode;
}) {
  if (Platform.OS !== "web") return <>{children}</>;
  return (
    // @ts-ignore - allowed in RN web builds
    <div
      draggable
      onDragStart={(e: any) => {
        try {
          e.dataTransfer?.setData(
            "text/plain",
            JSON.stringify({ taskId, fromColId } as DragPayload)
          );
        } catch {}
      }}
      style={{ cursor: "grab" }}
    >
      {children}
    </div>
  );
}

function WebDroppableCol({
  colId,
  onDropTo,
  children,
  setHover,
}: {
  colId: string;
  onDropTo: (payload: DragPayload) => void;
  children: React.ReactNode;
  setHover: React.Dispatch<React.SetStateAction<string | null>>;
}) {
  if (Platform.OS !== "web") return <>{children}</>;
  return (
    // @ts-ignore - allowed in RN web builds
    <div
      onDragOver={(e: any) => {
        e.preventDefault?.();
        setHover(colId);
      }}
      onDragLeave={() => setHover((h) => (h === colId ? null : h))}
      onDrop={(e: any) => {
        setHover(null);
        try {
          const raw = e.dataTransfer?.getData("text/plain");
          if (!raw) return;
          const payload = JSON.parse(raw) as DragPayload;
          onDropTo(payload);
        } catch {}
      }}
      style={{ display: "contents" }}
    >
      {children}
    </div>
  );
}

/** ---------- Cross-platform wrappers ---------- */

function DraggableCard({
  taskId,
  fromColId,
  children,
}: {
  taskId: string;
  fromColId: string;
  children: React.ReactNode;
}) {
  if (Platform.OS === "web") {
    return (
      <WebDraggableCard taskId={taskId} fromColId={fromColId}>
        {children}
      </WebDraggableCard>
    );
  }

  // Native (Expo Go): use DraxView
  return (
    <DraxView
      draggable
      payload={{ taskId, fromColId } as DragPayload}
      draggingStyle={{ opacity: 0.5 }}
      dragReleasedStyle={{ opacity: 1 }}
    >
      {children}
    </DraxView>
  );
}

function DroppableColumn({
  colId,
  onDropTo,
  children,
  setHover,
}: {
  colId: string;
  onDropTo: (payload: DragPayload) => void;
  children: React.ReactNode;
  setHover: React.Dispatch<React.SetStateAction<string | null>>;
}) {
  if (Platform.OS === "web") {
    return (
      <WebDroppableCol colId={colId} onDropTo={onDropTo} setHover={setHover}>
        {children}
      </WebDroppableCol>
    );
  }

  // Native (Expo Go): receptive DraxView wrapper
  return (
    <DraxView
      receptive
      onReceiveDragEnter={() => setHover(colId)}
      onReceiveDragExit={() => setHover((h) => (h === colId ? null : h))}
      onReceiveDragDrop={({ dragged }) => {
        setHover(null);
        const payload = dragged?.payload as DragPayload | undefined;
        if (payload) onDropTo(payload);
      }}
      style={S.draxWrap}
    >
      {children}
    </DraxView>
  );
}

/** ---------- Board ---------- */
export default function KanbanBoard(props: Props) {
  const {
    columns,
    tasks,
    onAddTask,
    onAddColumn,
    onRenameColumn,
    onDeleteColumn,
    onMoveTask,
    onMoveColumn,
    onOpenTask,
    onToggleComplete,
  } = props;

  const [hoverCol, setHoverCol] = React.useState<string | null>(null);

  // inline column rename state
  const [editingColId, setEditingColId] = React.useState<string | null>(null);
  const [editTitle, setEditTitle] = React.useState<string>("");

  const startEdit = (colId: string, current: string) => {
    setEditingColId(colId);
    setEditTitle(current);
  };
  const commitEdit = (colId: string) => {
    const title = editTitle.trim();
    if (title) onRenameColumn(colId, title);
    setEditingColId(null);
    setEditTitle("");
  };

  const handleDropTo = (toColId: string, payload: DragPayload) => {
    const { taskId, fromColId } = payload;
    if (taskId && fromColId && fromColId !== toColId) {
      onMoveTask(taskId, fromColId, toColId);
    }
  };

  const Content = (
    <View style={S.wrap}>
      <View style={S.columns}>
        {columns.map((col) => {
          const ColumnInner = (
            <View
              style={[
                S.column,
                Platform.OS === "web" &&
                  hoverCol === col.id && { borderColor: "#63E6BE" },
                Platform.OS !== "web" &&
                  hoverCol === col.id && { borderColor: "#63E6BE" },
              ]}
            >
              <View style={S.colHeader}>
                {editingColId === col.id ? (
                  <TextInput
                    value={editTitle}
                    onChangeText={setEditTitle}
                    autoFocus
                    style={S.colTitleInput}
                    placeholder="Column title"
                    placeholderTextColor="#9AA4AE"
                    onSubmitEditing={() => commitEdit(col.id)}
                    onBlur={() => commitEdit(col.id)}
                  />
                ) : (
                  <TouchableOpacity
                    onLongPress={() => startEdit(col.id, col.title)}
                    onPress={() => startEdit(col.id, col.title)}
                    style={{ flex: 1 }}
                  >
                    <Text style={S.colTitle} numberOfLines={1}>
                      {col.title}
                    </Text>
                  </TouchableOpacity>
                )}

                <View style={{ flexDirection: "row", gap: 20 }}>
                  <TouchableOpacity onPress={() => onMoveColumn(col.id, "left")}>
                    <Text style={S.small}>◀︎</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => onMoveColumn(col.id, "right")}>
                    <Text style={S.small}>▶︎</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => onDeleteColumn(col.id)}>
                    <Text style={[S.small, { color: "#e88" }]}>✕</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={{ gap: 8 }}>
                {col.taskIds.map((tid) => {
                  const t = tasks[tid];
                  if (!t) return null;

                  const Card = (
                    <TouchableOpacity
                      key={tid}
                      style={S.card}
                      activeOpacity={0.9}
                      onPress={() => onOpenTask?.(tid)}
                    >
                      <View style={S.cardRow}>
                        <TouchableOpacity
                          onPress={() => onToggleComplete?.(tid, !t.completed)}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Text style={{ color: t.completed ? "#63E6BE" : "#9AA4AE" }}>
                            {t.completed ? "☑" : "☐"}
                          </Text>
                        </TouchableOpacity>

                        <Text
                          style={[
                            S.cardTitle,
                            t.completed && {
                              textDecorationLine: "line-through",
                              color: "#9AA4AE",
                            },
                          ]}
                          numberOfLines={2}
                        >
                          {t.title}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );

                  return (
                    <DraggableCard key={tid} taskId={tid} fromColId={col.id}>
                      {Card}
                    </DraggableCard>
                  );
                })}
              </View>

              <AddTask onAdd={(title) => onAddTask(col.id, title)} />
            </View>
          );

          return (
            <DroppableColumn
              key={col.id}
              colId={col.id}
              setHover={setHoverCol}
              onDropTo={(payload) => handleDropTo(col.id, payload)}
            >
              {ColumnInner}
            </DroppableColumn>
          );
        })}

        <View style={[S.column, { alignItems: "center", justifyContent: "center" }]}>
          <AddColumn onAdd={onAddColumn} />
        </View>
      </View>
    </View>
  );

  // ✅ Web
  if (Platform.OS === "web") {
    return (
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {Content}
      </ScrollView>
    );
  }

  // ✅ Native (Expo Go)
  return (
    <DraxProvider>
      <DraxScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {Content}
      </DraxScrollView>
    </DraxProvider>
  );
}

function AddTask({ onAdd }: { onAdd: (title: string) => void }) {
  const [val, setVal] = React.useState("");
  const submit = () => {
    if (!val.trim()) return;
    onAdd(val.trim());
    setVal("");
  };
  return (
    <View style={S.addBox}>
      <TextInput
        value={val}
        onChangeText={setVal}
        placeholder="Add a task…"
        placeholderTextColor="#9AA4AE"
        style={S.input}
        onSubmitEditing={submit}
      />
      <TouchableOpacity onPress={submit}>
        <Text style={S.add}>＋</Text>
      </TouchableOpacity>
    </View>
  );
}

function AddColumn({ onAdd }: { onAdd: (title: string) => void }) {
  const [val, setVal] = React.useState("");
  const submit = () => {
    if (!val.trim()) return;
    onAdd(val.trim());
    setVal("");
  };
  return (
    <View style={[S.addBox, { width: "100%" }]}>
      <TextInput
        value={val}
        onChangeText={setVal}
        placeholder="Add a column…"
        placeholderTextColor="#9AA4AE"
        style={S.input}
        onSubmitEditing={submit}
      />
      <TouchableOpacity onPress={submit}>
        <Text style={S.add}>＋</Text>
      </TouchableOpacity>
    </View>
  );
}

const S = StyleSheet.create({
  wrap: { paddingBottom: 80 },
  columns: { flexDirection: "row", gap: 12, flexWrap: "wrap" },

  // Wrapper used by native droppable DraxView
  draxWrap: {
    // keep layout identical to your old structure
    alignSelf: "flex-start",
  },

  column: {
    width: 320,
    backgroundColor: "#1D2125",
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
    padding: 12,
    gap: 10,
  },
  colHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  colTitle: { color: "#E8ECEF", fontWeight: "800", flex: 1 },
  colTitleInput: {
    flex: 1,
    color: "#E8ECEF",
    backgroundColor: "#2A2F34",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
  },
  small: { color: "#9AA4AE", fontWeight: "800" },

  card: { backgroundColor: "#2A2F34", borderRadius: 10, padding: 10, gap: 6 },
  cardRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  cardTitle: { color: "#E8ECEF", fontWeight: "700", flex: 1 },
  cardDesc: { color: "#C8D0D6" },

  addBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#2A2F34",
    borderRadius: 10,
    paddingHorizontal: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
  },
  input: { flex: 1, color: "#E8ECEF", paddingVertical: 10 },
  add: { color: "#63E6BE", fontWeight: "900", fontSize: 18 },
});
