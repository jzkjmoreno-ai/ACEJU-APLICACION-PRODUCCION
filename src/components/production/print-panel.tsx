import { useQuery } from "@tanstack/react-query";
import { Loader2, Printer } from "lucide-react";

import { Button } from "@/components/ui/button";
import { fmtDate, fmtQty } from "@/lib/format";
import { printQuery } from "@/services/queries";
import type { ProductionOrder } from "@/services/types";

import { EmptyState } from "./status-badge";

export function PrintPanel({ order }: { order: ProductionOrder }) {
  const doc = useQuery(printQuery(order.docNum));

  if (doc.isPending) {
    return (
      <section className="flex items-center justify-center gap-3 rounded-lg border border-border bg-card p-12 text-muted-foreground">
        <Loader2 className="size-5 animate-spin" />
        Generando el impreso de la orden…
      </section>
    );
  }
  if (doc.isError) {
    return (
      <EmptyState title="No se ha podido generar el impreso" text="Vuelve a intentarlo en unos segundos." />
    );
  }

  const o = doc.data.order;
  const th = "border-b border-foreground/40 py-2 pr-3 text-left font-semibold";
  const td = "border-b border-border py-2 pr-3";

  return (
    <section>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h2 className="text-xl font-bold">Vista previa del impreso</h2>
          <p className="text-sm text-muted-foreground">
            Formato provisional. Desde el diálogo de impresión también puedes guardarlo en PDF.
          </p>
        </div>
        <Button size="lg" onClick={() => window.print()}>
          <Printer className="size-5" />
          Imprimir o guardar PDF
        </Button>
      </div>

      <article className="mx-auto max-w-3xl rounded-lg border border-border bg-card p-8 text-sm shadow-sm print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <header className="flex items-start justify-between gap-6 border-b-2 border-foreground pb-4">
          <div>
            <p className="font-display text-xl font-extrabold">Aceitunas Juanfra</p>
            <p className="text-muted-foreground">Orden de fabricación</p>
          </div>
          <div className="text-right">
            <p className="font-display text-3xl font-extrabold tabular-nums">{o.docNum}</p>
            <p className="text-muted-foreground">{o.status}</p>
          </div>
        </header>

        <dl className="mt-5 grid grid-cols-2 gap-x-8 gap-y-3 sm:grid-cols-3">
          {[
            ["Artículo", o.itemCode],
            ["Descripción", o.itemName],
            ["Fecha de orden", fmtDate(o.orderDate)],
            ["Fecha de vencimiento", fmtDate(o.dueDate)],
            ["Cantidad teórica", fmtQty(o.plannedQty, o.uom)],
            ["Cantidad real fabricada", fmtQty(o.producedQty, o.uom)],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs uppercase tracking-wide text-muted-foreground">{label}</dt>
              <dd className="font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>

        <h3 className="mt-7 text-base font-bold">Componentes</h3>
        <table className="mt-2 w-full">
          <thead>
            <tr>
              <th className={th}>Código</th>
              <th className={th}>Descripción</th>
              <th className={`${th} text-right`}>Teórico</th>
              <th className={`${th} text-right`}>Consumido</th>
            </tr>
          </thead>
          <tbody>
            {o.lines.map((l) =>
              l.kind === "text" ? (
                <tr key={l.lineNum}>
                  <td colSpan={4} className={`${td} whitespace-pre-wrap break-words italic`}>
                    {l.text}
                  </td>
                </tr>
              ) : (
              <tr key={l.lineNum}>
                <td className={`${td} tabular-nums`}>{l.itemCode}</td>
                <td className={td}>
                  {l.itemName}
                  {l.itemCode === o.itemCode && " (regularización de lote)"}
                </td>
                <td className={`${td} text-right tabular-nums`}>{fmtQty(l.plannedQty, l.uom)}</td>
                <td className={`${td} text-right tabular-nums`}>{fmtQty(l.issuedQty, l.uom)}</td>
              </tr>
              ),
            )}
          </tbody>
        </table>

        <h3 className="mt-7 text-base font-bold">Lotes fabricados</h3>
        {o.lots.length === 0 ? (
          <p className="mt-2 text-muted-foreground">Sin lotes registrados.</p>
        ) : (
          <table className="mt-2 w-full">
            <thead>
              <tr>
                <th className={th}>Lote</th>
                <th className={`${th} text-right`}>Cantidad real</th>
              </tr>
            </thead>
            <tbody>
              {o.lots.map((l) => (
                <tr key={l.batch}>
                  <td className={`${td} tabular-nums`}>{l.batch}</td>
                  <td className={`${td} text-right tabular-nums`}>{fmtQty(l.netQty, o.uom)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {o.comments && (
          <>
            <h3 className="mt-7 text-base font-bold">Comentarios</h3>
            <p className="mt-2 whitespace-pre-wrap break-words">{o.comments}</p>
          </>
        )}

        <div className="mt-12 grid grid-cols-2 gap-10 text-xs text-muted-foreground">
          <p className="border-t border-foreground/40 pt-2">Responsable de producción</p>
          <p className="border-t border-foreground/40 pt-2">Control de calidad</p>
        </div>
      </article>
    </section>
  );
}
