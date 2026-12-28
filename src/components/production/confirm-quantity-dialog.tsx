import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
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
import { matchesLotsTotal } from "@/services/rules";
import type { ProductionOrder } from "@/services/types";

export function ConfirmQuantityDialog({ order, onClose }: { order: ProductionOrder; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [quantity, setQuantity] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(newKey);
  const qty = parseQty(quantity);
  const matches = matchesLotsTotal(qty, order.producedQty);

  const confirm = useMutation({
    mutationFn: () => api.orders.confirmProducedQuantity({ docNum: order.docNum, quantity: qty, idempotencyKey }),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["order", order.docNum] });
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      toast.success(result.message);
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
    if (matches && !confirm.isPending) confirm.mutate();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !confirm.isPending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={onSubmit} className="grid gap-5" noValidate>
          <DialogHeader>
            <DialogTitle className="text-xl">Confirmar cantidad real · OF {order.docNum}</DialogTitle>
            <DialogDescription>
              Indica la cantidad real fabricada. Debe coincidir con la registrada en los lotes; después
              podrás consumir los materiales.
            </DialogDescription>
          </DialogHeader>

          <ul className="grid gap-1 rounded-md bg-muted p-4 text-sm">
            {order.lots.map((lot) => (
              <li key={lot.batch} className="flex justify-between gap-4 tabular-nums">
                <span>{lot.batch}</span>
                <span className="font-medium">{fmtQty(lot.netQty, order.uom)}</span>
              </li>
            ))}
            <li className="mt-1 flex justify-between gap-4 border-t border-border pt-2 font-semibold tabular-nums">
              <span>Total en lotes</span>
              <span>{fmtQty(order.producedQty, order.uom)}</span>
            </li>
          </ul>

          <div className="grid gap-2">
            <Label htmlFor="confirmar-cantidad">Cantidad real fabricada ({order.uom})</Label>
            <Input
              id="confirmar-cantidad"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              className="h-12 text-lg tabular-nums"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              aria-invalid={submitted && !matches}
            />
            {submitted && !matches && (
              <p className="text-sm text-destructive" role="alert">
                {Number.isNaN(qty)
                  ? "Indica la cantidad real fabricada."
                  : `No coincide con el total de los lotes (${fmtQty(order.producedQty, order.uom)}). Corrige primero los lotes si la cantidad real es otra.`}
              </p>
            )}
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" size="lg" disabled={confirm.isPending} onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" size="lg" disabled={confirm.isPending}>
              {confirm.isPending && <Loader2 className="size-4 animate-spin" />}
              Confirmar cantidad
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
