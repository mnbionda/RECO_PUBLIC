// lib/services/posts.ts
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  Timestamp,
  updateDoc,
  where
} from "firebase/firestore";
import {
  deleteObject,
  getDownloadURL,
  listAll,
  ref,
  uploadBytesResumable,
} from "firebase/storage";
import { db, storage } from "../firebase";

export type Attachment = {
  name: string;
  url: string;
  contentType: string;
  size: number;
};

export type PostDoc = {
  id: string;
  authorId: string;
  text: string;
  createdAt: any; // Timestamp
  updatedAt?: any;
  attachments?: Attachment[];
  projectId?: string | null;
  likeCount?: number;
};

export type LocalFile = {
  uri: string;            // local URI from ImagePicker/DocumentPicker
  name?: string | null;   // original filename if available
  mime?: string | null;   // content type if available
};

export type PostsPage = {
  items: PostDoc[];
  cursor: any | null;
  hasMore: boolean;
};

/** Create a post, upload attachments (if any), then patch the doc with attachments */
export async function createPost(
  authorId: string,
  data: { text: string; projectId?: string | null },
  files: LocalFile[] = []
): Promise<PostDoc> {
  const base = {
    authorId,
    text: data.text || "",
    projectId: data.projectId ?? null,
    likeCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    attachments: [] as Attachment[],
  };

  const refDoc = await addDoc(collection(db, "posts"), base as any);

  // Upload files (sequential keeps it simple + shows progress in UI if you want)
  const attachments: Attachment[] = [];
  for (const f of files) {
    const att = await uploadAttachment(authorId, refDoc.id, f);
    if (att) attachments.push(att);
  }

  // Patch doc with attachments if any
  if (attachments.length) {
    await updateDoc(refDoc, { attachments, updatedAt: serverTimestamp() });
  }

  const snap = await getDoc(refDoc);
  return { id: snap.id, ...(snap.data() as any) } as PostDoc;
}

