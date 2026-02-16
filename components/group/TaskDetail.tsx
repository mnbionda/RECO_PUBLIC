// components/group/TaskDetail.tsx
import { getUserProfile } from "@/lib/services/users";
import Alert from "@blazejkustra/react-native-alert";
import * as DocumentPicker from "expo-document-picker";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import type { UID } from "../../types/firestore";
import type {
  GroupTaskDoc,
  GroupTaskSubmissionDoc,
  GroupTaskSubmissionFileDoc,
} from "../../types/group";

import {
  // files
  addMySubmissionFile,
  // comments + unread
  addSubmissionComment,
  deleteMySubmissionFile,
  // submission / hand-in
  ensureSubmission,
  listenMyTaskSubmission,
  listenSubmissionComments,
  listenSubmissionFiles,
  listenTaskSubmissions,
  markSubmissionSeen,
  setSubmissionHandedIn,
  setSubmissionScore,
  updateSubmissionText,
} from "../../lib/fbGroups";

type SubmissionComment = {
  id: string;
  authorUid: UID;
  text: string;
  createdAt?: any;
};

function toMs(ts: any): number {
  if (!ts) return 0;
  try {
    if (typeof ts.toDate === "function") return ts.toDate().getTime();
    const ms = new Date(ts).getTime();
    return Number.isNaN(ms) ? 0 : ms;
  } catch {
    return 0;
  }
}

function formatDate(ts: any): string {
  const ms = toMs(ts);
  return ms ? new Date(ms).toLocaleString() : "—";
}

