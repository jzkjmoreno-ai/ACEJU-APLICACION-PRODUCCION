import { proposedConsumption, round3 } from "../rules";
import type { Article, OrderStatus, SapConnectionSettings, StockBatch } from "../types";

// DEMO DATA. Everything here stands in for SAP Business One until the real backend adapter exists.

export interface MockLot {
  batch: string;
  receivedQty: number;
  adjustedQty: number;
}

export interface MockItemLine {
  kind: "item";
  lineNum: number;
  itemCode: string;
  plannedQty: number;
  issuedQty: number;
}

export type MockLine = MockItemLine | { kind: "text"; lineNum: number; text: string };

export interface MockOrder {
  docNum: number;
  itemCode: string;
  plannedQty: number;
  orderDate: string;
  dueDate: string;
  status: OrderStatus;
  /** Confirmed real quantity; null when not confirmed. */
  confirmedQty: number | null;
  lots: MockLot[];
  lines: MockLine[];
  comments: string;
}

export interface AuditEntry {
  id: string;
  user: string;
  timestamp: string;
  docNum: number | null;
  operation: string;
  itemCode: string | null;
  batch: string | null;
  quantity: number | null;
  result: "OK" | "ERROR";
  sapDocument: string | null;
  technicalDetail: string | null;
}

export interface MockState {
  articles: Article[];
  /** Standard BOM per finished item, quantities per BOM_BASE units of the header item. */
  boms: Record<string, { itemCode: string; quantity: number }[]>;
  orders: MockOrder[];
  batchStock: StockBatch[];
  plainStock: Record<string, number>;
  audit: AuditEntry[];
  idempotency: Map<string, unknown>;
  nextDocNum: number;
  nextSapDoc: number;
  nextIncident: number;
  /** The demo never keeps the password, only whether one was entered. */
  sapConnection: SapConnectionSettings;
}

/** SAP lists of materials are defined per 1 unit of the header item ("X Cantidad 1"). */
export const BOM_BASE = 1;

const art = (
  itemCode: string,
  itemName: string,
  stockProduction: boolean,
  batchManaged: boolean,
  hasBom: boolean,
): Article => ({ itemCode, itemName, uom: "UD", stockProduction, batchManaged, hasBom });

