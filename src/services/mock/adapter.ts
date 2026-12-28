import {
  canRemoveLine,
  fifoAllocate,
  isConsumableLine,
  isProductionConfirmed,
  lotAdjustment,
  matchesLotsTotal,
  proposedConsumption,
  round3,
  sapConnectionError,
  unitQuantity,
} from "../rules";
import {
  ApiError,
  type Article,
  type ComponentLine,
  type ConsumptionProposalLine,
  type FinishedLot,
  type OperationResult,
  type OrderLine,
  type ProductionApi,
  type ProductionOrder,
  type SapConnectionInput,
} from "../types";
import { BOM_BASE, createSeed, type MockItemLine, type MockOrder, type MockState } from "./seed";

// In-memory stand-in for the backend that will talk to SAP Business One Service Layer.
// It mirrors what that backend must do: validation, compound operations, audit and idempotency.

const DEMO_USER = "operario.demo";

class Functional extends Error {}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function createMockApi(): ProductionApi & { reset(): void } {
  let state: MockState = createSeed();

  const article = (itemCode: string): Article => {
    const found = state.articles.find((a) => a.itemCode === itemCode);
    if (!found) throw new Functional(`El artículo ${itemCode} no existe en SAP Business One.`);
    return found;
  };

  const findOrder = (docNum: number): MockOrder => {
    const found = state.orders.find((o) => o.docNum === docNum);
    if (!found) throw new Functional(`La orden de fabricación ${docNum} no existe.`);
    return found;
  };

  const releasedOrder = (docNum: number): MockOrder => {
    const order = findOrder(docNum);
    if (order.status !== "Liberada") {
      throw new Functional(
        `La orden ${docNum} está ${order.status.toLowerCase()} y no admite movimientos.`,
      );
    }
    return order;
  };

  const toLot = (l: MockOrder["lots"][number]): FinishedLot => ({
    ...l,
    netQty: round3(l.receivedQty - l.adjustedQty),
  });

  const toOrder = (o: MockOrder): ProductionOrder => {
    const head = article(o.itemCode);
    const lots = o.lots.map(toLot);
    const lines: OrderLine[] = o.lines.map((l) => {
      if (l.kind === "text") return { ...l };
      const a = article(l.itemCode);
      return {
        ...l,
        itemName: a.itemName,
        uom: a.uom,
        batchManaged: a.batchManaged,
      };
    });
    return {
      docNum: o.docNum,
      itemCode: o.itemCode,
      itemName: head.itemName,
      uom: head.uom,
      plannedQty: o.plannedQty,
      producedQty: round3(lots.reduce((sum, l) => sum + l.netQty, 0)),
      confirmedQty: o.confirmedQty,
      orderDate: o.orderDate,
      dueDate: o.dueDate,
      status: o.status,
      lots,
      lines,
      comments: o.comments,
    };
  };

  const read = async <T>(fn: () => T, ms = 350): Promise<T> => {
    await wait(ms);
    try {
      return structuredClone(fn());
    } catch (error) {
      if (error instanceof Functional) throw new ApiError(error.message, "INC-CONSULTA");
      throw error;
    }
  };

  interface OpMeta {
    operation: string;
    idempotencyKey: string;
    docNum?: number;
    itemCode?: string;
    batch?: string;
    quantity?: number;
  }

  /** Transactional operation: idempotent, audited, and all-or-nothing on the mock state. */
  const write = async <T>(meta: OpMeta, fn: () => { value: T; sapDocument: string | null }) => {
    await wait(650);
    const key = `${meta.operation}:${meta.idempotencyKey}`;
    if (state.idempotency.has(key)) return state.idempotency.get(key) as T;

    const snapshot = structuredClone({
      orders: state.orders,
      batchStock: state.batchStock,
      plainStock: state.plainStock,
    });
    const base = {
      user: DEMO_USER,
      timestamp: new Date().toISOString(),
      docNum: meta.docNum ?? null,
      operation: meta.operation,
      itemCode: meta.itemCode ?? null,
      batch: meta.batch ?? null,
      quantity: meta.quantity ?? null,
    };
    try {
      const { value, sapDocument } = fn();
      state.audit.push({
        ...base,
        id: `AUD-${state.audit.length + 1}`,
        result: "OK",
        sapDocument,
        technicalDetail: null,
      });
      state.idempotency.set(key, value);
      return value;
    } catch (error) {
      Object.assign(state, snapshot);
      const incidentId = `INC-${state.nextIncident++}`;
      state.audit.push({
        ...base,
        id: incidentId,
        result: "ERROR",
        sapDocument: null,
        technicalDetail: error instanceof Error ? (error.stack ?? error.message) : String(error),
      });
      const message =
        error instanceof Functional
          ? error.message
          : "No se ha podido completar la operación en SAP Business One.";
      throw new ApiError(message, incidentId);
    }
  };

