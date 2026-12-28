import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Check, ChevronsUpDown, CircleCheck, Loader2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { newKey, parseQty, showError } from "@/lib/format";
import { cn } from "@/lib/utils";
import { api } from "@/services";
import { articlesQuery } from "@/services/queries";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function NewOrderDialog({ open, onOpenChange }: Props) {
  const queryClient = useQueryClient();
  const articles = useQuery(articlesQuery());
  const [itemCode, setItemCode] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [quantity, setQuantity] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(newKey);
  const [created, setCreated] = useState<number | null>(null);

  const selected = articles.data?.find((a) => a.itemCode === itemCode);
  const qty = parseQty(quantity);
  const errors = {
    item: selected ? "" : "Selecciona un artículo.",
    quantity: qty > 0 ? "" : "Indica una cantidad mayor que cero.",
    dueDate: dueDate ? "" : "Indica la fecha de vencimiento.",
  };
  const valid = !errors.item && !errors.quantity && !errors.dueDate;

  const create = useMutation({
    mutationFn: () =>
      api.orders.createAndRelease({ itemCode, plannedQty: qty, dueDate, idempotencyKey }),
    onSuccess: ({ docNum }) => {
      setCreated(docNum);
      toast.success(`Orden de fabricación ${docNum} creada y liberada`);
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
    },
    onError: (error) => {
      setIdempotencyKey(newKey());
      showError(error);
    },
  });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (valid && !create.isPending) create.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !create.isPending && onOpenChange(next)}>
      <DialogContent className="sm:max-w-lg">
        {created !== null ? (
          <div className="py-4 text-center">
            <CircleCheck className="mx-auto size-12 text-status-released" />
            <DialogTitle className="mt-4 text-xl">Orden creada y liberada</DialogTitle>
            <DialogDescription className="mt-1">Número de orden de fabricación</DialogDescription>
            <p className="mt-3 font-display text-5xl font-extrabold tabular-nums">{created}</p>
            <div className="mt-8 flex flex-col gap-2 sm:flex-row sm:justify-center">
              <Button variant="outline" size="lg" onClick={() => onOpenChange(false)}>
                Cerrar
              </Button>
              <Button asChild size="lg">
                <Link to="/ordenes/$docNum" params={{ docNum: String(created) }}>
                  Abrir la orden
                </Link>
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="grid gap-5" noValidate>
            <DialogHeader>
              <DialogTitle className="text-xl">Nueva orden de fabricación</DialogTitle>
              <DialogDescription>
                Se creará en SAP con la lista de materiales estándar y quedará liberada.
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-2">
              <Label htmlFor="of-articulo">Artículo</Label>
              <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
                <PopoverTrigger asChild>
                  <Button
                    id="of-articulo"
                    type="button"
                    variant="outline"
                    role="combobox"
                    aria-expanded={pickerOpen}
                    className="h-12 justify-between font-normal"
                  >
                    <span className="truncate">
                      {selected
                        ? `${selected.itemCode} · ${selected.itemName}`
                        : "Buscar artículo de fabricación contra stock"}
                    </span>
                    <ChevronsUpDown className="size-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
                  <Command>
                    <CommandInput placeholder="Código o descripción" />
                    <CommandList>
                      <CommandEmpty>
                        {articles.isPending ? "Cargando artículos…" : "Sin artículos habilitados."}
                      </CommandEmpty>
                      <CommandGroup>
                        {articles.data?.map((a) => (
                          <CommandItem
                            key={a.itemCode}
                            value={`${a.itemCode} ${a.itemName}`}
                            onSelect={() => {
                              setItemCode(a.itemCode);
                              setPickerOpen(false);
                            }}
                            className="py-3"
                          >
                            <Check
                              className={cn("size-4", a.itemCode === itemCode ? "opacity-100" : "opacity-0")}
                            />
                            <span className="font-medium tabular-nums">{a.itemCode}</span>
                            <span className="truncate text-muted-foreground">{a.itemName}</span>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
              {submitted && errors.item && <p className="text-sm text-destructive">{errors.item}</p>}
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="of-cantidad">
                  Cantidad planificada{selected ? ` (${selected.uom})` : ""}
                </Label>
                <Input
                  id="of-cantidad"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  className="h-12 text-lg tabular-nums"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                />
                {submitted && errors.quantity && (
                  <p className="text-sm text-destructive">{errors.quantity}</p>
                )}
              </div>
              <div className="grid gap-2">
                <Label htmlFor="of-vencimiento">Fecha de vencimiento</Label>
                <Input
                  id="of-vencimiento"
                  type="date"
                  className="h-12"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                />
                {submitted && errors.dueDate && (
                  <p className="text-sm text-destructive">{errors.dueDate}</p>
                )}
              </div>
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={create.isPending}
                onClick={() => onOpenChange(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" size="lg" disabled={create.isPending}>
                {create.isPending && <Loader2 className="size-4 animate-spin" />}
                {create.isPending ? "Creando y liberando…" : "Crear orden"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
