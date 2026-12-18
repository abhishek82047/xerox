import type { PrintConfig, PricingRule } from "./types";

export function countSelectedPages(totalPages: number, config: PrintConfig): number {
  if (config.pageSelection === "all" || !config.pageRange?.trim()) {
    return Math.max(1, totalPages);
  }
  const selected = new Set<number>();
  const parts = config.pageRange.split(",").map((s) => s.trim()).filter(Boolean);
  for (const part of parts) {
    if (part.includes("-")) {
      const [a, b] = part.split("-").map((n) => parseInt(n.trim(), 10));
      if (!Number.isNaN(a) && !Number.isNaN(b)) {
        const start = Math.max(1, Math.min(a, b));
        const end = Math.min(totalPages, Math.max(a, b));
        for (let i = start; i <= end; i++) selected.add(i);
      }
    } else {
      const n = parseInt(part, 10);
      if (!Number.isNaN(n) && n >= 1 && n <= totalPages) {
        selected.add(n);
      }
    }
  }
  return selected.size > 0 ? selected.size : Math.max(1, totalPages);
}

export interface PriceBreakdown {
  billablePages: number;
  sheetsCount: number;
  unitPricePaise: number;
  totalPaise: number;
  bulkApplied: boolean;
}

export function calculateOrderPrice(
  rules: PricingRule[],
  config: PrintConfig,
  totalDocumentPages: number
): PriceBreakdown {
  const effectivePages = countSelectedPages(totalDocumentPages, config);
  const pagesPerSheet = config.pagesPerSheet || 1;
  const logicalPages = Math.ceil(effectivePages / pagesPerSheet);
  const copies = Math.max(1, config.copies || 1);
  const billablePages = logicalPages * copies;

  const sheetsCount = config.duplexMode === "double" ? Math.ceil(billablePages / 2) : billablePages;

  const matchingRule =
    rules.find(
      (r) =>
        r.isActive &&
        r.paperSize === config.paperSize &&
        r.colorMode === config.colorMode &&
        r.duplexMode === config.duplexMode
    ) ||
    rules.find((r) => r.isActive && r.paperSize === "A4" && r.colorMode === config.colorMode) ||
    rules[0];

  const baseUnit = matchingRule ? matchingRule.pricePerPagePaise : config.colorMode === "color" ? 1000 : 200;
  const bulkApplied = Boolean(
    matchingRule?.bulkThresholdPages &&
      matchingRule?.bulkPricePerPagePaise &&
      billablePages >= matchingRule.bulkThresholdPages
  );
  const unitPricePaise = bulkApplied && matchingRule?.bulkPricePerPagePaise ? matchingRule.bulkPricePerPagePaise : baseUnit;

  return {
    billablePages,
    sheetsCount,
    unitPricePaise,
    totalPaise: billablePages * unitPricePaise,
    bulkApplied,
  };
}

export function formatINR(paise: number): string {
  return `₹${(paise / 100).toFixed(2)}`;
}