  const sapDoc = (prefix: string) => `${prefix}-${state.nextSapDoc++}`;

  const proposalLines = (o: MockOrder): ConsumptionProposalLine[] => {
    const order = toOrder(o);
    // A list of materials can repeat an item: each line proposes from what earlier lines left.
    const batchLeft = structuredClone(state.batchStock);
    const plainLeft = { ...state.plainStock };
    return order.lines
      .filter((l): l is ComponentLine => l.kind === "item" && isConsumableLine(l.itemCode, order.itemCode))
      .map((l) => {
        const requiredQty = proposedConsumption(l.plannedQty, order.producedQty, order.plannedQty);
        const pendingQty = round3(Math.max(0, requiredQty - l.issuedQty));
        const stock = state.batchStock.filter((b) => b.itemCode === l.itemCode && b.available > 0);
        const left = batchLeft.filter((b) => b.itemCode === l.itemCode && b.available > 0);
        const batches = l.batchManaged
          ? fifoAllocate(left, pendingQty).map((b) => ({
              batch: b.batch,
              admissionDate: b.admissionDate,
              available: b.available,
              proposedQty: b.quantity,
            }))
          : [];
        for (const b of batches) {
          const source = left.find((s) => s.batch === b.batch);
          if (source) source.available = round3(source.available - b.proposedQty);
        }
        const stockAvailable = l.batchManaged
          ? round3(stock.reduce((sum, b) => sum + b.available, 0))
          : (state.plainStock[l.itemCode] ?? 0);
        const plainProposed = l.batchManaged
          ? 0
          : round3(Math.min(pendingQty, plainLeft[l.itemCode] ?? 0));
        if (!l.batchManaged) {
          plainLeft[l.itemCode] = round3((plainLeft[l.itemCode] ?? 0) - plainProposed);
        }
        return {
          lineNum: l.lineNum,
          itemCode: l.itemCode,
          itemName: l.itemName,
          uom: l.uom,
          batchManaged: l.batchManaged,
          plannedQty: l.plannedQty,
          unitQty: unitQuantity(l.plannedQty, order.plannedQty),
          requiredQty,
          issuedQty: l.issuedQty,
          pendingQty,
          batches,
          stockAvailable,
          proposedQty: plainProposed,
        };
      });
  };

  const checkConnection = (input: SapConnectionInput) => {
    const problem = sapConnectionError({ ...input, hasPassword: state.sapConnection.hasPassword });
    if (problem) throw new Functional(problem);
  };

