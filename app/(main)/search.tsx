// app/(main)/search.tsx
import { AntDesign, Feather } from "@expo/vector-icons";
import { Link, useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";

import {
  ActivityIndicator,
  FlatList,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";

import TopTabs from "../../components/dashboard/TopTabs";
import { UserContext } from "../../context/UserContext";
import type { Attachment, PostDoc } from "../../lib/services/posts";

import {
  isPostLiked,
  likePost,
  deletePost as svcDeletePost,
  unlikePost,
} from "../../lib/services/posts";

import { getUserProfile } from "../../lib/services/users";

import {
  searchGroups,
  searchPostsByText,
  searchPublicProjects,
  searchUsers,
} from "../../lib/services/search";

import {
  joinPublicGroup,
  listenMyJoinRequest,
  listenMyMembership,
  requestToJoinPrivateGroup,
} from "../../lib/fbGroups";

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { db } from "../../lib/firebase";

type TabKey = "posts" | "users" | "projects" | "groups";
type AuthorMini = { displayName: string; photoURL: string | null };

type GroupItem = {
  id: string;
  title?: string;
  name?: string;
  description?: string | null;
  members?: string[];
  memberCount?: number;
  visibility?: "public" | "private";
};

type ProjectItem = {
  id: string;
  name?: string;
  title?: string;
  description?: string | null;
  visibility?: "public" | "private";
  members?: string[];
  memberCount?: number;
};

type UserItem = {
  id: string;
  displayName?: string | null;
  photoURL?: string | null;
  bio?: string | null;
  email?: string | null;
};

const MID_COL_MAX_W = 860;
const SIDEBAR_W = 340;

const toCount = (x: any) =>
  typeof x?.memberCount === "number" ? x.memberCount : x?.members?.length ?? 0;

const toMs = (t: any): number =>
  t?.toDate ? t.toDate().getTime() : typeof t === "number" ? t : Date.now();

const MAX_PREVIEW_ATTACHMENTS = 4;

export default function SearchScreen() {
  const { user } = React.useContext(UserContext);
  const viewerUid = user?.uid ?? null;

  const router = useRouter();
  const params = useLocalSearchParams<{ q?: string }>();

  const initialQ = Array.isArray(params.q) ? params.q[0] : params.q ?? "";
  const [qText, setQText] = useState(initialQ);

  const [tab, setTab] = useState<TabKey>("posts");

  const { width } = useWindowDimensions();
  const showSidebar = width >= 980;

  // --- float sidebar math (per instructions) ---
  const COL_GAP = 16;
  const PAGE_PAD = 16;

  // width inside page padding (your pageInner has paddingHorizontal: 16)
  const contentW = width - PAGE_PAD * 2;

  // centered mid column width
  const midW = Math.min(MID_COL_MAX_W, contentW);

  // only float when the right gutter can fully fit the sidebar + gap
  const floatSidebar =
    showSidebar && (contentW - midW) / 2 >= SIDEBAR_W + COL_GAP;

  // position sidebar immediately to the right of the centered midCol
  const sidebarLeft =
    PAGE_PAD + (contentW - midW) / 2 + midW + COL_GAP;

  // aligns with your old (paddingTop 14 + marginTop 50)
  const sidebarTop = 64;

  // results
  const [loading, setLoading] = useState(false);
  const [posts, setPosts] = useState<PostDoc[]>([]);
  const [groups, setGroups] = useState<GroupItem[]>([]);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [users, setUsers] = useState<UserItem[]>([]);

  // author cache for post headers (like in discovery)
  const [authors, setAuthors] = useState<Record<string, AuthorMini>>({});
  const [liked, setLiked] = useState<Record<string, boolean>>({});
  const [openPost, setOpenPost] = useState<PostDoc | null>(null);

  const canSearch = useMemo(() => qText.trim().length > 0, [qText]);

  const [trendingGroups, setTrendingGroups] = useState<GroupItem[]>([]);
  const [loadingTrendingGroups, setLoadingTrendingGroups] = useState(false);

  const hydrateLikes = async (batch: PostDoc[]) => {
    if (!viewerUid || batch.length === 0) return;
    const entries = await Promise.all(
      batch.map(async (p) => [p.id, await isPostLiked(viewerUid, p.id)] as const)
    );
    setLiked((prev) => ({ ...prev, ...Object.fromEntries(entries) }));
  };

  // keep URL in sync when user searches
  const runSearch = async (nextQ?: string) => {
    const q = (nextQ ?? qText).trim();
    router.setParams({ q });

    if (!q) {
      setPosts([]);
      setGroups([]);
      setProjects([]);
      setUsers([]);
      setOpenPost(null);
      return;
    }

    setLoading(true);
    try {
      if (tab === "posts") {
        const res = await searchPostsByText(q);
        setPosts(res);
        await hydrateAuthors(res, authors, setAuthors);
        await hydrateLikes(res);
      } else if (tab === "groups") {
        const res = await searchGroups(q);
        setGroups(res as any);
      } else if (tab === "projects") {
        const res = await searchPublicProjects(q);
        setProjects(res as any);
      } else {
        const res = await searchUsers(q);
        setUsers(res as any);
      }
    } finally {
      setLoading(false);
    }
  };

  // run when:
  // - page opened with q
  // - tab changed (re-search current query)
  useEffect(() => {
    runSearch(initialQ);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      setLoadingTrendingGroups(true);
      try {
        const snap = await getDocs(query(collection(db, "groups"), limit(60)));
        const all = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as GroupItem[];

        const sorted = all
          .slice()
          .sort((a, b) => {
            const ac = typeof a.memberCount === "number" ? a.memberCount : (a.members?.length ?? 0);
            const bc = typeof b.memberCount === "number" ? b.memberCount : (b.members?.length ?? 0);
            return bc - ac;
          })
          .slice(0, 5);

        if (mounted) setTrendingGroups(sorted);
      } catch (e) {
        console.warn(e);
        if (mounted) setTrendingGroups([]);
      } finally {
        if (mounted) setLoadingTrendingGroups(false);
      }
    })();

    return () => {
      mounted = false;
    };
  }, []);

  const toggleLike = async (postId: string) => {
    if (!viewerUid) return;

    const was = !!liked[postId];

    // optimistic UI
    setLiked((prev) => ({ ...prev, [postId]: !was }));

    const bump = (arr: PostDoc[]) =>
      arr.map((p) =>
        p.id === postId ? { ...p, likeCount: (p.likeCount || 0) + (was ? -1 : 1) } : p
      );

    setPosts(bump);
    setOpenPost((p) =>
      p?.id === postId ? { ...p, likeCount: (p.likeCount || 0) + (was ? -1 : 1) } : p
    );

    try {
      if (was) await unlikePost(viewerUid, postId);
      else await likePost(viewerUid, postId);
    } catch {
      // revert
      setLiked((prev) => ({ ...prev, [postId]: was }));
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId ? { ...p, likeCount: (p.likeCount || 0) + (was ? 1 : -1) } : p
        )
      );
      setOpenPost((p) =>
        p?.id === postId ? { ...p, likeCount: (p.likeCount || 0) + (was ? 1 : -1) } : p
      );
    }
  };

  const onDeletePost = async (postId: string) => {
    if (!viewerUid) return;
    try {
      await svcDeletePost(postId, viewerUid);
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      setLiked((prev) => {
        const n = { ...prev };
        delete n[postId];
        return n;
      });
      setOpenPost((p) => (p?.id === postId ? null : p));
    } catch (e: any) {
      console.warn(e?.message || e);
    }
  };

  // --- Extracted sidebar JSX (per instructions) ---
  const RightSidebar = () => (
    <View style={styles.sidebarCardWrap}>
      <View style={styles.searchCard}>
        <View style={styles.searchRow}>
          <TextInput
            value={qText}
            onChangeText={setQText}
            placeholder="Search…"
            placeholderTextColor="#9AA4AE"
            style={styles.searchInput}
            returnKeyType="search"
            onSubmitEditing={() => runSearch()}
          />
          <TouchableOpacity style={styles.searchBtn} onPress={() => runSearch()}>
            <Feather name="search" size={18} color="#E8ECEF" />
          </TouchableOpacity>
        </View>
      </View>

      <View style={{ height: 12 }} />

      <View style={styles.trendingCard}>
        <Text style={styles.trendingTitle}>Trending groups</Text>

        {loadingTrendingGroups ? (
          <View style={{ paddingVertical: 16 }}>
            <ActivityIndicator color="#E8ECEF" />
          </View>
        ) : trendingGroups.length === 0 ? (
          <Text style={{ color: "#9AA4AE" }}>No groups</Text>
        ) : (
          <View style={{ gap: 10 }}>
            {trendingGroups.map((g) => {
              const count =
                typeof g.memberCount === "number" ? g.memberCount : (g.members?.length ?? 0);

              return (
                <Link
                  key={g.id}
                  href={{ pathname: "/group/[groupId]", params: { groupId: g.id } }}
                  asChild
                >
                  <TouchableOpacity style={styles.groupRow} activeOpacity={0.85}>
                    <View style={styles.groupIcon}>
                      <Feather name="users" size={18} color="#111315" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.groupName} numberOfLines={1}>
                        {g.title ?? g.id}
                      </Text>
                      <Text style={styles.groupMeta} numberOfLines={1}>
                        {count} members
                      </Text>
                    </View>
                  </TouchableOpacity>
                </Link>
              );
            })}
          </View>
        )}
      </View>
    </View>
  );

  return (
    <ScrollView style={styles.page} keyboardShouldPersistTaps="handled">
      <View style={styles.pageInner}>
        <View style={styles.row}>
          {/* MID COLUMN */}
          <View style={styles.midCol}>
            <View style={styles.tabsRow}>
              <TopTabs
                active={tab}
                onChange={(k) => setTab(k as TabKey)}
                tabs={[
                  { key: "posts", label: "Posts" },
                  { key: "users", label: "Users" },
                  { key: "projects", label: "Projects" },
                  { key: "groups", label: "Groups" },
                ]}
              />
            </View>

            <View style={styles.sheet}>
              {/* Top search input inside sheet (mobile-friendly) */}
              {!showSidebar ? (
                <View style={[styles.searchCard, { marginBottom: 14 }]}>
                  <View style={styles.searchRow}>
                    <TextInput
                      value={qText}
                      onChangeText={setQText}
                      placeholder="Search…"
                      placeholderTextColor="#9AA4AE"
                      style={styles.searchInput}
                      returnKeyType="search"
                      onSubmitEditing={() => runSearch()}
                    />
                    <TouchableOpacity style={styles.searchBtn} onPress={() => runSearch()}>
                      <Feather name="search" size={18} color="#E8ECEF" />
                    </TouchableOpacity>
                  </View>
                </View>
              ) : null}

              {!canSearch ? (
                <View style={styles.empty}>
                  <Text style={styles.emptyText}>Type something to search.</Text>
                </View>
              ) : loading ? (
                <View style={styles.center}>
                  <ActivityIndicator color="#E8ECEF" />
                </View>
              ) : tab === "posts" ? (
                <FlatList
                  data={posts}
                  keyExtractor={(p) => p.id}
                  scrollEnabled={false}
                  ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
                  renderItem={({ item }) => (
                    <PostResultCard
                      post={item}
                      author={authors[item.authorId]}
                      viewerUid={viewerUid}
                      isLiked={!!liked[item.id]}
                      onLike={() => toggleLike(item.id)}
                      onDelete={() => onDeletePost(item.id)}
                      onOpen={() => setOpenPost(item)}
                    />
                  )}
                  ListEmptyComponent={
                    <View style={styles.empty}>
                      <Text style={styles.emptyText}>No posts found.</Text>
                    </View>
                  }
                />
              ) : tab === "groups" ? (
                <FlatList
                  data={groups}
                  keyExtractor={(g) => g.id}
                  scrollEnabled={false}
                  ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
                  renderItem={({ item }) => (
                    <GroupResultRow
                      g={item}
                      viewer={
                        user ? { uid: user.uid, displayName: user.displayName, email: user.email } : null
                      }
                    />
                  )}
                  ListEmptyComponent={
                    <View style={styles.empty}>
                      <Text style={styles.emptyText}>No groups found.</Text>
                    </View>
                  }
                />
              ) : tab === "projects" ? (
                <FlatList
                  data={projects}
                  keyExtractor={(p) => p.id}
                  scrollEnabled={false}
                  ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
                  renderItem={({ item }) => <ProjectResultRow p={item} />}
                  ListEmptyComponent={
                    <View style={styles.empty}>
                      <Text style={styles.emptyText}>No projects found.</Text>
                    </View>
                  }
                />
              ) : (
                <FlatList
                  data={users}
                  keyExtractor={(u) => u.id}
                  scrollEnabled={false}
                  ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
                  renderItem={({ item }) => <UserResultRow u={item} viewerUid={viewerUid} />}
                  ListEmptyComponent={
                    <View style={styles.empty}>
                      <Text style={styles.emptyText}>No users found.</Text>
                    </View>
                  }
                />
              )}
            </View>
          </View>

          {/* In-flow sidebar fallback (when we can't float it) */}
          {showSidebar && !floatSidebar ? (
            <View style={styles.sidebar}>
              <RightSidebar />
            </View>
          ) : null}
        </View>

        {/* Floating sidebar (keeps midCol perfectly centered) */}
        {showSidebar && floatSidebar ? (
          <View style={[styles.sidebarFloat, { left: sidebarLeft, top: sidebarTop }]}>
            <RightSidebar />
          </View>
        ) : null}
      </View>

      <PostModal
        post={openPost}
        author={openPost ? authors[openPost.authorId] : undefined}
        viewerUid={viewerUid}
        liked={openPost ? !!liked[openPost.id] : false}
        onLike={() => openPost && toggleLike(openPost.id)}
        onDelete={() => openPost && onDeletePost(openPost.id)}
        onClose={() => setOpenPost(null)}
      />
    </ScrollView>
  );
}

