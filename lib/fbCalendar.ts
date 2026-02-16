// lib/fbCalendar.ts
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import type { ID, UID } from "../types/firestore";
import { db } from "./firebase";

export type CalendarTaskDoc = {
  id: ID;
  ownerUid: UID;
  title: string;
  projectName?: string | null;  // free text label shown in calendar
  dueAt: any;                   // Firestore Timestamp
  createdAt?: any;
  updatedAt?: any;
};

const calCol = () => collection(db, "calendarTasks");

export function listenMyCalendarTasks(uid: UID, cb: (items: CalendarTaskDoc[]) => void) {
  const q = query(
    calCol(),
    where("ownerUid", "==", uid as any),
    orderBy("dueAt", "asc" as any)
  );
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id as any, ...(d.data() as any) })) as CalendarTaskDoc[]);
  });
}

export async function createCalendarTask(uid: UID, data: { title: string; projectName?: string | null; dueAt: Date }) {
  const cleanTitle = (data.title ?? "").trim();
  if (!cleanTitle) throw new Error("Title required");
  if (!(data.dueAt instanceof Date) || isNaN(data.dueAt.getTime())) throw new Error("Due date required");

  const ref = await addDoc(calCol(), {
    ownerUid: uid,
    title: cleanTitle,
    projectName: data.projectName?.trim() || null,
    dueAt: data.dueAt, // Firestore SDK will store as Timestamp
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  } as any);

  return ref.id as any as ID;
}

export async function updateCalendarTask(taskId: ID, patch: Partial<{ title: string; projectName: string | null; dueAt: Date | null }>) {
  await updateDoc(doc(db, "calendarTasks", taskId), {
    ...patch,
    updatedAt: serverTimestamp(),
  } as any);
}

export async function deleteCalendarTask(taskId: ID) {
  await deleteDoc(doc(db, "calendarTasks", taskId));
}