export function createSeed(): MockState {
  // Articles and lists of materials copied from the client's SAP Business One screens
  // (aceju-estructuras.docx). Batch management, stock, orders and lots are invented.
  const articles: Article[] = [
    art("0103005", "LAT.MAN.-220-  5 KG-S.A.", true, true, true),
    art("0103008", "LAT.MAN.-240- 5 KG.NAT.", true, true, true),
    art("0104006", "LAT.RELLENAS 2 KG. -220-", true, true, true),
    art("0104011", "LAT.RELLEN.600 GR.-220-", true, true, true),
    art("0101003", "ACEITUNAS MANZA -220-", false, true, false),
    art("0101004", "ACEITUNAS MANZA -240-", false, true, false),
    art("9191001", "LIQUIDO SABOR ANCHOA", false, true, false),
    art("9191002", "LIQUIDO SABOR NATURAL", false, true, false),
    art("9101007", "ALGINATO SODICO*SOLBAG", false, true, false),
    art("9101016", "PASTA DE ANCHOA", false, true, false),
    art("7901001", "BOMBONAS LLENAS", false, false, false),
    art("9001001", "LATAS 10 KG. SABOR ANCHOA", false, false, false),
    art("9001002", "LATAS 10 KG. SABOR NATURAL", false, false, false),
    art("9001010", "LATAS 5 KG. RELLENAS JUANFRA", false, false, false),
    art("9001012", "LATAS 2 KG. RELLENAS", false, false, false),
    art("9501002", "BANDEJAS 2/10", false, false, false),
    art("9501003", "BANDEJAS 3/5", false, false, false),
    art("9501004", "BANDEJAS BARRILITO", false, false, false),
  ];

  const bom = (...rows: [string, number][]) =>
    rows.map(([itemCode, quantity]) => ({ itemCode, quantity }));

  const boms: MockState["boms"] = {
    "0103005": bom(
      ["0101003", 5],
      ["7901001", 0.02],
      ["9001001", 1],
      ["9191001", 4.5],
      ["9501002", 0.5],
    ),
    "0103008": bom(
      ["9501002", 0.5],
      ["9001002", 1],
      ["0101004", 5],
      ["7901001", 0.02],
      ["9191002", 4.5],
    ),
    // Only lines 23 to 36 are visible in the client's screenshot; lines 1 to 22 are missing.
    // The repeated items are in the original list.
    "0104006": bom(
      ["9101007", 1],
      ["9001010", 1],
      ["0101003", 1],
      ["9001010", 1],
      ["9191001", 1],
      ["0101003", 2.3],
      ["9101016", 1],
      ["0101003", 1],
      ["9001010", 1],
      ["9501003", 1],
      ["9101016", 1],
      ["9191001", 1],
      ["9501003", 1],
      ["9191001", 2.5],
    ),
    "0104011": bom(
      ["9101007", 1],
      ["9001012", 1],
      ["0101003", 0.69],
      ["9501004", 0.17],
      ["9191001", 1],
      ["9101016", 0.01],
    ),
  };

  const lines = (itemCode: string, planned: number, consumedFor: number): MockLine[] =>
    (boms[itemCode] ?? []).map((b, i) => {
      const plannedQty = round3((b.quantity * planned) / BOM_BASE);
      return {
        kind: "item",
        lineNum: i,
        itemCode: b.itemCode,
        plannedQty,
        issuedQty: proposedConsumption(plannedQty, consumedFor, planned),
      };
    });

  const lot = (batch: string, receivedQty: number, adjustedQty = 0): MockLot => ({
    batch,
    receivedQty,
    adjustedQty,
  });

  // Every demo order is released ("Liberada").
  const order = (
    docNum: number,
    itemCode: string,
    plannedQty: number,
    orderDate: string,
    dueDate: string,
    lots: MockLot[] = [],
    consumedFor = 0,
    confirmedQty: number | null = null,
  ): MockOrder => ({
    docNum,
    itemCode,
    plannedQty,
    orderDate,
    dueDate,
    status: "Liberada",
    confirmedQty,
    lots,
    lines: lines(itemCode, plannedQty, consumedFor),
    comments: "",
  });

  // Decrease example: 10.000 UD received, 300 UD self-consumed, net 9.700 UD.
  const regularised = order(
    26105,
    "0104011",
    10000,
    "2026-11-18",
    "2026-11-25",
    [lot("L261118-01", 10000, 300)],
    9700,
    9700,
  );
  regularised.lines.push({
    kind: "item",
    lineNum: regularised.lines.length,
    itemCode: "0104011",
    plannedQty: 300,
    issuedQty: 300,
  });

  const orders: MockOrder[] = [
    order(26113, "0104011", 3000, "2026-11-30", "2026-12-04"),
    order(26112, "0104006", 2000, "2026-11-27", "2026-12-02"),
    order(26111, "0103008", 5000, "2026-11-26", "2026-12-03"),
    order(26109, "0103005", 8000, "2026-11-25", "2026-12-02"),
    order(26107, "0104011", 2000, "2026-11-25", "2026-12-09"),
    // Single lot, 9.500 UD registered against 10.000 planned: increase example and FIFO demo.
    order(26110, "0103005", 10000, "2026-11-24", "2026-11-30", [lot("L261124-01", 9500)]),
    // Several finished lots, partly consumed.
    order(
      26108,
      "0103008",
      6000,
      "2026-11-20",
      "2026-11-27",
      [lot("L261120-01", 3000), lot("L261120-02", 2800)],
      3000,
    ),
    regularised,
    // Fully consumed and confirmed: ready to close.
    order(
      26098,
      "0103005",
      8000,
      "2026-11-10",
      "2026-11-16",
      [lot("L261110-01", 4000), lot("L261111-01", 3900)],
      7900,
      7900,
    ),
  ];

  const sb = (itemCode: string, batch: string, admissionDate: string, available: number) => ({
    itemCode,
    batch,
    admissionDate,
    available,
  });

  return {
    articles,
    boms,
    orders,
    batchStock: [
      sb("0101003", "F-2609-11", "2026-09-14", 30000),
      sb("0101003", "F-2610-03", "2026-10-06", 40000),
      sb("0101003", "F-2610-21", "2026-10-22", 60000),
      sb("0101004", "G-0902", "2026-09-02", 20000),
      sb("0101004", "G-1001", "2026-10-01", 40000),
      sb("9191001", "L001", "2026-10-02", 25000),
      sb("9191001", "L002", "2026-10-19", 30000),
      sb("9191001", "L003", "2026-11-05", 40000),
      sb("9191002", "N-0920", "2026-09-20", 20000),
      sb("9191002", "N-1015", "2026-10-15", 35000),
      sb("9101007", "AL-0915", "2026-09-15", 4000),
      sb("9101007", "AL-1028", "2026-10-28", 6000),
      sb("9101016", "PA-1001", "2026-10-01", 1500),
      sb("9101016", "PA-1010", "2026-10-10", 4000),
    ],
    plainStock: {
      "7901001": 1500,
      "9001001": 40000,
      "9001002": 25000,
      "9001010": 15000,
      "9001012": 30000,
      "9501002": 20000,
      "9501003": 10000,
      "9501004": 6000,
    },
    audit: [],
    idempotency: new Map(),
    nextDocNum: 26114,
    nextSapDoc: 80421,
    nextIncident: 1041,
    sapConnection: { serviceUrl: "", companyDb: "", userName: "", hasPassword: false },
  };
}
