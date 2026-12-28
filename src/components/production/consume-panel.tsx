import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { fmtDate, fmtQty, fmtUnit, newKey, showError } from "@/lib/format";
import { cn } from "@/lib/utils";
import { api } from "@/services";
import { proposalQuery } from "@/services/queries";
import { round3 } from "@/services/rules";
import type { ConsumptionProposalLine, ProductionOrder } from "@/services/types";

import { EmptyState } from "./status-badge";

const keyOf = (lineNum: number, batch: string | null) => `${lineNum}|${batch ?? ""}`;

interface Row {
  key: string;
  batch: string | null;
  admissionDate: string | null;
  available: number;
}

const rowsOf = (line: ConsumptionProposalLine): Row[] =>
  line.batchManaged
    ? line.batches.map((b) => ({
        key: keyOf(line.lineNum, b.batch),
        batch: b.batch,
        admissionDate: b.admissionDate,
        available: b.available,
      }))
    : [{ key: keyOf(line.lineNum, null), batch: null, admissionDate: null, available: line.stockAvailable }];

export function ConsumePanel({ order }: { order: ProductionOrder }) {
  const queryClient = useQueryClient();
  const proposal = useQuery(proposalQuery(order.docNum));
  const [values, setValues] = useState<Record<string, string>>({});
  const [seededAt, setSeededAt] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(newKey);

  // Load the FIFO proposal into the editable fields each time a fresh one arrives.
  if (proposal.data && proposal.dataUpdatedAt !== seededAt) {
    const next: Record<string, string> = {};
    for (const line of proposal.data.lines) {
      if (line.batchManaged) {
        for (const b of line.batches) next[keyOf(line.lineNum, b.batch)] = String(b.proposedQty);
      } else {
        next[keyOf(line.lineNum, null)] = String(line.proposedQty);
      }
    }
    setSeededAt(proposal.dataUpdatedAt);
    setValues(next);
  }

  const qtyOf = (key: string) => {
    const raw = (values[key] ?? "").trim();
    return raw === "" ? 0 : Number(raw);
  };

  const lines = (proposal.data?.lines ?? []).map((line) => {
    const rows = rowsOf(line).map((row) => {
      const quantity = qtyOf(row.key);
      const error =
        Number.isNaN(quantity) || quantity < 0
          ? "Cantidad no válida"
          : quantity > row.available
            ? "Supera el disponible"
            : "";
      return { ...row, quantity, error };
    });
    const selected = round3(rows.reduce((sum, r) => sum + (Number.isNaN(r.quantity) ? 0 : r.quantity), 0));
    return { line, rows, selected, diff: round3(selected - line.pendingQty) };
  });

  const hasErrors = lines.some((l) => l.rows.some((r) => r.error));
  const totalSelected = lines.reduce((sum, l) => sum + l.selected, 0);
  const mismatches = lines.filter((l) => l.diff !== 0);

  const confirm = useMutation({
    mutationFn: () =>
      api.issues.registerIssues({
        docNum: order.docNum,
        idempotencyKey,
        lines: lines.map((l) => ({
          lineNum: l.line.lineNum,
          allocations: l.rows
            .filter((r) => r.quantity > 0)
            .map((r) => ({ batch: r.batch, quantity: r.quantity })),
        })),
      }),
    onSuccess: (result) => {
      setConfirming(false);
      setIdempotencyKey(newKey());
      toast.success(result.message, {
        ...(result.sapDocument ? { description: `Documento SAP ${result.sapDocument}` } : {}),
      });
      void queryClient.invalidateQueries({ queryKey: ["order", order.docNum] });
      void queryClient.invalidateQueries({ queryKey: ["proposal", order.docNum] });
    },
    onError: (error) => {
      setConfirming(false);
      setIdempotencyKey(newKey());
      showError(error);
    },
  });

  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <h2 className="text-xl font-bold">Consumo de materiales</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Propuesta calculada sobre la cantidad real fabricada ({fmtQty(order.producedQty, order.uom)} de{" "}
        {fmtQty(order.plannedQty, order.uom)} teóricos), con los lotes más antiguos primero.
      </p>

      <div className="mt-5 grid gap-4">
        {proposal.isPending ? (
          [0, 1, 2].map((i) => <Skeleton key={i} className="h-36" />)
        ) : proposal.isError ? (
          <EmptyState
            title="No se ha podido calcular la propuesta"
            text="Comprueba la conexión y vuelve a intentarlo."
          />
        ) : order.producedQty <= 0 ? (
          <EmptyState
            title="Todavía no hay producción registrada"
            text="Registra primero un lote fabricado; el consumo se calcula a partir de la cantidad real."
          />
        ) : (
          lines.map(({ line, rows, selected, diff }) => (
            <article key={line.lineNum} className="rounded-lg border border-border">
              <header className="border-b border-border bg-muted px-4 py-3">
                <h3 className="truncate text-base font-semibold">{line.itemName}</h3>
                <p className="text-xs tabular-nums text-muted-foreground">{line.itemCode}</p>
                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
                  <div>
                    <dt className="text-xs text-muted-foreground">Teórico unitario</dt>
                    <dd className="font-semibold tabular-nums">
                      {fmtUnit(line.unitQty)} {line.uom}/{order.uom}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Stock total</dt>
                    <dd
                      className={cn(
                        "font-semibold tabular-nums",
                        line.stockAvailable < line.pendingQty && "text-warning",
                      )}
                    >
                      {fmtQty(line.stockAvailable, line.uom)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Requerido</dt>
                    <dd className="font-semibold tabular-nums">{fmtQty(line.requiredQty, line.uom)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Ya consumido</dt>
                    <dd className="font-semibold tabular-nums">{fmtQty(line.issuedQty, line.uom)}</dd>
                  </div>
                </dl>
              </header>

              <div className="px-4">
                {rows.length === 0 ? (
                  <p className="py-4 text-sm font-medium text-warning">Sin stock disponible en ningún lote.</p>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                      <tr>
                        <th className="py-2 pr-3 font-medium">{line.batchManaged ? "Lote" : "Stock"}</th>
                        <th className="py-2 pr-3 text-right font-medium">Disponible</th>
                        <th className="w-40 py-2 text-right font-medium">A consumir ({line.uom})</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {rows.map((row) => (
                        <tr key={row.key}>
                          <td className="py-3 pr-3">
                            <span className="font-semibold tabular-nums">{row.batch ?? "Sin gestión por lotes"}</span>
                            {row.admissionDate && (
                              <span className="ml-2 text-xs text-muted-foreground">
                                Entrada {fmtDate(row.admissionDate)}
                              </span>
                            )}
                          </td>
                          <td className="py-3 pr-3 text-right tabular-nums">{fmtQty(row.available, line.uom)}</td>
                          <td className="py-3 text-right">
                            <Input
                              type="number"
                              inputMode="decimal"
                              min="0"
                              step="any"
                              aria-label={`A consumir de ${line.itemName}${row.batch ? `, lote ${row.batch}` : ""}`}
                              aria-invalid={row.error !== ""}
                              className={cn(
                                "ml-auto h-11 w-36 text-right text-base tabular-nums",
                                row.error && "border-destructive",
                              )}
                              value={values[row.key] ?? ""}
                              onChange={(e) => setValues((v) => ({ ...v, [row.key]: e.target.value }))}
                            />
                            {row.error && <p className="mt-1 text-xs text-destructive">{row.error}</p>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              <footer className="grid grid-cols-3 gap-2 border-t border-border px-4 py-3 text-sm">
                <p>
                  <span className="block text-xs text-muted-foreground">Total requerido</span>
                  <strong className="tabular-nums">{fmtQty(line.pendingQty, line.uom)}</strong>
                </p>
                <p>
                  <span className="block text-xs text-muted-foreground">Total seleccionado</span>
                  <strong className="tabular-nums">{fmtQty(selected, line.uom)}</strong>
                </p>
                <p>
                  <span className="block text-xs text-muted-foreground">Diferencia</span>
                  <strong className={cn("tabular-nums", diff === 0 ? "text-status-released" : "text-warning")}>
                    {diff > 0 ? "+" : ""}
                    {fmtQty(diff, line.uom)}
                  </strong>
                </p>
              </footer>
            </article>
          ))
        )}
      </div>

      {proposal.data && order.producedQty > 0 && (
        <div className="mt-5 flex flex-wrap items-center justify-end gap-4">
          {hasErrors && <p className="text-sm text-destructive">Corrige las cantidades marcadas en rojo.</p>}
          {!hasErrors && totalSelected <= 0 && (
            <p className="text-sm text-muted-foreground">No hay cantidades pendientes de consumir.</p>
          )}
          <Button
            size="lg"
            className="h-14 px-8 text-base"
            disabled={hasErrors || totalSelected <= 0 || confirm.isPending}
            onClick={() => setConfirming(true)}
          >
            Confirmar consumo
          </Button>
        </div>
      )}

      <AlertDialog open={confirming} onOpenChange={(open) => !confirm.isPending && setConfirming(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Registrar los consumos en la OF {order.docNum}?</AlertDialogTitle>
            <AlertDialogDescription>
              Se generarán en SAP los consumos de producción con las cantidades indicadas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {mismatches.length > 0 && (
            <div className="rounded-md border border-warning/40 bg-warning/10 p-4 text-sm">
              <p className="flex items-center gap-2 font-semibold">
                <TriangleAlert className="size-4 text-warning" />
                Hay cantidades distintas de la propuesta
              </p>
              <ul className="mt-2 grid gap-1">
                {mismatches.map(({ line, diff }) => (
                  <li key={line.lineNum} className="flex justify-between gap-4">
                    <span>{line.itemName}</span>
                    <span className="font-medium tabular-nums">
                      {diff > 0 ? "+" : ""}
                      {fmtQty(diff, line.uom)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={confirm.isPending}>Volver</AlertDialogCancel>
            <Button disabled={confirm.isPending} onClick={() => confirm.mutate()}>
              {confirm.isPending && <Loader2 className="size-4 animate-spin" />}
              {mismatches.length > 0 ? "Consumir con diferencias" : "Registrar consumos"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