  return {
    reset() {
      state = createSeed();
    },

    articles: {
      listStockProductionArticles: () => read(() => state.articles.filter((a) => a.stockProduction)),
      listComponentArticles: () => read(() => state.articles),
      getArticle: (itemCode) =>
        read(() => {
          const a = article(itemCode);
          return {
            ...a,
            bomBaseQuantity: BOM_BASE,
            bom: (state.boms[itemCode] ?? []).map((b) => {
              const c = article(b.itemCode);
              return { itemCode: c.itemCode, itemName: c.itemName, uom: c.uom, quantity: b.quantity };
            }),
          };
        }),
    },

    orders: {
      search: (f) =>
        read(() => {
          const has = (value: string, term: string) =>
            value.toLowerCase().includes(term.trim().toLowerCase());
          const num = (text: string) => (text.trim() === "" ? null : Number(text.replace(",", ".")));
          const planned = num(f.plannedQty);
          const produced = num(f.producedQty);
          return state.orders
            .map(toOrder)
            .filter(
              (o) =>
                has(String(o.docNum), f.docNum) &&
                has(o.itemCode, f.itemCode) &&
                has(o.itemName, f.itemName) &&
                (planned === null || o.plannedQty === planned) &&
                (produced === null || o.producedQty === produced) &&
                (f.dateFrom === "" || o.orderDate >= f.dateFrom) &&
                (f.dateTo === "" || o.orderDate <= f.dateTo) &&
                (f.batch.trim() === "" || o.lots.some((l) => has(l.batch, f.batch))),
            );
        }, 450),

      get: (docNum) =>
        read(() => {
          const found = state.orders.find((o) => o.docNum === docNum);
          return found ? toOrder(found) : null;
        }),

      createAndRelease: (input) =>
        write(
          {
            operation: "Crear y liberar OF",
            idempotencyKey: input.idempotencyKey,
            itemCode: input.itemCode,
            quantity: input.plannedQty,
          },
          () => {
            const a = article(input.itemCode);
            if (!(input.plannedQty > 0)) {
              throw new Functional("La cantidad planificada debe ser mayor que cero.");
            }
            if (!/^\d{4}-\d{2}-\d{2}$/.test(input.dueDate)) {
              throw new Functional("Indica una fecha de vencimiento válida.");
            }
            if (!a.stockProduction) {
              throw new Functional(
                `El artículo ${a.itemCode} no está habilitado para fabricación contra stock.`,
              );
            }
            const bom = state.boms[a.itemCode];
            if (!bom || bom.length === 0) {
              throw new Functional(
                `El artículo ${a.itemCode} no tiene una lista de materiales estándar válida.`,
              );
            }
            const docNum = state.nextDocNum++;
            const order: MockOrder = {
              docNum,
              itemCode: a.itemCode,
              plannedQty: input.plannedQty,
              orderDate: new Date().toISOString().slice(0, 10),
              dueDate: input.dueDate,
              status: "Planificada",
              confirmedQty: null,
              comments: "",
              lots: [],
              lines: bom.map((b, i) => ({
                kind: "item" as const,
                lineNum: i,
                itemCode: b.itemCode,
                plannedQty: round3((b.quantity * input.plannedQty) / BOM_BASE),
                issuedQty: 0,
              })),
            };
            state.orders.unshift(order);
            // Second step of the compound operation: release. A failure here rolls the order back.
            order.status = "Liberada";
            return { value: { docNum }, sapDocument: `OF-${docNum}` };
          },
        ),

      confirmProducedQuantity: (input) =>
        write(
          {
            operation: "Confirmar cantidad real fabricada",
            idempotencyKey: input.idempotencyKey,
            docNum: input.docNum,
            quantity: input.quantity,
          },
          () => {
            const order = releasedOrder(input.docNum);
            const lotsTotal = toOrder(order).producedQty;
            if (lotsTotal <= 0) {
              throw new Functional("Registra primero un lote fabricado para poder confirmar.");
            }
            if (!matchesLotsTotal(input.quantity, lotsTotal)) {
              throw new Functional("La cantidad indicada no coincide con la registrada en los lotes.");
            }
            order.confirmedQty = lotsTotal;
            const value: OperationResult = {
              sapDocument: null,
              message: "Cantidad real fabricada confirmada.",
            };
            return { value, sapDocument: null };
          },
        ),

      close: (input) =>
        write(
          { operation: "Cerrar OF", idempotencyKey: input.idempotencyKey, docNum: input.docNum },
          () => {
            const order = releasedOrder(input.docNum);
            order.status = "Cerrada";
            const value: OperationResult = {
              sapDocument: `OF-${order.docNum}`,
              message: `Orden ${order.docNum} cerrada.`,
            };
            return { value, sapDocument: value.sapDocument };
          },
        ),

      addLine: (input) =>
        write(
          { operation: "Añadir línea a la OF", idempotencyKey: input.idempotencyKey, docNum: input.docNum },
          () => {
            const order = releasedOrder(input.docNum);
            const lineNum = Math.max(-1, ...order.lines.map((l) => l.lineNum)) + 1;
            const line = input.line;
            if (line.kind === "text") {
              const text = line.text.trim();
              if (text === "") throw new Functional("Escribe el texto de la línea.");
              order.lines.push({ kind: "text", lineNum, text });
            } else {
              const a = article(line.itemCode);
              if (!isConsumableLine(a.itemCode, order.itemCode)) {
                throw new Functional("El artículo de la orden no se puede añadir como componente.");
              }
              if (!(line.plannedQty > 0)) throw new Functional("La cantidad debe ser mayor que cero.");
              order.lines.push({
                kind: "item",
                lineNum,
                itemCode: a.itemCode,
                plannedQty: round3(line.plannedQty),
                issuedQty: 0,
              });
            }
            const value: OperationResult = { sapDocument: `OF-${order.docNum}`, message: "Línea añadida." };
            return { value, sapDocument: value.sapDocument };
          },
        ),

      removeLine: (input) =>
        write(
          { operation: "Borrar línea de la OF", idempotencyKey: input.idempotencyKey, docNum: input.docNum },
          () => {
            const order = releasedOrder(input.docNum);
            const line = order.lines.find((l) => l.lineNum === input.lineNum);
            if (!line) throw new Functional("La línea ya no existe en la orden.");
            if (!canRemoveLine(line)) {
              throw new Functional("No se puede borrar una línea que ya tiene consumo.");
            }
            order.lines = order.lines.filter((l) => l !== line);
            const value: OperationResult = { sapDocument: `OF-${order.docNum}`, message: "Línea borrada." };
            return { value, sapDocument: value.sapDocument };
          },
        ),

      saveComments: (input) =>
        write(
          { operation: "Comentarios de la OF", idempotencyKey: input.idempotencyKey, docNum: input.docNum },
          () => {
            const order = releasedOrder(input.docNum);
            order.comments = input.comments.trim();
            const value: OperationResult = {
              sapDocument: `OF-${order.docNum}`,
              message: "Comentarios guardados.",
            };
            return { value, sapDocument: value.sapDocument };
          },
        ),
    },

    batches: {
      listFinishedLots: (docNum) => read(() => findOrder(docNum).lots.map(toLot)),
      listAvailableBatches: (itemCode) =>
        read(() => fifoAllocate(state.batchStock.filter((b) => b.itemCode === itemCode), 0)),
    },

    inventory: {
      getStock: (itemCode) =>
        read(() => ({
          itemCode,
          available:
            state.plainStock[itemCode] ??
            state.batchStock
              .filter((b) => b.itemCode === itemCode)
              .reduce((sum, b) => sum + b.available, 0),
        })),
    },

    receipts: {
      registerLot: (input) =>
        write(
          {
            operation: "Entrada de producto terminado",
            idempotencyKey: input.idempotencyKey,
            docNum: input.docNum,
            batch: input.batch,
            quantity: input.quantity,
          },
          () => {
            const order = releasedOrder(input.docNum);
            const batch = input.batch.trim();
            if (batch === "") throw new Functional("Indica el código de lote.");
            if (!(input.quantity > 0)) throw new Functional("La cantidad debe ser mayor que cero.");
            if (order.lots.some((l) => l.batch.toLowerCase() === batch.toLowerCase())) {
              throw new Functional(
                `El lote ${batch} ya está registrado en esta orden. Edita su cantidad real.`,
              );
            }
            order.lots.push({ batch, receivedQty: round3(input.quantity), adjustedQty: 0 });
            // The lots changed: the real quantity has to be confirmed again before consuming.
            order.confirmedQty = null;
            const doc = sapDoc("EP");
            const value: OperationResult = {
              sapDocument: doc,
              message: `Entrada registrada para el lote ${batch}.`,
            };
            return { value, sapDocument: doc };
          },
        ),

      setLotQuantity: (input) =>
        write(
          {
            operation: "Ajuste de cantidad real de lote",
            idempotencyKey: input.idempotencyKey,
            docNum: input.docNum,
            batch: input.batch,
            quantity: input.newQuantity,
          },
          () => {
            const order = releasedOrder(input.docNum);
            const lot = order.lots.find((l) => l.batch === input.batch);
            if (!lot) throw new Functional(`El lote ${input.batch} no pertenece a esta orden.`);
            if (!(input.newQuantity >= 0)) {
              throw new Functional("La cantidad real no puede ser negativa.");
            }
            const registered = round3(lot.receivedQty - lot.adjustedQty);
            const move = lotAdjustment(registered, input.newQuantity);
            if (move.type === "none") {
              const value: OperationResult = {
                sapDocument: null,
                message: "La cantidad no ha cambiado. No se ha generado ningún movimiento.",
              };
              return { value, sapDocument: null };
            }
            order.confirmedQty = null;
            if (move.type === "receipt") {
              lot.receivedQty = round3(lot.receivedQty + move.quantity);
              const doc = sapDoc("EP");
              const value: OperationResult = {
                sapDocument: doc,
                message: `Entrada adicional registrada para el lote ${lot.batch}.`,
              };
              return { value, sapDocument: doc };
            }
            // Decrease: add (or extend) a line of the header item and consume the difference
            // from the lot being reduced.
            let selfLine = order.lines.find(
              (l): l is MockItemLine => l.kind === "item" && l.itemCode === order.itemCode,
            );
            if (!selfLine) {
              selfLine = {
                kind: "item",
                lineNum: Math.max(-1, ...order.lines.map((l) => l.lineNum)) + 1,
                itemCode: order.itemCode,
                plannedQty: 0,
                issuedQty: 0,
              };
              order.lines.push(selfLine);
            }
            selfLine.plannedQty = round3(selfLine.plannedQty + move.quantity);
            selfLine.issuedQty = round3(selfLine.issuedQty + move.quantity);
            lot.adjustedQty = round3(lot.adjustedQty + move.quantity);
            const doc = sapDoc("SP");
            const value: OperationResult = {
              sapDocument: doc,
              message: `Regularización registrada para el lote ${lot.batch}.`,
            };
            return { value, sapDocument: doc };
          },
        ),
    },

    issues: {
      getProposal: (docNum) =>
        read(() => {
          const order = findOrder(docNum);
          return {
            docNum,
            producedQty: toOrder(order).producedQty,
            lines: proposalLines(order),
          };
        }, 500),

      registerIssues: (input) =>
        write(
          {
            operation: "Consumo de componentes",
            idempotencyKey: input.idempotencyKey,
            docNum: input.docNum,
          },
          () => {
            const order = releasedOrder(input.docNum);
            if (!isProductionConfirmed(toOrder(order))) {
              throw new Functional("Confirma la cantidad real fabricada antes de consumir.");
            }
            let total = 0;
            for (const entry of input.lines) {
              const line = order.lines.find((l) => l.lineNum === entry.lineNum);
              if (!line || line.kind !== "item" || !isConsumableLine(line.itemCode, order.itemCode)) {
                throw new Functional("La línea indicada no admite consumo.");
              }
              const a = article(line.itemCode);
              for (const alloc of entry.allocations) {
                if (!(alloc.quantity > 0)) continue;
                if (a.batchManaged) {
                  const stock = state.batchStock.find(
                    (b) => b.itemCode === line.itemCode && b.batch === alloc.batch,
                  );
                  if (!stock || stock.available < alloc.quantity) {
                    throw new Functional(
                      `No hay stock suficiente de ${a.itemName} en el lote ${alloc.batch ?? ""}.`,
                    );
                  }
                  stock.available = round3(stock.available - alloc.quantity);
                } else {
                  const available = state.plainStock[line.itemCode] ?? 0;
                  if (available < alloc.quantity) {
                    throw new Functional(`No hay stock suficiente de ${a.itemName}.`);
                  }
                  state.plainStock[line.itemCode] = round3(available - alloc.quantity);
                }
                line.issuedQty = round3(line.issuedQty + alloc.quantity);
                total += alloc.quantity;
              }
            }
            if (total <= 0) throw new Functional("No hay cantidades que consumir.");
            const doc = sapDoc("SP");
            const value: OperationResult = {
              sapDocument: doc,
              message: "Consumos registrados contra la orden.",
            };
            return { value, sapDocument: doc };
          },
        ),
    },

    print: {
      generate: (docNum) =>
        read(
          () => ({ generatedAt: new Date().toISOString(), order: toOrder(findOrder(docNum)) }),
          1100,
        ),
    },

    sapConnection: {
      get: () => read(() => state.sapConnection),

      save: (input) =>
        write({ operation: "Guardar acceso a SAP", idempotencyKey: input.idempotencyKey }, () => {
          checkConnection(input);
          // The password goes to the backend's secret store; the demo discards it.
          state.sapConnection = {
            serviceUrl: input.serviceUrl.trim(),
            companyDb: input.companyDb.trim(),
            userName: input.userName.trim(),
            hasPassword: true,
          };
          const value: OperationResult = { sapDocument: null, message: "Datos de acceso guardados." };
          return { value, sapDocument: null };
        }),

      test: (input) =>
        read(() => {
          checkConnection(input);
          return {
            sapDocument: null,
            message:
              "Los datos están completos, pero en modo demostración no se conecta con SAP: la conexión no se ha comprobado.",
          };
        }, 700),
    },
  };
}
