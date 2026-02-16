// types/firestore.ts
export type UID = string;
export type ID = string;

export type Visibility = "private" | "public";

export type ProjectDoc = {
  id: ID;
  name: string;
  description?: string | null;
  members: UID[];
  ownerId: UID;
  visibility: Visibility;
  createdAt?: any;
  updatedAt?: any;
  admins?: UID[];      // NEW: extra admins allowed to manage without being a member
  groupId?: ID | null; // NEW: optional back-link to group
  
};

export type ColumnDoc = {
  id: ID;
  title: string;
  order: number;    // sort ascending (left -> right)
  createdAt?: any;
  updatedAt?: any;
};

export type TaskAttachmentDoc = {
  id: ID;
  name: string;
  url: string;
  contentType: string;
  size: number;
  uploadedBy: UID;
  createdAt?: any;
};

export type TaskDoc = {
  id: ID;
  title: string;
  description?: string | null;
  dueAt?: any | null; // Firestore Timestamp
  columnId: ID;
  order: number;      // sort within column (lower first, we use -Date.now() to push to top)
  createdAt?: any;
  updatedAt?: any;
  createdBy: UID;

  // NEW
  assigneeId?: UID | null;
  completed?: boolean;
  completedAt?: any | null;
  completedBy?: UID | null;
};
