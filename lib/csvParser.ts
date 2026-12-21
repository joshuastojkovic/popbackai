// ─── Wholesale trade-account CSV types ───────────────────────────────────────

export type ParsedAccount = {
  company_name: string;
  contact_name: string;
  email: string;
  last_order_date: string | null;
  last_sku_or_category: string | null;
  avg_order_value: number | null;
  order_frequency_days: number | null;
  rep_name: string | null;
};

export type ParseResult = {
  accounts: ParsedAccount[];
  warnings: string[];
  totalRows: number;
  skippedRows: number;
  detectedPreset: string | null;
};

// Known column header aliases grouped by source system
const COMPANY_ALIASES = [
  'company', 'company name', 'account', 'account name', 'customer', 'customer name',
  'business', 'business name', 'organisation', 'organization', 'company  name',
];
const CONTACT_ALIASES = [
  'contact', 'contact name', 'buyer', 'buyer name', 'attention', 'attn',
  'full name', 'name', 'first name', 'firstname', 'primary contact',
];
const EMAIL_ALIASES = [
  'email', 'email address', 'e-mail', 'contact email', 'work email', 'company email',
];
const DATE_ALIASES = [
  'last order', 'last order date', 'last purchase', 'last purchase date',
  'last invoice', 'last invoice date', 'last sale', 'last sale date',
  'last transaction', 'last transaction date', 'most recent order', 'date of last order',
];
const SKU_ALIASES = [
  'last sku', 'last sku or category', 'last product', 'last item', 'last item purchased',
  'last product purchased', 'last category', 'category', 'product category',
  'last product category', 'primary category', 'last purchased item',
];
const VALUE_ALIASES = [
  'avg order value', 'average order value', 'aov', 'last order value', 'order value',
  'avg spend', 'average spend', 'last invoice value', 'historic order value',
  'historical order value', 'value',
];
const FREQUENCY_ALIASES = [
  'order frequency days', 'order frequency', 'frequency days', 'avg days between orders',
  'average days between orders', 'reorder days', 'reorder cycle days', 'cycle days',
];
const REP_ALIASES = [
  'rep', 'rep name', 'sales rep', 'sales rep name', 'account manager',
  'salesperson', 'sales person', 'sales agent', 'owner rep',
];

export type MappingPreset = {
  id: string;
  label: string;
  description: string;
};

export const MAPPING_PRESETS: MappingPreset[] = [
  { id: 'quickbooks', label: 'QuickBooks / Xero', description: 'Customer export with Last Invoice Date' },
  { id: 'netsuite', label: 'NetSuite / Sage', description: 'Customer or Sales Order export' },
  { id: 'shopify', label: 'Shopify B2B', description: 'B2B customer export' },
  { id: 'custom', label: 'Custom CSV', description: 'Auto-detect from common column names' },
];

// Header keywords that identify each preset's export format
function detectPreset(headers: string[]): string | null {
  const norm = headers.map(normalise);
  const joined = norm.join(' ');
  if (norm.some((h) => h.includes('shopify'))) return 'shopify';
  if (norm.some((h) => h.includes('netsuite')) || norm.includes('entity id')) return 'netsuite';
  if (norm.some((h) => h.includes('quickbooks')) || norm.includes('display name as') || norm.includes('print as')) return 'quickbooks';
  if (norm.some((h) => h.includes('xero'))) return 'quickbooks';
  if (norm.includes('invoice date')) return 'quickbooks';
  return 'custom';
}

function normalise(s: string) {
  return s.trim().toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ');
}

function findColumn(headers: string[], aliases: string[]): number {
  return headers.findIndex((h) => aliases.includes(normalise(h)));
}

// Parse a CSV string safely (handles quoted fields with commas inside)
function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current);
  return result.map((v) => v.trim());
}

