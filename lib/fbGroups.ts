// RECO/lib/fbGroups.ts
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";

import {
  deleteObject,
  getDownloadURL,
  listAll,
  ref,
  uploadBytesResumable,
} from "firebase/storage";

import type { ID, UID } from "../types/firestore";
import type {
  GroupDoc,
  GroupJoinRequestDoc,
  GroupMemberDoc,
  GroupPostDoc,
  GroupProjectLinkDoc,
  GroupRole,
  GroupTaskDoc,
  GroupTaskSubmissionDoc,
  GroupTaskSubmissionFileDoc,
  GroupVisibility,
} from "../types/group";
import { db, storage } from "./firebase";

// ✅ patch imports
import { addMembersToProject, createProject, ensureProjectGroupId } from "./fbBoard";

/** Local file for group posts (DocumentPicker output shape) */
export type GroupLocalFile = {
  uri: string;
  name?: string | null;
  mime?: string | null;
};

/** Per-submission comment (store under submissions/{submissionUid}/comments) */
export type GroupTaskSubmissionCommentDoc = {
  id: ID;
  authorUid: UID;
  text: string;
  createdAt?: any;
};

/** Local file for group banner upload */
export type GroupBannerLocalFile = { uri: string; name?: string | null; mime?: string | null };

/* ---------------- refs ---------------- */

const groupsCol = collection(db, "groups");
const groupRef = (groupId: ID) => doc(db, "groups", groupId);

const membersCol = (groupId: ID) => collection(db, "groups", groupId, "members");
const memberRef = (groupId: ID, uid: UID) => doc(db, "groups", groupId, "members", uid);

const requestsCol = (groupId: ID) => collection(db, "groups", groupId, "joinRequests");
const requestRef = (groupId: ID, uid: UID) => doc(db, "groups", groupId, "joinRequests", uid);

const postsCol = (groupId: ID) => collection(db, "groups", groupId, "posts");

/** ✅ requested path: groups/{groupId}/task/{taskId} (singular) */
const tasksCol = (groupId: ID) => collection(db, "groups", groupId, "task");
const taskRef = (groupId: ID, taskId: ID) => doc(db, "groups", groupId, "task", taskId);

/** ✅ submissions: groups/{groupId}/task/{taskId}/submissions/{uid} */
const submissionsCol = (groupId: ID, taskId: ID) =>
  collection(db, "groups", groupId, "task", taskId, "submissions");
const submissionRef = (groupId: ID, taskId: ID, uid: UID) =>
  doc(db, "groups", groupId, "task", taskId, "submissions", uid);

/** ✅ submissions/{uid}/files/{fileId} */
const submissionFilesCol = (groupId: ID, taskId: ID, uid: UID) =>
  collection(db, "groups", groupId, "task", taskId, "submissions", uid, "files");
const submissionFileRef = (groupId: ID, taskId: ID, uid: UID, fileId: ID) =>
  doc(db, "groups", groupId, "task", taskId, "submissions", uid, "files", fileId);

/** ✅ submissions/{uid}/comments/{commentId} */
const submissionCommentsCol = (groupId: ID, taskId: ID, submissionUid: UID) =>
  collection(db, "groups", groupId, "task", taskId, "submissions", submissionUid, "comments");

const projectLinksCol = (groupId: ID) => collection(db, "groups", groupId, "projectLinks");

/* ---------------- helpers ---------------- */

async function getGroupOrThrow(groupId: ID): Promise<GroupDoc> {
  const snap = await getDoc(groupRef(groupId));
  if (!snap.exists()) throw new Error("Group not found");
  return { id: snap.id, ...(snap.data() as any) } as GroupDoc;
}

function isOwner(group: GroupDoc, uid: UID) {
  return group.ownerId === uid;
}
function isManager(group: GroupDoc, uid: UID) {
  return (group.managerIds ?? []).includes(uid);
}
function canManage(group: GroupDoc, uid: UID) {
  return isOwner(group, uid) || isManager(group, uid);
}

function toMs(ts: any): number {
  if (!ts) return 0;
  try {
    if (typeof ts.toDate === "function") return ts.toDate().getTime();
    if (typeof ts === "number") return ts;
    const ms = new Date(ts).getTime();
    return Number.isNaN(ms) ? 0 : ms;
  } catch {
    return 0;
  }
}

async function getTaskOrThrow(groupId: ID, taskId: ID): Promise<GroupTaskDoc> {
  const snap = await getDoc(taskRef(groupId, taskId));
  if (!snap.exists()) throw new Error("Task not found");
  return { id: snap.id as any, ...(snap.data() as any) } as GroupTaskDoc;
}

/** ✅ IMPORTANT: after creating a task, seed submissions for all assignees */
export async function seedSubmissionsForAssignees(groupId: ID, taskId: ID, assignees: UID[]) {
  const batch = writeBatch(db);
  for (const uid of Array.from(new Set(assignees)).filter(Boolean)) {
    const refDoc = submissionRef(groupId, taskId, uid);
    batch.set(
      refDoc,
      {
        uid,
        text: "",
        handedIn: false,
        handedInAt: null,
        updatedAt: serverTimestamp(),
        score: null,
        scoredAt: null,
        scoredBy: null,
        lastCommentAt: null,
        lastCommentBy: null,
        seenBy: {},
      },
      { merge: true }
    );
  }
  await batch.commit();
}

/** Recursively delete everything under a Storage folder (best-effort). */
async function deleteStorageFolder(path: string) {
  try {
    const folder = ref(storage, path);
    const res = await listAll(folder);

    // delete files
    await Promise.all(
      res.items.map(async (it) => {
        try {
          await deleteObject(it);
        } catch {}
      })
    );

    // recurse into subfolders
    await Promise.all(res.prefixes.map((p) => deleteStorageFolder(p.fullPath)));
  } catch {
    // ignore
  }
}

