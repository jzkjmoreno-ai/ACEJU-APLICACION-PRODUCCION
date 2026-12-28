import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fmtDate, fmtQty } from "@/lib/format";
import { cn } from "@/lib/utils";
import { isOpenOrder } from "@/services/rules";
import type { ProductionOrder } from "@/services/types";

import { StatusBadge } from "./status-badge";

const WEEKDAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const WEEKS = 3;
/** Orders listed inside a day cell; the rest are reached by opening the day. */
const CELL_ORDERS = 2;

export interface CalendarProps {
  /** Any day of the page shown (yyyy-mm-dd); today when missing. */
  date: string | undefined;
  /** Day opened in detail. */
  day: string | undefined;
  onChange: (next: { fecha?: string | undefined; dia?: string | undefined }) => void;
}

const toIso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function fromIso(iso: string): Date {
  const [y = 0, m = 1, d = 1] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

const addDays = (d: Date, days: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);

const mondayOf = (d: Date) => addDays(d, -((d.getDay() + 6) % 7));

const weekdayOf = (iso: string) => WEEKDAYS[(fromIso(iso).getDay() + 6) % 7] ?? "";

/** Totals per unit of measure, e.g. "12.000 kg". */
function totals(orders: ProductionOrder[]) {
  const byUom = new Map<string, number>();
  for (const o of orders) byUom.set(o.uom, (byUom.get(o.uom) ?? 0) + o.plannedQty);
  return [...byUom].map(([uom, qty]) => fmtQty(qty, uom)).join(" + ");
}

const countLabel = (n: number) => `${n} ${n === 1 ? "orden" : "órdenes"}`;

function OrderChip({ order }: { order: ProductionOrder }) {
  return (
    <Link
      to="/ordenes/$docNum"
      params={{ docNum: String(order.docNum) }}
      title={`OF ${order.docNum} · ${order.itemName}`}
      className={cn(
        "pointer-events-auto block rounded border-l-4 bg-secondary px-2 py-1.5 text-xs text-secondary-foreground hover:bg-accent",
        order.status === "Liberada" ? "border-status-released" : "border-status-planned",
      )}
    >
      <span className="block truncate font-semibold tabular-nums">
        {order.docNum} · {fmtQty(order.plannedQty, order.uom)}
      </span>
      <span className="block truncate text-muted-foreground">{order.itemName}</span>
    </Link>
  );
}

function DayDialog({
  iso,
  orders,
  onClose,
}: {
  iso: string;
  orders: ProductionOrder[];
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-xl">
            {weekdayOf(iso)} {fmtDate(iso)}
          </DialogTitle>
          <DialogDescription>
            {orders.length === 0
              ? "No hay órdenes previstas para este día."
              : `${countLabel(orders.length)} · ${totals(orders)} previstas`}
          </DialogDescription>
        </DialogHeader>
        <ul className="grid gap-2">
          {orders.map((o) => (
            <li key={o.docNum}>
              <Link
                to="/ordenes/$docNum"
                params={{ docNum: String(o.docNum) }}
                className="grid gap-2 rounded-lg border border-border p-4 hover:bg-accent/40 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
              >
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-lg font-bold tabular-nums text-primary">
                      OF {o.docNum}
                    </span>
                    <StatusBadge status={o.status} />
                  </span>
                  <span className="mt-1 block truncate font-medium">{o.itemName}</span>
                  <span className="block text-sm tabular-nums text-muted-foreground">{o.itemCode}</span>
                </span>
                <span className="text-sm sm:text-right">
                  <span className="block font-semibold tabular-nums">
                    Previsto: {fmtQty(o.plannedQty, o.uom)}
                  </span>
                  <span className="block tabular-nums text-muted-foreground">
                    Fabricado: {fmtQty(o.producedQty, o.uom)}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

export function ProductionCalendar({
  orders,
  date,
  day,
  onChange,
}: CalendarProps & { orders: ProductionOrder[] }) {
  const todayIso = toIso(new Date());
  const start = mondayOf(fromIso(date ?? todayIso));
  const days = Array.from({ length: WEEKS * 7 }, (_, i) => {
    const d = addDays(start, i);
    return { iso: toIso(d), day: d.getDate(), month: MONTHS[d.getMonth()] ?? "" };
  });
  const thisWeek = toIso(mondayOf(new Date()));
  const open = orders.filter((o) => isOpenOrder(o.status));
  const overdue = open.filter((o) => o.dueDate < thisWeek).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const move = (weeks: number) => onChange({ fecha: toIso(addDays(start, weeks * 7)) });

  return (
    <section className="mt-8" aria-labelledby="plan-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="plan-title" className="text-xl font-bold">
            Previsión de fabricación
          </h2>
          <p className="text-sm text-muted-foreground">
            Órdenes sin cerrar según su fecha de vencimiento. Pulsa un día para ver todas sus órdenes.
          </p>
        </div>
        <p className="flex gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-status-released" aria-hidden />
            Liberada
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-status-planned" aria-hidden />
            Planificada
          </span>
        </p>
      </div>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => move(-WEEKS)}>
            <ChevronLeft className="size-4" />
            Anterior
          </Button>
          <Button variant="outline" onClick={() => onChange({ fecha: undefined })}>
            Hoy
          </Button>
          <Button variant="outline" onClick={() => move(WEEKS)}>
            Siguiente
            <ChevronRight className="size-4" />
          </Button>
          <p className="ml-1 font-display font-bold tabular-nums" aria-live="polite">
            {fmtDate(days[0]?.iso ?? todayIso)} – {fmtDate(days[days.length - 1]?.iso ?? todayIso)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Label htmlFor="ir-fecha">Ir a la fecha</Label>
          <Input
            id="ir-fecha"
            type="date"
            className="w-44"
            value={date ?? todayIso}
            onChange={(e) => e.target.value && onChange({ fecha: e.target.value })}
          />
        </div>
      </div>

      {overdue.length > 0 && (
        <div className="mt-3 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
          <span className="font-semibold">Órdenes atrasadas sin cerrar: </span>
          {overdue.map((o, i) => (
            <span key={o.docNum}>
              {i > 0 && ", "}
              <Link
                to="/ordenes/$docNum"
                params={{ docNum: String(o.docNum) }}
                className="font-semibold tabular-nums underline underline-offset-2"
              >
                {o.docNum}
              </Link>{" "}
              (
              <button
                type="button"
                className="tabular-nums underline decoration-dotted underline-offset-2"
                title="Ver en el calendario"
                onClick={() => onChange({ fecha: o.dueDate })}
              >
                {fmtDate(o.dueDate)}
              </button>
              , {fmtQty(o.plannedQty, o.uom)})
            </span>
          ))}
        </div>
      )}

      <div className="mt-3 overflow-x-auto rounded-lg border border-border bg-card">
        <div className="grid min-w-[840px] grid-cols-7">
          {WEEKDAYS.map((name) => (
            <div
              key={name}
              className="border-b border-border bg-muted px-2 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
            >
              {name}
            </div>
          ))}
          {days.map((d, i) => {
            const dayOrders = open.filter((o) => o.dueDate === d.iso);
            const isToday = d.iso === todayIso;
            const hidden = dayOrders.length - CELL_ORDERS;
            return (
              <div
                key={d.iso}
                data-testid={`dia-${d.iso}`}
                className={cn(
                  "relative min-h-32 min-w-0 border-border",
                  i % 7 !== 6 && "border-r",
                  i < days.length - 7 && "border-b",
                  d.iso < todayIso && "bg-muted/40",
                )}
              >
                <button
                  type="button"
                  aria-label={`Ver el día ${fmtDate(d.iso)}, ${countLabel(dayOrders.length)}`}
                  className="absolute inset-0 hover:bg-accent/30 focus-visible:outline-hidden focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring"
                  onClick={() => onChange({ dia: d.iso })}
                />
                <div className="pointer-events-none relative p-2">
                  <p className="flex items-center gap-1.5 text-sm">
                    <span
                      className={cn(
                        "flex size-7 items-center justify-center rounded-full font-semibold tabular-nums",
                        isToday && "bg-primary text-primary-foreground",
                      )}
                    >
                      {d.day}
                    </span>
                    {(i === 0 || d.day === 1) && <span className="text-muted-foreground">{d.month}</span>}
                    {isToday && <span className="text-xs font-medium text-primary">Hoy</span>}
                  </p>
                  {dayOrders.length > 0 && (
                    <>
                      <p className="mt-1.5 font-display text-base font-bold tabular-nums">{totals(dayOrders)}</p>
                      <div className="mt-1.5 flex min-w-0 flex-col gap-1">
                        {dayOrders.slice(0, CELL_ORDERS).map((o) => (
                          <OrderChip key={o.docNum} order={o} />
                        ))}
                      </div>
                      {hidden > 0 && (
                        <p className="mt-1 text-xs font-semibold text-primary">+ {countLabel(hidden)} más</p>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {day && (
        <DayDialog
          iso={day}
          orders={open.filter((o) => o.dueDate === day)}
          onClose={() => onChange({ dia: undefined })}
        />
      )}
    </section>
  );
}
