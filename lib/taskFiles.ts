// lib/taskFiles.ts
import { addDoc, collection, deleteDoc, doc, getDocs, serverTimestamp } from "firebase/firestore";
import { getDownloadURL, ref, uploadBytesResumable } from "firebase/storage";
import type { ID, TaskAttachmentDoc, UID } from "../types/firestore";
import { db, storage } from "./firebase";

export type LocalFile = { uri: string; name?: string | null; mime?: string | null };

/**
 * Task-level attachments
 */
export async function listTaskAttachments(projectId: ID, taskId: ID): Promise<TaskAttachmentDoc[]> {
  const col = collection(db, "projects", projectId, "tasks", taskId, "attachments");
  const snap = await getDocs(col);
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as TaskAttachmentDoc[];
}

export async function uploadTaskAttachment(
  projectId: ID,
  taskId: ID,
  file: LocalFile,
  uploader: UID
): Promise<TaskAttachmentDoc> {
  const resp = await fetch(file.uri);
  const blob = await resp.blob();

  const contentType = file.mime || (blob as any).type || "application/octet-stream";
  const ext =
    contentType === "image/png" ? "png" :
    contentType === "image/jpeg" ? "jpg" :
    contentType === "image/webp" ? "webp" :
    contentType === "application/pdf" ? "pdf" : "bin";

  const safeName = (file.name?.replace(/[^\w.\-]/g, "_") || `file_${Date.now()}.${ext}`);
  const objectPath = `projects/${projectId}/tasks/${taskId}/${safeName}`;
  const sref = ref(storage, objectPath);

  await new Promise<void>((resolve, reject) => {
    const task = uploadBytesResumable(sref, blob, { contentType });
    task.on("state_changed", undefined, reject, () => resolve());
  });

  const url = await getDownloadURL(sref);
  const meta: Omit<TaskAttachmentDoc, "id"> = {
    name: safeName,
    url,
    contentType,
    size: (blob as any).size ?? 0,
    uploadedBy: uploader,
    createdAt: serverTimestamp(),
  };

  const docRef = await addDoc(
    collection(db, "projects", projectId, "tasks", taskId, "attachments"),
    meta as any
  );
  return { id: docRef.id, ...(meta as any) } as TaskAttachmentDoc;
}

export async function deleteTaskAttachment(projectId: ID, taskId: ID, attachId: ID) {
  // Note: We only delete Firestore doc here; the emulator/prod Storage path can be GC'd or left (optional).
  await deleteDoc(doc(db, "projects", projectId, "tasks", taskId, "attachments", attachId));
}

/**
 * Project-level files (not tied to a specific task)
 */

export async function listProjectFiles(projectId: ID): Promise<TaskAttachmentDoc[]> {
  const col = collection(db, "projects", projectId, "files");
  const snap = await getDocs(col);
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as TaskAttachmentDoc[];
}

export async function uploadProjectFile(
  projectId: ID,
  file: LocalFile,
  uploader: UID
): Promise<TaskAttachmentDoc> {
  const resp = await fetch(file.uri);
  const blob = await resp.blob();

  const contentType = file.mime || (blob as any).type || "application/octet-stream";
  const ext =
    contentType === "image/png" ? "png" :
    contentType === "image/jpeg" ? "jpg" :
    contentType === "image/webp" ? "webp" :
    contentType === "application/pdf" ? "pdf" : "bin";

  const safeName = (file.name?.replace(/[^\w.\-]/g, "_") || `file_${Date.now()}.${ext}`);
  const objectPath = `projects/${projectId}/files/${safeName}`;
  const sref = ref(storage, objectPath);

  await new Promise<void>((resolve, reject) => {
    const task = uploadBytesResumable(sref, blob, { contentType });
    task.on("state_changed", undefined, reject, () => resolve());
  });

  const url = await getDownloadURL(sref);
  const meta: Omit<TaskAttachmentDoc, "id"> = {
    name: safeName,
    url,
    contentType,
    size: (blob as any).size ?? 0,
    uploadedBy: uploader,
    createdAt: serverTimestamp(),
  };

  const docRef = await addDoc(collection(db, "projects", projectId, "files"), meta as any);
  return { id: docRef.id, ...(meta as any) } as TaskAttachmentDoc;
}

/** Delete a project-level file entry (Firestore doc). */
export async function deleteProjectFile(projectId: ID, attachId: ID) {
  // As with task attachments, we only delete the Firestore doc; Storage object can be GC'd by a job if desired.
  await deleteDoc(doc(db, "projects", projectId, "files", attachId));
}