/* ---------------- listeners ---------------- */

export function listenGroup(groupId: ID, cb: (g: GroupDoc | null) => void) {
  return onSnapshot(groupRef(groupId), (snap) => {
    cb(snap.exists() ? ({ id: snap.id, ...(snap.data() as any) } as GroupDoc) : null);
  });
}

export function listenMyMembership(groupId: ID, uid: UID, cb: (m: GroupMemberDoc | null) => void) {
  return onSnapshot(memberRef(groupId, uid), (snap) => {
    cb(snap.exists() ? ({ uid: snap.id, ...(snap.data() as any) } as GroupMemberDoc) : null);
  });
}

export function listenMembers(groupId: ID, cb: (m: GroupMemberDoc[]) => void) {
  const q = query(membersCol(groupId));
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ uid: d.id, ...(d.data() as any) })) as GroupMemberDoc[]);
  });
}

export function listenMyJoinRequest(groupId: ID, uid: UID, cb: (r: GroupJoinRequestDoc | null) => void) {
  return onSnapshot(requestRef(groupId, uid), (snap) => {
    cb(snap.exists() ? ({ uid: snap.id, ...(snap.data() as any) } as GroupJoinRequestDoc) : null);
  });
}

export function listenJoinRequests(groupId: ID, cb: (r: GroupJoinRequestDoc[]) => void) {
  const q = query(requestsCol(groupId), orderBy("createdAt", "desc" as any));
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ uid: d.id, ...(d.data() as any) })) as GroupJoinRequestDoc[]);
  });
}

export function listenPosts(groupId: ID, cb: (p: GroupPostDoc[]) => void) {
  const q = query(postsCol(groupId), orderBy("createdAt", "desc" as any));
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) } as GroupPostDoc)));
  });
}

/* ---------------- tasks ---------------- */

export function listenTasksAll(groupId: ID, cb: (t: GroupTaskDoc[]) => void) {
  const q = query(tasksCol(groupId), orderBy("assignedAt", "desc" as any));
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as GroupTaskDoc[]);
  });
}

export function listenTasksForUser(groupId: ID, uid: UID, cb: (t: GroupTaskDoc[]) => void) {
  const q = query(
    tasksCol(groupId),
    where("assignedTo", "array-contains", uid as any),
    orderBy("assignedAt", "desc" as any)
  );
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as GroupTaskDoc[]);
  });
}

export async function createGroupTask(
  groupId: ID,
  actorUid: UID,
  data: { title: string; description?: string | null; assignedTo: UID[]; dueAt?: Date | null }
) {
  const g = await getGroupOrThrow(groupId);
  if (!canManage(g, actorUid)) throw new Error("Only owner/managers can assign tasks");

  const title = data.title.trim();
  if (!title) throw new Error("Title required");

  const assignedTo = Array.from(new Set((data.assignedTo ?? []).filter(Boolean)));
  if (!assignedTo.length) throw new Error("Assign to at least one member");

  const dueAt =
    data.dueAt instanceof Date && !isNaN(data.dueAt.getTime()) ? Timestamp.fromDate(data.dueAt) : null;

  await addDoc(tasksCol(groupId), {
    title,
    description: data.description?.trim() || null,
    assignedTo,
    assignedAt: serverTimestamp(),
    createdBy: actorUid,

    // ✅ add due date
    dueAt,

    completed: false,
    completedAt: null,
    completedBy: null,
    updatedAt: serverTimestamp(),
  } satisfies Partial<GroupTaskDoc>);
}

/** Managers/owners can delete tasks */
export async function deleteGroupTask(groupId: ID, taskId: ID, actorUid: UID) {
  const g = await getGroupOrThrow(groupId);
  if (!canManage(g, actorUid)) throw new Error("Only owner/managers can delete tasks");
  await deleteDoc(taskRef(groupId, taskId));
}

/* ---------------- submissions ---------------- */

export async function ensureMySubmission(groupId: ID, taskId: ID, uid: UID) {
  // backwards-compatible alias
  return ensureSubmission(groupId, taskId, uid);
}

/** ✅ per-user submission (member state) */
export function listenMyTaskSubmission(
  groupId: ID,
  taskId: ID,
  uid: UID,
  cb: (s: GroupTaskSubmissionDoc | null) => void
) {
  return onSnapshot(submissionRef(groupId, taskId, uid), (snap) => {
    cb(
      snap.exists()
        ? ({ uid: snap.id as any, ...(snap.data() as any) } as GroupTaskSubmissionDoc)
        : null
    );
  });
}

export function listenTaskSubmissions(groupId: ID, taskId: ID, cb: (list: GroupTaskSubmissionDoc[]) => void) {
  const q = query(submissionsCol(groupId, taskId));
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ uid: d.id as any, ...(d.data() as any) })) as GroupTaskSubmissionDoc[]);
  });
}

/** Backwards-compatible name */
export async function updateMySubmissionText(groupId: ID, taskId: ID, uid: UID, text: string) {
  return updateSubmissionText(groupId, taskId, uid, text);
}

/** Backwards-compatible name */
export async function setMyHandIn(groupId: ID, taskId: ID, uid: UID, handedIn: boolean) {
  return setSubmissionHandedIn(groupId, taskId, uid, handedIn);
}

/** Admin scoring */
export async function setSubmissionScore(
  groupId: ID,
  taskId: ID,
  actorUid: UID,
  targetUid: UID,
  score: number | null
) {
  const g = await getGroupOrThrow(groupId);
  if (!canManage(g, actorUid)) throw new Error("Only owner/managers can score");

  await ensureSubmission(groupId, taskId, targetUid);

  const clean =
    score === null || score === undefined
      ? null
      : Number.isFinite(score)
        ? Math.max(0, Math.min(100, Math.round(score)))
        : null;

  await updateDoc(submissionRef(groupId, taskId, targetUid), {
    score: clean,
    scoredAt: clean === null ? null : serverTimestamp(),
    scoredBy: clean === null ? null : actorUid,
    updatedAt: serverTimestamp(),
  });
}

