// components/dashboard/projects/ProjectsView.tsx
import { Link } from "expo-router";
import { collection, getCountFromServer, query, where } from "firebase/firestore";
import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { UserContext } from "../../../context/UserContext";
import { useUserProjects } from "../../../hooks";
import { db } from "../../../lib/firebase";
import Dropdown from "../../ui/Dropdown";
import FAB from "../../ui/FAB";
import InvitesButton from "./InvitesButton";
import ProjectCard, { Project as UIProject } from "./ProjectCard";

type Visibility = "both" | "public" | "private";
type SortKey = "updated" | "name" | "created";

export default function ProjectsView({ onCreate }: { onCreate: () => void }) {
  const { user } = React.useContext(UserContext);
  const { projects: docs, hasMore, loading, loadMore } = useUserProjects(user?.uid ?? null, 10);

  // progress per projectId (0..1)
  const [progressMap, setProgressMap] = useState<Record<string, number>>({});

  // compute progress for all visible projects (done/total)
  useEffect(() => {
    let cancelled = false;

    async function computeAll() {
      const entries: Array<[string, number]> = [];
      for (const p of docs) {
        const prog = await getProjectProgressFraction(p.id);
        entries.push([p.id, prog]);
      }
      if (!cancelled) {
        setProgressMap((prev) => {
          const next = { ...prev };
          for (const [id, prog] of entries) next[id] = prog;
          return next;
        });
      }
    }

    if (docs.length) computeAll();
    return () => { cancelled = true; };
  }, [docs]);

  // map Firestore docs -> UI projects required by ProjectCard
  const projects: UIProject[] = useMemo(() => {
    const toMs = (t: any): number =>
      t?.toDate ? t.toDate().getTime() : (typeof t === "number" ? t : Date.now());

    return docs.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description ?? null,
      visibility: "private", // until you add a field on ProjectDoc
      createdAt: toMs(p.createdAt),
      updatedAt: toMs(p.updatedAt),
      progress: progressMap[p.id] ?? 0,
    }));
  }, [docs, progressMap]);

  // ---- Filters / sorting (kept from your mock UI) ----
  const [queryText, setQueryText] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("both");
  const [sortKey, setSortKey] = useState<SortKey>("updated");
  const [visOpen, setVisOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);

  const filteredSorted = useMemo(() => {
    const q = queryText.trim().toLowerCase();

    let list = projects.filter((p) => {
      const matchQ = !q || p.name.toLowerCase().includes(q);
      const matchV = visibility === "both" ? true : p.visibility === visibility;
      return matchQ && matchV;
    });

    switch (sortKey) {
      case "name":
        list = list.slice().sort((a, b) => a.name.localeCompare(b.name));
        break;
      case "created":
        list = list.slice().sort((a, b) => b.createdAt - a.createdAt);
        break;
      case "updated":
      default:
        list = list.slice().sort((a, b) => b.updatedAt - a.updatedAt);
        break;
    }
    return list;
  }, [projects, queryText, visibility, sortKey]);

  return (
    <View style={styles.wrap}>
      {/* FILTER BAR */}
      <View style={styles.toolbar}>
        <View style={styles.searchBox}>
          <TextInput
            placeholder="Search projects."
            placeholderTextColor="#9AA4AE"
            value={queryText}
            onChangeText={setQueryText}
            style={styles.searchInput}
          />
        </View>

        <View style={styles.rightFilters}>
          <Dropdown
            label="Visibility"
            value={visibility}
            onOpenChange={(open) => {
              setVisOpen(open);
              if (open) setSortOpen(false); // close the other dropdown
            }}
            options={[
              { label: "Both", value: "both" },
              { label: "Public", value: "public" },
              { label: "Private", value: "private" },
            ]}
            onChange={(v) => setVisibility(v as Visibility)}
            displayValue={(v) => (v === "both" ? "Type" : v === "public" ? "Public" : "Private")}
          />

          <Dropdown
            label="Sort"
            value={sortKey}
            onOpenChange={(open) => {
              setSortOpen(open);
              if (open) setVisOpen(false); // close the other dropdown
            }}
            options={[
              { label: "Latest updated", value: "updated" },
              { label: "Name", value: "name" },
              { label: "Created", value: "created" },
            ]}
            onChange={(v) => setSortKey(v as SortKey)}
            displayValue={(v) => (v === "updated" ? "Latest updated" : v === "name" ? "Name" : "Created")}
            offsetX={-8}
          />

          <InvitesButton />
        </View>
      </View>

      {/* LIST */}
      <ScrollView 
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
      >
        {filteredSorted.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>No projects match your filters.</Text>
          </View>
        ) : (
          filteredSorted.map((p) => (
            <Link
              key={p.id}
              href={{ pathname: "/project/[projectId]", params: { projectId: p.id } }}
              asChild
            >
              <TouchableOpacity activeOpacity={0.8}>
                <ProjectCard project={p} />
              </TouchableOpacity>
            </Link>
          ))
        )}

        {hasMore && (
          <TouchableOpacity onPress={loadMore} disabled={loading} style={styles.loadMore}>
            {loading ? <ActivityIndicator color="#E8ECEF" /> : <Text style={{ color: "#E8ECEF" }}>Load more</Text>}
          </TouchableOpacity>
        )}
      </ScrollView>

      <FAB style={styles.botonete} label="Create Project" position="bottom-right" onPress={onCreate} />
    </View>
  );
}

/**
 * Progress helper:
 * - total = count(tasks)
 * - done = count(tasks where columnId IN done-like columns)
 *   (titles matched case-insensitively: "done", "complete", "completed", "closed", "resolved")
 */
async function getProjectProgressFraction(projectId: string): Promise<number> {
  const totalSnap = await getCountFromServer(collection(db, "projects", projectId, "tasks"));
  const total = totalSnap.data().count;
  if (!total) return 0;

  const doneSnap = await getCountFromServer(
    query(collection(db, "projects", projectId, "tasks"), where("completed", "==", true))
  );
  const done = doneSnap.data().count;
  return total > 0 ? done / total : 0;
}


const styles = StyleSheet.create({
  wrap: { flex: 1, position: "relative" },
  toolbar: {
    flexDirection: "row",
    gap: 12,
    alignItems: "center",
    paddingBottom: 8,
    position: "relative",
    zIndex: 20,
  },
  searchBox: {
    flex: 1,
    backgroundColor: "#1D2125",
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
  },
  searchInput: { color: "#E8ECEF", paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  rightFilters: { flexDirection: "row", alignItems: "center", gap: 8 },
  listContent: { paddingBottom: 120, gap: 12, zIndex: 0 },
  empty: { paddingVertical: 40, alignItems: "center", justifyContent: "center" },
  emptyText: { color: "#AEB7BF" },
  botonete: { marginBottom: 40 },

  loadMore: {
    alignSelf: "center",
    marginTop: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: "#1D2125",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
  },
});
