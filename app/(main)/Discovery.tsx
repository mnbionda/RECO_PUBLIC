// app/(main)/discovery.tsx
import { AntDesign, Feather } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import { Link, useRouter } from "expo-router";
import { collection, getDocs, limit, query } from "firebase/firestore";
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
import { db } from "../../lib/firebase";

import {
  Attachment,
  createPost,
  fetchFollowingPostsPage,
  fetchPostsPage,
  fetchTrendingPostsBucketed,
  isPostLiked,
  likePost,
  PostDoc,
  deletePost as svcDeletePost,
  unlikePost,
} from "../../lib/services/posts";
import { getUserProfile } from "../../lib/services/users";

import { LocalFile } from "@/lib/fbGroups";

/** ---------- Helpers ---------- */
const toMs = (t: any): number =>
  t?.toDate ? t.toDate().getTime() : typeof t === "number" ? t : Date.now();

const openUrl = (url?: string | null) => {
  if (!url) return;
  Linking.openURL(url).catch(() => {});
};

const MAX_ITEMS = 100;
const PAGE_SIZE = 10;

// Matches your profile screen “sheet” feel
const MID_COL_MAX_W = 860;

const MAX_PREVIEW_ATTACHMENTS = 4;

type TabKey = "trending" | "following" | "new";

type AuthorMini = { displayName: string; photoURL: string | null };

type TrendingGroup = {
  id: string;
  title?: string;
  members?: string[];
  memberCount?: number;
  description?: string | null;
};

