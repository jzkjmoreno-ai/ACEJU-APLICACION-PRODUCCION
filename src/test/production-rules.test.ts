import { describe, expect, it } from "vitest";

import { createMockApi } from "@/services/mock/adapter";
import {
  canRemoveLine,
  fifoAllocate,
  isConsumableLine,
  isProductionConfirmed,
  lotAdjustment,
  matchesLotsTotal,
  productionSummary,
  proposedConsumption,
  unitQuantity,
} from "@/services/rules";

describe("consumo proporcional", () => {
  it("OF de 10.000 kg, 9.500 kg reales y componente de 2.000 kg proponen 1.900 kg", () => {
    expect(proposedConsumption(2000, 9500, 10000)).toBe(1900);
  });
});

describe("cantidad teórica unitaria", () => {
  it("un componente de 2.000 kg en una OF de 10.000 kg son 0,2 por unidad", () => {
    expect(unitQuantity(2000, 10000)).toBe(0.2);
  });
});

describe("resumen de fabricación", () => {
  it("cuenta las liberadas y, de ellas, las que tienen cantidad real sin cerrar", () => {
    const summary = productionSummary([
      { status: "Liberada", producedQty: 0 },
      { status: "Liberada", producedQty: 9500 },
      { status: "Planificada", producedQty: 0 },
      { status: "Cerrada", producedQty: 7900 },
    ]);
    expect(summary).toEqual({ released: 2, pendingClose: 1 });
  });
});

describe("propuesta FIFO", () => {
  it("cubre 1.900 kg con 1.200 de L001 y 700 de L002", () => {
    const result = fifoAllocate(
      [
        { batch: "L002", admissionDate: "2026-10-19", available: 900 },
        { batch: "L001", admissionDate: "2026-10-02", available: 1200 },
      ],
      1900,
    );
    expect(result.map((r) => [r.batch, r.quantity])).toEqual([
      ["L001", 1200],
      ["L002", 700],
    ]);
  });
});

describe("modificación de la cantidad real de un lote", () => {
  it("misma cantidad: sin movimiento", () => {
    expect(lotAdjustment(9500, 9500)).toEqual({ type: "none" });
  });
  it("9.500 registrados y 10.000 reales: entrada adicional de 500", () => {
    expect(lotAdjustment(9500, 10000)).toEqual({ type: "receipt", quantity: 500 });
  });
  it("10.000 registrados y 9.700 reales: consumo de 300 del propio artículo", () => {
    expect(lotAdjustment(10000, 9700)).toEqual({ type: "issue", quantity: 300 });
  });
});

describe("exclusión del artículo de cabecera", () => {
  it("la línea del propio artículo no entra en el consumo normal", () => {
    expect(isConsumableLine("0104011", "0104011")).toBe(false);
    expect(isConsumableLine("9101016", "0104011")).toBe(true);
  });

  it("la propuesta de una OF regularizada no incluye esa línea y la reducción deja 9.700 UD netos", async () => {
    const api = createMockApi();
    const order = await api.orders.get(26105);
    expect(order?.producedQty).toBe(9700);
    const proposal = await api.issues.getProposal(26105);
    expect(proposal.lines.some((l) => l.itemCode === "0104011")).toBe(false);
  });
});

describe("confirmación de la cantidad real fabricada", () => {
  it("solo es válida si coincide con lo registrado en los lotes", () => {
    expect(matchesLotsTotal(9500, 9500)).toBe(true);
    expect(matchesLotsTotal(10000, 9500)).toBe(false);
    expect(matchesLotsTotal(0, 0)).toBe(false);
  });

  it("deja de valer cuando cambian los lotes", () => {
    expect(isProductionConfirmed({ producedQty: 9500, confirmedQty: 9500 })).toBe(true);
    expect(isProductionConfirmed({ producedQty: 10000, confirmedQty: 9500 })).toBe(false);
    expect(isProductionConfirmed({ producedQty: 9500, confirmedQty: null })).toBe(false);
  });

  it("no se puede consumir sin confirmar, y sí después de confirmar", async () => {
    const api = createMockApi();
    const issue = (key: string) =>
      api.issues.registerIssues({
        docNum: 26110,
        idempotencyKey: key,
        lines: [{ lineNum: 2, allocations: [{ batch: null, quantity: 285 }] }],
      });
    await expect(issue("a")).rejects.toThrow(/Confirma la cantidad real/);
    await expect(
      api.orders.confirmProducedQuantity({ docNum: 26110, quantity: 9000, idempotencyKey: "b" }),
    ).rejects.toThrow(/no coincide/);
    await api.orders.confirmProducedQuantity({ docNum: 26110, quantity: 9500, idempotencyKey: "c" });
    await expect(issue("d")).resolves.toMatchObject({ message: "Consumos registrados contra la orden." });
  });
});

