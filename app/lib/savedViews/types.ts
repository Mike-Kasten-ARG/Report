export type TableSortDir = "asc" | "desc";

export type SavedTableViewPayload = {
  name: string;
  hiddenKeys: string[];
  sortKey: string | null;
  sortDir: TableSortDir;
  pageSize: number;
  q: string;
};

export type SavedTableViewRow = SavedTableViewPayload & {
  id: string;
  viewId: string;
  createdAt: string;
  updatedAt: string;
};

export const TABLE_VIEW_LIST_MAX = 12;
export const TABLE_VIEW_NAME_MAX = 40;
export const TABLE_VIEW_ID_MAX = 120;
export const TABLE_VIEW_HIDDEN_MAX = 40;
export const TABLE_VIEW_Q_MAX = 80;
export const TABLE_VIEW_SORT_KEY_MAX = 60;
export const TABLE_VIEWS_STORAGE_PREFIX = "mcubed.table-views.v1.";