export default function DiscoveryScreen() {
  const { user } = React.useContext(UserContext);
  const [tab, setTab] = useState<TabKey>(!user?.uid ? "trending" : "following");
  const { width } = useWindowDimensions();

  /** ---------- Sidebar positioning constants + derived layout ---------- */
  const SIDEBAR_W = 340;
  const COL_GAP = 16;
  const PAGE_PAD = 16;

  // content width inside pageInner padding
  const contentW = Math.max(0, width - PAGE_PAD * 2);

  // show sidebar at your breakpoint (same as before)
  const showSidebar = width >= 980;

  // mid column width (it’s centered, max MID_COL_MAX_W)
  const midW = Math.min(MID_COL_MAX_W, contentW);

  // can we fit the sidebar entirely in the RIGHT “gutter” next to a centered midCol?
  const floatSidebar = showSidebar && (contentW - midW) / 2 >= SIDEBAR_W + COL_GAP;

  // place sidebar immediately to the right of the centered midCol
  const sidebarLeft = PAGE_PAD + (contentW - midW) / 2 + midW + COL_GAP;

  // Right sidebar state
  const [qText, setQText] = useState("");

  // Trending groups
  const [groups, setGroups] = useState<TrendingGroup[]>([]);
  const [loadingGroups, setLoadingGroups] = useState(false);

  const [trendingAll, setTrendingAll] = useState<PostDoc[]>([]);
  const [trendingShown, setTrendingShown] = useState<PostDoc[]>([]);

  // Feed state
  const [items, setItems] = useState<PostDoc[]>([]);
  const [cursor, setCursor] = useState<any | null>(null); // for "new"
  const [followingCursorTime, setFollowingCursorTime] = useState<number | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);

  // Author cache (uid -> mini profile)
  const [authors, setAuthors] = useState<Record<string, AuthorMini>>({});

  // Modal state
  const [openPost, setOpenPost] = useState<PostDoc | null>(null);

  // Like map (postId -> boolean)
  const [liked, setLiked] = useState<Record<string, boolean>>({});

  const router = useRouter();

  const goSearch = () => {
    const q = qText.trim();
    if (!q) return;
    router.push({ pathname: "/search", params: { q } });
  };

  const hydrateLikes = async (batch: PostDoc[]) => {
    if (!user?.uid || batch.length === 0) return;
    const entries = await Promise.all(
      batch.map(async (p) => [p.id, await isPostLiked(user.uid!, p.id)] as const)
    );
    setLiked((prev) => ({ ...prev, ...Object.fromEntries(entries) }));
  };

  const toggleLike = async (postId: string) => {
    if (!user?.uid) return;
    const was = !!liked[postId];

    // optimistic
    setLiked((prev) => ({ ...prev, [postId]: !was }));

    const bump = (arr: PostDoc[]) =>
      arr.map((p) =>
        p.id === postId ? { ...p, likeCount: (p.likeCount || 0) + (was ? -1 : 1) } : p
      );

    // update whichever list is currently rendered + caches
    setItems(bump);
    setTrendingShown(bump);
    setTrendingAll(bump);

    // also close/open modal should reflect updated count
    setOpenPost((p) =>
      p?.id === postId ? { ...p, likeCount: (p.likeCount || 0) + (was ? -1 : 1) } : p
    );

    try {
      if (was) await unlikePost(user.uid, postId);
      else await likePost(user.uid, postId);
    } catch {
      // revert on failure
      setLiked((prev) => ({ ...prev, [postId]: was }));

      const revert = (arr: PostDoc[]) =>
        arr.map((p) =>
          p.id === postId ? { ...p, likeCount: (p.likeCount || 0) + (was ? 1 : -1) } : p
        );

      setItems(revert);
      setTrendingShown(revert);
      setTrendingAll(revert);

      setOpenPost((p) =>
        p?.id === postId ? { ...p, likeCount: (p.likeCount || 0) + (was ? 1 : -1) } : p
      );
    }
  };

  const onDeletePost = async (postId: string) => {
    if (!user?.uid) return;
    try {
      await svcDeletePost(postId, user.uid);

      setItems((prev) => prev.filter((p) => p.id !== postId));
      setTrendingShown((prev) => prev.filter((p) => p.id !== postId));
      setTrendingAll((prev) => prev.filter((p) => p.id !== postId));
      setLiked((prev) => {
        const next = { ...prev };
        delete next[postId];
        return next;
      });

      setOpenPost((p) => (p?.id === postId ? null : p));
    } catch (e: any) {
      console.warn(e?.message || e);
    }
  };

  /** ---------- Load trending groups (top 5 by members.length or memberCount) ---------- */
  useEffect(() => {
    let mounted = true;
    (async () => {
      setLoadingGroups(true);
      try {
        const snap = await getDocs(query(collection(db, "groups"), limit(60)));
        const all = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as TrendingGroup[];

        const sorted = all
          .slice()
          .sort((a, b) => {
            const ac = typeof a.memberCount === "number" ? a.memberCount : (a.members?.length ?? 0);
            const bc = typeof b.memberCount === "number" ? b.memberCount : (b.members?.length ?? 0);
            return bc - ac;
          })
          .slice(0, 5);

        if (mounted) setGroups(sorted);
      } catch (e) {
        console.warn(e);
        if (mounted) setGroups([]);
      } finally {
        if (mounted) setLoadingGroups(false);
      }
    })();

    return () => {
      mounted = false;
    };
  }, []);

  /** ---------- Reset feed when tab changes ---------- */
  useEffect(() => {
    setItems([]);
    setHasMore(true);
    setCursor(null);
    setFollowingCursorTime(null);

    if (tab === "trending") {
      setTrendingAll([]);
      setTrendingShown([]);
    }
  }, [tab]);

  /** ---------- Load first page on tab change ---------- */
  useEffect(() => {
    let mounted = true;
    (async () => {
      setLoading(true);
      try {
        let pageItems: PostDoc[] = [];
        let pageHasMore = false;

        if (tab === "following") {
          if (!user?.uid) {
            pageItems = [];
            pageHasMore = false;
          } else {
            const page = await fetchFollowingPostsPage(user.uid, PAGE_SIZE, null);
            pageItems = page.items;
            pageHasMore = page.hasMore;
            if (mounted) setFollowingCursorTime(page.cursorTimeMs);
          }
        } else if (tab === "trending") {
          const all = await fetchTrendingPostsBucketed(100);
          if (!mounted) return;

          setTrendingAll(all);
          const first = all.slice(0, PAGE_SIZE);
          setTrendingShown(first);
          setHasMore(first.length < all.length);

          await hydrateAuthors(first, authors, setAuthors);
          await hydrateLikes(first);
          return;
        } else {
          const page = await fetchPostsPage(PAGE_SIZE, null);
          pageItems = page.items;
          pageHasMore = page.hasMore;
          if (mounted) setCursor(page.cursor);
        }

        if (!mounted) return;

        setItems(pageItems.slice(0, MAX_ITEMS));
        setHasMore(pageHasMore && pageItems.length < MAX_ITEMS);

        await hydrateAuthors(pageItems, authors, setAuthors);
        await hydrateLikes(pageItems);
      } finally {
        if (mounted) setLoading(false);
      }
    })();

    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, user?.uid]);

  const loadMore = async () => {
    if (!hasMore || loading) return;

    const currentLen = tab === "trending" ? trendingShown.length : items.length;
    if (currentLen >= MAX_ITEMS) return;

    setLoading(true);
    try {
      let nextItems: PostDoc[] = [];
      let nextHasMore = false;

      if (tab === "following") {
        if (!user?.uid) return;
        const page = await fetchFollowingPostsPage(user.uid, PAGE_SIZE, followingCursorTime);
        nextItems = page.items;
        nextHasMore = page.hasMore;
        setFollowingCursorTime(page.cursorTimeMs);
      } else if (tab === "trending") {
        const start = trendingShown.length;
        const next = trendingAll.slice(start, start + PAGE_SIZE);

        if (!next.length) {
          setHasMore(false);
          return;
        }

        setTrendingShown((prev) => [...prev, ...next]);
        setHasMore(start + next.length < trendingAll.length);

        await hydrateAuthors(next, authors, setAuthors);
        await hydrateLikes(next);
        return;
      } else {
        const page = await fetchPostsPage(PAGE_SIZE, cursor);
        nextItems = page.items;
        nextHasMore = page.hasMore;
        setCursor(page.cursor);
      }

      // Dedup against current list (important for following feed with <= cutoff)
      const existing = new Set(items.map((p) => p.id));
      const deduped = nextItems.filter((p) => !existing.has(p.id));

      const newLen = items.length + deduped.length;
      setItems((prev) => [...prev, ...deduped].slice(0, MAX_ITEMS));
      setHasMore(nextHasMore && newLen < MAX_ITEMS);

      await hydrateAuthors(deduped, authors, setAuthors);
      await hydrateLikes(deduped);
    } finally {
      setLoading(false);
    }
  };

  const Sidebar = useMemo(() => {
    return (
      <RightSidebar
        qText={qText}
        setQText={setQText}
        goSearch={goSearch}
        loadingGroups={loadingGroups}
        groups={groups}
      />
    );
  }, [qText, loadingGroups, groups]);

  const content = (
    <View style={styles.midCol}>
      <View style={styles.tabsRow}>
        <TopTabs
          active={tab}
          onChange={(k) => setTab(k as TabKey)}
          tabs={[
            { key: "following", label: "Following" },
            { key: "trending", label: "Trending" },
            { key: "new", label: "New" },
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
                onSubmitEditing={() => goSearch()}
              />
              <TouchableOpacity style={styles.searchBtn} onPress={() => goSearch()}>
                <Feather name="search" size={18} color="#E8ECEF" />
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        {user?.uid ? (
          <PostComposer
            onPostCreated={(p) => {
              hydrateAuthors([p], authors, setAuthors);
              hydrateLikes([p]);

              if (tab === "trending") {
                setTrendingAll((prev) => [p, ...prev].slice(0, MAX_ITEMS));
                setTrendingShown((prev) => [p, ...prev].slice(0, Math.max(PAGE_SIZE, prev.length)));
              } else {
                setItems((prev) => [p, ...prev].slice(0, MAX_ITEMS));
              }
            }}
          />
        ) : null}

        {tab === "following" && !user?.uid ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>Log in to see posts from people you follow.</Text>
          </View>
        ) : (
          <FlatList
            data={tab === "trending" ? trendingShown : items}
            keyExtractor={(p) => p.id}
            contentContainerStyle={{ paddingBottom: 18 }}
            renderItem={({ item }) => (
              <PostPreviewCard
                post={item}
                author={authors[item.authorId]}
                viewerUid={user?.uid ?? null}
                isLiked={!!liked[item.id]}
                onLike={() => toggleLike(item.id)}
                onDelete={() => onDeletePost(item.id)}
                onPress={() => setOpenPost(item)}
              />
            )}
            ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
            onEndReached={loadMore}
            onEndReachedThreshold={0.6}
            ListFooterComponent={
              loading ? (
                <View style={{ paddingVertical: 14 }}>
                  <ActivityIndicator color="#E8ECEF" />
                </View>
              ) : null
            }
          />
        )}
      </View>
    </View>
  );

  return (
    <ScrollView style={styles.page}>
      <View style={styles.pageInner}>
        <View style={styles.row}>
          {/* midCol is centered in the row */}
          {content}

          {/* If we can't float it, keep it in-flow on the right (current behavior) */}
          {showSidebar && !floatSidebar ? <View style={styles.sidebar}>{Sidebar}</View> : null}
        </View>

        {/* If we CAN float it, render it out-of-flow so midCol stays perfectly centered */}
        {showSidebar && floatSidebar ? (
          <View style={[styles.sidebarFloat, { left: sidebarLeft }]}>
            {Sidebar}
          </View>
        ) : null}
      </View>

      <PostModal
        post={openPost}
        author={openPost ? authors[openPost.authorId] : undefined}
        viewerUid={user?.uid ?? null}
        liked={openPost ? !!liked[openPost.id] : false}
        onLike={() => openPost && toggleLike(openPost.id)}
        onDelete={() => openPost && onDeletePost(openPost.id)}
        onClose={() => setOpenPost(null)}
      />
    </ScrollView>
  );
}