export default function TaskDetail({
  groupId,
  task,
  viewerUid,
  canManage,
  onBack,
}: {
  groupId: string;
  task: GroupTaskDoc;
  viewerUid: UID;
  canManage: boolean;
  onBack: () => void;
}) {
  const pastDue = useMemo(() => {
    const due = toMs(task.dueAt);
    return !!due && Date.now() > due;
  }, [task.dueAt]);

  // Member submission state
  const [mySub, setMySub] = useState<GroupTaskSubmissionDoc | null>(null);
  const [myFiles, setMyFiles] = useState<GroupTaskSubmissionFileDoc[]>([]);
  const [textDraft, setTextDraft] = useState("");
  const [savingText, setSavingText] = useState(false);
  const [uploading, setUploading] = useState(false);

  // Admin submissions list + expanded row
  const [subs, setSubs] = useState<GroupTaskSubmissionDoc[]>([]);
  const [expandedUid, setExpandedUid] = useState<UID | null>(null);
  const [userInteracted, setUserInteracted] = useState(false);

  // comments for inspected submission (member: own; admin: expanded)
  const [comments, setComments] = useState<SubmissionComment[]>([]);
  const [commentDraft, setCommentDraft] = useState("");
  const [posting, setPosting] = useState(false);

  // inspected files (admin uses this; member uses myFiles)
  const [inspectedFiles, setInspectedFiles] = useState<GroupTaskSubmissionFileDoc[]>([]);
  const [scoreDraft, setScoreDraft] = useState("");

  // inspected submission uid (admin: expanded; member: viewer)
  const inspectedUid = canManage ? expandedUid : viewerUid;

  const assignedTo = task.assignedTo ?? [];

  const orderedSubUids = useMemo(() => {
    // show assigned users first, but include any stray docs too
    const set = new Set<string>(assignedTo as any);
    const extra = subs.map((s) => s.uid).filter((u) => !set.has(u as any));
    return [...assignedTo, ...extra] as UID[];
  }, [assignedTo, subs]);

  const subMap = useMemo(() => new Map(subs.map((s) => [s.uid, s])), [subs]);

  // =========================
  // A) profile lookup cache + helper
  // =========================
  const [nameMap, setNameMap] = useState<Record<string, string>>({});

  const allRelevantUids = useMemo(() => {
    const set = new Set<string>();
    if (task.createdBy) set.add(task.createdBy);
    (task.assignedTo ?? []).forEach((u) => u && set.add(u as any));
    orderedSubUids.forEach((u) => u && set.add(u as any));
    comments.forEach((c) => c.authorUid && set.add(c.authorUid as any));
    return Array.from(set);
  }, [task.createdBy, task.assignedTo, orderedSubUids, comments]);

  useEffect(() => {
    let alive = true;

    (async () => {
      const missing = allRelevantUids.filter((uid) => !nameMap[uid]);
      if (missing.length === 0) return;

      const pairs = await Promise.all(
        missing.map(async (uid) => {
          try {
            const p = await getUserProfile(uid);
            const label =
              p?.displayName ||
              (p?.email ? p.email.split("@")[0] : null) ||
              uid.slice(0, 8);
            return [uid, label] as const;
          } catch {
            return [uid, uid.slice(0, 8)] as const;
          }
        })
      );

      if (!alive) return;

      setNameMap((prev) => {
        const next = { ...prev };
        for (const [uid, label] of pairs) next[uid] = label;
        return next;
      });
    })();

    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allRelevantUids.join("|")]);

  const nameOf = (uid: string) => nameMap[uid] ?? uid.slice(0, 8);

  const isUnreadForAdmin = (s: GroupTaskSubmissionDoc) => {
    if (!canManage) return false;
    const last = toMs(s.lastCommentAt);
    const seen = toMs((s.seenBy as any)?.[viewerUid]);
    return last > seen;
  };

  const openUrl = (url: string) =>
    Linking.openURL(url).catch(() => Alert.alert("Unable to open file"));

  // Load submissions
  useEffect(() => {
    if (!canManage) {
      // member: ensure + listen only my submission
      void ensureSubmission(groupId as any, task.id as any, viewerUid);

      const unsubSub = listenMyTaskSubmission(
        groupId as any,
        task.id as any,
        viewerUid,
        (s) => {
          setMySub(s);
          setTextDraft(s?.text ?? "");
        }
      );

      const unsubFiles = listenSubmissionFiles(
        groupId as any,
        task.id as any,
        viewerUid,
        setMyFiles
      );

      return () => {
        unsubSub?.();
        unsubFiles?.();
      };
    }

    // admin: list all submissions (seeded at create time)
    const unsub = listenTaskSubmissions(groupId as any, task.id as any, (list) => {
      setSubs(list);
    });

    return () => unsub?.();
    // IMPORTANT: include userInteracted per instructions
  }, [groupId, task.id, viewerUid, canManage, userInteracted]);

  // Load inspected submission comments + mark seen (yellow-dot logic)
  useEffect(() => {
    if (!inspectedUid) return;

    void ensureSubmission(groupId as any, task.id as any, inspectedUid);

    const unsub = listenSubmissionComments(
      groupId as any,
      task.id as any,
      inspectedUid,
      (c: any) => setComments(c)
    );

    // Mark as seen when opened (admins and members)
    void markSubmissionSeen(groupId as any, task.id as any, inspectedUid, viewerUid);

    return () => unsub?.();
  }, [groupId, task.id, inspectedUid, viewerUid]);

  // Load inspected files (admin: inspectedFiles; member: myFiles already handled above)
  useEffect(() => {
    if (!inspectedUid) return;
    const unsub = listenSubmissionFiles(
      groupId as any,
      task.id as any,
      inspectedUid,
      setInspectedFiles
    );
    return () => unsub?.();
  }, [groupId, task.id, inspectedUid]);

  // keep scoreDraft in sync with currently inspected submission (admin)
  useEffect(() => {
    if (!canManage) return;
    if (!expandedUid) {
      setScoreDraft("");
      return;
    }
    const s = subMap.get(expandedUid) ?? null;
    setScoreDraft(s?.score == null ? "" : String(s.score));
  }, [canManage, expandedUid, subMap]);

  // =========================
  // B) Update edit/hand-in rules
  // =========================
  const locked = !canManage && mySub?.handedIn === true;
  const isScored = !canManage && mySub?.score != null;

  // ✅ allow editing after due until handed in
  const canEditHandIn = !canManage && !locked;

  // Member: save hand-in text
  const saveHandInText = async () => {
    if (!canEditHandIn) return;
    setSavingText(true);
    try {
      await updateSubmissionText(groupId as any, task.id as any, viewerUid, textDraft);
    } catch (e: any) {
      Alert.alert("Could not save", e?.message ?? "Unknown error");
    } finally {
      setSavingText(false);
    }
  };

  const pickAndUpload = async () => {
    if (!canEditHandIn) return;
    try {
      setUploading(true);
      const res: any = await DocumentPicker.getDocumentAsync({
        type: "*/*",
        multiple: false,
        copyToCacheDirectory: true,
      });

      if (res?.canceled || res?.type === "cancel") return;

      const asset = res.assets?.[0] ?? res;
      if (!asset?.uri) return;

      await addMySubmissionFile(groupId as any, task.id as any, viewerUid, {
        uri: asset.uri,
        name: asset.name ?? null,
        mime: asset.mimeType ?? asset.mime ?? null,
      });
    } catch (e: any) {
      Alert.alert("Upload failed", e?.message ?? "Unknown error");
    } finally {
      setUploading(false);
    }
  };

  const deleteMyFile = async (fileId: string) => {
    if (!canEditHandIn) return;
    try {
      await deleteMySubmissionFile(groupId as any, task.id as any, viewerUid, fileId as any);
    } catch (e: any) {
      Alert.alert("Could not delete", e?.message ?? "Unknown error");
    }
  };

  const toggleHandIn = async () => {
    try {
      const next = !(mySub?.handedIn === true);

      // trying to unhand
      if (!next) {
        if (isScored) return;
        if (pastDue) return; // keep "no unhand after due"
      }

      await setSubmissionHandedIn(groupId as any, task.id as any, viewerUid, next);
    } catch (e: any) {
      Alert.alert("Action failed", e?.message ?? "Unknown error");
    }
  };

  const postComment = async () => {
    const clean = commentDraft.trim();
    if (!clean || !inspectedUid) return;
    setPosting(true);
    try {
      await addSubmissionComment(groupId as any, task.id as any, inspectedUid, viewerUid, clean);
      setCommentDraft("");
      // keep badge accurate for the author too
      await markSubmissionSeen(groupId as any, task.id as any, inspectedUid, viewerUid);
    } catch (e: any) {
      Alert.alert("Could not comment", e?.message ?? "Unknown error");
    } finally {
      setPosting(false);
    }
  };

  const saveScore = async (uid: UID) => {
    if (!canManage) return;

    const raw = scoreDraft.trim();
    const n = raw === "" ? null : Number(raw);

    if (n != null && (Number.isNaN(n) || n < 0 || n > 100)) {
      Alert.alert("Score must be a number from 0 to 100 (or empty).");
      return;
    }

    try {
      await setSubmissionScore(groupId as any, task.id as any, viewerUid, uid, n);
      Alert.alert("Saved");
    } catch (e: any) {
      Alert.alert("Could not score", e?.message ?? "Unknown error");
    }
  };

  const memberStatus = useMemo(() => {
    if (canManage) return null;
    if (mySub?.handedIn) return pastDue ? "Handed in (Late) ✓" : "Handed in ✓";
    if (pastDue) return "Missing ✗";
    return "Not handed in";
  }, [canManage, mySub?.handedIn, pastDue]);

  return (
    <View style={{ gap: 12 }}>
      <View style={T.head}>
        <Pressable onPress={onBack} style={T.backBtn}>
          <Text style={T.backText}>← Back</Text>
        </Pressable>
        <Text style={T.headTitle} numberOfLines={1}>
          Task
        </Text>
        <View style={{ width: 62 }} />
      </View>

      <View style={T.block}>
        <Text style={T.label}>Title</Text>
        <Text style={T.value}>{task.title}</Text>

        <Text style={T.label}>Description</Text>
        <Text style={T.value}>{task.description || "—"}</Text>

        <View style={{ flexDirection: "row", gap: 12, marginTop: 8, flexWrap: "wrap" }}>
          <Text style={T.meta}>
            Created by: {task.createdBy ? nameOf(String(task.createdBy)) : "—"}
          </Text>
          <Text style={T.meta}>Due: {formatDate(task.dueAt)}</Text>
          {pastDue && <Text style={[T.meta, { color: "#FCA5A5" }]}>Past due</Text>}
        </View>
      </View>

      {/* MEMBER HAND-IN */}
      {!canManage && (
        <View style={T.block}>
          <Text style={T.label}>Hand in</Text>
          <Text style={T.meta}>Status: {memberStatus}</Text>
          {mySub?.score != null && <Text style={T.meta}>Score: {mySub.score}/100</Text>}

          <View style={{ height: 8 }} />

          <TextInput
            value={textDraft}
            onChangeText={setTextDraft}
            placeholder="Write your hand-in text…"
            placeholderTextColor="#9AA4AE"
            editable={canEditHandIn}
            style={[
              T.input,
              {
                minHeight: 120,
                textAlignVertical: "top",
                opacity: canEditHandIn ? 1 : 0.6,
              },
            ]}
            multiline
          />

          <View style={{ height: 10 }} />

          <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
            <Pressable
              onPress={saveHandInText}
              disabled={!canEditHandIn || savingText}
              style={[T.btn, T.btnGhost, !canEditHandIn && { opacity: 0.5 }]}
            >
              {savingText ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={T.btnGhostText}>Save text</Text>
              )}
            </Pressable>

            <Pressable
              onPress={pickAndUpload}
              disabled={!canEditHandIn || uploading}
              style={[T.btn, T.btnGhost, !canEditHandIn && { opacity: 0.5 }]}
            >
              {uploading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={T.btnGhostText}>Add file</Text>
              )}
            </Pressable>

            <Pressable
              onPress={toggleHandIn}
              disabled={mySub?.handedIn ? pastDue || isScored : false}
              style={[
                T.btn,
                T.btnPrimary,
                (mySub?.handedIn ? pastDue || isScored : false) && { opacity: 0.5 },
              ]}
            >
              <Text style={T.btnText}>
                {mySub?.handedIn ? "Unhand" : pastDue ? "Hand in (Late)" : "Hand in"}
              </Text>
            </Pressable>
          </View>

          <View style={{ height: 10 }} />

          {myFiles.length === 0 ? (
            <Text style={T.meta}>No files yet.</Text>
          ) : (
            <View style={{ gap: 8 }}>
              {myFiles.map((f) => (
                <View key={f.id} style={T.fileRow}>
                  <Text style={{ color: "#E8ECEF", flex: 1 }} numberOfLines={1}>
                    {f.name}
                  </Text>
                  <View style={{ flexDirection: "row", gap: 10 }}>
                    <TouchableOpacity onPress={() => openUrl(f.url)}>
                      <Text style={T.link}>Open</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => deleteMyFile(f.id)} disabled={!canEditHandIn}>
                      <Text style={[T.danger, !canEditHandIn && { opacity: 0.5 }]}>Delete</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </View>
          )}

          {pastDue && (
            <Text style={{ marginTop: 8, color: "#FCA5A5" }}>
              Past due — you can still hand in, but it will be marked late.
            </Text>
          )}
          {isScored && (
            <Text style={{ marginTop: 8, color: "#FDE68A" }}>
              Scored — unhand is disabled.
            </Text>
          )}
        </View>
      )}

      {/* ADMIN: SUBMISSIONS LIST (expand per-row) */}
      {canManage && (
        <View style={T.block}>
          <Text style={T.label}>Submissions</Text>

          <View style={{ gap: 10 }}>
            {orderedSubUids.map((uid) => {
              // =========================
              // Fix: compute “late” robustly (works even if late field is missing)
              // =========================
              const dueMs = toMs(task.dueAt);

              const isLate = (s?: GroupTaskSubmissionDoc | null) => {
                if (!s?.handedIn) return false;
                // prefer stored flag
                if ((s as any).late === true) return true;
                // fallback for existing docs: compare times
                const handedInAtMs = toMs((s as any).handedInAt);
                return !!dueMs && !!handedInAtMs && handedInAtMs > dueMs;
              };

              const lateLabel = (s?: GroupTaskSubmissionDoc | null) => {
                if (!isLate(s)) return null;
                // prefer stored lateByMs
                const ms =
                  ((s as any)?.lateByMs ?? (toMs((s as any)?.handedInAt) - dueMs)) || 0;
                const mins = Math.max(1, Math.round(ms / 60000));
                return `${mins}m late`;
              };

              const s = subMap.get(uid) as GroupTaskSubmissionDoc | undefined;

              // if somehow missing doc, treat as unhanded
              const handedIn = s?.handedIn === true;
              const unread = s ? isUnreadForAdmin(s) : false;
              const expanded = expandedUid === uid;

              return (
                <View key={uid} style={{ gap: 8 }}>
                  <Pressable
                    onPress={async () => {
                      setUserInteracted(true);

                      // toggle expand/collapse
                      setExpandedUid((prev) => (prev === uid ? null : uid));

                      // mark seen when opening (not when closing)
                      if (!expanded) {
                        await markSubmissionSeen(groupId as any, task.id as any, uid as any, viewerUid);
                      }
                    }}
                    style={[T.subRow, expanded && { borderColor: "rgba(99,230,190,0.55)" }]}
                  >
                    <View style={T.subLeft}>
                      <Text style={[T.subMark, { color: handedIn ? "#63E6BE" : "#FF6B6B" }]}>
                        {handedIn ? "✓" : "✗"}
                      </Text>
                      {unread && <View style={T.unreadDot} />}
                    </View>

                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                        <Text style={T.subTitle} numberOfLines={1}>
                          {nameOf(String(uid))}
                        </Text>

                        {isLate(s) && (
                          <View
                            style={{
                              paddingHorizontal: 8,
                              paddingVertical: 2,
                              borderRadius: 999,
                              backgroundColor: "#F59E0B",
                            }}
                          >
                            <Text style={{ color: "#111827", fontWeight: "900", fontSize: 11 }}>
                              LATE
                            </Text>
                          </View>
                        )}
                      </View>

                      <Text style={T.meta}>Status: {handedIn ? "Handed in" : "Not handed in"}</Text>
                      <Text style={T.meta}>Score: {s?.score ?? "—"}</Text>

                      {isLate(s) && <Text style={T.meta}>{lateLabel(s)}</Text>}
                    </View>

                    <Text style={[T.meta, { marginLeft: 8 }]}>{expanded ? "▲" : "▼"}</Text>
                  </Pressable>

                  {/* Inspect content ONLY under expanded row */}
                  {expanded && (
                    <View
                      style={[
                        T.block,
                        {
                          backgroundColor: "#2A2F34",
                          borderColor: "rgba(255,255,255,0.08)",
                        },
                      ]}
                    >
                      <Text style={T.label} numberOfLines={1}>
                        Inspect: {nameOf(String(uid))}
                      </Text>

                      <Text style={T.meta}>
                        Status: {handedIn ? "Handed in" : "Not handed in"} • Due:{" "}
                        {formatDate(task.dueAt)}
                      </Text>

                      {/* Late badge in inspect */}
                      {s?.handedIn && isLate(s) && (
                        <Text style={[T.meta, { color: "#F59E0B", fontWeight: "900" }]}>
                          Late ({lateLabel(s)})
                        </Text>
                      )}

                      <View style={{ height: 10 }} />

                      <Text style={T.label}>Hand-in text</Text>
                      <Text style={T.value}>{s?.text || "—"}</Text>

                      <View style={{ height: 12 }} />

                      <Text style={T.label}>Files</Text>
                      {inspectedFiles.length === 0 ? (
                        <Text style={T.meta}>No files.</Text>
                      ) : (
                        <View style={{ gap: 8 }}>
                          {inspectedFiles.map((f) => (
                            <View key={f.id} style={T.fileRow}>
                              <Text style={{ color: "#E8ECEF", flex: 1 }} numberOfLines={1}>
                                {f.name}
                              </Text>
                              <TouchableOpacity onPress={() => openUrl(f.url)}>
                                <Text style={T.link}>Open</Text>
                              </TouchableOpacity>
                            </View>
                          ))}
                        </View>
                      )}

                      <View style={{ height: 12 }} />

                      <Text style={T.label}>Score (0–100)</Text>
                      <TextInput
                        value={scoreDraft}
                        onChangeText={setScoreDraft}
                        placeholder="e.g. 85"
                        placeholderTextColor="#9AA4AE"
                        style={T.input}
                        keyboardType="number-pad"
                      />

                      <View style={{ height: 10 }} />
                      <Pressable onPress={() => saveScore(uid)} style={[T.btn, T.btnPrimary]}>
                        <Text style={T.btnText}>Save score</Text>
                      </Pressable>

                      <View style={{ height: 14 }} />

                      <Text style={T.label}>Comments</Text>
                      <CommentsUI
                        comments={comments}
                        draft={commentDraft}
                        setDraft={setCommentDraft}
                        onPost={postComment}
                        posting={posting}
                        nameOf={nameOf}
                      />
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        </View>
      )}

      {/* MEMBER: COMMENTS UNDER HAND-IN */}
      {!canManage && (
        <View style={T.block}>
          <Text style={T.label}>Comments</Text>
          <CommentsUI
            comments={comments}
            draft={commentDraft}
            setDraft={setCommentDraft}
            onPost={postComment}
            posting={posting}
            nameOf={nameOf}
          />
        </View>
      )}
    </View>
  );
}

function CommentsUI({
  comments,
  draft,
  setDraft,
  onPost,
  posting,
  nameOf,
}: {
  comments: SubmissionComment[];
  draft: string;
  setDraft: (s: string) => void;
  onPost: () => void;
  posting: boolean;
  nameOf: (uid: string) => string;
}) {
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Write a comment…"
          placeholderTextColor="#9AA4AE"
          style={[T.input, { flex: 1 }]}
        />
        <Pressable
          onPress={onPost}
          disabled={posting}
          style={[T.btn, T.btnPrimary, posting && { opacity: 0.6 }]}
        >
          {posting ? <ActivityIndicator color="#fff" /> : <Text style={T.btnText}>Post</Text>}
        </Pressable>
      </View>

      {comments.length === 0 ? (
        <Text style={T.meta}>No comments yet.</Text>
      ) : (
        <View style={{ gap: 10 }}>
          {comments.map((c) => (
            <View key={c.id} style={T.commentRow}>
              <Text style={T.commentMeta}>
                {nameOf(String(c.authorUid))} • {formatDate(c.createdAt)}
              </Text>
              <Text style={T.commentText}>{c.text}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const T = StyleSheet.create({
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  headTitle: {
    color: "#E8ECEF",
    fontWeight: "600",
    fontSize: 16,
    flex: 1,
    textAlign: "center",
  },
  backBtn: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, backgroundColor: "#111417" },
  backText: { color: "#63E6BE", fontWeight: "500" },

  block: {
    backgroundColor: "#2A2F34",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#1F2937",
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  label: { color: "#AEB7BF", fontWeight: "600", marginTop: 4 },
  value: { color: "#E8ECEF" },
  meta: { color: "#9AA4AE", fontSize: 12 },

  input: {
    color: "#E8ECEF",
    backgroundColor: "#0B0E11",
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.10)",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },

  btn: {
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  btnPrimary: { backgroundColor: "#245C49" },
  btnGhost: {
    backgroundColor: "transparent",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.18)",
  },
  btnText: { color: "#fff", fontWeight: "900" },
  btnGhostText: { color: "#E8ECEF", fontWeight: "900" },

  fileRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  link: { color: "#63E6BE", fontWeight: "900" },
  danger: { color: "#FF6B6B", fontWeight: "900" },

  subRow: {
    flexDirection: "row",
    gap: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: "#2A2F34",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
    alignItems: "flex-start",
  },
  subLeft: { width: 34, alignItems: "center", gap: 6, marginTop: 2 },
  subMark: { fontWeight: "900", fontSize: 16 },
  unreadDot: { width: 10, height: 10, borderRadius: 999, backgroundColor: "#FACC15" },
  subTitle: { color: "#E8ECEF", fontWeight: "900" },

  commentRow: {
    backgroundColor: "#0B0E11",
    borderRadius: 12,
    padding: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
  },
  commentMeta: { color: "#9AA4AE", fontSize: 12, marginBottom: 6 },
  commentText: { color: "#E8ECEF" },
});
