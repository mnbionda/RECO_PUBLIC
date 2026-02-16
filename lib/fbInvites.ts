// lib/fbInvites.ts
import {
  addDoc,
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import type { ID, UID } from "../types/firestore";
import { db } from "./firebase";

export type InviteStatus = "pending" | "accepted" | "declined" | "cancelled";

export type ProjectInvite = {
  id: string;
  type: "project";
  projectId: ID;
  projectName?: string | null;
  toEmail: string;
  fromUid: UID;
  status: InviteStatus;
  createdAt?: any;
  updatedAt?: any;
  acceptedBy?: UID | null;
};

const invitesCol = collection(db, "invites");

export async function sendProjectInvite(
  projectId: ID,
  projectName: string,
  fromUid: UID,
  toEmail: string
) {
  const email = toEmail.trim().toLowerCase();
  if (!email) throw new Error("Email required");
  await addDoc(invitesCol, {
    type: "project",
    projectId,
    projectName: projectName || null,
    toEmail: email,
    fromUid,
    status: "pending",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  } as Partial<ProjectInvite>);
}

export async function fetchInvitesForEmail(email: string): Promise<ProjectInvite[]> {
  const q = query(
    invitesCol,
    where("type", "==", "project" as any),
    where("toEmail", "==", email.toLowerCase()),
    where("status", "==", "pending" as any),
    orderBy("createdAt", "desc" as any)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as ProjectInvite[];
}

export async function fetchProjectInvites(projectId: ID): Promise<ProjectInvite[]> {
  const q = query(
    invitesCol,
    where("type", "==", "project" as any),
    where("projectId", "==", projectId),
    where("status", "==", "pending" as any),
    orderBy("createdAt", "desc" as any)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as ProjectInvite[];
}

export async function acceptProjectInvite(inviteId: ID, uid: UID) {
  const ref = doc(invitesCol, inviteId);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error("Invite not found");
  const inv = snap.data() as ProjectInvite;
  if (inv.status !== "pending") throw new Error("Invite is not pending");

  const projRef = doc(db, "projects", inv.projectId);
  const projSnap = await getDoc(projRef);
  if (!projSnap.exists()) throw new Error("Project not found");
  const proj = projSnap.data() as any;

  // Determine if this is the first time adding another member (besides owner)
  const members: UID[] = proj.members || [];
  const hadOnlyOwner = members.length <= 1;

  // 1) Add member to project
  await updateDoc(projRef, { members: arrayUnion(uid) as any, updatedAt: serverTimestamp() });

  // 2) If this is the first member being added, ensure all completed tasks are assigned to owner
  if (hadOnlyOwner) {
    const tasksCol = collection(db, "projects", inv.projectId, "tasks");
    const tsSnap = await getDocs(tasksCol);
    const batch = writeBatch(db);
    tsSnap.docs.forEach((d) => {
      const t = d.data() as any;
      if (t.completed === true && !t.assigneeId) {
        batch.update(d.ref, {
          assigneeId: proj.ownerId ?? null,
          updatedAt: serverTimestamp(),
        });
      }
    });
    await batch.commit();
  }

  // 3) Mark invite accepted
  await updateDoc(ref, {
    status: "accepted",
    acceptedBy: uid,
    updatedAt: serverTimestamp(),
  });

  return inv.projectId;
}

/** NEW: cancel a pending invite (owner or inviter only) */
export async function cancelProjectInvite(inviteId: ID, actorUid: UID) {
  const ref = doc(invitesCol, inviteId);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error("Invite not found");
  const inv = snap.data() as ProjectInvite;
  if (inv.status !== "pending") throw new Error("Invite is not pending");

  // Load project to check owner
  const projRef = doc(db, "projects", inv.projectId);
  const projSnap = await getDoc(projRef);
  if (!projSnap.exists()) throw new Error("Project not found");
  const proj = projSnap.data() as any;

  if (inv.fromUid !== actorUid && proj.ownerId !== actorUid) {
    throw new Error("Only the project owner or the inviter can cancel this invite");
  }

  await updateDoc(ref, {
    status: "cancelled",
    updatedAt: serverTimestamp(),
  });
}

export async function declineProjectInvite(inviteId: ID) {
  const ref = doc(invitesCol, inviteId);
  await updateDoc(ref, { status: "declined", updatedAt: serverTimestamp() });
}