/* ---------------- submission files ---------------- */

export type LocalFile = { uri: string; name?: string | null; mime?: string | null };

async function uploadSubmissionFileToStorage(groupId: ID, taskId: ID, uid: UID, file: LocalFile) {
  const resp = await fetch(file.uri);
  const blob = await resp.blob();

  const contentType = file.mime || (blob as any).type || "application/octet-stream";
  const ext =
    contentType === "image/png"
      ? "png"
      : contentType === "image/jpeg"
        ? "jpg"
        : contentType === "image/webp"
          ? "webp"
          : contentType === "application/pdf"
            ? "pdf"
            : "bin";

  const safeName = file.name?.replace(/[^\w.\-]/g, "_") || `file_${Date.now()}.${ext}`;

  const objectPath = `groups/${groupId}/task/${taskId}/submissions/${uid}/${safeName}`;
  const storageRef = ref(storage, objectPath);

  await new Promise<void>((resolve, reject) => {
    const task = uploadBytesResumable(storageRef, blob, { contentType });
    task.on("state_changed", undefined, reject, () => resolve());
  });

  const url = await getDownloadURL(storageRef);

  return {
    name: safeName,
    url,
    contentType,
    size: (blob as any).size ?? 0,
  };
}

export function listenSubmissionFiles(
  groupId: ID,
  taskId: ID,
  uid: UID,
  cb: (files: GroupTaskSubmissionFileDoc[]) => void
) {
  const q = query(submissionFilesCol(groupId, taskId, uid), orderBy("createdAt", "desc" as any));
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id as any, ...(d.data() as any) })) as GroupTaskSubmissionFileDoc[]);
  });
}

/** Ensure a submission doc exists for a user (so admins can see unhanded ones too). */
export async function ensureSubmission(groupId: ID, taskId: ID, submissionUid: UID) {
  const refDoc = submissionRef(groupId, taskId, submissionUid);
  const snap = await getDoc(refDoc);
  if (snap.exists()) return;

  await setDoc(refDoc, {
    uid: submissionUid,
    text: "",
    handedIn: false,
    handedInAt: null,

    // ✅ NEW: late policy fields
    late: false,
    lateByMs: 0,

    updatedAt: serverTimestamp(),
    score: null,
    scoredAt: null,
    scoredBy: null,
    lastCommentAt: null,
    lastCommentBy: null,
    seenBy: {},
  } satisfies Partial<GroupTaskSubmissionDoc>);
}

/** Hand-in text is stored on submission doc; editable only if not handed-in */
export async function updateSubmissionText(groupId: ID, taskId: ID, submissionUid: UID, text: string) {
  await ensureSubmission(groupId, taskId, submissionUid);

  const subSnap = await getDoc(submissionRef(groupId, taskId, submissionUid));
  const data = (subSnap.data() as any) ?? {};
  if (data.handedIn === true) throw new Error("Handed in (locked).");

  await updateDoc(submissionRef(groupId, taskId, submissionUid), {
    text: text ?? "",
    updatedAt: serverTimestamp(),
  });
}

/** Hand in / unhand
 *  ✅ allow hand-in after due date (mark late)
 *  ✅ block unhand after score
 *  ✅ keep (optional) "no unhand after due"
 */
export async function setSubmissionHandedIn(groupId: ID, taskId: ID, submissionUid: UID, handedIn: boolean) {
  await ensureSubmission(groupId, taskId, submissionUid);

  const subRef = submissionRef(groupId, taskId, submissionUid);
  const subSnap = await getDoc(subRef);
  const sub = (subSnap.data() as any) ?? {};

  // ✅ block unhand after score
  if (handedIn === false && sub.score != null) {
    throw new Error("Cannot unhand after being scored.");
  }

  const task = await getTaskOrThrow(groupId, taskId);
  const dueMs = toMs(task.dueAt);
  const now = Date.now();

  // ✅ optional policy: allow late hand-in, but still block unhand after due
  if (handedIn === false && dueMs && now > dueMs) {
    throw new Error("Cannot unhand after deadline.");
  }

  const isLate = !!dueMs && now > dueMs;

  await updateDoc(subRef, {
    handedIn,
    handedInAt: handedIn ? serverTimestamp() : null,

    // ✅ late fields
    late: handedIn ? isLate : false,
    lateByMs: handedIn && isLate ? Math.max(0, now - dueMs) : 0,

    updatedAt: serverTimestamp(),
  });
}

export async function addMySubmissionFile(
  groupId: ID,
  taskId: ID,
  uid: UID,
  file: LocalFile
): Promise<GroupTaskSubmissionFileDoc> {
  await ensureSubmission(groupId, taskId, uid);

  const subSnap = await getDoc(submissionRef(groupId, taskId, uid));
  const subData = (subSnap.data() as any) ?? {};
  if (subData.handedIn === true) throw new Error("Handed in (locked).");

  const uploaded = await uploadSubmissionFileToStorage(groupId, taskId, uid, file);

  const refDoc = await addDoc(submissionFilesCol(groupId, taskId, uid), {
    ...uploaded,
    createdAt: serverTimestamp(),
  });

  return {
    id: refDoc.id as any,
    ...(uploaded as any),
    createdAt: serverTimestamp(),
  } as any;
}

export async function deleteMySubmissionFile(groupId: ID, taskId: ID, uid: UID, fileId: ID) {
  await ensureSubmission(groupId, taskId, uid);

  const subSnap = await getDoc(submissionRef(groupId, taskId, uid));
  const subData = (subSnap.data() as any) ?? {};
  if (subData.handedIn === true) throw new Error("Handed in (locked).");

  // best-effort: delete storage object if we can infer from doc
  const fSnap = await getDoc(submissionFileRef(groupId, taskId, uid, fileId));
  if (fSnap.exists()) {
    const f = fSnap.data() as any;
    const name = f.name as string | undefined;
    if (name) {
      const objectPath = `groups/${groupId}/task/${taskId}/submissions/${uid}/${name}`;
      try {
        await deleteObject(ref(storage, objectPath));
      } catch {}
    }
  }

  await deleteDoc(submissionFileRef(groupId, taskId, uid, fileId));
}

