export type QuoteLine = { id:string; quantity:number; unitPriceMinor:number; unitCostMinor:number };
const safe = (n:number) => Number.isSafeInteger(n) && n >= 0;
function checked(n:number) { if (!safe(n)) throw new Error('Invalid or overflowing monetary amount'); return n; }
export function calculateQuotation(currency:string, lines:readonly QuoteLine[]) {
  if (!/^[A-Z]{3}$/.test(currency) || !lines.length) throw new Error('Invalid quotation');
  const ids = new Set<string>();
  let revenueMinor=0, costMinor=0;
  for (const line of lines) {
    if (!line.id.trim() || ids.has(line.id) || !safe(line.quantity) || line.quantity===0 || !safe(line.unitPriceMinor) || !safe(line.unitCostMinor)) throw new Error('Invalid quotation line');
    ids.add(line.id);
    revenueMinor=checked(revenueMinor+checked(line.quantity*line.unitPriceMinor));
    costMinor=checked(costMinor+checked(line.quantity*line.unitCostMinor));
  }
  return { currency,revenueMinor,costMinor,marginMinor:revenueMinor-costMinor,marginPercent:revenueMinor===0?null:(revenueMinor-costMinor)/revenueMinor*100 };
}
