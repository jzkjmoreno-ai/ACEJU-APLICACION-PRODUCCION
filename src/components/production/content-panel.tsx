import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { fmtDate, fmtQty, newKey, showError } from "@/lib/format";
import { api } from "@/services";
import { canRemoveLine, isConsumableLine, round3 } from "@/services/rules";
import type { OrderLine, ProductionOrder } from "@/services/types";

import { AddLineDialog } from "./add-line-dialog";
import { EmptyState } from "./status-badge";

const lineName = (line: OrderLine) => (line.kind === "text" ? line.text : line.itemName);

function useRefreshOrder(docNum: number) {
  const queryClient = useQueryClient();
  return async () => {
    await queryClient.invalidateQueries({ queryKey: ["order", docNum] });
    void queryClient.invalidateQueries({ queryKey: ["orders"] });
  };
}

function RemoveLineDialog({
  docNum,
  line,
  onClose,
}: {
  docNum: number;
  line: OrderLine;
  onClose: () => void;
}) {
  const refresh = useRefreshOrder(docNum);
  const [idempotencyKey, setIdempotencyKey] = useState(newKey);
  const remove = useMutation({
    mutationFn: () => api.orders.removeLine({ docNum, lineNum: line.lineNum, idempotencyKey }),
    onSuccess: async () => {
      await refresh();
      toast.success("Línea borrada");
      onClose();
    },
    onError: (error) => {
      setIdempotencyKey(newKey());
      showError(error);
    },
  });

  return (
    <AlertDialog open onOpenChange={(open) => !open && !remove.isPending && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Borrar esta línea?</AlertDialogTitle>
          <AlertDialogDescription>
            «{lineName(line)}» dejará de formar parte de la orden {docNum}.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={remove.isPending}>Cancelar</AlertDialogCancel>
          <Button variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate()}>
            {remove.isPending && <Loader2 className="size-4 animate-spin" />}
            {remove.isPending ? "Borrando…" : "Borrar línea"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function Comments({ order, editable }: { order: ProductionOrder; editable: boolean }) {
  const refresh = useRefreshOrder(order.docNum);
  const [text, setText] = useState(order.comments);
  const [idempotencyKey, setIdempotencyKey] = useState(newKey);
  const changed = text.trim() !== order.comments;

  const save = useMutation({
    mutationFn: () =>
      api.orders.saveComments({ docNum: order.docNum, comments: text, idempotencyKey }),
    onSuccess: async () => {
      await refresh();
      setIdempotencyKey(newKey());
      toast.success("Comentarios guardados");
    },
    onError: (error) => {
      setIdempotencyKey(newKey());
      showError(error);
    },
  });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (changed && !save.isPending) save.mutate();
  };

  return (
    <form onSubmit={onSubmit} className="mt-6 grid gap-2 border-t border-border pt-5">
      <Label htmlFor="of-comentarios" className="text-base font-bold">
        Comentarios para el impreso
      </Label>
      <Textarea
        id="of-comentarios"
        rows={4}
        value={text}
        disabled={!editable}
        placeholder={editable ? "Escribe lo que deba salir impreso en la orden" : "Sin comentarios"}
        onChange={(e) => setText(e.target.value)}
      />
      {editable && (
        <div className="flex flex-wrap items-center justify-end gap-3">
          {changed && <p className="text-sm font-medium text-warning">Cambios sin guardar</p>}
          <Button type="submit" size="lg" disabled={!changed || save.isPending}>
            {save.isPending && <Loader2 className="size-4 animate-spin" />}
            {save.isPending ? "Guardando…" : "Guardar comentarios"}
          </Button>
        </div>
      )}
    </form>
  );
}

export function ContentPanel({ order }: { order: ProductionOrder }) {
  const editable = order.status === "Liberada";
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<OrderLine | null>(null);

  const deleteButton = (line: OrderLine) => {
    if (!editable) return null;
    const allowed = canRemoveLine(line);
    return (
      <Button
        variant="ghost"
        size="icon"
        className="text-destructive hover:text-destructive"
        disabled={!allowed}
        aria-label={`Borrar línea ${lineName(line)}`}
        title={allowed ? "Borrar línea" : "Tiene consumo registrado: no se puede borrar"}
        onClick={() => setRemoving(line)}
      >
        <Trash2 className="size-4" />
      </Button>
    );
  };

  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold">Contenido de la orden</h2>
        {editable && (
          <Button size="lg" onClick={() => setAdding(true)}>
            <Plus className="size-5" />
            Añadir línea
          </Button>
        )}
      </div>
      <dl className="mt-3 flex flex-wrap gap-x-10 gap-y-2 text-sm">
        <div>
          <dt className="text-muted-foreground">Fecha de orden</dt>
          <dd className="font-semibold tabular-nums">{fmtDate(order.orderDate)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Fecha de vencimiento</dt>
          <dd className="font-semibold tabular-nums">{fmtDate(order.dueDate)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Líneas</dt>
          <dd className="font-semibold tabular-nums">{order.lines.length}</dd>
        </div>
      </dl>

      <div className="mt-5">
        {order.lines.length === 0 ? (
          <EmptyState title="La orden no tiene líneas" text="No hay componentes asociados a esta orden." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead className="border-b border-border text-left text-muted-foreground">
                <tr>
                  <th className="py-3 pr-4 font-semibold">Componente</th>
                  <th className="py-3 pr-4 text-right font-semibold">Cantidad teórica</th>
                  <th className="py-3 pr-4 text-right font-semibold">Consumido</th>
                  <th className="py-3 pr-4 text-right font-semibold">Pendiente</th>
                  <th className="w-10 py-3">
                    <span className="sr-only">Borrar</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {order.lines.map((line) => {
                  if (line.kind === "text") {
                    return (
                      <tr key={line.lineNum}>
                        <td colSpan={4} className="py-3 pr-4">
                          <p className="whitespace-pre-wrap break-words italic">{line.text}</p>
                          <p className="text-xs text-muted-foreground">Línea de texto</p>
                        </td>
                        <td className="py-3 text-right">{deleteButton(line)}</td>
                      </tr>
                    );
                  }
                  const pending = round3(Math.max(0, line.plannedQty - line.issuedQty));
                  const regular = isConsumableLine(line.itemCode, order.itemCode);
                  return (
                    <tr key={line.lineNum}>
                      <td className="py-4 pr-4">
                        <p className="text-base font-semibold">{line.itemName}</p>
                        <p className="text-xs text-muted-foreground">
                          <span className="tabular-nums">{line.itemCode}</span>
                          {" · "}
                          {regular
                            ? line.batchManaged
                              ? "Gestionado por lotes"
                              : "Sin gestión por lotes"
                            : "Regularización de lote fabricado"}
                        </p>
                      </td>
                      <td className="py-4 pr-4 text-right tabular-nums">{fmtQty(line.plannedQty, line.uom)}</td>
                      <td className="py-4 pr-4 text-right font-semibold tabular-nums">
                        {fmtQty(line.issuedQty, line.uom)}
                      </td>
                      <td className="py-4 pr-4 text-right tabular-nums text-muted-foreground">
                        {fmtQty(pending, line.uom)}
                      </td>
                      <td className="py-4 text-right">{deleteButton(line)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {editable && order.lines.some((l) => !canRemoveLine(l)) && (
          <p className="mt-2 text-xs text-muted-foreground">
            Las líneas con consumo registrado no se pueden borrar.
          </p>
        )}
      </div>

      <Comments order={order} editable={editable} />

      {adding && <AddLineDialog order={order} onClose={() => setAdding(false)} />}
      {removing && (
        <RemoveLineDialog docNum={order.docNum} line={removing} onClose={() => setRemoving(null)} />
      )}
    </section>
  );
}
