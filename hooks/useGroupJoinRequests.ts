// hooks/useGroupJoinRequests.ts
import { listenMyPendingJoinRequests, type MyJoinRequestListItem } from "@/lib/fbGroups";
import type { UID } from "@/types/firestore";
import { useEffect, useState } from "react";

export function useGroupJoinRequests(uid: UID | null) {
  const [items, setItems] = useState<MyJoinRequestListItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setItems([]);
    if (!uid) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsub = listenMyPendingJoinRequests(uid, (list) => {
      setItems(list);
      setLoading(false);
    });

    return () => unsub?.();
  }, [uid]);

  return { requests: items, loading };
}