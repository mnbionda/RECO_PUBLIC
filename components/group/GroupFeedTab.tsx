// RECO/components/group/GroupFeedTab.tsx
import { AntDesign, Feather } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import { Link } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import EmptyState from "@/components/dashboard/overview/EmptyState";
import { useAppUser } from "@/context/UserContext";
import {
  createGroupPost,
  deleteGroupPost,
  isGroupPostLiked,
  likeGroupPost,
  listenPosts,
  unlikeGroupPost,
  type GroupLocalFile,
} from "@/lib/fbGroups";
import { getUserProfile } from "@/lib/services/users";
import type { ID } from "@/types/firestore";
import type { GroupAttachment, GroupPostDoc, GroupVisibility } from "@/types/group";

/** Small helpers (we can't import from GroupUI because that would be a cycle) */
function toMs(ts: any): number {
  if (!ts) return 0;
  try {
    if (typeof ts.toDate === "function") return ts.toDate().getTime();
    if (typeof ts === "number") return ts;
    const d = new Date(ts);
    const ms = d.getTime();
    return Number.isNaN(ms) ? 0 : ms;
  } catch {
    return 0;
  }
}

function formatDateTime(ts: any): string {
  const ms = toMs(ts);
  if (!ms) return "";
  return new Date(ms).toLocaleString();
}

type Props = {
  groupId: ID;
  groupTitle: string;
  groupVisibility: GroupVisibility;
  isMember: boolean;
  isManagerOrOwner: boolean;
};

type AuthorInfo = {
  displayName: string;
  photoURL: string | null;
};