describe("orden cerrada", () => {
  it("no admite nuevos lotes", async () => {
    const api = createMockApi();
    await api.orders.close({ docNum: 26098, idempotencyKey: "k0" });
    await expect(
      api.receipts.registerLot({ docNum: 26098, batch: "X1", quantity: 10, idempotencyKey: "k1" }),
    ).rejects.toThrow(/no admite movimientos/);
  });
});

describe("idempotencia", () => {
  it("repetir la misma operación no duplica la entrada", async () => {
    const api = createMockApi();
    const input = { docNum: 26112, batch: "L-TEST", quantity: 100, idempotencyKey: "same" };
    await api.receipts.registerLot(input);
    await api.receipts.registerLot(input);
    expect((await api.orders.get(26112))?.producedQty).toBe(100);
  });
});

describe("datos de ejemplo", () => {
  it("todas las órdenes están liberadas", async () => {
    const api = createMockApi();
    const orders = await api.orders.search({
      docNum: "",
      itemCode: "",
      itemName: "",
      plannedQty: "",
      producedQty: "",
      dateFrom: "",
      dateTo: "",
      batch: "",
    });
    expect(orders.length).toBeGreaterThan(0);
    expect(orders.filter((o) => o.status !== "Liberada")).toEqual([]);
  });

  it("la consulta busca por número de orden de fabricación", async () => {
    const api = createMockApi();
    const none = { itemCode: "", itemName: "", plannedQty: "", producedQty: "", dateFrom: "", dateTo: "", batch: "" };
    const exact = await api.orders.search({ ...none, docNum: "26110" });
    expect(exact.map((o) => o.docNum)).toEqual([26110]);
    expect(await api.orders.search({ ...none, docNum: "99999" })).toEqual([]);
  });

  it("la estructura 0103005 lleva 5 UD de aceituna y 4,5 UD de líquido por lata", async () => {
    const api = createMockApi();
    const article = await api.articles.getArticle("0103005");
    expect(article.bomBaseQuantity).toBe(1);
    expect(article.bom.map((b) => [b.itemCode, b.quantity])).toEqual([
      ["0101003", 5],
      ["7901001", 0.02],
      ["9001001", 1],
      ["9191001", 4.5],
      ["9501002", 0.5],
    ]);
  });
});

describe("componente repetido en la estructura", () => {
  it("la propuesta no reparte el mismo stock de un lote a dos líneas", async () => {
    const api = createMockApi();
    await api.receipts.registerLot({ docNum: 26112, batch: "L-R", quantity: 2000, idempotencyKey: "r" });
    const proposal = await api.issues.getProposal(26112);
    const fromOldest = proposal.lines
      .filter((l) => l.itemCode === "9101016")
      .flatMap((l) => l.batches)
      .filter((b) => b.batch === "PA-1001")
      .reduce((sum, b) => sum + b.proposedQty, 0);
    // Two lines of 2.000 UD each; the oldest lot only holds 1.500 UD.
    expect(fromOldest).toBe(1500);
  });
});

describe("líneas de la orden", () => {
  it("no se puede borrar un componente que ya tiene consumo", async () => {
    expect(canRemoveLine({ kind: "item", issuedQty: 0 })).toBe(true);
    const api = createMockApi();
    await expect(
      api.orders.removeLine({ docNum: 26098, lineNum: 0, idempotencyKey: "x" }),
    ).rejects.toThrow(/ya tiene consumo/);
  });

  it("una línea de texto sale en el impreso y no entra en el consumo", async () => {
    const api = createMockApi();
    await api.orders.addLine({ docNum: 26110, line: { kind: "text", text: "Revisar cierre" }, idempotencyKey: "t" });
    const printed = await api.print.generate(26110);
    expect(printed.order.lines.at(-1)).toMatchObject({ kind: "text", text: "Revisar cierre" });
    const proposal = await api.issues.getProposal(26110);
    expect(proposal.lines).toHaveLength(printed.order.lines.length - 1);
  });

  it("los comentarios guardados salen en el impreso", async () => {
    const api = createMockApi();
    await api.orders.saveComments({ docNum: 26110, comments: "Entregar el lunes", idempotencyKey: "c" });
    expect((await api.print.generate(26110)).order.comments).toBe("Entregar el lunes");
  });
});

describe("acceso a SAP", () => {
  it("la contraseña guardada nunca se devuelve a la pantalla", async () => {
    const api = createMockApi();
    await api.sapConnection.save({
      serviceUrl: "https://sap.local:50000/b1s/v1",
      companyDb: "EMPRESA",
      userName: "usuario",
      password: "secreta-123",
      idempotencyKey: "s",
    });
    const saved = await api.sapConnection.get();
    expect(saved.hasPassword).toBe(true);
    expect(JSON.stringify(saved)).not.toContain("secreta-123");
  });
});
