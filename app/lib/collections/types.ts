import type { PromiseStatus } from "./promiseModel";

export type CollectionPromise = {
  id: string;
  tenantId: string;
  customerId: string;
  customerName: string;
  invoiceNum: string | null;
  amount: number;
  followUpAt: string;
  status: PromiseStatus;
  broken: boolean;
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
  body: string;
  createdBy: string | null;
  createdAt: string;
};
