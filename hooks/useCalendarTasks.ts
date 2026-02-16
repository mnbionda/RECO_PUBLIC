// hooks/useCalendarTasks.ts
import { listenMyCalendarTasks, type CalendarTaskDoc } from "@/lib/fbCalendar";
import { db } from "@/lib/firebase";
import type { UID } from "@/types/firestore";
import {
  collection,
  collectionGroup,
  doc, // ✅ add
  onSnapshot,
  query,
  where,
} from "firebase/firestore";
import { useEffect, useMemo, useRef, useState } from "react";

export type DashboardCalTask = {
  id: string;
  title: string;
  project: string | null; // label in UI
  dueAt: string; // ISO
  source: "project" | "group" | "calendar";
  sourceId?: string; // projectId or groupId (optional)
  rawId?: string; // underlying id
};

function toISO(ts: any): string | null {
  if (!ts) return null;
  try {
    if (typeof ts.toDate === "function") return ts.toDate().toISOString();
    if (ts instanceof Date) return ts.toISOString();
    if (typeof ts === "number") return new Date(ts).toISOString();
    if (typeof ts === "string") return new Date(ts).toISOString();
  } catch {}
  return null;
}

export function useDashboardCalendarTasks(uid: UID | null) {
  const [projectItems, setProjectItems] = useState<DashboardCalTask[]>([]);
  const [groupItems, setGroupItems] = useState<DashboardCalTask[]>([]);
  const [calItems, setCalItems] = useState<DashboardCalTask[]>([]);

  // ✅ name maps (hydrated)
  const [projectNameById, setProjectNameById] = useState<Record<string, string>>(
    {}
  );
  const [groupNameById, setGroupNameById] = useState<Record<string, string>>({});

  // keep fresh maps for snapshot closures
  const projectNameRef = useRef<Record<string, string>>({});
  const groupNameRef = useRef<Record<string, string>>({});

  useEffect(() => {
    projectNameRef.current = projectNameById;
  }, [projectNameById]);

  useEffect(() => {
    groupNameRef.current = groupNameById;
  }, [groupNameById]);

  // Keep per-project/group unsubs so we can rebuild when membership changes
  const unsubsRef = useRef<Record<string, (() => void) | undefined>>({});

  useEffect(() => {
    // cleanup everything on uid change
    Object.values(unsubsRef.current).forEach((u) => u?.());
    unsubsRef.current = {};

    setProjectItems([]);
    setGroupItems([]);
    setCalItems([]);
    setProjectNameById({});
    setGroupNameById({});

    if (!uid) return;

    // -----------------------
    // A) Listen projects where user is a member
    // -----------------------
    const unsubProjects = onSnapshot(
      query(
        collection(db, "projects"),
        where("members", "array-contains", uid as any)
      ),
      (snap) => {
        // ✅ capture names from project docs (lightweight, no extra listeners needed)
        const nameMap: Record<string, string> = {};
        snap.docs.forEach((d) => {
          const data: any = d.data();
          nameMap[d.id] = data?.name ?? data?.title ?? "Project";
        });
        setProjectNameById(nameMap);

        // remove old project task listeners
        for (const k of Object.keys(unsubsRef.current)) {
          if (k.startsWith("proj:")) {
            unsubsRef.current[k]?.();
            delete unsubsRef.current[k];
          }
        }

        const projectIds = snap.docs.map((d) => d.id);

        projectIds.forEach((projectId) => {
          const key = `proj:${projectId}`;
          const tasksRef = collection(db, "projects", projectId, "tasks");
          const qTasks = query(tasksRef, where("assigneeId", "==", uid as any));

          unsubsRef.current[key] = onSnapshot(qTasks, (tsnap) => {
            const items = tsnap.docs
              .map((d) => {
                const data: any = d.data();
                const iso = toISO(data.dueAt);
                if (!iso) return null;

                return {
                  id: `proj:${projectId}:${d.id}`,
                  rawId: d.id,
                  title: data.title ?? "Task",
                  project: nameMap[projectId] ?? "Project", // ✅ real project name
                  dueAt: iso,
                  source: "project" as const,
                  sourceId: projectId,
                };
              })
              .filter(Boolean) as DashboardCalTask[];

            setProjectItems((prev) => {
              // replace only this project's items
              const keep = prev.filter((x) => x.sourceId !== projectId);
              return [...keep, ...items];
            });
          });
        });

        // remove items from projects no longer present
        setProjectItems((prev) =>
          prev.filter((x) => !x.sourceId || projectIds.includes(x.sourceId))
        );
      }
    );

    // -----------------------
    // B) Listen groups where user is a member (collectionGroup members)
    // -----------------------
    const unsubGroups = onSnapshot(
      query(collectionGroup(db, "members"), where("uid", "==", uid as any)),
      (snap) => {
        const groupIds = snap.docs
          .map((d) => d.ref.parent.parent?.id ?? null)
          .filter(Boolean) as string[];

        // remove old group task listeners (rebuild on membership changes)
        for (const k of Object.keys(unsubsRef.current)) {
          if (k.startsWith("grp:")) {
            unsubsRef.current[k]?.();
            delete unsubsRef.current[k];
          }
        }

        // ✅ remove old group doc listeners for groups no longer present
        for (const k of Object.keys(unsubsRef.current)) {
          if (k.startsWith("grpdoc:")) {
            const gid = k.slice("grpdoc:".length);
            if (!groupIds.includes(gid)) {
              unsubsRef.current[k]?.();
              delete unsubsRef.current[k];
            }
          }
        }

        // ✅ add listeners for group titles
        groupIds.forEach((groupId) => {
          const dk = `grpdoc:${groupId}`;
          if (!unsubsRef.current[dk]) {
            unsubsRef.current[dk] = onSnapshot(doc(db, "groups", groupId), (dsnap) => {
              const data: any = dsnap.data();
              const title = data?.title ?? data?.name ?? "Group";
              setGroupNameById((prev) => ({ ...prev, [groupId]: title }));
            });
          }
        });

        // ✅ prune groupNameById to current memberships
        setGroupNameById((prev) => {
          const next = { ...prev };
          for (const k of Object.keys(next)) {
            if (!groupIds.includes(k)) delete next[k];
          }
          return next;
        });

        groupIds.forEach((groupId) => {
          const key = `grp:${groupId}`;
          // groups/{groupId}/task (singular)
          const tasksRef = collection(db, "groups", groupId, "task");
          const qTasks = query(tasksRef, where("assignedTo", "array-contains", uid as any));

          unsubsRef.current[key] = onSnapshot(qTasks, (tsnap) => {
            const items = tsnap.docs
              .map((d) => {
                const data: any = d.data();
                const iso = toISO(data.dueAt);
                if (!iso) return null;

                const groupLabel = groupNameRef.current[groupId] ?? "Group";

                return {
                  id: `grp:${groupId}:${d.id}`,
                  rawId: d.id,
                  title: data.title ?? "Task",
                  project: groupLabel, // ✅ hydrated group name (best effort)
                  dueAt: iso,
                  source: "group" as const,
                  sourceId: groupId,
                };
              })
              .filter(Boolean) as DashboardCalTask[];

            setGroupItems((prev) => {
              const keep = prev.filter((x) => x.sourceId !== groupId);
              return [...keep, ...items];
            });
          });
        });

        // remove items from groups no longer present
        setGroupItems((prev) =>
          prev.filter((x) => !x.sourceId || groupIds.includes(x.sourceId))
        );
      }
    );

    // -----------------------
    // C) Listen my created calendar tasks
    // -----------------------
    const unsubCal = listenMyCalendarTasks(uid, (list: CalendarTaskDoc[]) => {
      const items: DashboardCalTask[] = list
        .map((t) => {
          const iso = toISO(t.dueAt);
          if (!iso) return null;
          return {
            id: `cal:${t.id}`,
            rawId: t.id,
            title: t.title,
            project: t.projectName ?? "General",
            dueAt: iso,
            source: "calendar" as const,
          };
        })
        .filter(Boolean) as DashboardCalTask[];

      setCalItems(items);
    });

    return () => {
      unsubProjects?.();
      unsubGroups?.();
      unsubCal?.();
      Object.values(unsubsRef.current).forEach((u) => u?.());
      unsubsRef.current = {};
    };
  }, [uid]);

  // ✅ keep labels in sync if name maps update (so UI updates even if tasks don't change)
  useEffect(() => {
    setProjectItems((prev) =>
      prev.map((t) =>
        t.source === "project" && t.sourceId
          ? { ...t, project: projectNameById[t.sourceId] ?? t.project ?? "Project" }
          : t
      )
    );
  }, [projectNameById]);

  useEffect(() => {
    setGroupItems((prev) =>
      prev.map((t) =>
        t.source === "group" && t.sourceId
          ? { ...t, project: groupNameById[t.sourceId] ?? t.project ?? "Group" }
          : t
      )
    );
  }, [groupNameById]);

  const all = useMemo(() => {
    const merged = [...projectItems, ...groupItems, ...calItems];
    merged.sort((a, b) => (a.dueAt < b.dueAt ? -1 : a.dueAt > b.dueAt ? 1 : 0));
    return merged;
  }, [projectItems, groupItems, calItems]);

  return all;
}
