// lib/services/search.ts
import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  where,
} from "firebase/firestore";
import { db } from "../firebase";
import type { PostDoc } from "./posts";

type GroupDoc = {
  id: string;
  title?: string;
  name?: string;
  description?: string | null;
  members?: string[];
  memberCount?: number;
};

type ProjectDoc = {
  id: string;
  name?: string;
  title?: string;
  description?: string | null;
  visibility?: "public" | "private";
  members?: string[];
  memberCount?: number;
};

type UserDoc = {
  id: string;
  displayName?: string | null;
  photoURL?: string | null;
  bio?: string | null;
  email?: string | null;
};

const norm = (s: any) =>
  String(s ?? "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");

const includes = (hay: any, needle: string) => norm(hay).includes(needle);

const starts = (hay: any, needle: string) => norm(hay).startsWith(needle);

const memberCountOf = (x: any) =>
  typeof x?.memberCount === "number" ? x.memberCount : (x?.members?.length ?? 0);

/**
 * POSTS
 * - fetch recent N posts, filter by substring in text, sort by likeCount desc, max 100.
 * - (Later you can add a real search index.)
 */
export async function searchPostsByText(qText: string, maxFetch = 600): Promise<PostDoc[]> {
  const q = norm(qText);
  if (!q) return [];

  const snap = await getDocs(
    query(collection(db, "posts"), orderBy("createdAt", "desc"), limit(maxFetch))
  );

  const all = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as PostDoc[];

  const filtered = all.filter((p) => includes(p.text, q));
  filtered.sort((a, b) => (b.likeCount || 0) - (a.likeCount || 0));
  return filtered.slice(0, 100);
}

/**
 * GROUPS ranking:
 * 0: q in title/name AND description
 * 1: q in title/name only
 * 2: q in description only
 * inside bucket: sort by members count desc
 */
export async function searchGroups(qText: string, maxFetch = 600): Promise<GroupDoc[]> {
  const qn = norm(qText);
  if (!qn) return [];

  const snap = await getDocs(query(collection(db, "groups"), limit(maxFetch)));
  const all = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as GroupDoc[];

  const withRank = all
    .map((g) => {
      const title = g.title ?? g.name ?? "";
      const desc = g.description ?? "";
      const inName = includes(title, qn);
      const inDesc = includes(desc, qn);

      let rank: 0 | 1 | 2 | 99 = 99;
      if (inName && inDesc) rank = 0;
      else if (inName) rank = 1;
      else if (inDesc) rank = 2;

      return { g, rank };
    })
    .filter((x) => x.rank !== 99);

  withRank.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    return memberCountOf(b.g) - memberCountOf(a.g);
  });

  return withRank.map((x) => x.g).slice(0, 100);
}

/**
 * PROJECTS: only public
 * Ranking identical to groups (name/title + description).
 */
export async function searchPublicProjects(qText: string, maxFetch = 600): Promise<ProjectDoc[]> {
  const qn = norm(qText);
  if (!qn) return [];

  // Try server-side filter first; if your schema doesn't always have visibility it may throw,
  // so we catch and fallback.
  let docs: any[] = [];
  try {
    const snap = await getDocs(
      query(collection(db, "projects"), where("visibility", "==", "public"), limit(maxFetch))
    );
    docs = snap.docs;
  } catch {
    const snap = await getDocs(query(collection(db, "projects"), limit(maxFetch)));
    docs = snap.docs;
  }

  const all = docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as ProjectDoc[];
  const publics = all.filter((p) => (p.visibility ?? "public") === "public");

  const withRank = publics
    .map((p) => {
      const title = p.name ?? p.title ?? "";
      const desc = p.description ?? "";
      const inName = includes(title, qn);
      const inDesc = includes(desc, qn);

      let rank: 0 | 1 | 2 | 99 = 99;
      if (inName && inDesc) rank = 0;
      else if (inName) rank = 1;
      else if (inDesc) rank = 2;

      return { p, rank };
    })
    .filter((x) => x.rank !== 99);

  withRank.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    // For projects, you may not have memberCount; fallback to members length.
    return memberCountOf(b.p) - memberCountOf(a.p);
  });

  return withRank.map((x) => x.p).slice(0, 100);
}

/**
 * USERS: practical ranking choice:
 * 0: displayName startsWith q
 * 1: displayName contains q
 * 2: email contains q
 * 3: bio contains q
 * within bucket: alphabetical displayName
 */
export async function searchUsers(qText: string, maxFetch = 800): Promise<UserDoc[]> {
  const qn = norm(qText);
  if (!qn) return [];

  const snap = await getDocs(query(collection(db, "users"), limit(maxFetch)));
  const all = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as UserDoc[];

  const withRank = all
    .map((u) => {
      const dn = u.displayName ?? "";
      const em = u.email ?? "";
      const bio = u.bio ?? "";

      let rank: 0 | 1 | 2 | 3 | 99 = 99;
      if (starts(dn, qn)) rank = 0;
      else if (includes(dn, qn)) rank = 1;
      else if (includes(em, qn)) rank = 2;
      else if (includes(bio, qn)) rank = 3;

      return { u, rank };
    })
    .filter((x) => x.rank !== 99);

  withRank.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    return norm(a.u.displayName ?? a.u.id).localeCompare(norm(b.u.displayName ?? b.u.id));
  });

  return withRank.map((x) => x.u).slice(0, 100);
}
