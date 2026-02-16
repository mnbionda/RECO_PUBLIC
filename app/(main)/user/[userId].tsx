// app/user/[userId].tsx
import { AntDesign, Feather } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import { Link, useLocalSearchParams } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where
} from "firebase/firestore";

import TopTabs from "../../../components/dashboard/TopTabs";
import ProjectCard, { type Project as UIProject } from "../../../components/dashboard/projects/ProjectCard";
import { UserContext } from "../../../context/UserContext";
import { db } from "../../../lib/firebase";

import {
  Attachment,
  LocalFile,
  PostDoc,
  createPost,
  fetchUserPostsPage,
  isPostLiked,
  likePost,
  deletePost as svcDeletePost,
  unlikePost,
} from "../../../lib/services/posts";
import { getUserProfile } from "../../../lib/services/users";

/** ---------- Types ---------- */
type UserDoc = {
  displayName?: string | null;
  photoURL?: string | null;
  bio?: string | null;
};
type UserDocWithId = UserDoc & { id: string };
type Visibility = "public" | "private";

/** ---------- Helpers ---------- */
const toMs = (t: any): number =>
  t?.toDate ? t.toDate().getTime() : (typeof t === "number" ? t : Date.now());

const INITIAL_POSTS_PAGE = 5;
const NEXT_POSTS_PAGE = 10;

/** Count tasks marked as “done” by this user per day */
/** Count contributions per day for this user.
 *  Rules:
 *   - count tasks where completed==true AND
 *     ( project has only this user as member  OR  task.assigneeId === uid )
 *   - day bucket from completedAt timestamp
 */
async function fetchContributionCounts(uid: string): Promise<Record<string, number>> {
  const out: Record<string, number> = {};

  // Projects the user belongs to
  const projSnap = await getDocs(
    query(collection(db, "projects"), where("members", "array-contains", uid))
  );

  for (const projDoc of projSnap.docs) {
    const projectId = projDoc.id;
    const members: string[] = ((projDoc.data() as any).members ?? []) as string[];
    const singleMemberOnly = members.length <= 1; // “only member” case

    const baseCol = collection(db, "projects", projectId, "tasks");

    const qTasks = singleMemberOnly
      ? query(baseCol, where("completed", "==", true))
      : query(baseCol, where("completed", "==", true), where("assigneeId", "==", uid));

    const tasksSnap = await getDocs(qTasks);
    tasksSnap.forEach((t) => {
      const data = t.data() as any;
      const ts = data.completedAt;
      const d: Date | null = ts?.toDate ? ts.toDate() : null;
      if (!d) return;
      const key = d.toISOString().slice(0, 10); // YYYY-MM-DD
      out[key] = (out[key] ?? 0) + 1;
    });
  }

  return out;
}


/** Projects shown on a profile:
 *  - Always include projects where (profileUser ∈ members)
 *  - If viewer is not a member ⇒ show only visibility=="public"
 *  - If viewer IS a member ⇒ show both public and the private ones they share
 */
async function fetchProjectsForProfile(profileUid: string, viewerUid: string | null) {
  const snap = await getDocs(query(collection(db, "projects"), where("members", "array-contains", profileUid)));
  const all = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as ProjectDoc[];

  if (!viewerUid) {
    return all.filter((p) => p.visibility === "public");
  }
  return all.filter((p) => p.visibility === "public" || (Array.isArray(p.members) && p.members.includes(viewerUid)));
}


function startOfDay(d: Date) { const x = new Date(d); x.setHours(0,0,0,0); return x; }
function addDays(d: Date, n: number) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }

/** Last year heatmap */
function buildHeatmap(daysMap: Record<string, number>) {
  const today = startOfDay(new Date());
  const start = addDays(today, -365 + 1); // last 365 days inclusive
  const cells: Array<{ date: Date; count: number; level: number }> = [];
  for (let d = start; d <= today; d = addDays(d, 1)) {
    const c = daysMap[d.toISOString().slice(0, 10)] ?? 0;
    const level = c === 0 ? 0 : c === 1 ? 1 : c <= 3 ? 2 : c <= 6 ? 3 : 4;
    cells.push({ date: d, count: c, level });
  }
  return { cells, start, end: today };
}

