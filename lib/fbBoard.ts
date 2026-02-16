// lib/fbBoard.ts
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import type { ColumnDoc, ID, ProjectDoc, TaskDoc, UID, Visibility } from "../types/firestore";
import { db } from "./firebase";

/** Collection/Doc helpers */
const projectsCol = collection(db, "projects");
const projectDoc = (projectId: ID) => doc(db, "projects", projectId);
const columnsCol = (projectId: ID) => collection(db, "projects", projectId, "columns");
const tasksCol = (projectId: ID) => collection(db, "projects", projectId, "tasks");

const groupsDoc = (groupId: ID) => doc(db, "groups", groupId);
const groupProjectLinksCol = (groupId: ID) => collection(db, "groups", groupId, "projectLinks");

/** ---------------------------
 *  Projects list
 *  --------------------------*/
export type ProjectsPage = {
  items: ProjectDoc[];
  cursor: any | null;
  hasMore: boolean;
};

export async function fetchUserProjectsPage(
  uid: UID,
  pageSize = 5,
  cursor: any | null = null
): Promise<ProjectsPage> {
  const base = [
    where("members", "array-contains", uid as any),
    orderBy("updatedAt", "desc" as any),
    limit(pageSize),
  ] as any[];

  const q = cursor ? query(projectsCol, ...base, startAfter(cursor)) : query(projectsCol, ...base);

  const snap = await getDocs(q);
  const items: ProjectDoc[] = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
  const last = snap.docs[snap.docs.length - 1] ?? null;
  return { items, cursor: last, hasMore: !!last && snap.docs.length === pageSize };
}

/** Realtime single project meta */
export function listenProject(projectId: ID, cb: (p: ProjectDoc | null) => void) {
  return onSnapshot(projectDoc(projectId), (d) => {
    cb(d.exists() ? ({ id: d.id, ...(d.data() as any) } as any) : null);
  });
}

/** ---------------------------
 *  Board listeners (columns + tasks)
 *  --------------------------*/
export function listenColumns(projectId: ID, cb: (cols: ColumnDoc[]) => void) {
  const q = query(columnsCol(projectId), orderBy("order", "asc" as any));
  return onSnapshot(q, (snap) => {
    const cols = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as ColumnDoc[];
    cb(cols);
  });
}

export function listenTasks(projectId: ID, cb: (tasks: TaskDoc[]) => void) {
  const q = query(tasksCol(projectId), orderBy("order", "asc" as any));
  return onSnapshot(q, (snap) => {
    const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as TaskDoc[];
    cb(items);
  });
}

/** ---------------------------
 *  Board mutations
 *  --------------------------*/
