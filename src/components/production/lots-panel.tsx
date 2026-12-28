import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Pencil, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fmtQty, newKey, parseQty, showError } from "@/lib/format";
import { api } from "@/services";
import { lotAdjustment } from "@/services/rules";
import type { FinishedLot, OperationResult, ProductionOrder } from "@/services/types";

import { EmptyState } from "./status-badge";

function useRefresh(docNum: number) {
  const queryClient = useQueryClient();
  return (result: OperationResult) => {
    toast.success(result.message, {
      ...(result.sapDocument ? { description: `Documento SAP ${result.sapDocument}` } : {}),
    });
    void queryClient.invalidateQueries({ queryKey: ["order", docNum] });
    void queryClient.invalidateQueries({ queryKey: ["orders"] });
  };
}

export function NewLotDialog({ order, onClose }: { order: ProductionOrder; onClose: () => void }) {
  const refresh = useRefresh(order.docNum);
  const [batch, setBatch] = useState("");
  const [quantity, setQuantity] = useState(String(order.plannedQty));
  const [submitted, setSubmitted] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(newKey);
  const qty = parseQty(quantity);
  const valid = batch.trim() !== "" && qty > 0;

  const save = useMutation({
    mutationFn: () =>
      api.receipts.registerLot({ docNum: order.docNum, batch: batch.trim(), quantity: qty, idempotencyKey }),
    onSuccess: (result) => {
      refresh(result);
      onClose();
    },
    onError: (error) => {
      setIdempotencyKey(newKey());
      showError(error);
    },
  });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (valid && !save.isPending) save.mutate();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={onSubmit} className="grid gap-5" noValidate>
          <DialogHeader>
            <DialogTitle className="text-xl">Nuevo lote fabricado</DialogTitle>
            <DialogDescription>
              Se registrará en SAP la entrada de producto terminado contra la OF {order.docNum}.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="lote-codigo">Código de lote</Label>
            <Input
              id="lote-codigo"
              className="h-12 text-lg"
              value={batch}
              onChange={(e) => setBatch(e.target.value)}
              autoComplete="off"
            />
            {submitted && batch.trim() === "" && (
              <p className="text-sm text-destructive">Indica el código de lote.</p>
            )}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="lote-cantidad">Cantidad ({order.uom})</Label>
            <Input
              id="lote-cantidad"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              className="h-12 text-lg tabular-nums"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
            {submitted && !(qty > 0) && (
              <p className="text-sm text-destructive">Indica una cantidad mayor que cero.</p>
            )}
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" size="lg" disabled={save.isPending} onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" size="lg" disabled={save.isPending}>
              {save.isPending && <Loader2 className="size-4 animate-spin" />}
              Registrar lote
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditLotDialog({
  order,
  lot,
  onClose,
}: {
  order: ProductionOrder;
  lot: FinishedLot;
  onClose: () => void;
}) {
  const refresh = useRefresh(order.docNum);
  const [quantity, setQuantity] = useState(String(lot.netQty));
  const [idempotencyKey, setIdempotencyKey] = useState(newKey);
  const qty = parseQty(quantity);
  const valid = qty >= 0;
  const move = valid ? lotAdjustment(lot.netQty, qty) : null;

  const save = useMutation({
    mutationFn: () =>
      api.receipts.setLotQuantity({
        docNum: order.docNum,
        batch: lot.batch,
        newQuantity: qty,
        idempotencyKey,
      }),
    onSuccess: (result) => {
      refresh(result);
      onClose();
    },
    onError: (error) => {
      setIdempotencyKey(newKey());
      showError(error);
    },
  });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (valid && !save.isPending) save.mutate();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={onSubmit} className="grid gap-5" noValidate>
          <DialogHeader>
            <DialogTitle className="text-xl">Cantidad real del lote {lot.batch}</DialogTitle>
            <DialogDescription>
              Cantidad registrada: {fmtQty(lot.netQty, order.uom)}. Indica la cantidad real acumulada.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="lote-real">Nueva cantidad real ({order.uom})</Label>
            <Input
              id="lote-real"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              className="h-12 text-lg tabular-nums"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
            {!valid && <p className="text-sm text-destructive">Indica una cantidad válida.</p>}
          </div>
          {move && (
            <p className="rounded-md bg-muted px-4 py-3 text-sm" role="status">
              {move.type === "none" && "Sin cambios: no se generará ningún movimiento."}
              {move.type === "receipt" &&
                `Se generará una entrada adicional de ${fmtQty(move.quantity, order.uom)} para el mismo lote.`}
              {move.type === "issue" &&
                `Se consumirán ${fmtQty(move.quantity, order.uom)} de este lote con una línea del propio artículo en la OF.`}
            </p>
          )}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" size="lg" disabled={save.isPending} onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" size="lg" disabled={save.isPending || !valid}>
              {save.isPending && <Loader2 className="size-4 animate-spin" />}
              Guardar cantidad
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function LotsPanel({ order, readOnly }: { order: ProductionOrder; readOnly: boolean }) {
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<FinishedLot | null>(null);

  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold">Lotes de producto terminado</h2>
        {!readOnly && (
          <Button size="lg" onClick={() => setCreating(true)}>
            <Plus className="size-5" />
            Nuevo
          </Button>
        )}
      </div>
      {readOnly && (
        <p className="mt-2 text-sm text-muted-foreground">
          La orden está {order.status.toLowerCase()}: los lotes solo se pueden consultar.
        </p>
      )}

      <div className="mt-5">
        {order.lots.length === 0 ? (
          <EmptyState
            title="Aún no hay lotes fabricados"
            text="Registra el primer lote para dar entrada al producto terminado."
          />
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-border text-left text-muted-foreground">
              <tr>
                <th className="py-3 pr-4 font-semibold">Lote</th>
                <th className="py-3 pr-4 text-right font-semibold">Cantidad real</th>
                <th className="py-3 text-right font-semibold">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {order.lots.map((lot) => (
                <tr key={lot.batch}>
                  <td className="py-4 pr-4 font-display text-base font-semibold tabular-nums">{lot.batch}</td>
                  <td className="py-4 pr-4 text-right">
                    <p className="text-base font-semibold tabular-nums">{fmtQty(lot.netQty, order.uom)}</p>
                    {lot.adjustedQty > 0 && (
                      <p className="text-xs text-muted-foreground">
                        Entradas {fmtQty(lot.receivedQty, order.uom)} · Regularizado −
                        {fmtQty(lot.adjustedQty, order.uom)}
                      </p>
                    )}
                  </td>
                  <td className="py-4 text-right">
                    <Button
                      variant="outline"
                      size="lg"
                      disabled={readOnly}
                      onClick={() => setEditing(lot)}
                      aria-label={`Editar lote ${lot.batch}`}
                    >
                      <Pencil className="size-4" />
                      Editar
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {creating && <NewLotDialog order={order} onClose={() => setCreating(false)} />}
      {editing && <EditLotDialog order={order} lot={editing} onClose={() => setEditing(null)} />}
    </section>
  );
}