export default function GroupFeedTab({
  groupId,
  groupVisibility,
  isMember,
  isManagerOrOwner,
}: Props) {
  const { user } = useAppUser();

  const [posts, setPosts] = useState<GroupPostDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [text, setText] = useState("");
  const [files, setFiles] = useState<GroupLocalFile[]>([]);
  const [posting, setPosting] = useState(false);

  const [liked, setLiked] = useState<Record<string, boolean>>({});
  const [authorCache, setAuthorCache] = useState<Record<string, AuthorInfo>>({});

  // subscribe to group posts
  useEffect(() => {
    setLoading(true);
    const unsub = listenPosts(groupId, (items) => {
      const sorted = [...items].sort(
        (a, b) => toMs(b.createdAt) - toMs(a.createdAt)
      );
      setPosts(sorted);
      setLoading(false);
    });
    return () => unsub && unsub();
  }, [groupId]);

  // reset liked / authors when switching groups or user
  useEffect(() => {
    setLiked({});
    setAuthorCache({});
  }, [groupId, user?.uid]);

  // hydrate liked-state for visible posts INCREMENTALLY (avoid big lag)
  useEffect(() => {
    let cancelled = false;

    async function syncLikes() {
      if (!user?.uid || posts.length === 0) return;

      const unseen = posts.filter((p) => liked[p.id] === undefined);
      if (!unseen.length) return;

      const entries = await Promise.all(
        unseen.map(async (p) => {
          const v = await isGroupPostLiked(groupId, user.uid!, p.id);
          return [p.id, v] as const;
        })
      );
      if (cancelled) return;

      setLiked((prev) => {
        const next: Record<string, boolean> = { ...prev };
        for (const [id, v] of entries) next[id] = v;
        return next;
      });
    }

    void syncLikes();

    return () => {
      cancelled = true;
    };
  }, [groupId, user?.uid, posts, liked]);

  // hydrate author cache (displayName + photoURL) similar to profile screen
  useEffect(() => {
    let cancelled = false;

    async function hydrateAuthors() {
      if (!posts.length) return;

      const ids = Array.from(
        new Set(posts.map((p) => p.authorId).filter(Boolean))
      ) as string[];

      const missing = ids.filter((id) => !authorCache[id]);
      if (!missing.length) return;

      const entries = await Promise.all(
        missing.map(async (uid) => {
          const profile = await getUserProfile(uid);
          const fallbackPost = posts.find((p) => p.authorId === uid);
          return [
            uid,
            {
              displayName:
                profile?.displayName ||
                fallbackPost?.authorName ||
                "Someone",
              photoURL: profile?.photoURL ?? null,
            },
          ] as const;
        })
      );
      if (cancelled) return;

      setAuthorCache((prev) => ({
        ...prev,
        ...Object.fromEntries(entries),
      }));
    }

    void hydrateAuthors();

    return () => {
      cancelled = true;
    };
  }, [posts, authorCache]);

  const canPost = isMember && !!user?.uid;

  const handlePickFiles = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        multiple: true,
        copyToCacheDirectory: true,
        type: "*/*",
      });

      // Expo SDK 49+ returns { assets, canceled }
      const picked: GroupLocalFile[] = [];

      const anyRes: any = res;
      if (anyRes.canceled) {
        return;
      }

      if (Array.isArray(anyRes.assets)) {
        anyRes.assets.forEach((a: any) => {
          picked.push({
            uri: a.uri,
            name: a.name ?? a.originalFileName ?? null,
            mime: a.mimeType ?? null,
          });
        });
      } else if (anyRes.type === "success") {
        picked.push({
          uri: anyRes.uri,
          name: anyRes.name ?? null,
          mime: anyRes.mimeType ?? null,
        });
      }

      if (!picked.length) return;
      setFiles((prev) => [...prev, ...picked]);
    } catch (e) {
      console.warn("Failed to pick files", e);
    }
  };

  const handleRemoveFile = (idx: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  const handlePost = async () => {
    if (!canPost) return;
    const clean = text.trim();
    if (!clean && files.length === 0) return;

    setPosting(true);
    setError(null);
    try {
      await createGroupPost(
        groupId,
        {
          uid: user!.uid,
          name: user!.displayName || user!.email || "Someone",
        },
        clean,
        files
      );
      setText("");
      setFiles([]);
    } catch (e: any) {
      console.error(e);
      setError(e?.message || "Failed to create post");
    } finally {
      setPosting(false);
    }
  };

  const handleDeletePost = async (postId: ID) => {
    if (!user?.uid) return;
    try {
      await deleteGroupPost(groupId, postId, user.uid);
    } catch (e) {
      console.warn("Failed to delete group post", e);
    }
  };

  const handleToggleLike = async (postId: ID) => {
    if (!user?.uid) return;
    const was = !!liked[postId];

    // optimistic UI
    setLiked((prev) => ({ ...prev, [postId]: !was }));
    setPosts((prev) =>
      prev.map((p) =>
        p.id === postId
          ? {
              ...p,
              likeCount: (p.likeCount || 0) + (was ? -1 : 1),
            }
          : p
      )
    );

    try {
      if (was) {
        await unlikeGroupPost(groupId, user.uid, postId);
      } else {
        await likeGroupPost(groupId, user.uid, postId);
      }
    } catch (e) {
      console.warn("Failed to toggle like", e);
      // revert
      setLiked((prev) => ({ ...prev, [postId]: was }));
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? {
                ...p,
                likeCount: (p.likeCount || 0) + (was ? 1 : -1),
              }
            : p
        )
      );
    }
  };

  // private + not member: hide feed
  if (!isMember && groupVisibility === "private") {
    return (
      <View style={S.wrap}>
        <Text style={S.title}>Posts</Text>
        <EmptyState message="Join this private group to see and create posts." />
      </View>
    );
  }

  const disabled = posting || (!text.trim() && files.length === 0);

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? 80 : 0}
    >
      <ScrollView
        style={S.scroll}
        contentContainerStyle={S.wrap}
        keyboardShouldPersistTaps="handled"
      >
        {canPost && (
          <View style={S.composerCard}>
            <TextInput
              style={S.postInput}
              placeholder="Share something..."
              placeholderTextColor="#6B7280"
              multiline
              value={text}
              onChangeText={setText}
            />

            {!!files.length && (
              <View style={S.attachGrid}>
                {files.map((f, idx) => (
                  <View key={`${f.uri}-${idx}`} style={S.attachmentChip}>
                    {f.mime?.startsWith("image/") ? (
                      <Image
                        source={{ uri: f.uri }}
                        style={S.attachmentThumb}
                      />
                    ) : (
                      <Text
                        style={S.attachmentName}
                        numberOfLines={1}
                      >
                        {f.name || "file"}
                      </Text>
                    )}

                    <TouchableOpacity
                      onPress={() => handleRemoveFile(idx)}
                      style={S.attachmentRemove}
                    >
                      <Text style={S.attachmentRemoveText}>✕</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            )}

            <View style={S.composerActions}>
              <TouchableOpacity
                style={S.attachBtn}
                onPress={handlePickFiles}
              >
                <Feather name="paperclip" size={16} color="#E5E7EB" />
                <Text style={S.attachBtnText}>Add file</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  S.postBtn,
                  disabled && { opacity: 0.5 },
                ]}
                disabled={disabled}
                onPress={handlePost}
              >
                {posting ? (
                  <ActivityIndicator size="small" color="#0B1120" />
                ) : (
                  <Text style={S.postBtnText}>Post</Text>
                )}
              </TouchableOpacity>
            </View>

            {error && <Text style={S.errorText}>{error}</Text>}
          </View>
        )}

        {loading ? (
          <View style={S.loading}>
            <ActivityIndicator color="#63E6BE" />
          </View>
        ) : posts.length === 0 ? (
          <EmptyState message="No posts yet. Start the conversation." />
        ) : (
          posts.map((p) => {
            const author =
              authorCache[p.authorId] || ({
                displayName: p.authorName || "Someone",
                photoURL: null,
              } as AuthorInfo);

            return (
              <GroupPostCard
                key={p.id}
                post={p}
                isMine={p.authorId === user?.uid}
                canModerate={isManagerOrOwner}
                liked={!!liked[p.id]}
                onToggleLike={() => handleToggleLike(p.id)}
                onDelete={() => handleDeletePost(p.id)}
                authorName={author.displayName}
                authorPhotoURL={author.photoURL}
              />
            );
          })
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

type CardProps = {
  post: GroupPostDoc;
  isMine: boolean;
  canModerate: boolean;
  liked: boolean;
  onToggleLike: () => void;
  onDelete: () => void;
  authorName: string;
  authorPhotoURL: string | null;
};

function GroupPostCard({
  post,
  isMine,
  canModerate,
  liked,
  onToggleLike,
  onDelete,
  authorName,
  authorPhotoURL,
}: CardProps) {
  const initials =
    (authorName || "Someone")
      .split(" ")
      .map((p) => p[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "?";

  const canDelete = isMine || canModerate;
  const likeCount = post.likeCount ?? 0;

  const attachments = (post.attachments ?? []) as GroupAttachment[];

  const isImage = (att: GroupAttachment) =>
    (att.contentType || "").startsWith("image/");

  const openAttachment = (url: string) => {
    if (!url) return;
    Linking.openURL(url).catch((err) =>
      console.warn("Failed to open attachment URL", err)
    );
  };

  return (
    <View style={S.postCard}>
      <View style={S.postHeader}>
        {/* Header behaves closer to profile PostCard: clickable to /user/[userId] */}
        <Link
          href={{ pathname: "/user/[userId]", params: { userId: post.authorId } }}
          asChild
        >
          <TouchableOpacity
            style={S.postHeaderLeft}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          >
            {authorPhotoURL ? (
              <Image source={{ uri: authorPhotoURL }} style={S.postAvatar} />
            ) : (
              <View style={S.avatar}>
                <Text style={S.avatarText}>{initials}</Text>
              </View>
            )}
            <View>
              <Text style={S.authorName}>{authorName}</Text>
            </View>
          </TouchableOpacity>
        </Link>

        {canDelete && (
          <TouchableOpacity
            onPress={onDelete}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Feather name="trash-2" size={18} color="#E5E7EB" />
          </TouchableOpacity>
        )}
      </View>

      {!!post.text && (
        <Text style={S.postBody}>{post.text}</Text>
      )}

      {!!attachments.length && (
        <View style={S.attachGrid}>
          {attachments.map((att, idx) =>
            isImage(att) ? (
              <TouchableOpacity
                key={`${att.url}-${idx}`}
                activeOpacity={0.85}
                onPress={() => openAttachment(att.url)}
              >
                <Image
                  source={{ uri: att.url }}
                  style={S.attachmentThumb}
                  resizeMode="cover"
                />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                key={`${att.url}-${idx}`}
                style={S.attachmentFile}
                activeOpacity={0.8}
                onPress={() => openAttachment(att.url)}
              >
                <Feather
                  name="file-text"
                  size={16}
                  color="#E5E7EB"
                  style={{ marginRight: 6 }}
                />
                <Text
                  style={S.attachmentFileText}
                  numberOfLines={1}
                >
                  {att.name || "File"}
                </Text>
              </TouchableOpacity>
            )
          )}
        </View>
      )}

      <View style={S.postFooter}>
        <Text style={S.postMeta}>
          {/* keep date here as well for compactness on smaller screens */}
          {formatDateTime(post.createdAt)}
        </Text>
        <TouchableOpacity
          style={S.likeBadge}
          onPress={onToggleLike}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          activeOpacity={0.8}
        >
          <AntDesign
            name={liked ? "star" : "staro"}
            size={18}
            color={liked ? "#63E6BE" : "#E5E7EB"}
          />
          <Text style={S.likeText}>{likeCount}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const S = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  wrap: {
    backgroundColor: "#1D2125",
    borderRadius: 12,
    padding: 16,
    gap: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.06)",
  },
  title: {
    fontSize: 16,
    fontWeight: "600",
    color: "#E5E7EB",
  },
  composerCard: {
    backgroundColor: "#2A2F34",
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: "#1F2937",
  },
  postInput: {
    minHeight: 72,
    borderRadius: 12,
    backgroundColor: "#121518",
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: "#E5E7EB",
    fontSize: 14,
    textAlignVertical: "top",
  },

  // OLD pill styles (no longer used but kept in case you still want them elsewhere)
  attachmentsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginTop: 8,
    gap: 6,
  },
  filePill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1F2933",
    borderRadius: 999,
    paddingVertical: 4,
    paddingHorizontal: 8,
    maxWidth: "100%",
  },
  filePillText: {
    color: "#E5E7EB",
    fontSize: 12,
    maxWidth: 160,
  },
  filePillClose: {
    marginLeft: 6,
  },

  composerActions: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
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
  postBtn: {
    paddingVertical: 8,
    paddingHorizontal: 18,
    borderRadius: 999,
    backgroundColor: "#245C49",
    alignItems: "center",
    justifyContent: "center",
  },
  postBtnText: {
    color: "#E5E7EB",
    fontWeight: "600",
    fontSize: 14,
  },
  errorText: {
    marginTop: 8,
    color: "#F97373",
    fontSize: 12,
  },
  loading: {
    paddingVertical: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  postCard: {
    backgroundColor: "#2A2F34",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#1F2937",
    padding: 14,
    gap: 8,
  },
  postHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  postHeaderLeft: {
    flexDirection: "row",
    alignItems: "center",
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#1E3A34",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  avatarText: {
    color: "#ECFDF5",
    fontWeight: "600",
  },
  postAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#111827",
    marginRight: 10,
  },
  authorName: {
    color: "#E5E7EB",
    fontWeight: "500",
    fontSize: 14,
  },
  postMeta: {
    color: "#9CA3AF",
    fontSize: 11,
    marginTop: 2,
  },
  postBody: {
    color: "#E5E7EB",
    fontSize: 14,
    marginTop: 4,
  },

  // Shared grid used by composer + post attachments
  attachGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 8,
  },

  // Composer + image attachments
  attachmentChip: {
    position: "relative",
    backgroundColor: "#1F2933",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
    borderRadius: 8,
    padding: 6,
  },
  attachmentThumb: { width: 86, height: 86, borderRadius: 6, backgroundColor: "#333" },
  attachmentName: {
    maxWidth: 160,
    color: "#E5E7EB",
    fontSize: 12,
  },
  attachmentRemove: {
    position: "absolute",
    top: -8,
    right: -8,
    backgroundColor: "#0009",
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  attachmentRemoveText: {
    color: "#FFFFFF",
    fontSize: 12,
  },

  // Non-image attachments in posts
  attachmentFile: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: "#111827",
    maxWidth: 200,
  },
  attachmentFileText: {
    color: "#E5E7EB",
    fontSize: 12,
  },

  postFooter: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  likeBadge: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 999,
    gap: 8,
  },
  likeText: {
    color: "#9AA4AE"
  },
});
