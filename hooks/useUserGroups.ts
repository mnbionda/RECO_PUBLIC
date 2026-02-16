import type { UserGroupListItem } from "@/lib/fbGroups";
import { fetchUserGroupsPage } from "@/lib/fbGroups";
import type { UID } from "@/types/firestore";
import { useEffect, useState } from "react";

export function useUserGroups(uid: UID | null, pageSize = 8) {
  const [items, setItems] = useState<UserGroupListItem[]>([]);
  const [cursor, setCursor] = useState<any | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);

  const load = async (reset = false) => {
    if (!uid || loading) return;
    setLoading(true);
    try {
      const page = await fetchUserGroupsPage(uid, pageSize, reset ? null : cursor);
      setItems((prev) => (reset ? page.items : [...prev, ...page.items]));
      setCursor(page.cursor);
      setHasMore(page.hasMore);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setItems([]);
    setCursor(null);
    setHasMore(true);
    if (uid) void load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  return { groups: items, hasMore, loading, loadMore: () => load(false), refresh: () => load(true) };
}