/** Upload a single file into Storage under posts/{postId}/{filename} */
export async function uploadAttachment(
  authorId: string,
  postId: string,
  file: LocalFile
): Promise<Attachment | null> {
  // Convert local URI -> Blob
  const resp = await fetch(file.uri);
  const blob = await resp.blob();

  const contentType = file.mime || blob.type || "application/octet-stream";

  // crude ext map from mime
  const ext =
    contentType === "image/png" ? "png" :
    contentType === "image/jpeg" ? "jpg" :
    contentType === "image/webp" ? "webp" :
    contentType === "image/gif" ? "gif" :
    contentType === "application/pdf" ? "pdf" :
    "bin";

  const safeName =
    (file.name?.replace(/[^\w.\-]/g, "_") || `file_${Date.now()}.${ext}`);

  const objectPath = `posts/${postId}/${safeName}`;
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

/** Delete a post you own: deletes Storage files under posts/{postId} then the doc (and its likes subcollection). */
export async function deletePost(postId: string, requesterUid: string): Promise<void> {
  const postRef = doc(db, "posts", postId);
  const snap = await getDoc(postRef);
  if (!snap.exists()) return;

  const data = snap.data() as any;
  if (data.authorId !== requesterUid) {
    throw new Error("Only the author can delete this post.");
  }

  // Delete attachments in Storage
  const folderRef = ref(storage, `posts/${postId}`);
  try {
    const all = await listAll(folderRef);
    await Promise.all(all.items.map((it) => deleteObject(it)));
  } catch {
    // ignore if folder doesn't exist (no attachments)
  }

  // Delete likes subcollection (best-effort)
  const likesRef = collection(db, "posts", postId, "likes");
  const likeDocs = await getDocs(likesRef);
  await Promise.all(likeDocs.docs.map((d) => deleteDoc(d.ref)));

  // Finally delete the post doc
  await deleteDoc(postRef);
}

/** Page through posts authored by user */
export async function fetchUserPostsPage(
  uid: string,
  pageSize = 5,
  cursor: any | null = null
) {
  const base = [
    where("authorId", "==", uid),
    orderBy("createdAt", "desc" as any),
    limit(pageSize),
  ] as any[];

  const q = cursor
    ? query(collection(db, "posts"), ...base, startAfter(cursor))
    : query(collection(db, "posts"), ...base);

  const snap = await getDocs(q);
  const items: PostDoc[] = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
  const last = snap.docs[snap.docs.length - 1] ?? null;
  return { items, cursor: last, hasMore: !!last && snap.docs.length === pageSize };
}

/** Likes */
export async function isPostLiked(uid: string, postId: string): Promise<boolean> {
  const likeRef = doc(db, "users", uid, "likes", postId);
  const snap = await getDoc(likeRef);
  return snap.exists();
}

export async function likePost(uid: string, postId: string) {
  // write like under user
  await updateDocCount(postId, 1);
  await addDocIfMissing(doc(db, "users", uid, "likes", postId), { postId, createdAt: serverTimestamp() });

  // mirror like under post (for admin tools / analytics)
  await addDocIfMissing(doc(db, "posts", postId, "likes", uid), { uid, createdAt: serverTimestamp() });
}

export async function unlikePost(uid: string, postId: string) {
  await updateDocCount(postId, -1);

  // delete mirrors
  await safeDelete(doc(db, "users", uid, "likes", postId));
  await safeDelete(doc(db, "posts", postId, "likes", uid));
}

async function updateDocCount(postId: string, delta: 1 | -1) {
  const refDoc = doc(db, "posts", postId);
  await updateDoc(refDoc, { likeCount: increment(delta), updatedAt: serverTimestamp() });
}

async function addDocIfMissing(refDoc: any, data: any) {
  const snap = await getDoc(refDoc);
  if (!snap.exists()) {
    // @ts-ignore
    await (await import("firebase/firestore")).setDoc(refDoc, data);
  }
}

async function safeDelete(refDoc: any) {
  const snap = await getDoc(refDoc);
  if (snap.exists()) await deleteDoc(refDoc);
}





/** Global feed: newest posts across all users */
export async function fetchPostsPage(
  pageSize = 10,
  cursor: any | null = null
): Promise<PostsPage> {
  const base: any[] = [orderBy("createdAt", "desc"), limit(pageSize)];

  const q = cursor
    ? query(collection(db, "posts"), ...base, startAfter(cursor))
    : query(collection(db, "posts"), ...base);

  const snap = await getDocs(q);
  const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as PostDoc[];
  const last = snap.docs[snap.docs.length - 1] ?? null;

  return {
    items,
    cursor: last,
    hasMore: !!last && snap.docs.length === pageSize,
  };
}

/**
 * Temporary trending: highest likeCount first.
 * (We'll replace with your week-bucket algorithm next part.)
 */
export async function fetchTrendingPostsPage(
  pageSize = 10,
  cursor: any | null = null
): Promise<PostsPage> {
  // If you get an index error, create the composite index Firestore suggests.
  const base: any[] = [
    orderBy("likeCount", "desc"),
    orderBy("createdAt", "desc"),
    limit(pageSize),
  ];

  const q = cursor
    ? query(collection(db, "posts"), ...base, startAfter(cursor))
    : query(collection(db, "posts"), ...base);

  const snap = await getDocs(q);
  const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as PostDoc[];
  const last = snap.docs[snap.docs.length - 1] ?? null;

  return {
    items,
    cursor: last,
    hasMore: !!last && snap.docs.length === pageSize,
  };
}












function chunk<T>(arr: T[], size: number) {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/**
 * Following feed:
 * - reads users/{viewerUid}/following docs (each has {id})
 * - fetches posts where authorId in followingIds (Firestore "in" max 10 → chunk)
 * - cursor is a millisecond timestamp; we query createdAt <= cursorTime
 */
export async function fetchFollowingPostsPage(
  viewerUid: string,
  pageSize = 10,
  cursorTimeMs: number | null = null
): Promise<{ items: PostDoc[]; cursorTimeMs: number | null; hasMore: boolean }> {
  // 1) Get following IDs
  const follSnap = await getDocs(collection(db, "users", viewerUid, "following"));
  const followingIds = follSnap.docs
    .map((d) => (d.data() as any).id as string)
    .filter(Boolean);

  if (!followingIds.length) {
    return { items: [], cursorTimeMs: null, hasMore: false };
  }

  const chunks = chunk(followingIds, 10);

  // 2) Query posts per chunk; merge + sort
  const cutoff =
    cursorTimeMs != null ? Timestamp.fromMillis(cursorTimeMs) : null;

  const results: PostDoc[] = [];

  // We overfetch a bit per chunk to make merging effective
  const perChunk = Math.max(8, Math.ceil(pageSize / chunks.length) + 6);

  for (const ids of chunks) {
    const parts: any[] = [
      where("authorId", "in", ids),
      orderBy("createdAt", "desc"),
      limit(perChunk),
    ];

    if (cutoff) {
      // Firestore allows range filter on the same field you're ordering by.
      parts.unshift(where("createdAt", "<=", cutoff));
    }

    const q = query(collection(db, "posts"), ...parts);
    const snap = await getDocs(q);
    snap.docs.forEach((d) => {
      results.push({ id: d.id, ...(d.data() as any) } as PostDoc);
    });
  }

  // Dedup by id (since multiple queries)
  const dedupMap = new Map<string, PostDoc>();
  for (const p of results) dedupMap.set(p.id, p);
  const merged = Array.from(dedupMap.values()).sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));

  const items = merged.slice(0, pageSize);

  const last = items[items.length - 1];
  const nextCursorTimeMs = last ? toMs(last.createdAt) : cursorTimeMs;

  // Heuristic hasMore: if we got at least pageSize from the merge, assume more might exist.
  // (We refine on the client by stopping at 100 anyway.)
  const hasMore = merged.length > pageSize;

  return { items, cursorTimeMs: nextCursorTimeMs ?? null, hasMore };
}







