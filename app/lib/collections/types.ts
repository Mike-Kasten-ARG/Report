import type { CollectionNoteType } from "./noteModel";
import type { PromiseStatus } from "./promiseModel";

export type CollectionPromise = {
  id: string;
  tenantId: string;
  customerId: string;
  customerName: string;
  invoiceNum: string | null;
  invoiceIds: string[];
  amount: number;
  followUpAt: string;
  status: PromiseStatus;
  broken: boolean;
  pauseChase: boolean;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CollectionNote = {
  id: string;
  tenantId: string;
  customerId: string;
  customerName: string;
  invoiceNum: string | null;
  invoiceIds: string[];
  noteType: CollectionNoteType;
  promiseId: string | null;
  body: string;
  createdBy: string | null;
  createdAt: string;
};
