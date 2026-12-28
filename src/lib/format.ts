import { toast } from "sonner";
import { ApiError } from "@/services/types";

const nf = new Intl.NumberFormat("es-ES", {
  maximumFractionDigits: 3,
  useGrouping: "always",
} as unknown as Intl.NumberFormatOptions);

const nfUnit = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 6 });
/** Per-unit quantities need more decimals than stock quantities. */
export const fmtUnit = (n: number) => nfUnit.format(n);
export const fmtNum = (n: number) => nf.format(n);
export const fmtQty = (n: number, uom?: string) => (uom ? `${nf.format(n)} ${uom}` : nf.format(n));

/** yyyy-mm-dd to dd/mm/yyyy without Date, so server and browser never disagree. */
export function fmtDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

/** Value of a numeric input. Empty or invalid text gives NaN. */
export function parseQty(text: string): number {
  const t = text.trim();
  return t === "" ? NaN : Number(t);
}

export function showError(error: unknown) {
  if (error instanceof ApiError) {
    toast.error(error.message, { description: `Incidencia ${error.incidentId}` });
  } else {
    toast.error("Ha ocurrido un error inesperado. Inténtalo de nuevo.");
  }
}

export const newKey = () => crypto.randomUUID();