function RightSidebar({
  qText,
  setQText,
  goSearch,
  loadingGroups,
  groups,
}: {
  qText: string;
  setQText: (v: string) => void;
  goSearch: () => void;
  loadingGroups: boolean;
  groups: TrendingGroup[];
}) {
  return (
    <>
      <View style={styles.searchCard}>
        <View style={styles.searchRow}>
          <TextInput
            value={qText}
            onChangeText={setQText}
            placeholder="Search…"
            placeholderTextColor="#9AA4AE"
            style={styles.searchInput}
            returnKeyType="search"
            onSubmitEditing={goSearch}
          />
          <TouchableOpacity style={styles.searchBtn} onPress={goSearch}>
            <Feather name="search" size={18} color="#E8ECEF" />
          </TouchableOpacity>
        </View>
      </View>

      <View style={{ height: 12 }} />

      <View style={styles.trendingCard}>
        <Text style={styles.trendingTitle}>Trending groups</Text>

        {loadingGroups ? (
          <View style={{ paddingVertical: 16 }}>
            <ActivityIndicator color="#E8ECEF" />
          </View>
        ) : groups.length === 0 ? (
          <Text style={{ color: "#9AA4AE" }}>No groups</Text>
        ) : (
          <View style={{ gap: 10 }}>
            {groups.map((g) => {
              const count =
                typeof g.memberCount === "number" ? g.memberCount : (g.members?.length ?? 0);
              return (
                <Link key={g.id} href={{ pathname: "/group/[groupId]", params: { groupId: g.id } }} asChild>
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
    </>
  );
}

function PostComposer({ onPostCreated }: { onPostCreated: (p: PostDoc) => void }) {
  const { user } = React.useContext(UserContext);
  const [text, setText] = useState("");
  const [files, setFiles] = useState<LocalFile[]>([]);
  const [posting, setPosting] = useState(false);

  const addFile = async () => {
    const res = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
    if (res.canceled) return;

    const next: LocalFile[] = (res.assets ?? []).map((a) => ({
      uri: a.uri,
      name: a.name || null,
      mime: a.mimeType || null,
    }));
    setFiles((prev) => [...prev, ...next]);
  };

  const removeAt = (idx: number) => setFiles((prev) => prev.filter((_, i) => i !== idx));

  const submit = async () => {
    if (!user?.uid) return;
    if (!text.trim() && files.length === 0) return;

    setPosting(true);
    try {
      const post = await createPost(user.uid, { text: text.trim(), projectId: null }, files);
      setText("");
      setFiles([]);
      onPostCreated(post);
    } catch (e: any) {
      console.warn(e?.message || e);
    } finally {
      setPosting(false);
    }
  };

  return (
    <View style={styles.composer}>
      <TextInput
        value={text}
        onChangeText={setText}
        placeholder="Share what you’ve been working on…"
        placeholderTextColor="#9AA4AE"
        style={styles.input}
        multiline
      />

      {files.length > 0 && (
        <View style={styles.attachGrid}>
          {files.map((f, i) => (
            <View key={`${f.uri}_${i}`} style={styles.attachmentChip}>
              {f.mime?.startsWith("image/") ? (
                <Image source={{ uri: f.uri }} style={styles.attachmentThumb} />
              ) : (
                <Text style={styles.attachmentName} numberOfLines={1}>
                  {f.name || "file"}
                </Text>
              )}
              <TouchableOpacity onPress={() => removeAt(i)} style={styles.removeX}>
                <Text style={{ color: "white" }}>✕</Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      )}

      <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
        <TouchableOpacity style={[styles.btn, styles.attachBtn]} onPress={addFile} disabled={posting}>
          <Feather name="paperclip" size={16} color="#E5E7EB" />
          <Text style={styles.attachBtnText}>Add file</Text>
        </TouchableOpacity>

        <View style={{ flex: 1 }} />

        <TouchableOpacity style={[styles.btn, styles.btnPrimary]} onPress={submit} disabled={posting}>
          {posting ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>Post</Text>}
        </TouchableOpacity>
      </View>
    </View>
  );
}

/** ---------- Post Preview Card ---------- */
function PostPreviewCard({
  post,
  author,
  onPress,
  viewerUid,
  isLiked,
  onLike,
  onDelete,
}: {
  post: PostDoc;
  author?: AuthorMini;
  onPress: () => void;
  viewerUid: string | null;
  isLiked: boolean;
  onLike: () => void;
  onDelete: () => void;
}) {
  const displayName = author?.displayName ?? post.authorId;
  const avatar = author?.photoURL ?? "https://i.pravatar.cc/100?img=8";

  const isOwner = !!viewerUid && viewerUid === post.authorId;

  const stop = (e: any) => e?.stopPropagation?.();

  const isImg = (a: Attachment) => !!a.contentType && a.contentType.startsWith("image/");

  return (
    <Pressable onPress={onPress} style={styles.postCard}>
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
                      onPress={(e: any) => {
                        stop(e);
                        openUrl(a.url);
                      }}
                      activeOpacity={0.9}
                    >
                      <Image source={{ uri: a.url }} style={styles.attachmentThumb} />
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      key={`${a.url}_${idx}`}
                      onPress={(e: any) => {
                        stop(e);
                        openUrl(a.url);
                      }}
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
                      onPress(); // open modal showing all attachments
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

/** ---------- Post Modal (full post) ---------- */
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

  const isImg = (a: Attachment) => !!a.contentType && a.contentType.startsWith("image/");

  return (
    <Modal visible={!!post} transparent animationType="fade" onRequestClose={onClose}>
      {/* Clicking backdrop closes */}
      <Pressable style={styles.modalBackdrop} onPress={onClose}>
        {/* Clicking inside should NOT close */}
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
                    <TouchableOpacity key={idx} onPress={() => openUrl(a.url)}>
                      <Image source={{ uri: a.url }} style={styles.attachmentThumb} />
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity key={idx} onPress={() => openUrl(a.url)} style={styles.fileChip}>
                      <Text numberOfLines={1} style={{ color: "#E8ECEF" }}>
                        {a.name}
                      </Text>
                    </TouchableOpacity>
                  )
                )}
              </View>
            )}

            {/* Footer controls: like + count + timestamp */}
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
                <TouchableOpacity
                  onPress={onLike}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  disabled={!viewerUid}
                >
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
        {
          displayName: prof?.displayName ?? uid,
          photoURL: prof?.photoURL ?? null,
        },
      ] as const;
    })
  );

  setAuthors((prev) => ({ ...prev, ...Object.fromEntries(entries) }));
}

/** ---------- Styles ---------- */
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#0f1011" },

  // ✅ updated per instructions
  pageInner: {
    alignSelf: "stretch",
    width: "100%",
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 24,
  },

  // ✅ updated per instructions
  row: {
    flexDirection: Platform.OS === "web" ? "row" : "column",
    gap: 16,
    alignItems: "flex-start",
    ...(Platform.OS === "web" ? ({ justifyContent: "center" } as any) : null),
  },

  // ✅ updated per instructions
  midCol: {
    width: "100%",
    maxWidth: MID_COL_MAX_W,
    flexShrink: 1,
  },

  tabsRow: {
    alignItems: "flex-start",
    marginBottom: 10,
  },

  sheet: {
    backgroundColor: "#1D2125",
    borderRadius: 24,
    padding: 16,
    borderWidth: 1,
    borderColor: "#2A3137",
    width: "100%",
    minHeight: 300,
  },

  postCard: {
    backgroundColor: "#2A2F34",
    borderRadius: 12,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
  },
  postHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  postHeaderLeft: { flexDirection: "row", alignItems: "center", gap: 10 },
  postAvatar: { width: 28, height: 28, borderRadius: 14, backgroundColor: "#333" },
  postAuthor: { color: "#E8ECEF", fontWeight: "700" },

  postBody: { color: "#C8D0D6", marginTop: 10, lineHeight: 18 },

  postFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 12,
  },

  // in-flow sidebar (kept, sticky bits optional)
  sidebar: {
    width: 340,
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

  // ✅ new floating sidebar style per instructions
  sidebarFloat: {
    width: 340,
    zIndex: 50,
    top: 64,
    ...(Platform.OS === "web" ? ({ position: "fixed" } as any) : ({ position: "absolute" } as any)),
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

  empty: { alignItems: "center", justifyContent: "center", paddingVertical: 26 },
  emptyText: { color: "#9AA4AE", textAlign: "center" },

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

  fileChip: {
    backgroundColor: "#1D2125",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.12)",
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    maxWidth: 240,
  },

  composer: {
    backgroundColor: "#2A2F34",
    borderRadius: 12,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
    marginBottom: 12,
  },
  input: {
    backgroundColor: "#121518",
    color: "#E8ECEF",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
    minHeight: 44,
  },

  attachGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 10,
  },
  attachmentChip: {
    position: "relative",
    backgroundColor: "#1D2125",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
    borderRadius: 8,
    padding: 6,
  },
  attachmentThumb: { width: 86, height: 86, borderRadius: 6, backgroundColor: "#333" },
  attachmentName: { maxWidth: 160, color: "#E8ECEF" },
  removeX: {
    position: "absolute",
    top: -8,
    right: -8,
    backgroundColor: "#0009",
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },

  btn: {
    marginTop: 6,
    paddingVertical: 8,
    paddingHorizontal: 18,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  btnPrimary: { backgroundColor: "#245C49" },
  btnText: { color: "white", fontWeight: "700" },
  attachBtn: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: "#121518",
    borderWidth: 1,
    borderColor: "#1F2937",
  },
  attachBtnText: {
    marginLeft: 6,
    color: "#E5E7EB",
    fontSize: 13,
    fontWeight: "500",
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
});