function parseDate(raw: string): string | null {
  if (!raw) return null;
  const cleaned = raw.trim();
  if (!cleaned) return null;

  // Try ISO first
  if (/^\d{4}-\d{2}-\d{2}/.test(cleaned)) {
    const d = new Date(cleaned);
    if (!isNaN(d.getTime())) return d.toISOString().split('T')[0];
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = cleaned.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const d = new Date(`${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`);
    if (!isNaN(d.getTime())) return d.toISOString().split('T')[0];
  }

  // MM/DD/YYYY
  const mdy = cleaned.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (mdy) {
    const d = new Date(`${mdy[3]}-${mdy[1].padStart(2, '0')}-${mdy[2].padStart(2, '0')}`);
    if (!isNaN(d.getTime())) return d.toISOString().split('T')[0];
  }

  // Natural language / JS Date fallback
  const d = new Date(cleaned);
  if (!isNaN(d.getTime())) return d.toISOString().split('T')[0];

  return null;
}

function parseNumber(raw: string): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[^0-9.]/g, '');
  if (!cleaned) return null;
  const val = parseFloat(cleaned);
  return isNaN(val) ? null : val;
}

function parseInt(raw: string): number | null {
  const v = parseNumber(raw);
  return v === null ? null : Math.round(v);
}

function cleanText(raw: string | undefined): string | null {
  const v = (raw ?? '').trim();
  return v === '' ? null : v;
}

export function parseCSV(text: string): ParseResult {
  const warnings: string[] = [];
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);

  if (lines.length < 2) {
    return { accounts: [], warnings: ['The file appears to be empty or has no data rows.'], totalRows: 0, skippedRows: 0, detectedPreset: null };
  }

  const headers = parseCSVLine(lines[0]);
  const detectedPreset = detectPreset(headers);

  const companyIdx  = findColumn(headers, COMPANY_ALIASES);
  const contactIdx  = findColumn(headers, CONTACT_ALIASES);
  const emailIdx    = findColumn(headers, EMAIL_ALIASES);
  const dateIdx     = findColumn(headers, DATE_ALIASES);
  const skuIdx      = findColumn(headers, SKU_ALIASES);
  const valueIdx    = findColumn(headers, VALUE_ALIASES);
  const freqIdx     = findColumn(headers, FREQUENCY_ALIASES);
  const repIdx      = findColumn(headers, REP_ALIASES);

  if (companyIdx === -1) {
    warnings.push("Couldn't find a 'Company Name' column. Tried columns: " + COMPANY_ALIASES.slice(0, 4).join(', ') + ', etc.');
  }
  if (contactIdx === -1) warnings.push("No 'Contact Name' column found — drafts will address 'team'.");
  if (emailIdx === -1) warnings.push("No 'Email' column found — email will be left blank.");
  if (dateIdx === -1)  warnings.push("No 'Last Order Date' column found — lapsed status will show as unknown.");
  if (skuIdx === -1)   warnings.push("No 'Last SKU / Category' column found — SKU-aware personalisation will be limited.");
  if (valueIdx === -1) warnings.push("No 'Avg Order Value' column found — recoverable revenue estimate will be unavailable.");
  if (freqIdx === -1)  warnings.push("No 'Order Frequency (days)' column found — using the 60-day lapsed default.");
  if (repIdx === -1)   warnings.push("No 'Rep Name' column found — drafts will sign off as '[Your Name]'.");

  const presetLabel = MAPPING_PRESETS.find((p) => p.id === detectedPreset)?.label ?? null;
  if (presetLabel) {
    warnings.push(`Detected ${presetLabel} export format — columns auto-mapped.`);
  }

  const accounts: ParsedAccount[] = [];
  let skippedRows = 0;
  const dataLines = lines.slice(1);

  for (let i = 0; i < dataLines.length; i++) {
    const cols = parseCSVLine(dataLines[i]);
    const company = companyIdx !== -1 ? cols[companyIdx]?.trim() ?? '' : '';

    if (!company) {
      skippedRows++;
      continue;
    }

    accounts.push({
      company_name: company,
      contact_name: contactIdx !== -1 ? cleanText(cols[contactIdx]) ?? 'team' : 'team',
      email: emailIdx !== -1 ? cols[emailIdx]?.trim() ?? '' : '',
      last_order_date: dateIdx !== -1 ? parseDate(cols[dateIdx] ?? '') : null,
      last_sku_or_category: skuIdx !== -1 ? cleanText(cols[skuIdx]) : null,
      avg_order_value: valueIdx !== -1 ? parseNumber(cols[valueIdx] ?? '') : null,
      order_frequency_days: freqIdx !== -1 ? parseNumber(cols[freqIdx] ?? '') : null,
      rep_name: repIdx !== -1 ? cleanText(cols[repIdx]) : null,
    });
  }

  return {
    accounts,
    warnings,
    totalRows: dataLines.length,
    skippedRows,
    detectedPreset,
  };
}

