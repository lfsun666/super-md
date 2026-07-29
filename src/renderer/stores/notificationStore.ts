import { create } from 'zustand';

export type NotificationKind = 'success' | 'error' | 'warning' | 'info';

export interface NotificationEntry {
  id: number;
  kind: NotificationKind;
  title: string;
  description?: string;
  timestamp: number;
}

/** Keep at most this many entries in the history. */
const MAX_ENTRIES = 200;

let nextId = 1;

interface NotificationState {
  entries: NotificationEntry[];
  /** Count of entries added since the panel was last opened. */
  unread: number;
  add: (kind: NotificationKind, title: string, description?: string) => void;
  markAllRead: () => void;
  clear: () => void;
}

export const useNotificationStore = create<NotificationState>((set) => ({
  entries: [],
  unread: 0,
  add: (kind, title, description) =>
    set((s) => ({
      entries: [
        { id: nextId++, kind, title, description, timestamp: Date.now() },
        ...s.entries,
      ].slice(0, MAX_ENTRIES),
      unread: s.unread + 1,
    })),
  markAllRead: () => set({ unread: 0 }),
  clear: () => set({ entries: [], unread: 0 }),
}));
