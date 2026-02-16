// hooks/useUserProjects.ts
import { useEffect, useState } from "react";
import { fetchUserProjectsPage } from "../lib/fbBoard";
import type { ProjectDoc, UID } from "../types/firestore";

export function useUserProjects(uid: UID | null, pageSize = 5) {
  const [items, setItems] = useState<ProjectDoc[]>([]);
  const [cursor, setCursor] = useState<any | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);

  const load = async (reset = false) => {
    if (!uid || loading) return;
    setLoading(true);
    try {
      const page = await fetchUserProjectsPage(uid, pageSize, reset ? null : cursor);
      setItems((prev) => (reset ? page.items : [...prev, ...page.items]));
      setCursor(page.cursor);
      setHasMore(page.hasMore);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // reset when uid changes
    setItems([]);
    setCursor(null);
    setHasMore(true);
    if (uid) void load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  return { projects: items, hasMore, loading, loadMore: () => load(false) };
}
