import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { fmtUnit, newKey, parseQty, showError } from "@/lib/format";
import { api } from "@/services";
import { componentArticlesQuery } from "@/services/queries";
import { isConsumableLine, unitQuantity } from "@/services/rules";
import type { ProductionOrder } from "@/services/types";

export function AddLineDialog({ order, onClose }: { order: ProductionOrder; onClose: () => void }) {
  const queryClient = useQueryClient();
  const articles = useQuery(componentArticlesQuery());
  const [kind, setKind] = useState<"item" | "text">("item");
  const [itemCode, setItemCode] = useState("");
  const [quantity, setQuantity] = useState("");
  const [text, setText] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(newKey);

  const options = (articles.data ?? []).filter((a) => isConsumableLine(a.itemCode, order.itemCode));
  const selected = options.find((a) => a.itemCode === itemCode);
  const qty = parseQty(quantity);
  const errors =
    kind === "item"
      ? {
          item: selected ? "" : "Selecciona un artículo.",
          quantity: qty > 0 ? "" : "Indica una cantidad mayor que cero.",
          text: "",
        }
      : { item: "", quantity: "", text: text.trim() ? "" : "Escribe el texto de la línea." };
  const valid = !errors.item && !errors.quantity && !errors.text;

  const add = useMutation({
    mutationFn: () =>
      api.orders.addLine({
        docNum: order.docNum,
        line: kind === "item" ? { kind, itemCode, plannedQty: qty } : { kind, text },
        idempotencyKey,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["order", order.docNum] });
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      toast.success("Línea añadida");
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
    if (valid && !add.isPending) add.mutate();
  };

  const error = (message: string) =>
    submitted && message ? <p className="text-sm text-destructive">{message}</p> : null;

  return (
    <Dialog open onOpenChange={(open) => !open && !add.isPending && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={onSubmit} className="grid gap-5" noValidate>
          <DialogHeader>
            <DialogTitle className="text-xl">Añadir línea a la orden {order.docNum}</DialogTitle>
            <DialogDescription>Se añade al final de la lista.</DialogDescription>
          </DialogHeader>

          <Tabs
            value={kind}
            onValueChange={(value) => {
              setKind(value === "text" ? "text" : "item");
              setSubmitted(false);
            }}
          >
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="item">Artículo</TabsTrigger>
              <TabsTrigger value="text">Texto</TabsTrigger>
            </TabsList>

            <TabsContent value="item" className="mt-4 grid gap-4">
              <div className="grid gap-2">
                <Label htmlFor="linea-articulo">Artículo componente</Label>
                <select
                  id="linea-articulo"
                  className="h-12 w-full min-w-0 rounded-md border border-input bg-card px-3 text-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                  value={itemCode}
                  onChange={(e) => setItemCode(e.target.value)}
                >
                  <option value="">{articles.isPending ? "Cargando artículos…" : "Selecciona un artículo"}</option>
                  {options.map((a) => (
                    <option key={a.itemCode} value={a.itemCode}>
                      {a.itemCode} · {a.itemName}
                    </option>
                  ))}
                </select>
                {error(errors.item)}
              </div>
              <div className="grid gap-2">
                <Label htmlFor="linea-cantidad">
                  Cantidad teórica para toda la orden{selected ? ` (${selected.uom})` : ""}
                </Label>
                <Input
                  id="linea-cantidad"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  className="h-12 text-lg tabular-nums"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                />
                {selected && qty > 0 && (
                  <p className="text-sm text-muted-foreground">
                    Equivale a {fmtUnit(unitQuantity(qty, order.plannedQty))} {selected.uom} por unidad
                    fabricada.
                  </p>
                )}
                {error(errors.quantity)}
              </div>
            </TabsContent>

            <TabsContent value="text" className="mt-4 grid gap-2">
              <Label htmlFor="linea-texto">Texto de la línea</Label>
              <Textarea id="linea-texto" rows={3} value={text} onChange={(e) => setText(e.target.value)} />
              <p className="text-sm text-muted-foreground">
                Sale en el impreso, entre los componentes. No se consume.
              </p>
              {error(errors.text)}
            </TabsContent>
          </Tabs>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" size="lg" disabled={add.isPending} onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" size="lg" disabled={add.isPending}>
              {add.isPending && <Loader2 className="size-4 animate-spin" />}
              {add.isPending ? "Añadiendo…" : "Añadir"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
