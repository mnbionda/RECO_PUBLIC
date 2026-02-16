// hooks/useWorkspaces.ts
import { db } from "@/lib/firebase";
import type { ProjectDoc, UID } from "@/types/firestore";
import type { GroupDoc } from "@/types/group";
import {
    collection,
    collectionGroup,
    doc,
    onSnapshot,
    query,
    where,
} from "firebase/firestore";
import { useEffect, useMemo, useRef, useState } from "react";

export type WorkspaceItem = {
  id: string;
  kind: "project" | "group";
  name: string;
  description?: string | null;
  updatedAtMs: number;
};

function toMs(ts: any): number {
  try {
    if (!ts) return 0;
    if (typeof ts.toDate === "function") return ts.toDate().getTime();
    if (typeof ts === "number") return ts;
    const ms = new Date(ts).getTime();
    return Number.isNaN(ms) ? 0 : ms;
  } catch {
    return 0;
  }
}

export function useMyWorkspaces(uid: UID | null, limit = 8) {
  const [projects, setProjects] = useState<WorkspaceItem[]>([]);
  const [groups, setGroups] = useState<WorkspaceItem[]>([]);

  // keep per-group doc unsubs
  const groupUnsubsRef = useRef<Record<string, (() => void) | undefined>>({});

  useEffect(() => {
    // cleanup on uid change
    setProjects([]);
    setGroups([]);
    Object.values(groupUnsubsRef.current).forEach((u) => u?.());
    groupUnsubsRef.current = {};

    if (!uid) return;

    // A) projects where user is a member
    const unsubProjects = onSnapshot(
      query(collection(db, "projects"), where("members", "array-contains", uid as any)),
      (snap) => {
        const next: WorkspaceItem[] = snap.docs.map((d) => {
          const data = d.data() as any as ProjectDoc;
          const ms = toMs((data as any).updatedAt) || toMs((data as any).createdAt);
          return {
            id: d.id,
            kind: "project",
            name: (data as any).name ?? "Project",
            description: (data as any).description ?? null,
            updatedAtMs: ms,
          };
        });
        setProjects(next);
      }
    );

    // B) groups where user is a member (members collectionGroup)
    const unsubGroupsMembership = onSnapshot(
      query(collectionGroup(db, "members"), where("uid", "==", uid as any)),
      (snap) => {
        const groupIds = snap.docs
          .map((d) => d.ref.parent.parent?.id ?? null)
          .filter(Boolean) as string[];

        // remove listeners for groups no longer present
        for (const gid of Object.keys(groupUnsubsRef.current)) {
          if (!groupIds.includes(gid)) {
            groupUnsubsRef.current[gid]?.();
            delete groupUnsubsRef.current[gid];
          }
        }

        // ensure listeners for current groups
        groupIds.forEach((gid) => {
          if (groupUnsubsRef.current[gid]) return;

          groupUnsubsRef.current[gid] = onSnapshot(doc(db, "groups", gid), (ds) => {
            if (!ds.exists()) {
              setGroups((prev) => prev.filter((g) => g.id !== gid));
              return;
            }
            const data = ds.data() as any as GroupDoc;
            const ms = toMs((data as any).updatedAt) || toMs((data as any).createdAt);

            const item: WorkspaceItem = {
              id: gid,
              kind: "group",
              name: (data as any).title ?? "Group",
              description: (data as any).description ?? null,
              updatedAtMs: ms,
            };

            setGroups((prev) => {
              const keep = prev.filter((g) => g.id !== gid);
              return [...keep, item];
            });
          });
        });

        // also remove stale group items
        setGroups((prev) => prev.filter((g) => groupIds.includes(g.id)));
      }
    );

    return () => {
      unsubProjects?.();
      unsubGroupsMembership?.();
      Object.values(groupUnsubsRef.current).forEach((u) => u?.());
      groupUnsubsRef.current = {};
    };
  }, [uid]);

  const merged = useMemo(() => {
    const all = [...projects, ...groups];
    all.sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0));
    return all.slice(0, limit);
  }, [projects, groups, limit]);

  return merged;
}
