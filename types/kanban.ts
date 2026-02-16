// types/kanban.ts
export type KanbanTask = {
  id: string;
  title: string;
  description?: string | null;
  dueAt?: string | null; // ISO string for UI (optional)
  completed?: boolean;   // NEW
  assigneeId?: string | null; // NEW
};

export type KanbanColumn = {
  id: string;
  title: string;
  taskIds: string[];
};