export async function addColumn(projectId: ID, title: string) {
  const now = Date.now();
  const docRef = doc(columnsCol(projectId));
  await setDoc(docRef, {
    title: title || "New Group",
    order: now,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await updateDoc(projectDoc(projectId), { updatedAt: serverTimestamp() });
  return docRef.id;
}

export async function renameColumn(projectId: ID, columnId: ID, title: string) {
  await updateDoc(doc(columnsCol(projectId), columnId), {
    title,
    updatedAt: serverTimestamp(),
  });
}

export async function moveColumnLeftRight(projectId: ID, columnId: ID, dir: "left" | "right") {
  const colsSnap = await getDocs(query(columnsCol(projectId), orderBy("order", "asc" as any)));
  const cols = colsSnap.docs.map((d) => ({ id: d.id, order: (d.data() as any).order as number }));
  const idx = cols.findIndex((c) => c.id === columnId);
  if (idx < 0) return;
  const j = dir === "left" ? Math.max(0, idx - 1) : Math.min(cols.length - 1, idx + 1);
  if (j === idx) return;
  const batch = writeBatch(db);
  batch.update(doc(columnsCol(projectId), cols[idx].id), {
    order: cols[j].order,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(columnsCol(projectId), cols[j].id), {
    order: cols[idx].order,
    updatedAt: serverTimestamp(),
  });
  await batch.commit();
}

export async function deleteColumnCascade(projectId: ID, columnId: ID) {
  const batch = writeBatch(db);
  const tasksSnap = await getDocs(query(tasksCol(projectId), where("columnId", "==", columnId)));
  tasksSnap.forEach((d) => batch.delete(d.ref));
  batch.delete(doc(columnsCol(projectId), columnId));
  await batch.commit();
}

export async function addTask(projectId: ID, columnId: ID, uid: UID, title: string) {
  const now = -Date.now();
  await addDoc(tasksCol(projectId), {
    title: title || "Untitled Task",
    columnId,
    order: now,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdBy: uid,
    assigneeId: null,
    completed: false,
    completedAt: null,
    completedBy: null,
  } as Partial<TaskDoc>);
  await updateDoc(projectDoc(projectId), { updatedAt: serverTimestamp() });
}

export async function updateTask(projectId: ID, taskId: ID, patch: Partial<TaskDoc>) {
  await updateDoc(doc(tasksCol(projectId), taskId), { ...patch, updatedAt: serverTimestamp() });
}

export async function moveTaskToColumn(projectId: ID, taskId: ID, toColumnId: ID) {
  await updateDoc(doc(tasksCol(projectId), taskId), {
    columnId: toColumnId,
    order: -Date.now(),
    updatedAt: serverTimestamp(),
  });
}

export async function deleteTask(projectId: ID, taskId: ID) {
  await deleteDoc(doc(tasksCol(projectId), taskId));
}

/** NEW: set assignee */
export async function setTaskAssignee(projectId: ID, taskId: ID, assigneeId: UID | null) {
  await updateDoc(doc(tasksCol(projectId), taskId), {
    assigneeId: assigneeId ?? null,
    updatedAt: serverTimestamp(),
  });
}

/** NEW: toggle completed */
export async function setTaskCompleted(projectId: ID, taskId: ID, completed: boolean, actorUid: UID) {
  await updateDoc(doc(tasksCol(projectId), taskId), {
    completed,
    completedAt: completed ? serverTimestamp() : null,
    completedBy: completed ? actorUid : null,
    updatedAt: serverTimestamp(),
  });
}

/** ---------------------------
 *  Projects
 *  --------------------------*/

function isProjectAdmin(p: ProjectDoc, uid: UID) {
  return p.ownerId === uid || (p.admins ?? []).includes(uid);
}

/** Group owner/manager should be able to manage/delete group projects even if not a member */
async function isGroupManagerOrOwner(groupId: ID, uid: UID): Promise<boolean> {
  const gs = await getDoc(groupsDoc(groupId));
  if (!gs.exists()) return false;
  const g = gs.data() as any;
  return g.ownerId === uid || Array.isArray(g.managerIds) && g.managerIds.includes(uid);
}

export async function createProject(
  uid: UID,
  data: {
    name: string;
    description?: string | null;
    visibility?: Visibility;

    // NEW
    members?: UID[];          // if provided, use it (auto-join behavior)
    admins?: UID[];           // extra admins
    groupId?: ID | null;      // back-link to group
  }
): Promise<ID> {
  const { name, description = null, visibility = "private" } = data;

  const members = Array.isArray(data.members) ? Array.from(new Set(data.members.filter(Boolean))) : [uid];
  const admins = Array.isArray(data.admins) ? Array.from(new Set(data.admins.filter(Boolean))) : [];
  const groupId = data.groupId ?? null;

  const projRef = await addDoc(projectsCol, {
    name: name || "Untitled Project",
    description,
    members,
    ownerId: uid,
    visibility,
    admins,
    groupId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  } as Partial<ProjectDoc>);

  const batch = writeBatch(db);
  const defaults = ["To Do", "In Progress", "Complete"];
  defaults.forEach((title, i) => {
    const colRef = doc(columnsCol(projRef.id as any));
    batch.set(colRef, {
      title,
      order: (i + 1) * 100,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    } as Partial<ColumnDoc>);
  });
  await batch.commit();
  await updateDoc(projRef, { updatedAt: serverTimestamp() });
  return projRef.id as any;
}

export async function updateProjectMeta(
  uid: UID,
  projectId: ID,
  patch: Partial<Pick<ProjectDoc, "name" | "description" | "visibility">>
) {
  const snap = await getDoc(projectDoc(projectId));
  if (!snap.exists()) throw new Error("Project not found");
  const p = { id: snap.id as any, ...(snap.data() as any) } as ProjectDoc;

  // allow owner/admin; also allow group managers if project is tied to a group
  let allowed = isProjectAdmin(p, uid);
  if (!allowed && p.groupId) {
    allowed = await isGroupManagerOrOwner(p.groupId as any, uid);
  }
  if (!allowed) throw new Error("Not allowed");

  await updateDoc(projectDoc(projectId), { ...patch, updatedAt: serverTimestamp() } as any);
}

export async function deleteProject(uid: UID, projectId: ID) {
  const snap = await getDoc(projectDoc(projectId));
  if (!snap.exists()) return;
  const p = { id: snap.id as any, ...(snap.data() as any) } as ProjectDoc;

  // allow owner/admin; also allow group managers if project is tied to a group
  let allowed = isProjectAdmin(p, uid);
  if (!allowed && p.groupId) {
    allowed = await isGroupManagerOrOwner(p.groupId as any, uid);
  }
  if (!allowed) throw new Error("Not allowed to delete this project");

  // 1) delete board subcollections
  const batch = writeBatch(db);
  const colsSnap = await getDocs(columnsCol(projectId));
  colsSnap.forEach((d) => batch.delete(d.ref));
  const tasksSnap = await getDocs(tasksCol(projectId));
  tasksSnap.forEach((d) => batch.delete(d.ref));
  await batch.commit();

  // 2) ✅ if group-linked, delete group projectLinks pointing at this project
  if (p.groupId) {
    const linksSnap = await getDocs(
      query(groupProjectLinksCol(p.groupId as any), where("projectId", "==", projectId as any))
    );

    if (!linksSnap.empty) {
      const batch2 = writeBatch(db);
      linksSnap.forEach((d) => batch2.delete(d.ref));
      await batch2.commit();
    }
  }

  // 3) delete project doc itself
  await deleteDoc(projectDoc(projectId));
}

/** NEW: owner/admin kicks another member */
export async function removeProjectMember(actorUid: UID, projectId: ID, memberUid: UID) {
  const snap = await getDoc(projectDoc(projectId));
  if (!snap.exists()) return;
  const p = { id: snap.id as any, ...(snap.data() as any) } as ProjectDoc;

  // allow owner/admin; also allow group managers if project is tied to a group
  let allowed = isProjectAdmin(p, actorUid);
  if (!allowed && p.groupId) {
    allowed = await isGroupManagerOrOwner(p.groupId as any, actorUid);
  }
  if (!allowed) throw new Error("Not allowed");

  if (memberUid === p.ownerId) throw new Error("Owner cannot be removed");

  await updateDoc(projectDoc(projectId), {
    members: arrayRemove(memberUid) as any,
    updatedAt: serverTimestamp(),
  });
}

export async function leaveProject(uid: UID, projectId: ID) {
  const snap = await getDoc(projectDoc(projectId));
  if (!snap.exists()) return;
  const p = snap.data() as ProjectDoc;
  if (p.ownerId === uid) throw new Error("Owner cannot leave. Transfer or delete the project.");
  await updateDoc(projectDoc(projectId), {
    members: arrayRemove(uid) as any,
    updatedAt: serverTimestamp(),
  });
}

/** Helper used by groups: add members in bulk */
export async function addMembersToProject(projectId: ID, uids: UID[]) {
  const clean = Array.from(new Set((uids ?? []).filter(Boolean)));
  if (!clean.length) return;
  await updateDoc(projectDoc(projectId), {
    members: arrayUnion(...(clean as any)) as any,
    updatedAt: serverTimestamp(),
  });
}

/** Helper used by groups: ensure groupId is set */
export async function ensureProjectGroupId(projectId: ID, groupId: ID) {
  const snap = await getDoc(projectDoc(projectId));
  if (!snap.exists()) return;
  const p = snap.data() as any;
  if (p.groupId) return;
  await updateDoc(projectDoc(projectId), { groupId, updatedAt: serverTimestamp() });
}
