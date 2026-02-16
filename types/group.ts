// RECO/types/group.ts
import type { ID, UID } from "./firestore";

export type GroupVisibility = "public" | "private";
export type GroupRole = "owner" | "manager" | "member";

export type GroupDoc = {
  id: ID;
  title: string;
  description?: string | null;
  visibility: GroupVisibility;
  ownerId: UID;
  managerIds: UID[];
  memberCount?: number;
  bannerUrl?: string | null;
  createdAt?: any;
  updatedAt?: any;
};

export type GroupMemberDoc = {
  uid: UID;
  role: GroupRole;
  joinedAt?: any;
  updatedAt?: any;
};

export type GroupJoinRequestDoc = {
  uid: UID;
  displayName: string;
  email: string | null;
  status: "pending";
  createdAt?: any;
  updatedAt?: any;
};

export type GroupAttachment = {
  name: string;
  url: string;
  contentType: string;
  size: number;
};

export type GroupPostDoc = {
  id: ID;
  authorId: UID;
  authorName?: string | null;
  text: string;
  attachments?: GroupAttachment[];
  likeCount?: number;
  createdAt?: any;
  updatedAt?: any;
};

export type GroupTaskDoc = {
  id: ID;
  title: string;
  description?: string | null;

  assignedTo: UID[];
  assignedAt?: any;

  createdBy: UID;

  // NEW
  dueAt?: any | null;

  // legacy (ignored by new UI)
  completed?: boolean;
  completedAt?: any | null;
  completedBy?: UID | null;

  updatedAt?: any;
};

export type GroupTaskSubmissionDoc = {
  uid: UID;

  // hand-in payload (locked after hand-in, deadline rules)
  text: string;
  handedIn: boolean;
  handedInAt?: any | null;
  updatedAt?: any;

  // scoring
  score?: number | null;
  scoredAt?: any | null;
  scoredBy?: UID | null;

  // NEW: unread indicator support
  lastCommentAt?: any | null;
  lastCommentBy?: UID | null;

  // NEW: per-viewer seen timestamps (admins + members)
  // stored as an object map in Firestore
  seenBy?: Record<string, any>;

  late?: boolean;
  lateByMs?: number;
};

export type GroupTaskSubmissionCommentDoc = {
  id: ID;
  authorUid: UID;
  text: string;
  createdAt?: any;
};

export type GroupTaskSubmissionFileDoc = {
  id: ID;
  name: string;
  url: string;
  contentType: string;
  size: number;
  createdAt?: any;
};

export type GroupTaskDocWithId = GroupTaskDoc;

export type GroupProjectLinkDoc = {
  id: ID;
  groupId: ID;
  projectId: ID;
  projectName: string;
  createdBy: UID;
  assignedTo: UID[];
  visibleTo: UID[];
  assignedAt?: any;
  completion?: number;
  updatedAt?: any;
};