/* ---------------- submission comments (always allowed) ---------------- */

export function listenSubmissionComments(
  groupId: ID,
  taskId: ID,
  submissionUid: UID,
  cb: (c: GroupTaskSubmissionCommentDoc[]) => void
) {
  const q = query(submissionCommentsCol(groupId, taskId, submissionUid), orderBy("createdAt", "asc" as any));
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id as any, ...(d.data() as any) })) as GroupTaskSubmissionCommentDoc[]);
  });
}

export async function addSubmissionComment(
  groupId: ID,
  taskId: ID,
  submissionUid: UID,
  authorUid: UID,
  text: string
) {
  const clean = (text ?? "").trim();
  if (!clean) throw new Error("Comment is empty");

  await ensureSubmission(groupId, taskId, submissionUid);

  await addDoc(submissionCommentsCol(groupId, taskId, submissionUid), {
    authorUid,
    text: clean,
    createdAt: serverTimestamp(),
  } as any);

  // unread marker fields (yellow mark logic lives in UI)
  await updateDoc(submissionRef(groupId, taskId, submissionUid), {
    lastCommentAt: serverTimestamp(),
    lastCommentBy: authorUid,
  } as any);
}

/** Mark a submission as seen by a viewer (admin/member) */
export async function markSubmissionSeen(groupId: ID, taskId: ID, submissionUid: UID, viewerUid: UID) {
  await ensureSubmission(groupId, taskId, submissionUid);
  await updateDoc(submissionRef(groupId, taskId, submissionUid), {
    [`seenBy.${viewerUid}`]: serverTimestamp(),
  } as any);
}

/* Backwards-compat aliases (optional): if your UI still imports task-level comment fns */
export function listenTaskComments(
  groupId: ID,
  taskId: ID,
  cb: (c: GroupTaskSubmissionCommentDoc[]) => void,
  submissionUid: UID
) {
  // prefer listenSubmissionComments(..., submissionUid, cb) in new UI
  return listenSubmissionComments(groupId, taskId, submissionUid, cb);
}

export async function addTaskComment(groupId: ID, taskId: ID, uid: UID, text: string, submissionUid: UID) {
  // prefer addSubmissionComment(groupId, taskId, submissionUid, uid, text) in new UI
  return addSubmissionComment(groupId, taskId, submissionUid, uid, text);
}

/* ---------------- join / membership ---------------- */

export async function joinPublicGroup(groupId: ID, uid: UID) {
  const g = await getGroupOrThrow(groupId);
  if (g.visibility !== "public") throw new Error("Group is not public");

  const mref = memberRef(groupId, uid);
  const msnap = await getDoc(mref);
  if (!msnap.exists()) {
    await setDoc(mref, {
      uid,
      role: "member",
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    } satisfies Partial<GroupMemberDoc>);

    await updateDoc(groupRef(groupId), {
      memberCount: increment(1) as any,
      updatedAt: serverTimestamp(),
    });
  }
}

export async function requestToJoinPrivateGroup(
  groupId: ID,
  user: { uid: UID; displayName: string; email: string | null }
) {
  const g = await getGroupOrThrow(groupId);
  if (g.visibility !== "private") throw new Error("Group is not private");

  const msnap = await getDoc(memberRef(groupId, user.uid));
  if (msnap.exists()) return;

  await setDoc(requestRef(groupId, user.uid), {
    uid: user.uid,
    displayName: user.displayName,
    email: user.email ?? null,
    status: "pending",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  } satisfies GroupJoinRequestDoc);
}

export async function cancelMyJoinRequest(groupId: ID, uid: UID) {
  await deleteDoc(requestRef(groupId, uid));
}

export async function approveJoinRequest(groupId: ID, actorUid: UID, targetUid: UID) {
  const g = await getGroupOrThrow(groupId);
  if (!canManage(g, actorUid)) throw new Error("Only owner/managers can approve");

  const reqSnap = await getDoc(requestRef(groupId, targetUid));
  if (!reqSnap.exists()) throw new Error("Request not found");

  await setDoc(memberRef(groupId, targetUid), {
    uid: targetUid,
    role: "member",
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  } satisfies Partial<GroupMemberDoc>);

  await updateDoc(groupRef(groupId), {
    memberCount: increment(1) as any,
    updatedAt: serverTimestamp(),
  });

  await deleteDoc(requestRef(groupId, targetUid));
}

export async function declineJoinRequest(groupId: ID, actorUid: UID, targetUid: UID) {
  const g = await getGroupOrThrow(groupId);
  if (!canManage(g, actorUid)) throw new Error("Only owner/managers can decline");
  await deleteDoc(requestRef(groupId, targetUid));
}

export async function leaveGroup(groupId: ID, uid: UID) {
  const g = await getGroupOrThrow(groupId);
  if (isOwner(g, uid)) throw new Error("Owner cannot leave. Transfer ownership or delete group.");

  await deleteDoc(memberRef(groupId, uid));

  await updateDoc(groupRef(groupId), {
    memberCount: increment(-1) as any,
    updatedAt: serverTimestamp(),
  });

  if (isManager(g, uid)) {
    await updateDoc(groupRef(groupId), {
      managerIds: arrayRemove(uid) as any,
      updatedAt: serverTimestamp(),
    });
  }
}

/* ---------------- roles / moderation ---------------- */

