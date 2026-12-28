import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useState } from "react";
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
import { fmtQty, newKey, showError } from "@/lib/format";
import { api } from "@/services";
import type { ProductionOrder } from "@/services/types";

export function CloseOrderDialog({ order, onClose }: { order: ProductionOrder; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [idempotencyKey, setIdempotencyKey] = useState(newKey);

  const close = useMutation({
    mutationFn: () => api.orders.close({ docNum: order.docNum, idempotencyKey }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["order", order.docNum] });
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      toast.success(`Orden ${order.docNum} cerrada`);
      onClose();
    },
    onError: (error) => {
      setIdempotencyKey(newKey());
      showError(error);
    },
  });

  return (
    <Dialog open onOpenChange={(open) => !open && !close.isPending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <div className="grid gap-5">
          <DialogHeader>
            <DialogTitle className="text-xl">¿Cerrar la orden {order.docNum}?</DialogTitle>
            <DialogDescription>
              Una vez cerrada no se podrán registrar más lotes ni consumos. Esta acción no se puede
              deshacer desde aquí.
            </DialogDescription>
          </DialogHeader>
          <dl className="grid grid-cols-2 gap-3 rounded-md bg-muted p-4 text-sm">
            <div>
              <dt className="text-muted-foreground">Cantidad teórica</dt>
              <dd className="font-semibold tabular-nums">{fmtQty(order.plannedQty, order.uom)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Cantidad real fabricada</dt>
              <dd className="font-semibold tabular-nums">{fmtQty(order.producedQty, order.uom)}</dd>
            </div>
          </dl>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" size="lg" disabled={close.isPending} onClick={onClose}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              size="lg"
              disabled={close.isPending}
              onClick={() => close.mutate()}
            >
              {close.isPending && <Loader2 className="size-4 animate-spin" />}
              {close.isPending ? "Cerrando…" : "Cerrar orden"}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
