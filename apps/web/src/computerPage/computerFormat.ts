import { formatBytes, formatFixed } from "../lib/formatBytes";
import { shareOf } from "./computerPage.logic";

/** A share of the whole computer, so every row adds up to its reading. */
export function formatShare(share: number): string {
  const percent = share * 100;
  return percent > 0.05 && percent < 1 ? "<1%" : `${formatFixed(percent, 0)}%`;
}

export const formatCpuShare = (cores: number, totalCores: number) =>
  formatShare(shareOf(cores, totalCores));

/** A round size reads "64 GB", not "64.0 GB". */
export const formatTotalBytes = (bytes: number) => formatBytes(bytes).replace(/[.,]0+(?=\s)/, "");

/** The number and its unit apart, for a large number beside a small unit. */
export function splitBytes(text: string): { readonly amount: string; readonly unit: string } {
  const [amount = "", unit = ""] = text.split(" ");
  return { amount, unit };
}