export async function setMemberRole(groupId: ID, actorUid: UID, targetUid: UID, role: GroupRole) {
  const g = await getGroupOrThrow(groupId);
  if (!isOwner(g, actorUid)) throw new Error("Only the owner can change roles");
  if (targetUid === g.ownerId) throw new Error("Cannot change owner role");

  const mref = memberRef(groupId, targetUid);
  const msnap = await getDoc(mref);
  if (!msnap.exists()) throw new Error("Target is not a member");

  await updateDoc(mref, {
    role,
    updatedAt: serverTimestamp(),
  });

  if (role === "manager") {
    await updateDoc(groupRef(groupId), {
      managerIds: arrayUnion(targetUid) as any,
      updatedAt: serverTimestamp(),
    });
  } else {
    await updateDoc(groupRef(groupId), {
      managerIds: arrayRemove(targetUid) as any,
      updatedAt: serverTimestamp(),
    });
  }
}

export async function kickMember(groupId: ID, actorUid: UID, targetUid: UID) {
  const g = await getGroupOrThrow(groupId);
  if (!canManage(g, actorUid)) throw new Error("Only owner/managers can kick");
  if (targetUid === g.ownerId) throw new Error("Cannot kick owner");

  const msnap = await getDoc(memberRef(groupId, targetUid));
  if (!msnap.exists()) return;
  const m = msnap.data() as GroupMemberDoc;

  if (isManager(g, actorUid) && !isOwner(g, actorUid) && m.role !== "member") {
    throw new Error("Managers can only kick standard members");
  }

  await deleteDoc(memberRef(groupId, targetUid));

  await updateDoc(groupRef(groupId), {
    memberCount: increment(-1) as any,
    updatedAt: serverTimestamp(),
  });

  if (m.role === "manager") {
    await updateDoc(groupRef(groupId), {
      managerIds: arrayRemove(targetUid) as any,
      updatedAt: serverTimestamp(),
    });
  }
}

/* ---------------- group meta ---------------- */

/**
 * ✅ FIX: updateGroupMeta was broken in your patch version (".patch")
 * ✅ Add bannerUrl to supported updates
 */
export async function updateGroupMeta(
  groupId: ID,
  actorUid: UID,
  patch: Partial<Pick<GroupDoc, "title" | "description" | "visibility" | "bannerUrl">>
) {
  const g = await getGroupOrThrow(groupId);
  if (!canManage(g, actorUid)) throw new Error("Only owner/managers can edit group");

  if ("visibility" in patch && !isOwner(g, actorUid)) {
    throw new Error("Only owner can change visibility");
  }

  await updateDoc(groupRef(groupId), {
    ...patch, // ✅
    updatedAt: serverTimestamp(),
  } as any);
}

/**
 * ✅ Upload banner image to Storage and persist bannerUrl on group doc
 * Stores at: groups/{groupId}/banner.{ext}
 * Best-effort deletes older banner.* objects.
 */
export async function uploadGroupBanner(groupId: ID, actorUid: UID, file: GroupBannerLocalFile) {
  const g = await getGroupOrThrow(groupId);
  if (!canManage(g, actorUid)) throw new Error("Only owner/managers can edit banner");

  // best-effort: remove old banner files (banner.png/jpg/webp/gif etc)
  try {
    const folder = ref(storage, `groups/${groupId}`);
    const all = await listAll(folder);
    await Promise.all(
      all.items
        .filter((it) => it.name.startsWith("banner."))
        .map(async (it) => {
          try {
            await deleteObject(it);
          } catch {}
        })
    );
  } catch {}

  const resp = await fetch(file.uri);
  const blob = await resp.blob();
  const contentType = file.mime || (blob as any).type || "image/jpeg";

  const ext =
    contentType === "image/png"
      ? "png"
      : contentType === "image/webp"
        ? "webp"
        : contentType === "image/gif"
          ? "gif"
          : "jpg";

  const objectPath = `groups/${groupId}/banner.${ext}`;
  const storageRef = ref(storage, objectPath);

  await new Promise<void>((resolve, reject) => {
    const task = uploadBytesResumable(storageRef, blob, { contentType });
    task.on("state_changed", undefined, reject, () => resolve());
  });

  const url = await getDownloadURL(storageRef);
  await updateGroupMeta(groupId, actorUid, { bannerUrl: url });
  return url;
}

/**
 * ✅ Owner can transfer ownership to an existing manager.
 * After transfer:
 * - newOwner role => owner
 * - old owner role => manager
 * - group.ownerId updated
 * - managerIds: remove new owner, ensure old owner is included
 */
export async function transferGroupOwnership(groupId: ID, actorUid: UID, newOwnerUid: UID) {
  const g = await getGroupOrThrow(groupId);
  if (!isOwner(g, actorUid)) throw new Error("Only the owner can transfer ownership");
  if (newOwnerUid === actorUid) throw new Error("New owner must be different");

  const newOwnerSnap = await getDoc(memberRef(groupId, newOwnerUid));
  if (!newOwnerSnap.exists()) throw new Error("Target must be a member");
  const newOwnerRole = ((newOwnerSnap.data() as any)?.role ?? "member") as GroupRole;

  if (newOwnerRole !== "manager") {
    throw new Error("New owner must be a manager");
  }

  // 1) update group ownerId
  await updateDoc(groupRef(groupId), {
    ownerId: newOwnerUid,
    updatedAt: serverTimestamp(),
  } as any);

  // 2) set member roles: new owner -> owner, old owner -> manager
  await updateDoc(memberRef(groupId, newOwnerUid), {
    role: "owner",
    updatedAt: serverTimestamp(),
  } as any);

  await updateDoc(memberRef(groupId, actorUid), {
    role: "manager",
    updatedAt: serverTimestamp(),
  } as any);

  // 3) managerIds: owner doesn't need to be in managerIds; old owner should be manager
  const current = Array.isArray(g.managerIds) ? g.managerIds : [];
  const next = Array.from(new Set(current.filter((u) => u !== newOwnerUid).concat(actorUid)));

  await updateDoc(groupRef(groupId), {
    managerIds: next as any,
    updatedAt: serverTimestamp(),
  } as any);
}

