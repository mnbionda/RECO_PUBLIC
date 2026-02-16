// components/dashboard/overview/FeedList.tsx
import { AntDesign, Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Card from "./Card";
import EmptyState from "./EmptyState";

import {
  deletePost as deleteGlobalPost,
  isPostLiked,
  likePost,
  unlikePost,
} from "@/lib/services/posts";

import {
  deleteGroupPost,
  isGroupPostLiked,
  likeGroupPost,
  unlikeGroupPost,
} from "@/lib/fbGroups";

export type FeedAttachment = {
  name: string;
  url: string;
  contentType?: string | null;
  size?: number;
};

export type FeedPost = {
  id: string; // stable (e.g. post:xxx or grp:gid:xxx)
  source: "post" | "group";
  postId: string;

  authorUid: string;
  author: string;
  authorPhotoURL?: string | null;

  groupId: string | null;
  group: string | null;

  text: string;
  createdAt: number;
  likeCount?: number;

  attachments?: FeedAttachment[];
};

type Props = { posts: FeedPost[]; viewerUid: string | null };

const GAP = 10;
const MAX_LIST_HEIGHT = 510;

export default function FeedList({ posts, viewerUid }: Props) {
  const router = useRouter();

  const [liked, setLiked] = useState<Record<string, boolean>>({});
  const [likeCountById, setLikeCountById] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState<Record<string, boolean>>({});

  // modal state
  const [openPostId, setOpenPostId] = useState<string | null>(null);

  const openPost = useMemo(
    () => (openPostId ? posts.find((p) => p.id === openPostId) ?? null : null),
    [openPostId, posts]
  );

  // close modal if the post disappears (deleted) or list changes
  useEffect(() => {
    if (openPostId && !posts.some((p) => p.id === openPostId)) {
      setOpenPostId(null);
    }
  }, [openPostId, posts]);

  // keep likeCount initialized from incoming posts (but don't stomp optimistic updates)
  useEffect(() => {
    setLikeCountById((prev) => {
      const next = { ...prev };
      for (const p of posts) {
        if (next[p.id] == null) next[p.id] = Number(p.likeCount ?? 0) || 0;
      }
      return next;
    });
  }, [posts]);

  // hydrate liked status for current posts
  useEffect(() => {
    let alive = true;

    (async () => {
      if (!viewerUid) {
        if (alive) setLiked({});
        return;
      }

      const missing = posts.filter((p) => liked[p.id] === undefined);
      if (!missing.length) return;

      const pairs = await Promise.all(
        missing.map(async (p) => {
          try {
            if (p.source === "post") {
              const v = await isPostLiked(viewerUid, p.postId);
              return [p.id, v] as const;
            }
            if (p.source === "group" && p.groupId) {
              const v = await isGroupPostLiked(p.groupId, viewerUid, p.postId);
              return [p.id, v] as const;
            }
            return [p.id, false] as const;
          } catch {
            return [p.id, false] as const;
          }
        })
      );

      if (!alive) return;
      setLiked((prev) => ({ ...prev, ...Object.fromEntries(pairs) }));
    })();

    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewerUid, posts.map((p) => p.id).join("|")]);

  const safeLikeCount = (p: FeedPost) => likeCountById[p.id] ?? (Number(p.likeCount ?? 0) || 0);

  const toggleLike = async (p: FeedPost) => {
    if (!viewerUid) return;
    if (busy[p.id]) return;

    const was = !!liked[p.id];

    // optimistic
    setBusy((prev) => ({ ...prev, [p.id]: true }));
    setLiked((prev) => ({ ...prev, [p.id]: !was }));
    setLikeCountById((prev) => ({
      ...prev,
      [p.id]: Math.max(0, (prev[p.id] ?? (Number(p.likeCount ?? 0) || 0)) + (was ? -1 : 1)),
    }));

    try {
      if (p.source === "post") {
        if (was) await unlikePost(viewerUid, p.postId);
        else await likePost(viewerUid, p.postId);
      } else if (p.source === "group" && p.groupId) {
        if (was) await unlikeGroupPost(p.groupId, viewerUid, p.postId);
        else await likeGroupPost(p.groupId, viewerUid, p.postId);
      }
    } catch {
      // revert
      setLiked((prev) => ({ ...prev, [p.id]: was }));
      setLikeCountById((prev) => ({
        ...prev,
        [p.id]: Math.max(0, (prev[p.id] ?? (Number(p.likeCount ?? 0) || 0)) + (was ? 1 : -1)),
      }));
    } finally {
      setBusy((prev) => ({ ...prev, [p.id]: false }));
    }
  };

  const deletePost = async (p: FeedPost) => {
    if (!viewerUid) return;
    if (busy[p.id]) return;

    setBusy((prev) => ({ ...prev, [p.id]: true }));
    try {
      if (p.source === "post") {
        await deleteGlobalPost(p.postId, viewerUid);
      } else if (p.source === "group" && p.groupId) {
        await deleteGroupPost(p.groupId, p.postId, viewerUid);
      }
      // snapshot will remove it, but also close if open
      setOpenPostId((cur) => (cur === p.id ? null : cur));
    } catch {
      // swallow
    } finally {
      setBusy((prev) => ({ ...prev, [p.id]: false }));
    }
  };

  const goUser = (uid: string) => {
    router.push({ pathname: "/user/[userId]", params: { userId: uid } } as any);
  };

  const goGroup = (gid: string) => {
    router.push({ pathname: "/group/[groupId]", params: { groupId: gid } } as any);
  };

  const stop = (e: any) => e?.stopPropagation?.();

  const rendered = useMemo(() => posts, [posts]);

  if (rendered.length === 0) {
    return (
      <Card title="Feed">
        <EmptyState message="Search for something to follow" actionLabel="Start now" onActionPress={() => router.push('/discovery')} />
      </Card>
    );
  }

  return (
    <Card title="Feed">
      <ScrollView
        style={{ maxHeight: MAX_LIST_HEIGHT }}
        contentContainerStyle={{ gap: GAP }}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
      >
        {rendered.map((p) => {
          const atts = p.attachments ?? [];
          const images = atts.filter((a) => (a.contentType ?? "").startsWith("image/"));
          const files = atts.filter((a) => !(a.contentType ?? "").startsWith("image/"));

          const isOwner = !!viewerUid && viewerUid === p.authorUid;
          const isLiked = !!liked[p.id];
          const likeCount = safeLikeCount(p);

          return (
            <Pressable
              key={p.id}
              style={styles.item}
              onPress={() => setOpenPostId(p.id)}
            >
              {/* Avatar (clickable) */}
              <Pressable
                onPress={(e) => {
                  stop(e);
                  goUser(p.authorUid);
                }}
                hitSlop={8}
              >
                {p.authorPhotoURL ? (
                  <Image source={{ uri: p.authorPhotoURL }} style={styles.avatarImg} />
                ) : (
                  <View style={styles.avatarPlaceholder}>
                    <Text style={styles.avatarText}>{initials(p.author)}</Text>
                  </View>
                )}
              </Pressable>

              <View style={{ flex: 1 }}>
                {/* Header row: author + group + actions */}
                <View style={styles.headerRow}>
                  <Pressable
                    onPress={(e) => {
                      stop(e);
                      goUser(p.authorUid);
                    }}
                    hitSlop={8}
                  >
                    <Text style={styles.title} numberOfLines={1}>
                      {p.author}
                    </Text>
                  </Pressable>

                  {p.group && p.groupId ? (
                    <Pressable
                      onPress={(e) => {
                        stop(e);
                        goGroup(p.groupId!);
                      }}
                      hitSlop={8}
                    >
                      <Text style={styles.groupLink} numberOfLines={1}>
                        {"  "}• {p.group}
                      </Text>
                    </Pressable>
                  ) : p.group ? (
                    <Text style={styles.muted} numberOfLines={1}>
                      {"  "}• {p.group}
                    </Text>
                  ) : null}

                  <View style={{ flex: 1 }} />

                  {/* Delete (owner only) */}
                  {isOwner ? (
                    <Pressable
                      onPress={(e) => {
                        stop(e);
                        deletePost(p);
                      }}
                      disabled={busy[p.id]}
                      style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.8 }]}
                      hitSlop={8}
                    >
                      <Feather name="trash-2" size={16} color="#E8ECEF" />
                    </Pressable>
                  ) : null}

                  {/* Like */}
                  <Pressable
                    onPress={(e) => {
                      stop(e);
                      toggleLike(p);
                    }}
                    disabled={!viewerUid || busy[p.id]}
                    style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.8 }]}
                    hitSlop={8}
                  >
                    <AntDesign
                      name={isLiked ? "star" : "staro"}
                      size={16}
                      color={isLiked ? "#63E6BE" : "#E8ECEF"}
                    />
                    <Text style={styles.countText}>{likeCount}</Text>
                  </Pressable>
                </View>

                <Text numberOfLines={3} style={styles.text}>
                  {p.text}
                </Text>

                {/* Attachments preview */}
                {atts.length > 0 && (
                  <View style={{ marginTop: 10, gap: 8 }}>
                    {images.length > 0 && (
                      <View style={styles.thumbRow}>
                        {images.slice(0, 3).map((a) => (
                          <Pressable
                            key={a.url}
                            onPress={(e) => {
                              stop(e);
                              Linking.openURL(a.url).catch(() => {});
                            }}
                            style={styles.thumbWrap}
                          >
                            <Image source={{ uri: a.url }} style={styles.thumb} />
                          </Pressable>
                        ))}

                        {images.length > 3 && (
                          <View style={styles.morePill}>
                            <Text style={styles.moreText}>+{images.length - 3}</Text>
                          </View>
                        )}
                      </View>
                    )}

                    {files.length > 0 && (
                      <View style={styles.fileRow}>
                        {files.slice(0, 4).map((a) => (
                          <Pressable
                            key={a.url}
                            onPress={(e) => {
                              stop(e);
                              Linking.openURL(a.url).catch(() => {});
                            }}
                            style={styles.fileChip}
                          >
                            <Text numberOfLines={1} style={styles.fileChipText}>
                              📎 {a.name || "file"}
                            </Text>
                          </Pressable>
                        ))}
                        {files.length > 4 && (
                          <Text style={styles.moreFilesText}>+{files.length - 4} more</Text>
                        )}
                      </View>
                    )}
                  </View>
                )}

                <Text style={styles.time}>{timeAgo(p.createdAt)}</Text>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>

      <PostModal
        post={openPost}
        viewerUid={viewerUid}
        isLiked={openPost ? !!liked[openPost.id] : false}
        likeCount={openPost ? safeLikeCount(openPost) : 0}
        busy={openPost ? !!busy[openPost.id] : false}
        onClose={() => setOpenPostId(null)}
        onLike={() => openPost && toggleLike(openPost)}
        onDelete={() => openPost && deletePost(openPost)}
        goUser={goUser}
        goGroup={goGroup}
      />
    </Card>
  );
}

