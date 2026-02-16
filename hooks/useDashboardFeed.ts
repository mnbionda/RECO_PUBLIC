// hooks/useDashboardFeed.ts
import type { FeedPost } from "@/components/dashboard/overview/FeedList";
import { db } from "@/lib/firebase";
import { getUserProfile } from "@/lib/services/users";
import type { UID } from "@/types/firestore";
import {
  collection,
  collectionGroup,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from "firebase/firestore";
import { useEffect, useMemo, useRef, useState } from "react";

type NormAtt = {
  name: string;
  url: string;
  contentType?: string | null;
  size?: number;
};

type FeedItem = {
  id: string; // stable unique id (source + ids)
  authorUid: UID;
  groupId: string | null;
  postId: string; // raw post doc id
  source: "post" | "group";
  text: string;
  createdAtMs: number;
  likeCount: number;

  attachments: NormAtt[];
  hasImage: boolean;
};

function chunk<T>(arr: T[], size: number) {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function toMs(ts: any): number {
  if (!ts) return 0;
  try {
    if (typeof ts.toDate === "function") return ts.toDate().getTime();
    if (ts instanceof Date) return ts.getTime();
    if (typeof ts === "number") return ts;
    const ms = new Date(ts).getTime();
    return Number.isNaN(ms) ? 0 : ms;
  } catch {
    return 0;
  }
}

function pickText(data: any): string {
  return (data?.text ?? data?.message ?? data?.body ?? "").toString();
}

function pickAuthorUid(data: any): string {
  return (data?.authorId ?? data?.authorUid ?? data?.uid ?? "").toString();
}

function pickLikeCount(data: any): number {
  const n = Number(data?.likeCount ?? 0);
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
}

function pickAttachments(data: any): NormAtt[] {
  const raw = data?.attachments ?? data?.files ?? data?.media ?? [];
  if (!Array.isArray(raw)) return [];

  return raw
    .map((a: any) => ({
      name: (a?.name ?? a?.filename ?? a?.fileName ?? "file").toString(),
      url: (a?.url ?? a?.downloadURL ?? a?.downloadUrl ?? a?.href ?? "").toString(),
      contentType: (a?.contentType ?? a?.mime ?? a?.type ?? null) as any,
      size:
        typeof a?.size === "number"
          ? a.size
          : typeof a?.bytes === "number"
            ? a.bytes
            : undefined,
    }))
    .filter((a) => !!a.url);
}

export function useDashboardFeed(viewerUid: UID | null, opts?: { maxItems?: number }) {
  const maxItems = opts?.maxItems ?? 20;

  const [followingIds, setFollowingIds] = useState<string[]>([]);
  const [groupIds, setGroupIds] = useState<string[]>([]);

  const [itemsByKey, setItemsByKey] = useState<Record<string, FeedItem[]>>({});

  // author hydration
  const [authorMap, setAuthorMap] = useState<Record<string, { name: string; photoURL: string | null }>>({});
  // group title hydration
  const [groupTitleMap, setGroupTitleMap] = useState<Record<string, string>>({});

  const unsubsRef = useRef<Record<string, (() => void) | undefined>>({});

  // A) listen following ids
  useEffect(() => {
    setFollowingIds([]);
    if (!viewerUid) return;

    const unsub = onSnapshot(collection(db, "users", viewerUid, "following"), (snap) => {
      const ids = snap.docs
        .map((d) => ((d.data() as any)?.id ?? d.id) as string)
        .filter(Boolean);
      setFollowingIds(ids);
    });

    return () => unsub?.();
  }, [viewerUid]);

  // B) listen my group ids
  useEffect(() => {
    setGroupIds([]);
    if (!viewerUid) return;

    const unsub = onSnapshot(
      query(collectionGroup(db, "members"), where("uid", "==", viewerUid as any)),
      (snap) => {
        const gids = snap.docs
          .map((d) => d.ref.parent.parent?.id ?? null)
          .filter(Boolean) as string[];
        setGroupIds(gids);
      }
    );

    return () => unsub?.();
  }, [viewerUid]);

  // C) build listeners (following posts + group posts)
  useEffect(() => {
    // clear previous feed listeners only
    Object.keys(unsubsRef.current).forEach((k) => {
      if (k.startsWith("fol:") || k.startsWith("grp:")) {
        unsubsRef.current[k]?.();
        delete unsubsRef.current[k];
      }
    });

    // wipe those buckets
    setItemsByKey((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((k) => {
        if (k.startsWith("fol:") || k.startsWith("grp:")) delete next[k];
      });
      return next;
    });

    if (!viewerUid) return;

    // ---- following posts (/posts) ----
    const chunks = chunk(followingIds, 10);
    chunks.forEach((ids, idx) => {
      if (!ids.length) return;
      const key = `fol:${idx}`;

      const qPosts = query(
        collection(db, "posts"),
        where("authorId", "in", ids as any),
        orderBy("createdAt", "desc" as any),
        limit(40)
      );

      unsubsRef.current[key] = onSnapshot(qPosts, (snap) => {
        const list: FeedItem[] = snap.docs
          .map((d) => {
            const data: any = d.data();
            const ms = toMs(data.createdAt);
            const authorUid = pickAuthorUid(data);
            if (!ms || !authorUid) return null;

            const attachments = pickAttachments(data);

            return {
              id: `post:${d.id}`,
              source: "post" as const,
              postId: d.id,
              authorUid: authorUid as any,
              groupId: null,
              text: pickText(data),
              createdAtMs: ms,
              likeCount: pickLikeCount(data),
              attachments,
              hasImage: attachments.some((a) => String(a.contentType ?? "").startsWith("image/")),
            };
          })
          .filter(Boolean) as FeedItem[];

        setItemsByKey((prev) => ({ ...prev, [key]: list }));
      });
    });

    // ---- group posts (groups/{gid}/posts) ----
    groupIds.forEach((gid) => {
      const key = `grp:${gid}`;

      const qGroupPosts = query(
        collection(db, "groups", gid, "posts"),
        orderBy("createdAt", "desc" as any),
        limit(20)
      );

      unsubsRef.current[key] = onSnapshot(qGroupPosts, (snap) => {
        const list: FeedItem[] = snap.docs
          .map((d) => {
            const data: any = d.data();
            const ms = toMs(data.createdAt);
            const authorUid = pickAuthorUid(data);
            if (!ms || !authorUid) return null;

            const attachments = pickAttachments(data);

            return {
              id: `grp:${gid}:${d.id}`,
              source: "group" as const,
              postId: d.id,
              authorUid: authorUid as any,
              groupId: gid,
              text: pickText(data),
              createdAtMs: ms,
              likeCount: pickLikeCount(data),
              attachments,
              hasImage: attachments.some((a) => String(a.contentType ?? "").startsWith("image/")),
            };
          })
          .filter(Boolean) as FeedItem[];

        setItemsByKey((prev) => ({ ...prev, [key]: list }));
      });
    });

    return () => {
      Object.keys(unsubsRef.current).forEach((k) => {
        if (k.startsWith("fol:") || k.startsWith("grp:")) {
          unsubsRef.current[k]?.();
          delete unsubsRef.current[k];
        }
      });
    };
  }, [viewerUid, followingIds.join("|"), groupIds.join("|")]);

  // D) merge + sort + trim
  const merged = useMemo(() => {
    const all = Object.values(itemsByKey).flat();
    const map = new Map<string, FeedItem>();
    for (const it of all) map.set(it.id, it);

    const out = Array.from(map.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
    return out.slice(0, maxItems);
  }, [itemsByKey, maxItems]);

  // E) hydrate author names + photos
  useEffect(() => {
    let alive = true;

    (async () => {
      const missing = Array.from(new Set(merged.map((m) => m.authorUid))).filter(
        (uid) => uid && !authorMap[uid]
      );

      if (!missing.length) return;

      const pairs = await Promise.all(
        missing.map(async (uid) => {
          try {
            const p = await getUserProfile(uid as any);
            const name =
              p?.displayName ||
              (p?.email ? p.email.split("@")[0] : null) ||
              String(uid).slice(0, 8);

            return [uid, { name, photoURL: p?.photoURL ?? null }] as const;
          } catch {
            return [uid, { name: String(uid).slice(0, 8), photoURL: null }] as const;
          }
        })
      );

      if (!alive) return;
      setAuthorMap((prev) => {
        const next = { ...prev };
        for (const [uid, mini] of pairs) next[uid] = mini;
        return next;
      });
    })();

    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [merged.map((m) => m.authorUid).join("|")]);

  // F) hydrate group titles
  useEffect(() => {
    let alive = true;

    (async () => {
      const gids = Array.from(new Set(merged.map((m) => m.groupId).filter(Boolean))) as string[];
      const missing = gids.filter((gid) => !groupTitleMap[gid]);
      if (!missing.length) return;

      const pairs = await Promise.all(
        missing.map(async (gid) => {
          try {
            const snap = await getDoc(doc(db, "groups", gid));
            const data: any = snap.exists() ? snap.data() : null;
            const title = (data?.title ?? data?.name ?? "Group").toString();
            return [gid, title] as const;
          } catch {
            return [gid, "Group"] as const;
          }
        })
      );

      if (!alive) return;
      setGroupTitleMap((prev) => {
        const next = { ...prev };
        for (const [gid, title] of pairs) next[gid] = title;
        return next;
      });
    })();

    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [merged.map((m) => m.groupId ?? "").join("|")]);

  // G) map to FeedList UI type
  const feedPosts: FeedPost[] = useMemo(() => {
    return merged.map((m) => {
      const mini = authorMap[m.authorUid];

      return {
        id: m.id,
        source: m.source,
        postId: m.postId,
        authorUid: m.authorUid,
        author: mini?.name ?? String(m.authorUid).slice(0, 8),
        authorPhotoURL: mini?.photoURL ?? null,

        groupId: m.groupId,
        group: m.groupId ? groupTitleMap[m.groupId] ?? "Group" : null,

        text: m.text,
        createdAt: m.createdAtMs,
        likeCount: m.likeCount,
        attachments: m.attachments,
      };
    });
  }, [merged, authorMap, groupTitleMap]);

  return feedPosts;
}