/**
 * ✅ Delete group: delete members/requests/posts/tasks/projectLinks docs (projects remain)
 * ✅ Best-effort: delete storage folder groups/{groupId} (banner, posts attachments, submissions, etc.)
 *
 * NOTE: This doesn't recursively delete nested Firestore subcollections like:
 * - posts/{postId}/likes
 * - task/{taskId}/submissions/{uid}/files/comments
 * If you want a full cleanup, do it in a Cloud Function / admin script.
 */
export async function deleteGroup(groupId: ID, actorUid: UID) {
  const g = await getGroupOrThrow(groupId);
  if (!isOwner(g, actorUid)) throw new Error("Only owner can delete group");

  // 1) Delete join requests + members + projectLinks (flat)
  // We'll do these with simple lists first.
  const flatCols = [
    membersCol(groupId),
    requestsCol(groupId),
    projectLinksCol(groupId),
  ];

  for (const c of flatCols) {
    const snap = await getDocs(c);
    // delete in chunks to avoid huge batch limits
    let batch = writeBatch(db);
    let n = 0;

    for (const d of snap.docs) {
      batch.delete(d.ref);
      n++;
      if (n >= 400) {
        await batch.commit();
        batch = writeBatch(db);
        n = 0;
      }
    }
    if (n > 0) await batch.commit();
  }

  // 2) Delete posts + likes
  {
    const postSnap = await getDocs(postsCol(groupId));
    for (const p of postSnap.docs) {
      const postId = p.id as ID;

      // delete likes subcollection
      const likesRef = collection(db, "groups", groupId, "posts", postId, "likes");
      const likesSnap = await getDocs(likesRef);

      let batch = writeBatch(db);
      let n = 0;

      for (const l of likesSnap.docs) {
        batch.delete(l.ref);
        n++;
        if (n >= 400) {
          await batch.commit();
          batch = writeBatch(db);
          n = 0;
        }
      }

      // delete post doc
      batch.delete(p.ref);
      n++;

      if (n > 0) await batch.commit();
    }
  }

  // 3) Delete tasks + submissions + (submission files/comments)
  {
    const taskSnap = await getDocs(tasksCol(groupId)); // groups/{groupId}/task
    for (const t of taskSnap.docs) {
      const taskId = t.id as ID;

      // submissions
      const subsSnap = await getDocs(submissionsCol(groupId, taskId));
      for (const s of subsSnap.docs) {
        const subUid = s.id as any as UID;

        // files under submission
        const filesSnap = await getDocs(submissionFilesCol(groupId, taskId, subUid));
        // comments under submission
        const commentsSnap = await getDocs(submissionCommentsCol(groupId, taskId, subUid));

        let batch = writeBatch(db);
        let n = 0;

        for (const f of filesSnap.docs) {
          batch.delete(f.ref);
          n++;
          if (n >= 400) {
            await batch.commit();
            batch = writeBatch(db);
            n = 0;
          }
        }

        for (const c of commentsSnap.docs) {
          batch.delete(c.ref);
          n++;
          if (n >= 400) {
            await batch.commit();
            batch = writeBatch(db);
            n = 0;
          }
        }

        // delete submission doc
        batch.delete(s.ref);
        n++;

        if (n > 0) await batch.commit();
      }

      // delete task doc itself
      await deleteDoc(t.ref);
    }
  }

  // 4) Delete group doc last
  await deleteDoc(groupRef(groupId));

  // 5) Best-effort storage cleanup (banner, post attachments, submission uploads, etc.)
  await deleteStorageFolder(`groups/${groupId}`);
}

/* ---------------- posts ---------------- */

// helper to upload one attachment for a group post
async function uploadGroupPostAttachment(groupId: ID, postId: ID, file: GroupLocalFile) {
  const resp = await fetch(file.uri);
  const blob = await resp.blob();

  const contentType = file.mime || (blob as any).type || "application/octet-stream";

  const ext =
    contentType === "image/png"
      ? "png"
      : contentType === "image/jpeg"
        ? "jpg"
        : contentType === "image/webp"
          ? "webp"
          : contentType === "image/gif"
            ? "gif"
            : contentType === "application/pdf"
              ? "pdf"
              : "bin";

  const safeName = file.name?.replace(/[^\w.\-]/g, "_") || `file_${Date.now()}.${ext}`;

  const objectPath = `groups/${groupId}/posts/${postId}/${safeName}`;
  const storageRef = ref(storage, objectPath);

  await new Promise<void>((resolve, reject) => {
    const task = uploadBytesResumable(storageRef, blob, { contentType });
    task.on("state_changed", undefined, reject, () => resolve());
  });

  const url = await getDownloadURL(storageRef);

  return {
    name: safeName,
    url,
    contentType,
    size: (blob as any).size ?? 0,
  };
}