/** Public projects (fallback to membership if you don't have visibility yet) */
type ProjectDoc = {
  id: string;
  name: string;
  description?: string | null;
  visibility?: Visibility;
  members?: string[]; // added so callers can check membership without a type error
  createdAt?: any;
  updatedAt?: any;
};
async function fetchUserPublicProjects(uid: string): Promise<ProjectDoc[]> {
  try {
    const q = query(
      collection(db, "projects"),
      where("members", "array-contains", uid as any),
      where("visibility", "==", "public" as any)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
  } catch {
    const snap = await getDocs(query(collection(db, "projects"), where("members", "array-contains", uid as any)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
  }
}

/** Progress = completed / total (completed uses the `completed` flag) */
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

/** ---------- Screen ---------- */
type TabKey = "overview" | "projects" | "following" | "favourites";
const MAX_W = 860;

export default function ProfileScreen() {
  const { user } = React.useContext(UserContext);
  const params = useLocalSearchParams<{ userId?: string }>();
  const userId = Array.isArray(params.userId) ? params.userId[0] : params.userId ?? "";

  const [profile, setProfile] = useState<UserDoc | null>(null);
  const [tab, setTab] = useState<TabKey>("overview");

  // Follow status (viewer → profile user)
  const [isFollowing, setIsFollowing] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);

  // Contributions
  const [heat, setHeat] = useState<ReturnType<typeof buildHeatmap> | null>(null);

  // Posts state
  const [posts, setPosts] = useState<PostDoc[]>([]);
  const [postCursor, setPostCursor] = useState<any | null>(null);
  const [postsHasMore, setPostsHasMore] = useState<boolean>(true);
  const [loadingPosts, setLoadingPosts] = useState(false);

  // Like map (postId -> boolean)
  const [liked, setLiked] = useState<Record<string, boolean>>({});

  // Author cache (uid -> {displayName, photoURL})
  const [authorCache, setAuthorCache] = useState<Record<string, { displayName: string; photoURL: string | null }>>({});

  // Projects tab
  const [projCards, setProjCards] = useState<UIProject[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);

  // Following tab
  const [followingUsers, setFollowingUsers] = useState<UserDocWithId[]>([]);
  const [loadingFollowing, setLoadingFollowing] = useState(false);

  // Favourites tab
  const [likedPosts, setLikedPosts] = useState<PostDoc[]>([]);
  const [loadingLikes, setLoadingLikes] = useState(false);

  /** Load user + contributions + first page of posts */
  useEffect(() => {
    let mounted = true;
    (async () => {
      const docU = await getUserProfile(userId);
      if (mounted) {
        setProfile(docU || {});
        if (docU) {
          setAuthorCache((prev) => ({
            ...prev,
            [userId]: { displayName: docU.displayName ?? "(no name)", photoURL: docU.photoURL ?? null },
          }));
        }
      }

      const counts = await fetchContributionCounts(userId);
      if (mounted) setHeat(buildHeatmap(counts));

      setLoadingPosts(true);
      const page = await fetchUserPostsPage(userId, INITIAL_POSTS_PAGE, null);
      if (!mounted) return;
      setPosts(page.items);
      setPostCursor(page.cursor);
      setPostsHasMore(page.hasMore);
      setLoadingPosts(false);

      if (user?.uid) {
        const entries = await Promise.all(
          page.items.map(async (p) => [p.id, await isPostLiked(user.uid!, p.id)] as const)
        );
        setLiked(Object.fromEntries(entries));
      }
    })();
    return () => { mounted = false; };
  }, [userId, user?.uid]);

  /** Follow status for header button */
  useEffect(() => {
    let mounted = true;
    (async () => {
      if (!user?.uid || user.uid === userId) return;
      const ref = doc(db, "users", user.uid, "following", userId);
      const snap = await getDoc(ref);
      if (mounted) setIsFollowing(snap.exists());
    })();
    return () => { mounted = false; };
  }, [user?.uid, userId]);

  /** Projects tab */
  useEffect(() => {
    if (tab !== "projects") return;
    let mounted = true;
    (async () => {
      setLoadingProjects(true);

      // viewer may be null (logged out) – handled in helper
      const viewerUid = user?.uid ?? null;
      const docs = await fetchProjectsForProfile(userId, viewerUid);

      const cards: UIProject[] = [];
      for (const p of docs) {
        const progress = await getProjectProgressFraction(p.id); // uses completed flag now
        cards.push({
          id: p.id,
          name: p.name,
          description: p.description ?? null,
          progress,
          visibility: (p.visibility as any) || "private",
          createdAt: toMs(p.createdAt),
          updatedAt: toMs(p.updatedAt),
        });
      }
      if (mounted) setProjCards(cards);
      setLoadingProjects(false);
    })();
    return () => { mounted = false; };
  }, [tab, userId, user?.uid]);

  /** Following tab */
  useEffect(() => {
    if (tab !== "following") return;
    let mounted = true;
    (async () => {
      setLoadingFollowing(true);
      const snap = await getDocs(collection(db, "users", userId, "following"));
      const targets = await Promise.all(
        snap.docs.map(async (d) => {
          const tid = (d.data() as any).id as string;
          const t = await getUserProfile(tid);
          return { id: tid, displayName: t?.displayName ?? "(no name)", photoURL: t?.photoURL ?? null };
        })
      );
      if (mounted) setFollowingUsers(targets);
      setLoadingFollowing(false);
    })();
    return () => { mounted = false; };
  }, [tab, userId]);

  /** Favourites tab (load liked posts and hydrate author cache) */
  useEffect(() => {
    if (tab !== "favourites") return;
    let mounted = true;
    (async () => {
      setLoadingLikes(true);
      const likesSnap = await getDocs(collection(db, "users", userId, "likes"));
      const postIds = likesSnap.docs.map((d) => (d.data() as any).postId as string);

      const postsOut: PostDoc[] = [];
      const missingAuthors = new Set<string>();

      for (const pid of postIds) {
        const p = await getDoc(doc(db, "posts", pid));
        if (p.exists()) {
          const post = { id: p.id, ...(p.data() as any) } as PostDoc;
          postsOut.push(post);
          if (!authorCache[post.authorId]) missingAuthors.add(post.authorId);
        }
      }

      // hydrate cache for authors we don't have yet
      if (missingAuthors.size) {
        const entries = await Promise.all(
          Array.from(missingAuthors).map(async (uid) => {
            const prof = await getUserProfile(uid);
            return [uid, { displayName: prof?.displayName ?? "(no name)", photoURL: prof?.photoURL ?? null }] as const;
          })
        );
        setAuthorCache((prev) => ({ ...prev, ...Object.fromEntries(entries) }));
      }

      if (mounted) setLikedPosts(postsOut.sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt)));
      setLoadingLikes(false);
    })();
    return () => { mounted = false; };
  }, [tab, userId]); // deliberately not depending on authorCache to avoid loops

  const displayName = profile?.displayName ?? "(no name)";
  const avatar = profile?.photoURL || "https://i.pravatar.cc/200?img=13";
  const bioText = (profile?.bio ?? "").trim();

  const follow = async () => {
    if (!user?.uid || user.uid === userId || followBusy) return;
    setFollowBusy(true);
    try {
      await setDoc(doc(db, "users", user.uid, "following", userId), {
        id: userId,
        createdAt: serverTimestamp(),
      });
      setIsFollowing(true);
    } finally {
      setFollowBusy(false);
    }
  };
  const unfollow = async () => {
    if (!user?.uid || user.uid === userId || followBusy) return;
    setFollowBusy(true);
    try {
      await deleteDoc(doc(db, "users", user.uid, "following", userId));
      setIsFollowing(false);
    } finally {
      setFollowBusy(false);
    }
  };

  const loadMorePosts = async () => {
    if (!postsHasMore || loadingPosts || tab !== "overview") return; // guard + only on overview
    setLoadingPosts(true);
    const page = await fetchUserPostsPage(userId, NEXT_POSTS_PAGE, postCursor);
    setPosts((prev) => [...prev, ...page.items]);
    setPostCursor(page.cursor);
    setPostsHasMore(page.hasMore);
    setLoadingPosts(false);

    if (user?.uid) {
      const entries = await Promise.all(
        page.items.map(async (p) => [p.id, await isPostLiked(user.uid!, p.id)] as const)
      );
      setLiked((prev) => ({ ...prev, ...Object.fromEntries(entries) }));
    }
  };
  
  const toggleLike = async (postId: string) => {
    if (!user?.uid) return;
    const was = !!liked[postId];
    setLiked((prev) => ({ ...prev, [postId]: !was }));
    setPosts((prev) =>
      prev.map((p) =>
        p.id === postId ? { ...p, likeCount: (p.likeCount || 0) + (was ? -1 : 1) } : p
      )
    );
    try {
      if (was) await unlikePost(user.uid, postId);
      else await likePost(user.uid, postId);
    } catch {
      // revert on failure
      setLiked((prev) => ({ ...prev, [postId]: was }));
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId ? { ...p, likeCount: (p.likeCount || 0) + (was ? 1 : -1) } : p
        )
      );
    }
  };

  const onDeletePost = async (postId: string) => {
    if (!user?.uid) return;
    try {
      await svcDeletePost(postId, user.uid);
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      setLikedPosts((prev) => prev.filter((p) => p.id !== postId));
    } catch (e: any) {
      console.warn(e?.message || e);
    }
  };

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={{ paddingBottom: 40 }}
      onScroll={({ nativeEvent }) => {
        const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
        const nearBottom = contentOffset.y + layoutMeasurement.height >= contentSize.height - 200;
        if (nearBottom) loadMorePosts();
      }}
      scrollEventThrottle={16}
    >
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerInner}>
          <Image source={{ uri: avatar }} style={styles.avatar} />
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{displayName}</Text>
            {!!bioText && <Text style={styles.bodyText}>{bioText}</Text>}
          </View>

          {/* Follow button (viewer ≠ profile user) */}
          {user?.uid && user.uid !== userId ? (
            <TouchableOpacity
              onPress={isFollowing ? unfollow : follow}
              disabled={followBusy}
              style={[styles.btnSmall, isFollowing ? styles.btnGhostFollow : styles.btnPrimary]}
            >
              <Text style={isFollowing ? styles.btnGhostFollowText : styles.btnText}>
                {isFollowing ? "Unfollow" : "Follow"}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {/* Tabs (right-aligned) */}
      <View style={styles.tabsRow}>
        <TopTabs
          active={tab}
          onChange={(k) => setTab(k as TabKey)}
          tabs={[
            { key: "overview", label: "Overview" },
            { key: "projects", label: "Projects" },
            { key: "following", label: "Following" },
            { key: "favourites", label: "Favourites" },
          ]}
        />
      </View>

      {/* Content */}
      <View style={styles.contentWrap}>
        {tab === "overview" && (
          <View style={styles.sheet}>
            <Text style={styles.sectionTitle}>Contributions</Text>
            {!heat ? (
              <View style={styles.center}><ActivityIndicator color="#E8ECEF" /></View>
            ) : (
              <ContributionHeatmap {...heat} />
            )}

            <View style={{ height: 18 }} />
            <Text style={styles.sectionTitle}>Posts</Text>

            {/* Composer — only if viewing your own profile */}
            {user?.uid === userId ? (
              <PostComposer onPostCreated={(p) => setPosts((prev) => [p, ...prev])} />
            ) : null}

            {/* POSTS FEED */}
            {!posts.length && !loadingPosts ? (
              <View style={styles.empty}><Text style={styles.emptyText}>No posts yet</Text></View>
            ) : (
              <View style={{ gap: 12 }}>
                {posts.map((p) => (
                  <PostCard
                    key={p.id}
                    post={p}
                    authorId={userId}
                    authorName={displayName}
                    authorPhotoURL={avatar}
                    isOwner={user?.uid === p.authorId}
                    liked={!!liked[p.id]}
                    onLike={() => toggleLike(p.id)}
                    onDelete={() => onDeletePost(p.id)}
                  />
                ))}
                {postsHasMore ? (
                  <TouchableOpacity style={styles.loadMore} onPress={loadMorePosts} disabled={loadingPosts}>
                    {loadingPosts ? <ActivityIndicator color="#E8ECEF" /> : <Text style={{ color: "#E8ECEF" }}>Load more</Text>}
                  </TouchableOpacity>
                ) : null}
              </View>
            )}
          </View>
        )}

        {tab === "projects" && (
          <View style={styles.sheet}>
            {loadingProjects ? (
              <View style={styles.center}><ActivityIndicator color="#E8ECEF" /></View>
            ) : projCards.length === 0 ? (
              <View style={styles.empty}><Text style={styles.emptyText}>No public projects</Text></View>
            ) : (
              <View style={{ gap: 12 }}>
                {projCards.map((p: UIProject) => (
                  <Link key={p.id} href={{ pathname: "/project/[projectId]", params: { projectId: p.id } }} asChild>
                    <TouchableOpacity activeOpacity={0.85}>
                      <ProjectCard project={p} />
                    </TouchableOpacity>
                  </Link>
                ))}
              </View>
            )}
          </View>
        )}

        {tab === "following" && (
          <View style={styles.sheet}>
            {loadingFollowing ? (
              <View style={styles.center}><ActivityIndicator color="#E8ECEF" /></View>
            ) : followingUsers.length === 0 ? (
              <View style={styles.empty}><Text style={styles.emptyText}>Not following anyone</Text></View>
            ) : (
              <View style={{ gap: 10 }}>
                {followingUsers.map((u) => (
                  <Link key={u.id} href={{ pathname: "/user/[userId]", params: { userId: u.id } }} asChild>
                    <TouchableOpacity style={styles.followRow}>
                      <Image source={{ uri: u.photoURL || "https://i.pravatar.cc/100?img=5" }} style={styles.followAvatar} />
                      <Text style={styles.followName}>{u.displayName || u.id}</Text>
                    </TouchableOpacity>
                  </Link>
                ))}
              </View>
            )}
          </View>
        )}

        {tab === "favourites" && (
          <View style={styles.sheet}>
            {loadingLikes ? (
              <View style={styles.center}><ActivityIndicator color="#E8ECEF" /></View>
            ) : likedPosts.length === 0 ? (
              <View style={styles.empty}><Text style={styles.emptyText}>No favourites yet</Text></View>
            ) : (
              <View style={{ gap: 12 }}>
                {likedPosts.map((p) => {
                  const author = authorCache[p.authorId] || { displayName: p.authorId, photoURL: null };
                  return (
                    <PostCard
                      key={p.id}
                      post={p}
                      authorId={p.authorId}
                      authorName={author.displayName}
                      authorPhotoURL={author.photoURL || "https://i.pravatar.cc/100?img=8"}
                      isOwner={user?.uid === p.authorId}
                      liked={!!liked[p.id]}
                      onLike={() => toggleLike(p.id)}
                      onDelete={() => onDeletePost(p.id)}
                    />
                  );
                })}
              </View>
            )}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

/** ---------- Composer ---------- */
function PostComposer({ onPostCreated }: { onPostCreated: (p: PostDoc) => void }) {
  const { user } = React.useContext(UserContext);
  const [text, setText] = useState("");
  const [files, setFiles] = useState<LocalFile[]>([]);
  const [posting, setPosting] = useState(false);

  const addFile = async () => {
    const res = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
    if (res.canceled) return;
    const next: LocalFile[] = res.assets.map((a) => ({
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
                <Text style={styles.attachmentName} numberOfLines={1}>{f.name || "file"}</Text>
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

/** ---------- Post Card ---------- */
function PostCard({
  post,
  authorId,
  authorName,
  authorPhotoURL,
  isOwner,
  liked,
  onLike,
  onDelete,
}: {
  post: PostDoc;
  authorId: string;
  authorName: string;
  authorPhotoURL: string;
  isOwner: boolean;
  liked: boolean;
  onLike: () => void;
  onDelete: () => void;
}) {
  const isImg = (a: Attachment) => a.contentType.startsWith("image/");
  const open = (url: string) => Linking.openURL(url);

  return (
    <View style={styles.postCard}>
      {/* Header: avatar + name (clickable to author profile) / bin icon right */}
      <View style={styles.postHeader}>
        <Link href={{ pathname: "/user/[userId]", params: { userId: authorId } }} asChild>
          <TouchableOpacity style={styles.postHeaderLeft} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
            <Image source={{ uri: authorPhotoURL }} style={styles.postAvatar} />
            <Text style={styles.postAuthor}>{authorName}</Text>
          </TouchableOpacity>
        </Link>

        {isOwner ? (
          <TouchableOpacity onPress={onDelete} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Feather name="trash-2" size={18} color="#E8ECEF" />
          </TouchableOpacity>
        ) : null}
      </View>

      {!!post.text && <Text style={styles.postBody}>{post.text}</Text>}

      {!!post.attachments?.length && (
        <View style={styles.attachGrid}>
          {post.attachments.map((a, idx) =>
            isImg(a) ? (
              <TouchableOpacity key={idx} onPress={() => open(a.url)}>
                <Image source={{ uri: a.url }} style={styles.attachmentThumb} />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity key={idx} onPress={() => open(a.url)} style={styles.fileChip}>
                <Text numberOfLines={1} style={{ color: "#E8ECEF" }}>{a.name}</Text>
              </TouchableOpacity>
            )
          )}
        </View>
      )}

      {/* Footer: date left / star right */}
      <View style={styles.postFooter}>
        <Text style={styles.postMeta}>{new Date(toMs(post.createdAt)).toLocaleString()}</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <TouchableOpacity onPress={onLike} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <AntDesign name={liked ? "star" : "staro"} size={18} color={liked ? "#63E6BE" : "#E8ECEF"} />
          </TouchableOpacity>
          <Text style={{ color: "#9AA4AE" }}>{post.likeCount || 0}</Text>
        </View>
      </View>
    </View>
  );
}

/** ---------- Heatmap (responsive, last year) ---------- */
function ContributionHeatmap({ cells }: ReturnType<typeof buildHeatmap>) {
  const [wrapW, setWrapW] = React.useState(0);

  const weeks = Math.ceil(cells.length / 7);
  const gap = 3;
  const yAxisW = 30;
  const sidePad = 6;

  const innerW = Math.max(0, wrapW - yAxisW - sidePad);

  const MIN_CELL = 8;
  const MAX_CELL = 14;

  const fitCell =
    innerW > 0 ? Math.floor((innerW - (weeks - 1) * gap) / weeks) : MIN_CELL;

  const shouldScroll = fitCell < MIN_CELL;
  const cellSize = Math.max(4, Math.min(MAX_CELL, shouldScroll ? MIN_CELL : fitCell));
  const weekColW = cellSize + gap;

  const columns = React.useMemo(() => {
    const out: Array<typeof cells> = [];
    for (let i = 0; i < cells.length; i += 7) out.push(cells.slice(i, i + 7));
    return out;
  }, [cells]);

  const monthLabelFor = (i: number) => {
    const d0 = columns[i]?.[0]?.date;
    const dPrev = columns[i - 1]?.[0]?.date;
    if (!d0) return "";
    const newMonth = i === 0 || (dPrev && d0.getMonth() !== dPrev.getMonth());
    const early = d0.getDate() <= 7;
    return newMonth && early ? d0.toLocaleString(undefined, { month: "short" }) : "";
  };

  const color = (lvl: number) =>
    lvl === 0 ? "#22282d" :
    lvl === 1 ? "#1a3b30" :
    lvl === 2 ? "#245C49" :
    lvl === 3 ? "#2f8b6c" :
                "#63E6BE";

  const gridW = weeks * cellSize + (weeks - 1) * gap;

  // ONE child for the horizontal ScrollView, stacked vertically
  const Grid = (
    <View style={{ width: shouldScroll ? gridW : "100%" }}>
      {/* Month labels */}
      <View style={[styles.monthRow, { marginBottom: 4 }]}>
        {columns.map((_, i) => (
          <Text
            key={`m${i}`}
            style={[styles.monthLabel, { width: weekColW }]}
            numberOfLines={1}
          >
            {monthLabelFor(i)}
          </Text>
        ))}
      </View>

      {/* Grid */}
      <View style={{ flexDirection: "row", gap }}>
        {columns.map((col, i) => (
          <View key={`c${i}`} style={{ gap }}>
            {col.map((c, j) => (
              <View
                key={`${i}-${j}`}
                style={[
                  styles.heatCell,
                  {
                    width: cellSize,
                    height: cellSize,
                    backgroundColor: color(c.level),
                    borderColor: "rgba(255,255,255,0.05)",
                  },
                ]}
              />
            ))}
          </View>
        ))}
      </View>
    </View>
  );

  return (
    <View style={styles.heatOuter} onLayout={(e) => setWrapW(e.nativeEvent.layout.width)}>
      <View style={{ flexDirection: "row", paddingRight: sidePad }}>
        {/* Weekday rail (fixed) */}
        <View style={styles.heatYAxis}>
          <Text style={styles.weekLabel}>Mon</Text>
          <Text style={[styles.weekLabel, { marginTop: cellSize + gap }]}>Wed</Text>
          <Text style={[styles.weekLabel, { marginTop: cellSize + gap }]}>Fri</Text>
        </View>

        {/* Scroll only when needed */}
        {shouldScroll ? (
          <ScrollView
            horizontal
            nestedScrollEnabled
            showsHorizontalScrollIndicator={false}
            bounces={false}
            style={{ flex: 1 }}
          >
            {Grid}
          </ScrollView>
        ) : (
          <View style={{ flex: 1 }}>{Grid}</View>
        )}
      </View>

      {/* Legend */}
      <View style={styles.legendRow}>
        <Text style={styles.legendText}>Less</Text>
        <View style={[styles.legendSwatch, { backgroundColor: "#22282d" }]} />
        <View style={[styles.legendSwatch, { backgroundColor: "#1a3b30" }]} />
        <View style={[styles.legendSwatch, { backgroundColor: "#245C49" }]} />
        <View style={[styles.legendSwatch, { backgroundColor: "#2f8b6c" }]} />
        <View style={[styles.legendSwatch, { backgroundColor: "#63E6BE" }]} />
        <Text style={styles.legendText}>More</Text>
      </View>
    </View>
  );
}

/** ---------- Styles ---------- */
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#0f1011" },

  header: {
    backgroundColor: "#cfd6cf",
    paddingTop: 20,
    paddingBottom: 16,
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 18,
  },
  headerInner: {
    alignSelf: "center",
    width: "100%",
    maxWidth: MAX_W,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 16,
    paddingHorizontal: 16,
  },

  tabsRow: {
    alignSelf: "center",
    width: "100%",
    maxWidth: MAX_W,
    paddingHorizontal: 16,
    marginTop: 10,
    alignItems: "flex-end",
  },

  contentWrap: {
    alignSelf: "center",
    width: "100%",
    maxWidth: MAX_W,
    paddingHorizontal: 16,
    marginTop: 14,
  },

  avatar: { width: 80, height: 80, borderRadius: 40, backgroundColor: "#ddd" },
  title: { color: "#111315", fontWeight: "900", fontSize: 32 },
  bodyText: { color: "#111315", opacity: 0.7, marginTop: 8 },

  sectionTitle: { color: "#E8ECEF", fontSize: 16, fontWeight: "700", marginBottom: 12 },

  sheet: {
    backgroundColor: "#1D2125",
    borderRadius: 24,
    padding: 16,
    borderWidth: 1,
    borderColor: "#2A3137",
  },

  center: { alignItems: "center", justifyContent: "center", paddingVertical: 28 },

  empty: { alignItems: "center", justifyContent: "center", paddingVertical: 28, backgroundColor: "rgba(255,255,255,0.02)", borderRadius: 8 },
  emptyText: { color: "#9AA4AE" },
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

  /* Composer */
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
  removeX: { position: "absolute", top: -8, right: -8, backgroundColor: "#0009", borderRadius: 10, paddingHorizontal: 6, paddingVertical: 2 },

  btn: {
    marginTop: 6,
    paddingVertical: 8,
    paddingHorizontal: 18,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  btnSmall: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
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

  btnGhostFollow: {
    backgroundColor: "transparent",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(182, 30, 30, 1)",
  },
  btnGhostFollowText: { color: "rgba(182, 30, 30, 1)", fontWeight: "700" },


  /* Post card */
  postCard: {
    backgroundColor: "#2A2F34",
    borderRadius: 12,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
  },
  // header
  postHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  postHeaderLeft: { flexDirection: "row", alignItems: "center", gap: 10 },
  postAvatar: { width: 28, height: 28, borderRadius: 14, backgroundColor: "#333" },
  postAuthor: { color: "#E8ECEF", fontWeight: "600" },

  postBody: { color: "#C8D0D6", marginTop: 4 },

  // footer
  postFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 10 },
  postMeta: {     color: "#9CA3AF",
    fontSize: 11,
    marginTop: 2, 
  },

  // following list (unchanged visuals)
  followRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#2A2F34",
    padding: 10,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
  },
  followAvatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#333" },
  followName: { color: "#E8ECEF", fontWeight: "700" },

  // file chip
  fileChip: {
    backgroundColor: "#1D2125",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.12)",
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
  },

  /* Heatmap */
  heatOuter: {
    backgroundColor: "#181c1f",
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 5,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
  },
  heatYAxis: { width: 30, paddingTop: 18, marginRight: 6 },
  weekLabel: { color: "#9AA4AE", fontSize: 10, textAlign: "right" },
  monthRow: { flexDirection: "row", gap: 3, marginLeft: 0, marginBottom: 4 },
  monthLabel: { color: "#9AA4AE", fontSize: 10, width: 15, textAlign: "left" },
  heatCell: { width: 12, height: 12, borderRadius: 3, borderWidth: StyleSheet.hairlineWidth },
  legendRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8, alignSelf: "flex-end", marginRight: 22 },
  legendText: { color: "#9AA4AE", fontSize: 12 },
  legendSwatch: { width: 12, height: 12, borderRadius: 3 },
});