// ─── Lapsed / overdue logic ──────────────────────────────────────────────────

export const LAPSED_THRESHOLD_DAYS = 60;

export function daysSinceOrder(lastOrderDate: string | null): number | null {
  if (!lastOrderDate) return null;
  const last = new Date(lastOrderDate);
  if (isNaN(last.getTime())) return null;
  return Math.floor((Date.now() - last.getTime()) / 86400000);
}

export function isAccountLapsed(daysSince: number | null, orderFrequencyDays: number | null): boolean {
  if (daysSince === null) return false;
  if (orderFrequencyDays !== null && orderFrequencyDays > 0) {
    return daysSince > orderFrequencyDays;
  }
  return daysSince >= LAPSED_THRESHOLD_DAYS;
}

export function accountStatus(daysSince: number | null, orderFrequencyDays: number | null): 'lapsed' | 'active' | 'unknown' {
  if (daysSince === null) return 'unknown';
  return isAccountLapsed(daysSince, orderFrequencyDays) ? 'lapsed' : 'active';
}

export function monthsSince(days: number | null): number | null {
  if (days === null) return null;
  return Math.round((days / 30.44) * 10) / 10;
}

// ─── Churn tier config (shared by dashboard, consultant, chat engine) ────────

export type ChurnTier = 'high_value_at_risk' | 'slipping_away' | 'lapsed' | 'lost' | 'active';

export const CHURN_TIER_CONFIG: Record<ChurnTier, { label: string; dot: string; badge: string }> = {
  high_value_at_risk: { label: 'High-Value At Risk', dot: 'bg-orange-500', badge: 'bg-orange-50 text-orange-700 border-orange-200' },
  slipping_away:      { label: 'Slipping Away',      dot: 'bg-amber-500', badge: 'bg-amber-50 text-amber-700 border-amber-200' },
  lapsed:             { label: 'Lapsed',             dot: 'bg-red-500',   badge: 'bg-red-50 text-red-700 border-red-200' },
  lost:               { label: 'Lost',               dot: 'bg-gray-500',  badge: 'bg-gray-50 text-gray-700 border-gray-200' },
  active:             { label: 'Active',             dot: 'bg-emerald-500', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
};

export function daysSinceVisit(lastVisitDate: string | null): number | null {
  return daysSinceOrder(lastVisitDate);
}

// ─── Sample wholesale CSV ────────────────────────────────────────────────────

export const SAMPLE_CSV = `Company Name,Contact Name,Email,Last Order Date,Last SKU or Category,Avg Order Value,Order Frequency (days),Rep Name
Peak Packaging Supplies,Dana Whitfield,apurchasing@peakpack.com,2026-08-14,Stretch wrap 500mm,1840.50,30,Jordan Reyes
Ironline Fasteners Ltd,Mark Osei,purchasing@ironline.co.uk,2026-05-02,Hex bolts M12 zinc,940,21,Chris Byrne
Cascade Janitorial Supply,Ellen Voss,orders@cascadesupply.com,2026-09-30,Industrial floor cleaner 20L,612.25,45,Jordan Reyes
Meridian Foodservice Co,Tomás Ibarra,sourcing@meridianfs.com,2026-03-11,Frozen pastry blocks,2275,14,Ana Duarte
Northgate Safety Gear,Priya Nair,contact@northgatesafety.com,2026-11-19,Hi-vis jackets XL,388,60,Chris Byrne
Bluebird Catering Supplies,Sam Okafor,sam@bluebirdcatering.co.uk,2026-10-26,Compostable takeaway boxes,505.75,30,Ana Duarte`;

export function loadSampleCSV(): ParseResult {
  return parseCSV(SAMPLE_CSV);
}
