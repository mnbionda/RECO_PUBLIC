// components/project/ProjectFiles.tsx
import Alert from "@blazejkustra/react-native-alert";
import * as DocumentPicker from "expo-document-picker";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Platform, // 👈 add this
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useAppUser } from "../../context/UserContext";
import {
  deleteProjectFile,
  listProjectFiles,
  listTaskAttachments,
  LocalFile,
  uploadProjectFile,
} from "../../lib/taskFiles";
import type { TaskAttachmentDoc, TaskDoc } from "../../types/firestore";

type TaskFileItem = TaskAttachmentDoc & {
  taskId: string;
  taskTitle: string;
};

type Props = {
  projectId: string;
  tasks: TaskDoc[];
};

export default function ProjectFiles({ projectId, tasks }: Props) {
  const { user } = useAppUser();
  const [projectFiles, setProjectFiles] = useState<TaskAttachmentDoc[]>([]);
  const [taskFiles, setTaskFiles] = useState<TaskFileItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasTasks = tasks && tasks.length > 0;

  const loadAll = useCallback(async () => {
    if (!projectId) return;
    setError(null);
    setLoading(true);
    try {
      const [projFiles, taskLinkedFiles] = await Promise.all([
        listProjectFiles(projectId),
        loadTaskFiles(projectId, tasks),
      ]);
      setProjectFiles(projFiles);
      setTaskFiles(taskLinkedFiles);
    } catch (e: any) {
      console.error("Failed to load project files", e);
      setError(e?.message || "Error loading files");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [projectId, tasks]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadAll();
  }, [loadAll]);

  const sortedProjectFiles = useMemo(
    () => [...projectFiles].sort((a, b) => a.name.localeCompare(b.name)),
    [projectFiles]
  );

  const sortedTaskFiles = useMemo(
    () =>
      [...taskFiles].sort((a, b) => {
        if (a.taskTitle === b.taskTitle) return a.name.localeCompare(b.name);
        return a.taskTitle.localeCompare(b.taskTitle);
      }),
    [taskFiles]
  );

  const openFile = (url: string) => {
    Linking.openURL(url).catch((err) => {
      console.warn("Failed to open URL", err);
      Alert.alert("Unable to open file", "There was a problem opening this file.");
    });
  };

  const onUploadProjectFile = useCallback(async () => {
    if (!user) {
      Alert.alert("Sign in required", "You must be signed in to upload files.");
      return;
    }

    try {
      setUploading(true);
      setError(null);

      const res: any = await DocumentPicker.getDocumentAsync({
        type: "*/*",
        multiple: false,
        copyToCacheDirectory: true,
      });

      if (res.canceled || res.type === "cancel") {
        return;
      }

      const asset = res.assets?.[0] ?? res;
      if (!asset?.uri) return;

      const localFile: LocalFile = {
        uri: asset.uri,
        name: asset.name ?? null,
        mime: asset.mimeType ?? asset.mime ?? null,
      };

      const saved = await uploadProjectFile(projectId, localFile, user.uid);
      // Prepend so it appears at the top
      setProjectFiles((prev) => [saved, ...prev]);
    } catch (e: any) {
      console.error("Failed to upload project file", e);
      Alert.alert("Upload failed", e?.message || "Could not upload file.");
    } finally {
      setUploading(false);
    }
  }, [projectId, user]);

  const onDeleteProjectFile = useCallback(
  (fileId: string) => {
    if (!user) {
      Alert.alert("Sign in required", "You must be signed in to delete files.");
      return;
    }

    const actuallyDelete = async () => {
      try {
        await deleteProjectFile(projectId, fileId);
        setProjectFiles((prev) => prev.filter((f) => f.id !== fileId));
      } catch (e: any) {
        console.error("Failed to delete project file", e);
        Alert.alert("Error", e?.message || "Could not delete file.");
      }
    };

    if (Platform.OS === "web") {
      // On web, Alert actions don't work; use window.confirm.
      // eslint-disable-next-line no-alert
      const ok = window.confirm("Are you sure you want to delete this file from the project?");
      if (ok) {
        void actuallyDelete();
      }
    } else {
      // Native: proper Alert with buttons
      Alert.alert(
        "Delete file",
        "Are you sure you want to remove this file from the project?",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Delete",
            style: "destructive",
            onPress: () => {
              void actuallyDelete();
            },
          },
        ]
      );
    }
  },
  [projectId, user]
);

  return (
    <View style={styles.wrap}>
      {loading && !refreshing ? (
        <View style={styles.center}>
          <ActivityIndicator size="small" color="#63E6BE" />
        </View>
      ) : (
        <ScrollView
          style={styles.scroll}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor="#63E6BE"
            />
          }
        >
          {error && <Text style={styles.errorText}>{error}</Text>}

          {/* Project-level files */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Project files</Text>
              <View style={styles.sectionActions}>
                {uploading && (
                  <ActivityIndicator
                    size="small"
                    color="#63E6BE"
                    style={{ marginRight: 8 }}
                  />
                )}
                <TouchableOpacity
                  style={styles.uploadBtn}
                  onPress={onUploadProjectFile}
                  disabled={uploading || !user}
                >
                  <Text
                    style={[
                      styles.uploadBtnText,
                      (!user || uploading) && styles.btnDisabledText,
                    ]}
                  >
                    {user ? "Upload file" : "Sign in to upload"}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {sortedProjectFiles.length === 0 ? (
              <Text style={styles.emptyText}>
                No project-level files yet. Upload a file to share with your team.
              </Text>
            ) : (
              sortedProjectFiles.map((file) => (
                <View key={file.id} style={styles.fileRow}>
                  <View style={styles.fileInfo}>
                    <Text style={styles.fileName} numberOfLines={1}>
                      {file.name}
                    </Text>
                    <Text style={styles.fileMeta} numberOfLines={1}>
                      {formatSize(file.size)} • {file.contentType}
                    </Text>
                  </View>
                  <View style={styles.fileActions}>
                     <TouchableOpacity
                      style={styles.deleteBtn}
                      onPress={() => onDeleteProjectFile(file.id)}
                    >
                      <Text style={styles.deleteBtnText}>Delete</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.linkBtn}
                      onPress={() => openFile(file.url)}
                    >
                      <Text style={styles.linkBtnText}>Open</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            )}
          </View>

          {/* Files attached to tasks */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>
                Files in tasks
                {sortedTaskFiles.length ? ` (${sortedTaskFiles.length})` : ""}
              </Text>
            </View>

            {!hasTasks ? (
              <Text style={styles.emptyText}>
                This project has no tasks yet. Add tasks to start attaching files.
              </Text>
            ) : sortedTaskFiles.length === 0 ? (
              <Text style={styles.emptyText}>
                No files attached to tasks yet.
              </Text>
            ) : (
              sortedTaskFiles.map((file) => (
                <View
                  key={`${file.taskId}:${file.id}`}
                  style={styles.fileRow}
                >
                  <View style={styles.fileInfo}>
                    <Text style={styles.taskLabel} numberOfLines={1}>
                      Task: {file.taskTitle}
                    </Text>
                    <Text style={styles.fileName} numberOfLines={1}>
                      {file.name}
                    </Text>
                    <Text style={styles.fileMeta} numberOfLines={1}>
                      {formatSize(file.size)} • {file.contentType}
                    </Text>
                  </View>
                  <View style={styles.fileActions}>
                    <TouchableOpacity
                      style={styles.linkBtn}
                      onPress={() => openFile(file.url)}
                    >
                      <Text style={styles.linkBtnText}>Open</Text>
                    </TouchableOpacity>
                    {/* Deletion for task-level attachments is still handled in the Task drawer */}
                  </View>
                </View>
              ))
            )}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

/**
 * Helper: aggregate attachments for all tasks in a project.
 * This is read-only; deletion is still done from the Task drawer.
 */
async function loadTaskFiles(projectId: string, tasks: TaskDoc[]): Promise<TaskFileItem[]> {
  const result: TaskFileItem[] = [];

  for (const t of tasks) {
    const attachments = await listTaskAttachments(projectId, t.id);
    for (const att of attachments) {
      result.push({
        ...att,
        taskId: t.id,
        taskTitle: t.title || "Untitled task",
      });
    }
  }

  return result;
}

function formatSize(size: number | undefined): string {
  const n = typeof size === "number" ? size : 0;
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (!n) return "Unknown size";
  return `${n} B`;
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
  },
  center: {
    paddingTop: 100,
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  scroll: {
    flex: 1,
  },
  errorText: {
    color: "#FCA5A5",
    marginBottom: 8,
    fontSize: 13,
  },
  section: {
    marginBottom: 24,
    padding: 16,
    borderRadius: 12,
    backgroundColor: "#1D2125",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#2A3237",
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  sectionTitle: {
    color: "#F9FAFB",
    fontSize: 16,
    fontWeight: "600",
  },
  sectionActions: {
    flexDirection: "row",
    alignItems: "center",
  },
  uploadBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "#50C878",
  },
  uploadBtnText: {
    color: "#0F172A",
    fontWeight: "600",
    fontSize: 13,
  },
  btnDisabledText: {
    opacity: 0.6,
  },
  emptyText: {
    color: "#9CA3AF",
    fontSize: 13,
  },
  fileRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#1F2933",
  },
  fileInfo: {
    flex: 1,
    paddingRight: 12,
  },
  fileName: {
    color: "#E5E7EB",
    fontSize: 14,
    fontWeight: "500",
  },
  fileMeta: {
    color: "#9CA3AF",
    fontSize: 12,
    marginTop: 2,
  },
  taskLabel: {
    color: "#63E6BE",
    fontSize: 12,
    marginBottom: 2,
  },
  fileActions: {
    flexDirection: "row",
    alignItems: "center",
  },
  linkBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  linkBtnText: {
    color: "#50C878",
    fontSize: 13,
    fontWeight: "500",
  },
  deleteBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  deleteBtnText: {
    color: "#F87171",
    fontSize: 13,
    fontWeight: "500",
  },
});