/** Create a group post with optional file attachments */
export async function createGroupPost(
  groupId: ID,
  author: { uid: UID; name: string },
  text: string,
  files: GroupLocalFile[] = []
): Promise<GroupPostDoc> {
  const clean = (text ?? "").trim();

  if (!clean && (!files || files.length === 0)) {
    throw new Error("Post text or attachment required");
  }

  const base: Omit<GroupPostDoc, "id"> = {
    authorId: author.uid,
    authorName: author.name,
    text: clean,
    likeCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const pref = await addDoc(postsCol(groupId), base as any);

  const attachments: GroupPostDoc["attachments"] = [];

  for (const f of files) {
    try {
      const att = await uploadGroupPostAttachment(groupId, pref.id as ID, f);
      attachments.push(att as any);
    } catch (err) {
      console.warn("Failed to upload group post attachment", err);
    }
  }

  if (attachments.length) {
    await updateDoc(pref, {
      attachments,
      updatedAt: serverTimestamp(),
    } as any);
  }

  const snap = await getDoc(pref);
  return { id: snap.id as ID, ...(snap.data() as any) } as GroupPostDoc;
}

/** Delete a group post (author or managers/owner), including attachments + likes */
export async function deleteGroupPost(groupId: ID, postId: ID, actorUid: UID) {
  const pref = doc(db, "groups", groupId, "posts", postId);
  const snap = await getDoc(pref);
  if (!snap.exists()) return;

  const data = snap.data() as GroupPostDoc;
  const g = await getGroupOrThrow(groupId);

  if (data.authorId !== actorUid && !canManage(g, actorUid)) {
    throw new Error("Not allowed");
  }

  const folderRef = ref(storage, `groups/${groupId}/posts/${postId}`);
  try {
    const all = await listAll(folderRef);
    await Promise.all(all.items.map((it) => deleteObject(it)));
  } catch {
    // ignore
  }

  const likesRef = collection(db, "groups", groupId, "posts", postId, "likes");
  const likesSnap = await getDocs(likesRef);
  await Promise.all(likesSnap.docs.map((d) => deleteDoc(d.ref)));

  await deleteDoc(pref);
}

/** Is this group post liked by this user? (checks groups/{g}/posts/{p}/likes/{uid}) */
export async function isGroupPostLiked(groupId: ID, uid: UID, postId: ID): Promise<boolean> {
  const likeRef = doc(db, "groups", groupId, "posts", postId, "likes", uid);
  const snap = await getDoc(likeRef);
  return snap.exists();
}

export async function likeGroupPost(groupId: ID, uid: UID, postId: ID) {
  const postRef = doc(db, "groups", groupId, "posts", postId);
  await updateDoc(postRef, {
    likeCount: increment(1) as any,
    updatedAt: serverTimestamp(),
  });

  const likeRef = doc(db, "groups", groupId, "posts", postId, "likes", uid);
  await setDoc(likeRef, {
    uid,
    createdAt: serverTimestamp(),
  } as any);
}

export async function unlikeGroupPost(groupId: ID, uid: UID, postId: ID) {
  const postRef = doc(db, "groups", groupId, "posts", postId);
  await updateDoc(postRef, {
    likeCount: increment(-1) as any,
    updatedAt: serverTimestamp(),
  });

  const likeRef = doc(db, "groups", groupId, "posts", postId, "likes", uid);
  await deleteDoc(likeRef);
}

/* ---------------- project links ---------------- */

export function listenProjectLinksAll(groupId: ID, cb: (l: GroupProjectLinkDoc[]) => void) {
  const q = query(projectLinksCol(groupId), orderBy("assignedAt", "desc" as any));
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as GroupProjectLinkDoc[]);
  });
}

export function listenProjectLinksForUser(groupId: ID, uid: UID, cb: (l: GroupProjectLinkDoc[]) => void) {
  const q = query(
    projectLinksCol(groupId),
    where("visibleTo", "array-contains", uid as any),
    orderBy("assignedAt", "desc" as any)
  );
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as GroupProjectLinkDoc[]);
  });
}

export async function createGroupProjectLink(
  groupId: ID,
  actorUid: UID,
  data: { projectId: ID; projectName: string; assignedTo: UID[]; completion?: number }
) {
  const g = await getGroupOrThrow(groupId);
  if (!canManage(g, actorUid)) throw new Error("Only owner/managers can assign projects");

  const assignedTo = Array.from(new Set((data.assignedTo ?? []).filter(Boolean)));
  if (!assignedTo.length) throw new Error("Assign to at least one member");

  const visibleTo = Array.from(new Set([...assignedTo, actorUid]));

  // ✅ auto-join users to the project
  await addMembersToProject(data.projectId, assignedTo);

  // ✅ ensure project is tied to this group (so group managers can manage/delete it)
  await ensureProjectGroupId(data.projectId, groupId);

  await addDoc(projectLinksCol(groupId), {
    groupId,
    projectId: data.projectId,
    projectName: data.projectName || "Project",
    createdBy: actorUid,
    assignedTo,
    visibleTo,
    completion: typeof data.completion === "number" ? data.completion : 0,
    assignedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  } satisfies Partial<GroupProjectLinkDoc>);
}

/**
 * ✅ Create a project inside a group:
 * - projectId generated (addDoc)
 * - assigned users become members automatically
 * - creator (owner/manager) can manage as owner/admin without being a member unless they assign themselves
 */
export async function createGroupProject(
  groupId: ID,
  actorUid: UID,
  data: {
    name: string;
    description?: string | null;
    assignedTo: UID[];
    includeMe?: boolean; // optional: if true, add actorUid into members
  }
): Promise<ID> {
  const g = await getGroupOrThrow(groupId);
  if (!canManage(g, actorUid)) throw new Error("Only owner/managers can create projects");

  const name = (data.name ?? "").trim();
  if (!name) throw new Error("Project title required");

  const assigned = Array.from(new Set((data.assignedTo ?? []).filter(Boolean)));
  if (!assigned.length) throw new Error("Assign to at least one member");

  const members = data.includeMe ? Array.from(new Set([...assigned, actorUid])) : assigned;

  // project ownerId = actorUid, but members don't have to include actorUid
  const projectId = await createProject(actorUid, {
    name,
    description: data.description?.trim() || null,
    visibility: "private",
    members,
    admins: [actorUid], // creator can manage even if not in members
    groupId,
  });

  // create the group link used by the group Projects tab
  await createGroupProjectLink(groupId, actorUid, {
    projectId: projectId as any,
    projectName: name,
    assignedTo: members,
    completion: 0,
  });

  return projectId as any;
}