const DAY_MS = 24 * 60 * 60 * 1000;

const toMs = (t: any): number =>
  t?.toDate ? t.toDate().getTime() : typeof t === "number" ? t : 0;

function sortWithinBucket(a: PostDoc, b: PostDoc) {
  const la = a.likeCount || 0;
  const lb = b.likeCount || 0;
  if (lb !== la) return lb - la;
  return toMs(b.createdAt) - toMs(a.createdAt);
}

function buildTrendingBuckets(posts: PostDoc[], maxOut: number) {
  if (!posts.length) return [];

  // Anchor on the newest post, NOT "now"
  const anchorMs = toMs(posts[0].createdAt);
  let bucketEnd = anchorMs;
  let bucketStart = bucketEnd - 7 * DAY_MS;

  // We'll repeatedly carve out week buckets until we have enough
  const out: PostDoc[] = [];
  const remaining = posts.slice(); // already newest -> oldest

  while (remaining.length && out.length < maxOut) {
    // Take posts in [bucketStart, bucketEnd]
    const inBucket: PostDoc[] = [];
    const keep: PostDoc[] = [];

    for (const p of remaining) {
      const ms = toMs(p.createdAt);
      if (ms <= bucketEnd && ms > bucketStart) inBucket.push(p);
      else keep.push(p);
    }

    inBucket.sort(sortWithinBucket);
    for (const p of inBucket) {
      out.push(p);
      if (out.length >= maxOut) break;
    }

    // move to previous week
    remaining.length = 0;
    remaining.push(...keep);

    bucketEnd = bucketStart;
    bucketStart = bucketEnd - 7 * DAY_MS;
  }

  return out;
}

/**
 * Trending feed that never "goes empty" due to recency:
 * - Buckets weeks relative to latest post.
 * - Sorts within each week by likeCount desc, then createdAt desc.
 * - Returns up to maxOut posts.
 *
 * It fetches by createdAt desc and computes bucket ordering in memory.
 */
export async function fetchTrendingPostsBucketed(
  maxOut = 100,
  scanLimit = 800,     // safety cap on how many docs we’ll scan
  pageSize = 200       // firestore fetch batch size
): Promise<PostDoc[]> {
  const all: PostDoc[] = [];

  let cursor: any | null = null;

  while (all.length < scanLimit) {
    const q = cursor
      ? query(
          collection(db, "posts"),
          orderBy("createdAt", "desc"),
          startAfter(cursor),
          limit(pageSize)
        )
      : query(collection(db, "posts"), orderBy("createdAt", "desc"), limit(pageSize));

    const snap = await getDocs(q);

    if (snap.empty) break;

    const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as PostDoc[];
    all.push(...items);

    cursor = snap.docs[snap.docs.length - 1];

    // Optimization: if we already have plenty of posts to fill 100,
    // we can stop early once buckets can be filled.
    const trending = buildTrendingBuckets(all, maxOut);
    if (trending.length >= maxOut) return trending;
  }

  return buildTrendingBuckets(all, maxOut);
}