function PostModal({
  post,
  viewerUid,
  isLiked,
  likeCount,
  busy,
  onClose,
  onLike,
  onDelete,
  goUser,
  goGroup,
}: {
  post: FeedPost | null;
  viewerUid: string | null;
  isLiked: boolean;
  likeCount: number;
  busy: boolean;
  onClose: () => void;
  onLike: () => void;
  onDelete: () => void;
  goUser: (uid: string) => void;
  goGroup: (gid: string) => void;
}) {
  if (!post) return null;

  const isOwner = !!viewerUid && viewerUid === post.authorUid;

  const atts = post.attachments ?? [];
  const isImg = (a: FeedAttachment) => (a.contentType ?? "").startsWith("image/");

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      {/* Backdrop closes */}
      <Pressable style={styles.modalBackdrop} onPress={onClose}>
        {/* Card click shouldn't close */}
        <Pressable style={styles.modalCard} onPress={() => {}}>
          {/* Header */}
          <View style={styles.modalHeader}>
            <Pressable onPress={() => goUser(post.authorUid)} hitSlop={8} style={styles.modalHeaderLeft}>
              {post.authorPhotoURL ? (
                <Image source={{ uri: post.authorPhotoURL }} style={styles.modalAvatar} />
              ) : (
                <View style={styles.modalAvatarFallback}>
                  <Text style={styles.avatarText}>{initials(post.author)}</Text>
                </View>
              )}

              <View style={{ flexShrink: 1 }}>
                <Text style={styles.modalTitle} numberOfLines={1}>
                  {post.author}
                </Text>

                {post.group && post.groupId ? (
                  <Pressable onPress={() => goGroup(post.groupId!)} hitSlop={8}>
                    <Text style={styles.modalSubLink} numberOfLines={1}>
                      {post.group}
                    </Text>
                  </Pressable>
                ) : post.group ? (
                  <Text style={styles.modalSubMuted} numberOfLines={1}>
                    {post.group}
                  </Text>
                ) : null}
              </View>
            </Pressable>

            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              {isOwner ? (
                <Pressable
                  onPress={onDelete}
                  disabled={busy}
                  hitSlop={8}
                  style={({ pressed }) => [styles.modalIconBtn, pressed && { opacity: 0.8 }]}
                >
                  <Feather name="trash-2" size={18} color="#E8ECEF" />
                </Pressable>
              ) : null}

              <Pressable
                onPress={onClose}
                hitSlop={8}
                style={({ pressed }) => [styles.modalIconBtn, pressed && { opacity: 0.8 }]}
              >
                <Feather name="x" size={20} color="#E8ECEF" />
              </Pressable>
            </View>
          </View>

          <ScrollView contentContainerStyle={{ paddingBottom: 16 }} showsVerticalScrollIndicator={false}>
            {!!post.text && <Text style={styles.modalBody}>{post.text}</Text>}

            {!!atts.length && (
              <View style={[styles.attachGrid, { marginTop: 12 }]}>
                {atts.map((a, idx) =>
                  isImg(a) ? (
                    <Pressable key={`${a.url}_${idx}`} onPress={() => Linking.openURL(a.url).catch(() => {})}>
                      <Image source={{ uri: a.url }} style={styles.modalAttachmentThumb} />
                    </Pressable>
                  ) : (
                    <Pressable
                      key={`${a.url}_${idx}`}
                      onPress={() => Linking.openURL(a.url).catch(() => {})}
                      style={styles.modalFileChip}
                    >
                      <Text numberOfLines={1} style={{ color: "#E8ECEF", fontWeight: "700" }}>
                        📎 {a.name || "file"}
                      </Text>
                    </Pressable>
                  )
                )}
              </View>
            )}

            {/* Footer controls */}
            <View style={styles.modalFooter}>
              <Text style={styles.modalTime}>{new Date(post.createdAt).toLocaleString()}</Text>

              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <Pressable
                  onPress={onLike}
                  disabled={!viewerUid || busy}
                  hitSlop={10}
                  style={({ pressed }) => [styles.modalLikeBtn, pressed && { opacity: 0.85 }]}
                >
                  <AntDesign
                    name={isLiked ? "star" : "staro"}
                    size={18}
                    color={isLiked ? "#63E6BE" : "#E8ECEF"}
                  />
                  <Text style={styles.modalLikeText}>{likeCount}</Text>
                </Pressable>
              </View>
            </View>

            {!viewerUid ? (
              <Text style={{ color: "#9AA4AE", fontSize: 12, marginTop: 10 }}>Log in to like posts.</Text>
            ) : null}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function initials(name: string) {
  return name
    .split(" ")
    .map((s) => s[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function timeAgo(ts: number) {
  const diff = Math.max(1, Math.floor((Date.now() - ts) / 60000));
  if (diff < 60) return `${diff}m`;
  const h = Math.floor(diff / 60);
  return `${h}h`;
}

const styles = StyleSheet.create({
  item: {
    backgroundColor: "#2A2F34",
    borderRadius: 12,
    padding: 12,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
  },

  avatarImg: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#111315", marginTop: 2 },
  avatarPlaceholder: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#3B434A",
    marginTop: 2,
  },
  avatarText: { color: "#E8ECEF", fontWeight: "700" },

  headerRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "nowrap" },
  title: { color: "#E8ECEF", fontWeight: "800", maxWidth: 210 },
  muted: { color: "#9AA4AE", fontWeight: "400" },
  groupLink: { color: "#8AD0B3", fontWeight: "800", maxWidth: 210 },

  iconBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  countText: { color: "#E8ECEF", fontWeight: "800", fontSize: 12 },

  text: { color: "#C8D0D6", marginTop: 6 },

  thumbRow: { flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap" },
  thumbWrap: {
    width: 56,
    height: 56,
    borderRadius: 10,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.10)",
    backgroundColor: "#111315",
  },
  thumb: { width: "100%", height: "100%" },

  morePill: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: "#111315",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.10)",
  },
  moreText: { color: "#E8ECEF", fontWeight: "800" },

  fileRow: { flexDirection: "row", gap: 8, flexWrap: "wrap", alignItems: "center" },
  fileChip: {
    maxWidth: 180,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "#111315",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.10)",
  },
  fileChipText: { color: "#E8ECEF", fontWeight: "700" },
  moreFilesText: { color: "#9AA4AE", fontSize: 12, fontWeight: "700" },

  time: { color: "#9AA4AE", fontSize: 11, marginTop: 10 },

  // Modal styles (Discovery-like)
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
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.10)",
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
    gap: 12,
  },
  modalHeaderLeft: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1, minWidth: 0 },
  modalAvatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: "#111315" },
  modalAvatarFallback: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#3B434A",
    alignItems: "center",
    justifyContent: "center",
  },
  modalTitle: { color: "#E8ECEF", fontWeight: "900", fontSize: 16 },
  modalSubLink: { color: "#8AD0B3", fontWeight: "800", marginTop: 2 },
  modalSubMuted: { color: "#9AA4AE", fontWeight: "600", marginTop: 2 },

  modalIconBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: "#111315",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.10)",
  },
  modalBody: { color: "#C8D0D6", fontSize: 14, lineHeight: 20 },

  attachGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  modalAttachmentThumb: { width: 110, height: 110, borderRadius: 10, backgroundColor: "#111315" },
  modalFileChip: {
    maxWidth: 300,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "#111315",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.10)",
  },

  modalFooter: {
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  modalTime: { color: "#9AA4AE", fontSize: 12 },
  modalLikeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  modalLikeText: { color: "#E8ECEF", fontWeight: "900" },
});