/** Create a group + add owner membership doc */
export async function createGroup(
  ownerUid: UID,
  data: { title: string; description?: string | null; visibility?: GroupVisibility }
): Promise<ID> {
  const title = (data.title ?? "").trim() || "New group";
  const description = (data.description ?? "").trim() || null;
  const visibility: GroupVisibility = data.visibility ?? "public";

  const refDoc = await addDoc(groupsCol, {
    title,
    description,
    visibility,
    ownerId: ownerUid,
    managerIds: [],
    memberCount: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  } satisfies Partial<GroupDoc>);

  await setDoc(memberRef(refDoc.id, ownerUid), {
    uid: ownerUid,
    role: "owner",
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  } as any);

  return refDoc.id;
}

export type UserGroupListItem = {
  id: ID;
  title: string;
  description?: string | null;
  visibility: GroupVisibility;
  role: GroupRole;
  updatedAtMs: number; // from membership updatedAt (for stable sorting)
};

export type UserGroupsPage = {
  items: UserGroupListItem[];
  cursor: any | null;
  hasMore: boolean;
};

/**
 * List groups for sidebar (membership-based).
 * Uses collectionGroup("members") where uid == current user, then hydrates group doc meta.
 * NOTE: In prod you may need an index for members(uid, updatedAt) on collectionGroup.
 */
export async function fetchUserGroupsPage(uid: UID, pageSize = 8, cursor: any | null = null): Promise<UserGroupsPage> {
  const base = [where("uid", "==", uid as any), orderBy("updatedAt", "desc" as any), limit(pageSize)] as any[];

  const cg = collectionGroup(db, "members");
  const q = cursor ? query(cg, ...base, startAfter(cursor)) : query(cg, ...base);

  const snap = await getDocs(q);
  const last = snap.docs[snap.docs.length - 1] ?? null;

  const memberships = snap.docs
    .map((d) => {
      const groupId = d.ref.parent.parent?.id ?? null; // groups/{groupId}/members/{uid}
      const data = d.data() as any;
      return {
        groupId,
        role: (data.role ?? "member") as GroupRole,
        updatedAtMs: data.updatedAt?.toDate?.().getTime?.() ?? 0,
      };
    })
    .filter((m) => !!m.groupId) as { groupId: ID; role: GroupRole; updatedAtMs: number }[];

  const uniqueGroupIds = Array.from(new Set(memberships.map((m) => m.groupId)));
  const groupSnaps = await Promise.all(uniqueGroupIds.map((id) => getDoc(groupRef(id))));
  const groupMap = new Map<ID, GroupDoc>();
  groupSnaps.forEach((s) => {
    if (s.exists()) groupMap.set(s.id as any, { id: s.id as any, ...(s.data() as any) } as GroupDoc);
  });

  const items: UserGroupListItem[] = memberships
    .map((m) => {
      const g = groupMap.get(m.groupId);
      if (!g) return null;
      return {
        id: g.id,
        title: g.title,
        description: g.description ?? null,
        visibility: g.visibility,
        role: m.role,
        updatedAtMs: m.updatedAtMs,
      };
    })
    .filter(Boolean) as UserGroupListItem[];

  return { items, cursor: last, hasMore: !!last && snap.docs.length === pageSize };
}

export type MyJoinRequestListItem = {
  groupId: ID;
  uid: UID;
  status: "pending";
  createdAt?: any;
  updatedAt?: any;
  groupTitle?: string;
  groupDescription?: string | null;
  groupVisibility?: "public" | "private";
  groupUpdatedAtMs?: number;
  requestedAtMs: number;
};

/**
 * Listen to ALL my pending join requests across all groups.
 * Uses collectionGroup("joinRequests") where uid==me and status=="pending".
 *
 * NOTE: You may need an index in prod for:
 * collectionGroup joinRequests: (uid asc, status asc, createdAt desc)
 */
export function listenMyPendingJoinRequests(uid: UID, cb: (items: MyJoinRequestListItem[]) => void) {
  const cg = collectionGroup(db, "joinRequests");
  const q = query(
    cg,
    where("uid", "==", uid as any),
    where("status", "==", "pending" as any),
    orderBy("createdAt", "desc" as any)
  );

  return onSnapshot(q, async (snap) => {
    // Map requests -> groupId
    const reqs = snap.docs
      .map((d) => {
        const groupId = d.ref.parent.parent?.id ?? null; // groups/{groupId}/joinRequests/{uid}
        const data = d.data() as any as GroupJoinRequestDoc;
        const requestedAtMs = data.createdAt?.toDate?.().getTime?.() ?? 0;
        return groupId
          ? ({
              groupId: groupId as any,
              uid: data.uid as any,
              status: "pending" as const,
              createdAt: data.createdAt,
              updatedAt: data.updatedAt,
              requestedAtMs,
            } satisfies MyJoinRequestListItem)
          : null;
      })
      .filter(Boolean) as MyJoinRequestListItem[];

    // Hydrate group meta (title/visibility/updatedAt) so UI can display proper names
    const uniqueGroupIds = Array.from(new Set(reqs.map((r) => r.groupId)));
    const groupSnaps = await Promise.all(uniqueGroupIds.map((id) => getDoc(groupRef(id))));
    const groupMap = new Map<ID, GroupDoc>();
    groupSnaps.forEach((s) => {
      if (s.exists()) groupMap.set(s.id as any, { id: s.id as any, ...(s.data() as any) } as GroupDoc);
    });

    const items = reqs
      .map((r) => {
        const g = groupMap.get(r.groupId);
        return {
          ...r,
          groupTitle: g?.title ?? "Group",
          groupDescription: g?.description ?? null,
          groupVisibility: (g as any)?.visibility ?? "private",
          groupUpdatedAtMs: (g as any)?.updatedAt?.toDate?.().getTime?.() ?? 0,
        };
      })
      // stable ordering: newest request first
      .sort((a, b) => (b.requestedAtMs ?? 0) - (a.requestedAtMs ?? 0));

    cb(items);
  });
}