/** ---------- Cards/Rows ---------- */
function PostResultCard({
  post,
  author,
  viewerUid,
  isLiked,
  onLike,
  onDelete,
  onOpen,
}: {
  post: PostDoc;
  author?: { displayName: string; photoURL: string | null };
  viewerUid: string | null;
  isLiked: boolean;
  onLike: () => void;
  onDelete: () => void;
  onOpen: () => void;
}) {
  const displayName = author?.displayName ?? post.authorId;
  const avatar = author?.photoURL ?? "https://i.pravatar.cc/100?img=8";

  const isOwner = !!viewerUid && viewerUid === post.authorId;

  const stop = (e: any) => e?.stopPropagation?.();
  const isImg = (a: Attachment) => (a.contentType ?? "").startsWith("image/");
  const open = (url: string) => Linking.openURL(url);

  return (
    <Pressable onPress={onOpen} style={styles.postCard}>
      {/* Header */}
      <View style={styles.postHeader}>
        <Link href={{ pathname: "/user/[userId]", params: { userId: post.authorId } }} asChild>
          <TouchableOpacity
            style={styles.postHeaderLeft}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          >
            <Image source={{ uri: avatar }} style={styles.postAvatar} />
            <Text style={styles.postAuthor}>{displayName}</Text>
          </TouchableOpacity>
        </Link>

        {isOwner ? (
          <TouchableOpacity onPress={onDelete} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Feather name="trash-2" size={18} color="#E8ECEF" />
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Body */}
      {!!post.text && (
        <Text style={styles.postBody} numberOfLines={5} ellipsizeMode="tail">
          {post.text}
        </Text>
      )}

      {!!post.attachments?.length && (
        <View style={styles.attachGrid}>
          {(() => {
            const imgs = post.attachments.filter(isImg);
            const files = post.attachments.filter((a) => !isImg(a));

            // preview images first, then files
            const preview = [...imgs, ...files].slice(0, MAX_PREVIEW_ATTACHMENTS);
            const remaining = post.attachments.length - preview.length;

            return (
              <>
                {preview.map((a, idx) =>
                  isImg(a) ? (
                    <TouchableOpacity
                      key={`${a.url}_${idx}`}
                      onPress={() => open(a.url)}
                      activeOpacity={0.9}
                    >
                      <Image source={{ uri: a.url }} style={styles.attachmentThumb} />
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      key={`${a.url}_${idx}`}
                      onPress={() => open(a.url)}
                      style={styles.fileChip}
                      activeOpacity={0.9}
                    >
                      <Text numberOfLines={1} style={{ color: "#E8ECEF" }}>
                        {a.name || "file"}
                      </Text>
                    </TouchableOpacity>
                  )
                )}

                {remaining > 0 ? (
                  <TouchableOpacity
                    onPress={(e: any) => {
                      stop(e);
                      onOpen(); // open modal showing all attachments
                    }}
                    activeOpacity={0.9}
                    style={styles.moreChip}
                  >
                    <Text style={styles.moreChipText}>{`+${remaining}`}</Text>
                  </TouchableOpacity>
                ) : null}
              </>
            );
          })()}
        </View>
      )}

      {/* Footer */}
      <View style={styles.postFooter}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <TouchableOpacity
            onPress={(e: any) => {
              stop(e);
              onLike();
            }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            disabled={!viewerUid}
          >
            <AntDesign
              name={isLiked ? "star" : "staro"}
              size={18}
              color={isLiked ? "#63E6BE" : "#E8ECEF"}
            />
          </TouchableOpacity>
          <Text style={{ color: "#9AA4AE" }}>{post.likeCount || 0}</Text>
        </View>

        <Text style={{ color: "#9AA4AE", fontSize: 12 }}>Tap to open</Text>
      </View>
    </Pressable>
  );
}

function GroupResultRow({
  g,
  viewer,
}: {
  g: GroupItem;
  viewer: { uid: string; displayName?: string | null; email?: string | null } | null;
}) {
  const title = g.title ?? g.name ?? g.id;
  const count = toCount(g);

  // live membership + join request (same as group page behavior)
  const [membership, setMembership] = useState<any | null>(null);
  const [joinReq, setJoinReq] = useState<any | null>(null);

  useEffect(() => {
    if (!viewer?.uid) return;

    const unsubM = listenMyMembership(g.id, viewer.uid as any, (m) => setMembership(m));
    const unsubR = listenMyJoinRequest(g.id, viewer.uid as any, (r) => setJoinReq(r));

    return () => {
      unsubM?.();
      unsubR?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewer?.uid, g.id]);

  const isMember = !!membership;
  const visibility = (g as any)?.visibility ?? "public";

  const joinLabel = (() => {
    if (!viewer?.uid) return visibility === "private" ? "Request" : "Join";
    if (isMember) return "Member";
    if (visibility === "private") return joinReq ? "Pending" : "Request";
    return "Join";
  })();

  const disabled = !viewer?.uid || isMember || (visibility === "private" && !!joinReq);

  const stop = (e: any) => {
    e?.stopPropagation?.();
    e?.preventDefault?.(); // important for expo-router Link on web
  };

  const onJoin = async () => {
    if (!viewer?.uid) return;

    if (isMember) return;
    if (visibility === "public") {
      await joinPublicGroup(g.id, viewer.uid as any);
    } else {
      if (joinReq) return;
      await requestToJoinPrivateGroup(g.id, {
        uid: viewer.uid as any,
        displayName: (viewer.displayName ?? "User") as any,
        email: (viewer.email ?? null) as any,
      });
    }
  };

  return (
    <Link href={{ pathname: "/group/[groupId]", params: { groupId: g.id } }} asChild>
      <TouchableOpacity style={styles.resultRow} activeOpacity={0.85}>
        <View style={styles.resultIcon}>
          <Feather name="users" size={18} color="#111315" />
        </View>

        <View style={{ flex: 1 }}>
          <Text style={styles.resultTitle} numberOfLines={1}>
            {title}
          </Text>
          {!!g.description ? (
            <Text style={styles.resultSub} numberOfLines={2}>
              {g.description}
            </Text>
          ) : null}
          <Text style={styles.resultSub} numberOfLines={1}>
            {count} {count === 1 ? "member" : "members"}
          </Text>
        </View>

        <View style={{ alignItems: "flex-end", gap: 8 }}>
          <Pressable
            onPress={(e: any) => {
              stop(e);
              onJoin();
            }}
            disabled={disabled}
            style={[
              styles.inlineBtn,
              disabled && { opacity: 0.55 },
              isMember ? styles.inlineBtnGhost : styles.inlineBtnPrimary,
            ]}
          >
            <Text style={styles.inlineBtnText}>{joinLabel}</Text>
          </Pressable>
        </View>
      </TouchableOpacity>
    </Link>
  );
}

function ProjectResultRow({ p }: { p: ProjectItem }) {
  const title = p.name ?? p.title ?? p.id;
  const count = toCount(p);
  return (
    <Link href={{ pathname: "/project/[projectId]", params: { projectId: p.id } }} asChild>
      <TouchableOpacity style={styles.resultRow} activeOpacity={0.85}>
        <View style={styles.resultIcon}>
          <Feather name="briefcase" size={18} color="#111315" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.resultTitle} numberOfLines={1}>
            {title}
          </Text>
          {!!p.description ? (
            <Text style={styles.resultSub} numberOfLines={2}>
              {p.description}
            </Text>
          ) : null}
          <Text style={styles.resultSub} numberOfLines={1}>
            {count} {count === 1 ? "member" : "members"}
          </Text>
        </View>
      </TouchableOpacity>
    </Link>
  );
}

function UserResultRow({ u, viewerUid }: { u: UserItem; viewerUid: string | null }) {
  const title = u.displayName ?? u.id;
  const avatar = u.photoURL ?? "https://i.pravatar.cc/100?img=5";
  const subtitle = u.email || u.bio || "";

  const [isFollowing, setIsFollowing] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let mounted = true;
    (async () => {
      if (!viewerUid || viewerUid === u.id) return;
      const ref = doc(db, "users", viewerUid, "following", u.id);
      const snap = await getDoc(ref);
      if (mounted) setIsFollowing(snap.exists());
    })();
    return () => {
      mounted = false;
    };
  }, [viewerUid, u.id]);

  const toggleFollow = async () => {
    if (!viewerUid || viewerUid === u.id || busy) return;
    setBusy(true);
    try {
      const ref = doc(db, "users", viewerUid, "following", u.id);
      if (isFollowing) {
        await deleteDoc(ref);
        setIsFollowing(false);
      } else {
        await setDoc(ref, { id: u.id, createdAt: serverTimestamp() });
        setIsFollowing(true);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Link href={{ pathname: "/user/[userId]", params: { userId: u.id } }} asChild>
      <TouchableOpacity style={styles.userRow} activeOpacity={0.85}>
        <Image source={{ uri: avatar }} style={styles.userAvatar} />
        <View style={{ flex: 1 }}>
          <Text style={styles.userName} numberOfLines={1}>
            {title}
          </Text>
          {!!subtitle ? (
            <Text style={styles.userSub} numberOfLines={2}>
              {subtitle}
            </Text>
          ) : (
            <Text style={styles.userSub} numberOfLines={1}>
              {u.id}
            </Text>
          )}
        </View>

        {/* inline follow/unfollow */}
        {viewerUid && viewerUid !== u.id ? (
          <Pressable
            onPress={(e: any) => {
              e?.stopPropagation?.();
              e?.preventDefault?.();
              toggleFollow();
            }}
            disabled={busy}
            style={[
              styles.inlineBtn,
              isFollowing ? styles.inlineBtnGhostDanger : styles.inlineBtnPrimary,
              busy && { opacity: 0.6 },
            ]}
          >
            <Text style={styles.inlineBtnText}>{isFollowing ? "Unfollow" : "Follow"}</Text>
          </Pressable>
        ) : null}
      </TouchableOpacity>
    </Link>
  );
}

/** ---------- Post Modal (like Discovery) ---------- */
function PostModal({
  post,
  author,
  viewerUid,
  liked,
  onLike,
  onDelete,
  onClose,
}: {
  post: PostDoc | null;
  author?: AuthorMini;
  viewerUid: string | null;
  liked: boolean;
  onLike: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  if (!post) return null;

  const displayName = author?.displayName ?? post.authorId;
  const avatar = author?.photoURL ?? "https://i.pravatar.cc/100?img=8";
  const isOwner = !!viewerUid && viewerUid === post.authorId;

  const isImg = (a: Attachment) => (a.contentType ?? "").startsWith("image/");
  const open = (url: string) => Linking.openURL(url);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.modalBackdrop} onPress={onClose}>
        <Pressable style={styles.modalCard} onPress={() => {}}>
          {/* Header */}
          <View style={styles.modalHeader}>
            <Link href={{ pathname: "/user/[userId]", params: { userId: post.authorId } }} asChild>
              <TouchableOpacity
                style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Image source={{ uri: avatar }} style={styles.modalAvatar} />
                <Text style={styles.modalTitle}>{displayName}</Text>
              </TouchableOpacity>
            </Link>

            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              {isOwner ? (
                <TouchableOpacity onPress={onDelete} hitSlop={10}>
                  <Feather name="trash-2" size={18} color="#E8ECEF" />
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity onPress={onClose} hitSlop={10}>
                <Feather name="x" size={20} color="#E8ECEF" />
              </TouchableOpacity>
            </View>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled
            contentContainerStyle={{ paddingBottom: 20 }}
          >
            {!!post.text && <Text style={styles.modalBody}>{post.text}</Text>}

            {!!post.attachments?.length && (
              <View style={styles.attachGrid}>
                {post.attachments.map((a, idx) =>
                  isImg(a) ? (
                    <TouchableOpacity key={idx} onPress={() => open(a.url)}>
                      <Image source={{ uri: a.url }} style={styles.attachmentThumb} />
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity key={idx} onPress={() => open(a.url)} style={styles.fileChip}>
                      <Text numberOfLines={1} style={{ color: "#E8ECEF" }}>
                        {a.name || "file"}
                      </Text>
                    </TouchableOpacity>
                  )
                )}
              </View>
            )}

            <View
              style={{
                marginTop: 14,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                paddingRight: 10,
              }}
            >
              <Text style={{ color: "#9AA4AE", fontSize: 12 }}>
                {new Date(toMs(post.createdAt)).toLocaleString()}
              </Text>

              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <TouchableOpacity onPress={onLike} hitSlop={10} disabled={!viewerUid}>
                  <AntDesign
                    name={liked ? "star" : "staro"}
                    size={18}
                    color={liked ? "#63E6BE" : "#E8ECEF"}
                  />
                </TouchableOpacity>
                <Text style={{ color: "#9AA4AE" }}>{post.likeCount || 0}</Text>
              </View>
            </View>

            {!viewerUid ? (
              <Text style={{ color: "#9AA4AE", fontSize: 12, marginTop: 10 }}>
                Log in to like posts.
              </Text>
            ) : null}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** ---------- Author hydration ---------- */
async function hydrateAuthors(
  posts: PostDoc[],
  authors: Record<string, AuthorMini>,
  setAuthors: React.Dispatch<React.SetStateAction<Record<string, AuthorMini>>>
) {
  const needed = Array.from(new Set(posts.map((p) => p.authorId))).filter(Boolean);
  const missing = needed.filter((uid) => !authors[uid]);
  if (!missing.length) return;

  const entries = await Promise.all(
    missing.map(async (uid) => {
      const prof = await getUserProfile(uid);
      return [
        uid,
        { displayName: prof?.displayName ?? uid, photoURL: prof?.photoURL ?? null },
      ] as const;
    })
  );

  setAuthors((prev) => ({ ...prev, ...Object.fromEntries(entries) }));
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#0f1011" },

  // UPDATED (per instructions)
  pageInner: {
    alignSelf: "stretch",
    width: "100%",
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 24,
    position: "relative", // for absolute on native
  },

  // UPDATED (per instructions)
  row: {
    flexDirection: Platform.OS === "web" ? "row" : "column",
    gap: 16,
    alignItems: "flex-start",
    ...(Platform.OS === "web" ? ({ justifyContent: "center" } as any) : null),
  },

  // UPDATED (per instructions)
  midCol: {
    width: "100%",
    maxWidth: MID_COL_MAX_W,
    flexShrink: 1,
  },

  tabsRow: { alignItems: "flex-start", marginBottom: 10 },
  sheet: {
    backgroundColor: "#1D2125",
    borderRadius: 24,
    padding: 16,
    borderWidth: 1,
    borderColor: "#2A3137",
    width: "100%",
    minHeight: 300,
  },
  center: { paddingVertical: 20, alignItems: "center" },
  empty: { paddingVertical: 26, alignItems: "center" },
  emptyText: { color: "#9AA4AE", textAlign: "center" },

  // Keep current sidebar (in-flow fallback)
  sidebar: {
    width: SIDEBAR_W,
    flexShrink: 0,
    ...(Platform.OS === "web"
      ? ({
          position: "sticky",
          top: 14,
          alignSelf: "flex-start",
          marginTop: 50,
        } as any)
      : null),
  },

  // NEW (per instructions)
  sidebarFloat: {
    width: SIDEBAR_W,
    zIndex: 50,
    ...(Platform.OS === "web"
      ? ({ position: "fixed" } as any)
      : ({ position: "absolute" } as any)),
  },

  // NEW (per instructions)
  sidebarCardWrap: {
    width: "100%",
  },

  searchCard: {
    backgroundColor: "#1D2125",
    borderRadius: 18,
    padding: 12,
    borderWidth: 1,
    borderColor: "#2A3137",
  },
  searchRow: { flexDirection: "row", gap: 10, alignItems: "center" },
  searchInput: {
    flex: 1,
    backgroundColor: "#121518",
    color: "#E8ECEF",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
  },
  searchBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#2A3237",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.10)",
  },

  // Posts card
  postCard: {
    backgroundColor: "#2A2F34",
    borderRadius: 12,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
  },
  postHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  postHeaderLeft: { flexDirection: "row", alignItems: "center", gap: 10 },
  postAvatar: { width: 28, height: 28, borderRadius: 14, backgroundColor: "#333" },
  postAuthor: { color: "#E8ECEF", fontWeight: "700" },
  postMeta: { color: "#9AA4AE", fontSize: 12, fontWeight: "700" },
  postBody: { color: "#C8D0D6", marginTop: 10, lineHeight: 18 },

  // Group/Project rows
  resultRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#2A2F34",
    padding: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
  },
  resultIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: "#cfd6cf",
    alignItems: "center",
    justifyContent: "center",
  },
  resultTitle: { color: "#E8ECEF", fontWeight: "900" },
  resultSub: { color: "#9AA4AE", fontSize: 12, marginTop: 2 },
  badge: { color: "#9AA4AE", fontWeight: "900" },

  // Users
  userRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#2A2F34",
    padding: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
  },
  userAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#333" },
  userName: { color: "#E8ECEF", fontWeight: "900" },
  userSub: { color: "#9AA4AE", fontSize: 12, marginTop: 2 },

  // inline buttons
  inlineBtn: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.18)",
    backgroundColor: "rgba(0,0,0,0.28)",
  },
  inlineBtnPrimary: {
    backgroundColor: "#245C49",
    borderColor: "rgba(255,255,255,0.12)",
  },
  inlineBtnGhost: {
    backgroundColor: "transparent",
    borderColor: "rgba(255,255,255,0.20)",
  },
  inlineBtnGhostDanger: {
    backgroundColor: "transparent",
    borderColor: "rgba(182, 30, 30, 1)",
  },
  inlineBtnText: { color: "#fff", fontWeight: "900", fontSize: 12 },

  // modal
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  modalCard: {
    width: "100%",
    maxWidth: 720,
    backgroundColor: "#1D2125",
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: "#2A3137",
    maxHeight: "85%",
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(255,255,255,0.06)",
    marginBottom: 10,
  },
  modalAvatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: "#333" },
  modalTitle: { color: "#E8ECEF", fontWeight: "900", fontSize: 16 },
  modalBody: { color: "#C8D0D6", fontSize: 14, lineHeight: 20 },
  attachGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 10,
  },
  attachmentThumb: { width: 86, height: 86, borderRadius: 6, backgroundColor: "#333" },
  fileChip: {
    backgroundColor: "#1D2125",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.12)",
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
  },
  moreChip: {
    width: 86,
    height: 86,
    borderRadius: 6,
    backgroundColor: "#121518",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  moreChipText: {
    color: "#E8ECEF",
    fontWeight: "900",
    fontSize: 18,
  },
  postFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 12,
  },

  trendingCard: {
    backgroundColor: "#1D2125",
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: "#2A3137",
  },
  trendingTitle: { color: "#E8ECEF", fontSize: 16, fontWeight: "800", marginBottom: 12 },

  groupRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#2A2F34",
    padding: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
  },
  groupIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: "#cfd6cf",
    alignItems: "center",
    justifyContent: "center",
  },
  groupName: { color: "#E8ECEF", fontWeight: "800" },
  groupMeta: { color: "#9AA4AE", fontSize: 12, marginTop: 2 },
});
