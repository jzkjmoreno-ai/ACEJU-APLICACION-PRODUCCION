import { cn } from "@/lib/utils";
import type { OrderStatus } from "@/services/types";

const styles: Record<OrderStatus, string> = {
  Planificada: "bg-status-planned/12 text-status-planned",
  Liberada: "bg-status-released/15 text-status-released",
  Cerrada: "bg-status-closed/12 text-status-closed",
  Error: "bg-status-error/12 text-status-error",
};

export function StatusBadge({ status, className }: { status: OrderStatus; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold",
        styles[status],
        className,
      )}
    >
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {status}
    </span>
  );
}

export function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded-lg border border-dashed border-border px-6 py-12 text-center">
      <p className="font-display text-lg font-semibold">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{text}</p>
    </div>
  );
}
