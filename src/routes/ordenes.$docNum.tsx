import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Boxes, CircleCheck, ListChecks, Lock, Printer, Scale, type LucideIcon } from "lucide-react";
import { useState } from "react";

import { ConfirmQuantityDialog } from "@/components/production/confirm-quantity-dialog";
import { CloseOrderDialog } from "@/components/production/close-order-dialog";
import { ContentPanel } from "@/components/production/content-panel";
import { ConsumePanel } from "@/components/production/consume-panel";
import { LotsPanel } from "@/components/production/lots-panel";
import { PrintPanel } from "@/components/production/print-panel";
import { EmptyState, StatusBadge } from "@/components/production/status-badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { fmtQty } from "@/lib/format";
import { cn } from "@/lib/utils";
import { orderQuery } from "@/services/queries";
import { isProductionConfirmed } from "@/services/rules";

const validateSearch = (raw: Record<string, unknown>): { vista?: string } => {
  const vista = raw["vista"];
  return typeof vista === "string" && vista !== "" ? { vista } : {};
};

export const Route = createFileRoute("/ordenes/$docNum")({
  validateSearch,
  head: ({ params }) => ({
    meta: [
      { title: `OF ${params.docNum} · Aceitunas Juanfra` },
      { name: "description", content: "Detalle operativo de la orden de fabricación." },
      { property: "og:title", content: `OF ${params.docNum} · Aceitunas Juanfra` },
      { property: "og:description", content: "Detalle operativo de la orden de fabricación." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: OrderPage,
});

function ActionButton({
  icon: Icon,
  label,
  hint,
  tone,
  active,
  disabled,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  hint: string;
  tone: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "flex min-h-28 flex-col justify-between rounded-lg border-2 bg-card p-4 text-left transition-colors",
        "focus-visible:outline-hidden focus-visible:ring-3 focus-visible:ring-ring",
        "disabled:cursor-not-allowed disabled:opacity-50",
        active ? "border-foreground shadow-md" : "border-border hover:border-foreground/50",
      )}
    >
      <span className={cn("flex size-11 items-center justify-center rounded-md", tone)}>
        <Icon className="size-6" />
      </span>
      <span>
        <span className="block font-display text-xl font-bold">{label}</span>
        <span className="block text-sm text-muted-foreground">{hint}</span>
      </span>
    </button>
  );
}

function OrderPage() {
  const { docNum: rawDocNum } = Route.useParams();
  const { vista = "" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const docNum = Number(rawDocNum);
  const order = useQuery({ ...orderQuery(docNum), enabled: Number.isInteger(docNum) });
  const [closing, setClosing] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const back = (
    <Link
      to="/ordenes"
      className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground print:hidden"
    >
      <ArrowLeft className="size-4" />
      Órdenes de fabricación
    </Link>
  );

  if (!Number.isInteger(docNum) || order.isError || order.data === null) {
    return (
      <div className="mx-auto max-w-5xl">
        {back}
        <div className="mt-6">
          <EmptyState
            title={`No se encuentra la orden ${rawDocNum}`}
            text="Comprueba el número o búscala en la consulta de órdenes."
          />
        </div>
      </div>
    );
  }

  if (order.isPending) {
    return (
      <div className="mx-auto grid max-w-5xl gap-4">
        {back}
        <Skeleton className="h-44" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      </div>
    );
  }

  const o = order.data;
  const released = o.status === "Liberada";
  const confirmed = isProductionConfirmed(o);
  const canConsume = released && confirmed;
  const show = (next: string) =>
    void navigate({ to: ".", search: vista === next ? {} : { vista: next }, replace: true, resetScroll: false });
  const lockedHint = `Orden ${o.status.toLowerCase()}`;

  return (
    <div className="mx-auto max-w-5xl">
      {back}

      <section className="mt-4 rounded-lg border border-border bg-card p-6 print:hidden">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
              Orden de fabricación
            </p>
            <h1 className="text-5xl font-extrabold tabular-nums tracking-tight">{o.docNum}</h1>
          </div>
          <StatusBadge status={o.status} className="px-4 py-2 text-sm" />
        </div>
        <p className="mt-4 font-display text-xl font-semibold">{o.itemName}</p>
        <p className="text-sm tabular-nums text-muted-foreground">{o.itemCode}</p>

        <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-border pt-5">
          <div>
            <dt className="text-sm text-muted-foreground">Cantidad teórica</dt>
            <dd className="font-display text-3xl font-bold tabular-nums">{fmtQty(o.plannedQty, o.uom)}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Cantidad real fabricada</dt>
            <dd className="font-display text-3xl font-bold tabular-nums text-primary">
              {fmtQty(o.producedQty, o.uom)}
            </dd>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              {confirmed ? (
                <p className="flex items-center gap-1.5 text-sm font-semibold text-status-released">
                  <CircleCheck className="size-4" />
                  Cantidad confirmada
                </p>
              ) : (
                <>
                  <p className="text-sm font-medium text-warning">
                    {o.producedQty > 0 ? "Sin confirmar" : "Sin lotes registrados"}
                  </p>
                  {released && (
                    <Button size="lg" disabled={o.producedQty <= 0} onClick={() => setConfirming(true)}>
                      Confirmar cantidad real
                    </Button>
                  )}
                </>
              )}
            </div>
          </div>
        </dl>
      </section>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5 print:hidden">
        <ActionButton
          icon={ListChecks}
          label="Contenido"
          hint={`${o.lines.length} ${o.lines.length === 1 ? "línea" : "líneas"}`}
          tone="bg-accent text-accent-foreground"
          active={vista === "contenido"}
          onClick={() => show("contenido")}
        />
        <ActionButton
          icon={Boxes}
          label="Lotes"
          hint={`${o.lots.length} ${o.lots.length === 1 ? "lote fabricado" : "lotes fabricados"}`}
          tone="bg-primary text-primary-foreground"
          active={vista === "lotes"}
          onClick={() => show("lotes")}
        />
        <ActionButton
          icon={Scale}
          label="Consumir"
          hint={!released ? lockedHint : confirmed ? "Propuesta por FIFO" : "Confirma antes la cantidad real"}
          tone="bg-brine text-foreground"
          active={vista === "consumir" && canConsume}
          disabled={!canConsume}
          onClick={() => show("consumir")}
        />
        <ActionButton
          icon={Printer}
          label="Imprimir"
          hint="Vista previa del impreso"
          tone="bg-secondary text-secondary-foreground"
          active={vista === "imprimir"}
          onClick={() => show("imprimir")}
        />
        <ActionButton
          icon={Lock}
          label="Cerrar"
          hint={released ? "Finalizar la orden" : lockedHint}
          tone="bg-destructive text-destructive-foreground"
          disabled={!released}
          onClick={() => setClosing(true)}
        />
      </div>

      <div className="mt-6">
        {vista === "contenido" && <ContentPanel order={o} />}
        {vista === "lotes" && <LotsPanel order={o} readOnly={!released} />}
        {vista === "consumir" && canConsume && <ConsumePanel order={o} />}
        {vista === "imprimir" && <PrintPanel order={o} />}
      </div>

      {confirming && <ConfirmQuantityDialog order={o} onClose={() => setConfirming(false)} />}
      {closing && <CloseOrderDialog order={o} onClose={() => setClosing(false)} />}
    </div>
  );
}
