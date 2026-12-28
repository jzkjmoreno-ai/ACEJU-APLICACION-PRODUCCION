// Pure production rules. Shared by the mock adapter and the screens that preview a movement.

export const round3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;

/** Consumo propuesto = cantidad teórica del componente x cantidad real fabricada / cantidad teórica de cabecera. */
export function proposedConsumption(
  componentPlanned: number,
  producedReal: number,
  headerPlanned: number,
): number {
  if (headerPlanned <= 0) return 0;
  return round3((componentPlanned * producedReal) / headerPlanned);
}

export interface FifoBatch {
  batch: string;
  admissionDate: string;
  available: number;
}

/** Oldest batches first until the required quantity is covered. Returns every batch, in FIFO order. */
export function fifoAllocate<T extends FifoBatch>(
  batches: T[],
  required: number,
): (T & { quantity: number })[] {
  const sorted = [...batches].sort(
    (a, b) => a.admissionDate.localeCompare(b.admissionDate) || a.batch.localeCompare(b.batch),
  );
  let remaining = Math.max(0, required);
  return sorted.map((b) => {
    const quantity = round3(Math.max(0, Math.min(b.available, remaining)));
    remaining = round3(remaining - quantity);
    return { ...b, quantity };
  });
}

/** Cantidad teórica unitaria: component planned quantity per one unit of the header item. */
export function unitQuantity(componentPlanned: number, headerPlanned: number): number {
  if (headerPlanned <= 0) return 0;
  return Math.round((componentPlanned / headerPlanned + Number.EPSILON) * 1e6) / 1e6;
}

export type LotAdjustment =
  | { type: "none" }
  | { type: "receipt"; quantity: number }
  | { type: "issue"; quantity: number };

/** Movement needed to take a finished lot from its registered quantity to the new real one. */
export function lotAdjustment(registered: number, newQuantity: number): LotAdjustment {
  const diff = round3(newQuantity - registered);
  if (diff === 0) return { type: "none" };
  if (diff > 0) return { type: "receipt", quantity: diff };
  return { type: "issue", quantity: -diff };
}

/** The quantity the operator confirms must be the one registered in the finished lots. */
export function matchesLotsTotal(entered: number, lotsTotal: number): boolean {
  return lotsTotal > 0 && round3(entered) === round3(lotsTotal);
}

/** Consumption needs a confirmation that still matches the lots (lots first, then consume). */
export function isProductionConfirmed(order: { producedQty: number; confirmedQty: number | null }): boolean {
  return order.confirmedQty !== null && matchesLotsTotal(order.confirmedQty, order.producedQty);
}

/** An order still counts as work to do until it is closed. */
export function isOpenOrder(status: string): boolean {
  return status === "Planificada" || status === "Liberada";
}

/** KPIs of the production home: released orders, and released orders with real quantity reported. */
export function productionSummary(orders: { status: string; producedQty: number }[]) {
  const released = orders.filter((o) => o.status === "Liberada");
  return {
    released: released.length,
    pendingClose: released.filter((o) => o.producedQty > 0).length,
  };
}

/** Lines of the header item itself only regularise lot decreases; they never enter normal consumption. */
export function isConsumableLine(lineItemCode: string, headerItemCode: string): boolean {
  return lineItemCode !== headerItemCode;
}

/** A component with consumption stays on the order; text lines can always be removed. */
export function canRemoveLine(line: { kind: "item"; issuedQty: number } | { kind: "text" }): boolean {
  return line.kind === "text" || line.issuedQty === 0;
}

/** First problem with the Service Layer access data, or null when it can be saved. */
export function sapConnectionError(input: {
  serviceUrl: string;
  companyDb: string;
  userName: string;
  password: string;
  hasPassword: boolean;
}): string | null {
  // HTTPS only: the user and password travel on this address.
  if (!/^https:\/\/[^\s/]+/i.test(input.serviceUrl.trim())) {
    return "La dirección del Service Layer debe empezar por https://";
  }
  if (input.companyDb.trim() === "") return "Indica la base de datos de la empresa.";
  if (input.userName.trim() === "") return "Indica el usuario de SAP.";
  if (input.password === "" && !input.hasPassword) return "Indica la contraseña.";
  return null;
}
