export type PredictorId =
  | "stockout"
  | "slow_mover"
  | "overstock"
  | "location_imbalance"
  | "churn"
  | "buy_gap"
  | "margin_erosion"
  | "late_po"
  | "supplier_reliability"
  | "collections";

export type PredictorCategory = "inventory" | "sales" | "purchasing" | "cash";

export type ConfidenceBand = "High" | "Med" | "Low";

export type PredictionKind = "prediction";

export type PredictionSubject = {
  kind: string;
  key: string;
  name: string;
};

export type Prediction = {
  id: string;
  type: PredictorId;
  typeLabel: string;
  kind: PredictionKind;
  title: string;
  /** Forward-looking sentence. Always labeled as a prediction/forecast. */
  forecast: string;
  confidence: ConfidenceBand;
  confidencePct: number;
  drivers: string[];
  action: string;
  href: string;
  subject?: PredictionSubject;
  metrics?: Record<string, number | string | null>;
};

export type PredictorGroup = {
  type: PredictorId;
  typeLabel: string;
  category: PredictorCategory;
  tabId: string;
  skipped: boolean;
  skipReason: string | null;
  items: Prediction[];
};

export type PredictContext = {
  request: Request;
  companyTag: string | null;
  year: string;
  month: string;
  salesman: string;
  branch: string;
  productLine?: string;
  priceGroup?: string;
  allowedTabs?: string[] | null;
  isMaster?: boolean;
};

export type PredictResult = {
  asOf: string;
  labeled: true;
  disclaimer: string;
  groups: PredictorGroup[];
  predictions: Prediction[];
};

export type PredictorDef = {
  id: PredictorId;
  typeLabel: string;
  category: PredictorCategory;
  tabId: string;
};

export const PREDICTORS: PredictorDef[] = [
  { id: "stockout", typeLabel: "Stockout / reorder risk", category: "inventory", tabId: "inventory-dash" },
  { id: "slow_mover", typeLabel: "Dead / slow-movers", category: "inventory", tabId: "inventory-dash" },
  { id: "overstock", typeLabel: "Excess / overstock", category: "inventory", tabId: "inventory-dash" },
  { id: "location_imbalance", typeLabel: "Multi-location imbalance", category: "inventory", tabId: "inventory-dash" },
  { id: "churn", typeLabel: "Churn / at-risk customers", category: "sales", tabId: "invoice-dash" },
  { id: "buy_gap", typeLabel: "Buy-gap (stopped buying a line)", category: "sales", tabId: "invoice-dash" },
  { id: "margin_erosion", typeLabel: "Margin-erosion accounts & SKUs", category: "sales", tabId: "invoice-dash" },
  { id: "late_po", typeLabel: "Late PO / inbound risk", category: "purchasing", tabId: "purchasing-dash" },
  { id: "supplier_reliability", typeLabel: "Supplier reliability", category: "purchasing", tabId: "purchasing-dash" },
  { id: "collections", typeLabel: "Collections risk", category: "cash", tabId: "ar-ap-dash" },
];

export const PREDICT_DISCLAIMER =
  "These are rule-based forecasts from tenant dashboards — predictions, not hard facts.";

export const PREDICT_ITEM_LIMIT = 6;
