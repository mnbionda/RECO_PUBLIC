// components/dashboard/groups/GroupsView.tsx
import { Link } from "expo-router";
import React, { useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";

import Dropdown from "../../ui/Dropdown";
import FAB from "../../ui/FAB";

import { useAppUser } from "@/context/UserContext";
import { useGroupJoinRequests } from "@/hooks/useGroupJoinRequests";
import { useUserGroups } from "@/hooks/useUserGroups";
import type { UID } from "@/types/firestore";

type SortKey = "activity" | "name" | "added";

type RowItem =
  | {
      kind: "member";
      id: string; // groupId
      name: string;
      description?: string | null;
      visibility: "public" | "private";
      role: "owner" | "manager" | "member";
      lastActivityAt: number; // group updatedAt (fallback membership)
      addedAt: number; // membership updatedAtMs
      pending: false;
    }
  | {
      kind: "pending";
      id: string; // groupId
      name: string;
      description?: string | null;
      visibility: "public" | "private";
      role: "member";
      lastActivityAt: number; // group updatedAt (if available)
      addedAt: number; // request createdAtMs
      pending: true;
    };

export default function GroupsView({ onCreate }: { onCreate: () => void }) {
  const { user } = useAppUser();
  const uid = (user?.uid ?? null) as UID | null;

  // memberships list (your existing pagination hook)
  const { groups, loading: groupsLoading, loadMore, hasMore } = useUserGroups(uid, 12);

  // pending join requests across all groups
  const { requests, loading: reqLoading } = useGroupJoinRequests(uid);

  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("activity");
  const [pendingOnly, setPendingOnly] = useState(false);

  const loading = groupsLoading || reqLoading;

  const rows: RowItem[] = useMemo(() => {
    const memberRows: RowItem[] = (groups ?? []).map((g) => {
      // Prefer groupUpdatedAtMs if present; otherwise fall back to membership updatedAtMs
      const groupUpdatedAtMs = (g as any).groupUpdatedAtMs ?? 0;
      const lastActivityAt = groupUpdatedAtMs || g.updatedAtMs || 0;

      return {
        kind: "member",
        id: g.id,
        name: g.title,
        description: g.description ?? null,
        visibility: g.visibility,
        role: g.role,
        lastActivityAt,
        addedAt: g.updatedAtMs || 0,
        pending: false,
      };
    });

    const pendingRows: RowItem[] = (requests ?? []).map((r) => ({
      kind: "pending",
      id: r.groupId,
      name: r.groupTitle ?? "Group",
      description: r.groupDescription ?? null,
      visibility: (r.groupVisibility ?? "private") as any,
      role: "member",
      lastActivityAt: r.groupUpdatedAtMs ?? 0,
      addedAt: r.requestedAtMs ?? 0,
      pending: true,
    }));

    // Avoid duplicates if somehow user is both member and has a pending request (shouldn't happen, but safe)
    const memberIds = new Set(memberRows.map((m) => m.id));
    const pendingFiltered = pendingRows.filter((p) => !memberIds.has(p.id));

    return [...pendingFiltered, ...memberRows];
  }, [groups, requests]);

  const filteredSorted = useMemo(() => {
    const q = query.trim().toLowerCase();

    let list = rows.filter((g) => {
      const matchQ = !q || g.name.toLowerCase().includes(q);
      const matchPending = !pendingOnly || !!g.pending;
      return matchQ && matchPending;
    });

    switch (sortKey) {
      case "name":
        list = list.slice().sort((a, b) => a.name.localeCompare(b.name));
        break;
      case "added":
        list = list.slice().sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
        break;
      case "activity":
      default:
        list = list.slice().sort((a, b) => (b.lastActivityAt || 0) - (a.lastActivityAt || 0));
        break;
    }

    return list;
  }, [rows, query, sortKey, pendingOnly]);

  return (
    <View style={styles.wrap}>
      {/* Toolbar */}
      <View style={styles.toolbar}>
        <View style={styles.searchBox}>
          <TextInput
            placeholder="Search groups..."
            placeholderTextColor="#9AA4AE"
            value={query}
            onChangeText={setQuery}
            style={styles.searchInput}
          />
        </View>

        <View style={styles.controls}>
          <Dropdown
            label="Sort"
            value={sortKey}
            options={[
              { label: "Latest activity", value: "activity" },
              { label: "Name", value: "name" },
              { label: "Added", value: "added" },
            ]}
            onChange={(v) => setSortKey(v as SortKey)}
            displayValue={(v) => (v === "activity" ? "Latest activity" : v === "name" ? "Name" : "Added")}
          />

          <TouchableOpacity
            style={[styles.pendingBtn, pendingOnly && styles.pendingBtnActive]}
            onPress={() => setPendingOnly((p) => !p)}
          >
            <Text style={[styles.pendingText, pendingOnly && styles.pendingTextActive]}>Pending</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* List */}
      <ScrollView 
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
      >
        {loading ? (
          <View style={styles.empty}>
            <ActivityIndicator color="#E8ECEF" />
          </View>
        ) : filteredSorted.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>{pendingOnly ? "No pending requests." : "No groups match your filters."}</Text>
          </View>
        ) : (
          filteredSorted.map((g) => (
            <Link key={`${g.kind}-${g.id}`} href={{ pathname: "/group/[groupId]", params: { groupId: g.id } }} asChild>
              <TouchableOpacity activeOpacity={0.9}>
                <GroupItem group={g} />
              </TouchableOpacity>
            </Link>
          ))
        )}

        {/* Pagination: load more memberships */}
        {uid && hasMore && !groupsLoading && (
          <TouchableOpacity style={styles.loadMoreBtn} onPress={() => void loadMore()}>
            <Text style={styles.loadMoreText}>Load more</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      {/* Create group */}
      <FAB label="Create group" position="bottom-right" onPress={onCreate} style={styles.botonete} />
    </View>
  );
}

/** ——— Group Row ——— */
function GroupItem({ group }: { group: RowItem }) {
  return (
    <View style={rowStyles.card}>
      <View style={{ flex: 1 }}>
        <Text style={rowStyles.name}>
          {group.name} {group.pending ? "" : ""}
        </Text>

        {!!group.description && (
          <Text numberOfLines={2} style={rowStyles.desc}>
            {group.description}
          </Text>
        )}

        <Text style={rowStyles.meta}>
          Activity {timeAgo(group.lastActivityAt)} • {group.pending ? "Requested " : "Updated "}
          {group.addedAt ? new Date(group.addedAt).toLocaleDateString() : "—"}
        </Text>

        {!group.pending && (
          <Text style={rowStyles.meta}>
            Visibility {group.visibility} • Role {group.role}
          </Text>
        )}
      </View>

      {group.pending && (
        <View style={rowStyles.tag}>
          <Text style={rowStyles.tagText}>Pending approval</Text>
        </View>
      )}
    </View>
  );
}

/** ——— Helpers ——— */
function timeAgo(ts: number) {
  if (!ts) return "—";
  const mins = Math.max(1, Math.floor((Date.now() - ts) / 60000));
  if (mins < 60) return `${mins}m ago`;
  const h = Math.floor(mins / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

/** ——— Styles ——— */
const styles = StyleSheet.create({
  wrap: { flex: 1 },
  toolbar: {
    flexDirection: "row",
    gap: 12,
    alignItems: "center",
    paddingBottom: 8,
  },
  searchBox: {
    flex: 1,
    backgroundColor: "#1D2125",
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
  },
  searchInput: { color: "#E8ECEF", paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  controls: { flexDirection: "row", alignItems: "center", gap: 8 },

  listContent: { paddingBottom: 100, gap: 12 },
  empty: { paddingVertical: 36, alignItems: "center", justifyContent: "center" },
  emptyText: { color: "#AEB7BF" },
  botonete: { marginBottom: 40 },

  pendingBtn: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: "#1D2125",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.10)",
  },
  pendingBtnActive: { backgroundColor: "#245C49" },
  pendingText: { color: "#C8D0D6", fontWeight: "700" },
  pendingTextActive: { color: "#FFFFFF" },

  loadMoreBtn: {
    alignSelf: "center",
    marginTop: 8,
    backgroundColor: "#1D2125",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.10)",
  },
  loadMoreText: { color: "#E8ECEF", fontWeight: "800" },
});

const rowStyles = StyleSheet.create({
  card: {
    backgroundColor: "#1D2125",
    borderRadius: 12,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  name: { color: "#E8ECEF", fontWeight: "700", fontSize: 16 },
  desc: { color: "#C8D0D6", marginTop: 4 },
  meta: { color: "#9AA4AE", fontSize: 12, marginTop: 8 },
  tag: {
    marginLeft: 12,
    backgroundColor: "#171A1D",
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
  },
  tagText: { color: "#E8ECEF", fontSize: 12, fontWeight: "700" },
});
