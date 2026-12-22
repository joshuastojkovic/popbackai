import { ChurnTier, CHURN_TIER_CONFIG, daysSinceOrder, isAccountLapsed } from './csvParser';

export type AnalyticsClient = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  last_visit_date: string | null;
  lifetime_spend: number | null;
  preferred_service: string | null;
  preferred_staff: string | null;
  company_name?: string | null;
  contact_name?: string | null;
  last_order_date?: string | null;
  last_sku_or_category?: string | null;
  avg_order_value?: number | null;
  order_frequency_days?: number | null;
  rep_name?: string | null;
  days_since_last_order?: number | null;
  is_overdue?: boolean | null;
  subject_a?: string | null;
  body_a?: string | null;
  subject_b?: string | null;
  body_b?: string | null;
  churn_tier: string | null;
  review_requested: boolean;
  review_completed: boolean;
};

// Est. reactivation rate applied to historical order value of eligible accounts.
export const REACTIVATION_RATE = 0.10;

export type ChurnSegment = {
  tier: ChurnTier;
  count: number;
  totalSpend: number;
  estimatedRecoverable: number;
  clients: AnalyticsClient[];
};

export type AiStrategy = {
  id: string;
  tier: ChurnTier;
  title: string;
  priority: 'high' | 'medium' | 'low';
  clientCount: number;
  contactedCount: number;
  estimatedRevenue: string;
  insight: string;
  recommendation: string;
  offer: string;
  channels: string[];
  suggestedSubject: string;
  suggestedBody: string;
  suggestedSms: string;
  suggestedWhatsapp: string;
  whyExplanation: string;
};

const TIER_ORDER: ChurnTier[] = ['high_value_at_risk', 'slipping_away', 'lapsed', 'lost', 'active'];

// ── Core account math (single source of truth) ───────────────────────────────

export function accountDaysSinceOrder(client: {
  last_order_date?: string | null;
  last_visit_date?: string | null;
}): number | null {
  const iso = client.last_order_date ?? client.last_visit_date;
  return daysSinceOrder(iso ?? null);
}

export function accountHistoricalValue(client: {
  avg_order_value?: number | null;
  lifetime_spend?: number | null;
}): number {
  return client.avg_order_value ?? client.lifetime_spend ?? 0;
}

export function accountIsLapsed(client: {
  last_order_date?: string | null;
  last_visit_date?: string | null;
  order_frequency_days?: number | null;
}): boolean {
  const days = accountDaysSinceOrder(client);
  if (days === null) return false;
  return isAccountLapsed(days, client.order_frequency_days ?? null);
}

export function accountIsOverdue(client: {
  last_order_date?: string | null;
  order_frequency_days?: number | null;
}): boolean {
  const days = accountDaysSinceOrder(client);
  const freq = client.order_frequency_days ?? null;
  if (days === null || !freq || freq <= 0) return false;
  return days > freq;
}

export function accountDisplayName(client: {
  company_name?: string | null;
  contact_name?: string | null;
  name?: string | null;
}): string {
  return client.company_name ?? client.contact_name ?? client.name ?? 'Unnamed account';
}

// ── Segmentation ─────────────────────────────────────────────────────────────

export function computeChurnSegments(clients: AnalyticsClient[]): ChurnSegment[] {
  const spendValues = clients.map(accountHistoricalValue);
  const sortedSpend = [...spendValues].sort((a, b) => b - a);
  const top20Threshold = sortedSpend[Math.floor(sortedSpend.length * 0.2)] ?? 0;

  const segments: Record<ChurnTier, ChurnSegment> = {
    active: { tier: 'active', count: 0, totalSpend: 0, estimatedRecoverable: 0, clients: [] },
    slipping_away: { tier: 'slipping_away', count: 0, totalSpend: 0, estimatedRecoverable: 0, clients: [] },
    high_value_at_risk: { tier: 'high_value_at_risk', count: 0, totalSpend: 0, estimatedRecoverable: 0, clients: [] },
    lapsed: { tier: 'lapsed', count: 0, totalSpend: 0, estimatedRecoverable: 0, clients: [] },
    lost: { tier: 'lost', count: 0, totalSpend: 0, estimatedRecoverable: 0, clients: [] },
  };

  for (const client of clients) {
    const days = accountDaysSinceOrder(client);
    const spend = accountHistoricalValue(client);
    const isHighValue = spend >= top20Threshold && spend > 0;

    let tier: ChurnTier = 'active';
    if (days === null || !accountIsLapsed(client)) {
      tier = 'active';
    } else if (days >= 180) {
      tier = 'lost';
    } else if (days >= 90) {
      tier = 'lapsed';
    } else if (days >= 60 && isHighValue) {
      tier = 'high_value_at_risk';
    } else {
      tier = 'slipping_away';
    }

    const seg = segments[tier];
    seg.count++;
    seg.totalSpend += spend;
    seg.clients.push({ ...client, churn_tier: tier });
  }

  for (const tier of TIER_ORDER) {
    const seg = segments[tier];
    // Single pipeline convention: 10% of historical order value reactivates.
    seg.estimatedRecoverable = Math.round(seg.totalSpend * REACTIVATION_RATE);
  }

  return TIER_ORDER.map(t => segments[t]).filter(s => s.count > 0);
}

// ── AI Account Recovery Advisor strategies ───────────────────────────────────

function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function buildAiStrategies(
  clients: AnalyticsClient[],
  _businessName: string,
  excludeClientIds?: Set<string>
): AiStrategy[] {
  const exclude = excludeClientIds ?? new Set<string>();
  const filteredClients = clients.filter(c => !exclude.has(c.id));
  const segments = computeChurnSegments(filteredClients);
  const strategies: AiStrategy[] = [];

  const allSegments = computeChurnSegments(clients);
  const contactedByTier = new Map<string, number>();
  for (const seg of allSegments) {
    const contacted = seg.clients.filter(c => exclude.has(c.id)).length;
    if (contacted > 0) contactedByTier.set(seg.tier, contacted);
  }

  for (const seg of segments) {
    if (seg.tier === 'active' || seg.count === 0) continue;

    const avgSpend = seg.totalSpend / seg.count;

    // Rep and product patterns across the segment
    const repMap = new Map<string, number>();
    const skuMap = new Map<string, number>();
    for (const c of seg.clients) {
      const rep = c.rep_name ?? c.preferred_staff;
      if (rep) repMap.set(rep, (repMap.get(rep) ?? 0) + 1);
      const sku = c.last_sku_or_category ?? c.preferred_service;
      if (sku) skuMap.set(sku, (skuMap.get(sku) ?? 0) + 1);
    }
    const topRep = Array.from(repMap.entries()).sort((a, b) => b[1] - a[1])[0];
    const repInsight = topRep && topRep[1] > 1
      ? `${Math.round((topRep[1] / seg.count) * 100)}% of these accounts belong to ${topRep[0]} — a rep-signed note will land best.`
      : '';
    const topSku = Array.from(skuMap.entries()).sort((a, b) => b[1] - a[1])[0];
    const skuInsight = topSku && topSku[1] > 1
      ? `${topSku[0]} is the most common last product in this group.`
      : '';

    let priority: 'high' | 'medium' | 'low' = 'medium';
    let title = '';
    let insight = '';
    let recommendation = '';
    let offer = '';
    let whyExplanation = '';

    switch (seg.tier) {
      case 'high_value_at_risk':
        priority = 'high';
        title = 'High-Value Account Recovery';
        insight = `${seg.count} top-tier accounts (avg order value £${avgSpend.toFixed(0)}) are past their reorder window. ${repInsight} These carry the highest revenue impact per reactivation.`;
        recommendation = 'Have the account rep send a short restock check-in referencing the last SKU ordered. Lead with availability and pricing certainty — no discount needed at this stage.';
        offer = 'Restock check-in with price-lock on the last SKU (no discount)';
        whyExplanation = `These ${seg.count} accounts sit in the top 20% by historical order value (avg £${avgSpend.toFixed(0)}) and are past their usual reorder window. ${repInsight ? repInsight + ' ' : ''}At the standard 10% reactivation assumption this segment is worth £${seg.estimatedRecoverable.toLocaleString()} in recoverable pipeline.`;
        break;

      case 'slipping_away':
        priority = 'high';
        title = 'Early Overdue Nudge';
        insight = `${seg.count} accounts are just past their reorder window — the window where a short reminder converts best. ${skuInsight} Acting now stops them settling into a competitor's cycle.`;
        recommendation = 'Send a brief operational check-in: reference the last SKU, confirm stock and lead times, and invite a reorder. No incentive required this early.';
        offer = 'Operational restock reminder (no incentive)';
        whyExplanation = `These ${seg.count} accounts have only recently slipped past their usual reorder interval. A short, factual note from the rep at this stage gets the strongest response. Est. recoverable pipeline: £${seg.estimatedRecoverable.toLocaleString()} at the 10% assumption.`;
        break;

      case 'lapsed':
        priority = 'medium';
        title = 'Lapsed Win-Back (Angle B)';
        insight = `${seg.count} accounts haven't ordered in 3–6 months. ${skuInsight} At this stage a commercial hook — margin, price-lock or lead-time advantage — is usually needed to shift the order back.`;
        recommendation = 'Use Angle B: lead with a concrete commercial reason to return (price-lock, margin protection or guaranteed lead time) and a clear reply-to-order call to action.';
        offer = 'Angle B: price-lock / lead-time hook on the last category';
        whyExplanation = `These ${seg.count} accounts lapsed 90–180 days. A restock nudge alone rarely lands here; the margin/price-lock angle gives the buyer a defensible reason to switch the order back. Est. recoverable pipeline: £${seg.estimatedRecoverable.toLocaleString()} at the 10% assumption.`;
        break;

      case 'lost':
        priority = 'low';
        title = 'Dormant Account Recovery';
        insight = `${seg.count} accounts haven't ordered in 6+ months — the hardest group to reactivate. ${skuInsight} Expect a slower reply cycle and route these through the rep with the existing relationship.`;
        recommendation = 'Send one rep-signed re-engagement note referencing the historical order line and any changed terms (new range, better lead times). One touch — avoid chasing.';
        offer = 'Rep-signed re-engagement note (single touch)';
        whyExplanation = `These ${seg.count} accounts are dormant 180+ days. Reactivation is hardest here, so the plan is one well-aimed rep-signed note rather than a sequence. Est. recoverable pipeline: £${seg.estimatedRecoverable.toLocaleString()} at the 10% assumption.`;
        break;

      default:
        continue;
    }

    // Angle A template: operational restock check-in
    const repSignOff = topRep?.[0] ?? '[Rep name]';
    const skuRef = topSku?.[0] ? ` your last ${topSku[0].toLowerCase()}` : ' your last order';
    const suggestedSubject = `Restock check-in${topSku?.[0] ? ` — ${topSku[0]}` : ''}`;
    const suggestedBody = [
      `Hi {{first_name}},`,
      ``,
      `Checking in on your account — it's been {{days_since_order}} days since${skuRef}.`,
      ``,
      `Stock is ready to ship on short notice. Reply with quantities or a delivery date and I'll send a quote the same day.`,
      ``,
      `${repSignOff}`,
    ].join('\n');
    const suggestedSms = `Hi {{first_name}}, {{days_since_order}} days since your last order. Stock's ready to ship — reply for a quote.`;
    const suggestedWhatsapp = suggestedSms;

    strategies.push({
      id: seg.tier,
      tier: seg.tier,
      title,
      priority,
      clientCount: seg.count,
      contactedCount: contactedByTier.get(seg.tier) ?? 0,
      estimatedRevenue: `£${seg.estimatedRecoverable.toLocaleString()}`,
      insight,
      recommendation,
      offer,
      channels: ['Email'],
      suggestedSubject,
      suggestedBody,
      suggestedSms,
      suggestedWhatsapp,
      whyExplanation,
    });
  }

  const priorityOrder = { high: 0, medium: 1, low: 2 };
  strategies.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);

  return strategies;
}

export function totalRecoverableRevenue(segments: ChurnSegment[]): number {
  return segments.reduce((sum, s) => sum + s.estimatedRecoverable, 0);
}

export function totalHistoricalValue(clients: AnalyticsClient[]): number {
  return clients.reduce((sum, c) => sum + accountHistoricalValue(c), 0);
}

export function applyPersonalization(
  text: string,
  client: {
    name?: string | null;
    company_name?: string | null;
    contact_name?: string | null;
    preferred_service?: string | null;
    last_sku_or_category?: string | null;
    preferred_staff?: string | null;
    rep_name?: string | null;
    last_visit_date?: string | null;
    last_order_date?: string | null;
  }
): string {
  const displayName = accountDisplayName(client);
  const firstName = client.contact_name?.split(' ')[0] ?? displayName.split(' ')[0] ?? 'there';
  const days = accountDaysSinceOrder(client);
  return text
    .replace(/\{\{first_name\}\}/g, firstName)
    .replace(/\{\{last_service\}\}/g, client.last_sku_or_category ?? client.preferred_service ?? 'your order')
    .replace(/\{\{last_order\}\}/g, client.last_sku_or_category ?? client.preferred_service ?? 'your order')
    .replace(/\{\{company_name\}\}/g, displayName)
    .replace(/\{\{rep_name\}\}/g, client.rep_name ?? client.preferred_staff ?? 'our team')
    .replace(/\{\{favorite_barber\}\}/g, client.rep_name ?? client.preferred_staff ?? 'our team')
    .replace(/\{\{days_since_order\}\}/g, days !== null ? String(days) : 'a while')
    .replace(/\{\{days_since_visit\}\}/g, days !== null ? String(days) : 'a while')
    .replace(/\[Name\]/g, firstName);
}

export function countWords(text: string): number {
  return wordCount(text);
}

// ── Open-ended AI chatbot query engine ───────────────────────────────────────

export type ChatMessage = {
  role: 'user' | 'assistant';
  content: string;
  id: string;
  context?: { lastFilteredClients?: AnalyticsClient[]; lastIntent?: string };
};

const PROMPT_CHIPS = [
  'Show my top 5 VIP lapsed accounts',
  'Which accounts spent over £100 but haven\'t ordered in 60 days?',
  'Which rep has the highest lapsed account rate?',
  'Calculate average reorder interval',
  'Draft a quick check-in for accounts who buy stretch wrap',
];

export { PROMPT_CHIPS };

// ── Helpers ──────────────────────────────────────────────────────────────────

function uid(): string {
  return Math.random().toString(36).substring(2, 11);
}

function fmtDate(iso: string | null): string {
  if (!iso) return 'unknown';
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function extractNumber(query: string, patterns: RegExp[]): number | null {
  for (const p of patterns) {
    const m = query.match(p);
    if (m && m[1]) {
      const n = parseInt(m[1].replace(/[,£]/g, ''), 10);
      if (!isNaN(n)) return n;
    }
  }
  return null;
}

function extractDays(query: string): number | null {
  const dayMatch = query.match(/(\d+)\s*day/i);
  if (dayMatch) return parseInt(dayMatch[1], 10);

  const monthMatch = query.match(/(\d+)\s*month/i);
  if (monthMatch) return parseInt(monthMatch[1], 10) * 30;

  const weekMatch = query.match(/(\d+)\s*week/i);
  if (weekMatch) return parseInt(weekMatch[1], 10) * 7;

  const yearMatch = query.match(/(\d+)\s*year/i);
  if (yearMatch) return parseInt(yearMatch[1], 10) * 365;

  return null;
}

function extractRepName(query: string, clients: AnalyticsClient[]): string | null {
  const repNames = new Set<string>();
  for (const c of clients) {
    const rep = c.rep_name ?? c.preferred_staff;
    if (rep) repNames.add(rep);
  }
  if (repNames.size === 0) return null;
  const q = query.toLowerCase();
  for (const name of Array.from(repNames)) {
    if (q.includes(name.toLowerCase())) return name;
  }
  for (const name of Array.from(repNames)) {
    const parts = name.toLowerCase().split(/\s+/);
    for (const part of parts) {
      if (part.length > 3 && q.includes(part)) return name;
    }
  }
  return null;
}

function extractSkuName(query: string, clients: AnalyticsClient[]): string | null {
  const skuNames = new Set<string>();
  for (const c of clients) {
    const sku = c.last_sku_or_category ?? c.preferred_service;
    if (sku) skuNames.add(sku);
  }
  if (skuNames.size === 0) return null;
  const q = query.toLowerCase();
  for (const name of Array.from(skuNames)) {
    if (q.includes(name.toLowerCase())) return name;
  }
  for (const name of Array.from(skuNames)) {
    const lower = name.toLowerCase();
    if (q.includes(lower.substring(0, Math.min(5, lower.length)))) return name;
  }
  return null;
}

function isLapsed(c: AnalyticsClient, minDays: number): boolean {
  const days = accountDaysSinceOrder(c);
  return days !== null && days >= minDays && accountIsLapsed(c);
}

function fmtAccountLine(c: AnalyticsClient): string {
  const value = accountHistoricalValue(c);
  const days = accountDaysSinceOrder(c);
  const rep = c.rep_name ?? c.preferred_staff;
  const sku = c.last_sku_or_category ?? c.preferred_service;
  return `**${accountDisplayName(c)}** — £${value.toLocaleString()} historical value, last order ${fmtDate(c.last_order_date ?? c.last_visit_date)} (${days ?? '?'} days ago)${rep ? `, rep ${rep}` : ''}${sku ? `, last SKU ${sku}` : ''}`;
}

// ── Main query engine ────────────────────────────────────────────────────────

export function answerClientQuery(
  query: string,
  clients: AnalyticsClient[],
  history?: ChatMessage[]
): ChatMessage {
  const q = query.toLowerCase().trim();
  const lastAssistant = history?.filter(m => m.role === 'assistant').pop();
  const lastContext = lastAssistant?.context;
  let intent = '';

  // ── Draft a message for a specific SKU ──
  if (q.match(/draft.*sms|write.*sms|create.*sms|draft.*message|write.*message|draft.*whatsapp|draft.*check.in|write.*check.in/) || q.match(/quick.*sms/)) {
    intent = 'draft_sms';
    const skuName = extractSkuName(query, clients);
    const targetSku = skuName ?? (q.includes('beard') ? 'Beard Trim' : null);

    if (targetSku) {
      const matching = clients.filter(c => (c.last_sku_or_category ?? c.preferred_service)?.toLowerCase().includes(targetSku.toLowerCase()));
      if (matching.length === 0) {
        return { role: 'assistant', id: uid(), content: `I couldn't find any accounts who ordered ${targetSku}. Make sure your CSV has a 'Last SKU / Category' column with this value.` };
      }
      const lapsedMatching = matching.filter(c => accountIsLapsed(c));
      const draft = `Hi {{first_name}}, checking in — it's been {{days_since_order}} days since your last ${targetSku.toLowerCase()} order. Stock is ready to ship this week. Reply with quantities and I'll send a quote the same day.`;
      return {
        role: 'assistant',
        id: uid(),
        content: `Here's a restock check-in draft for accounts who order **${targetSku}** (${matching.length} accounts, ${lapsedMatching.length} currently lapsed):\n\n---\n${draft}\n---\n\nWant me to create a campaign with this message? Just say "create a campaign for these accounts".`,
        context: { lastFilteredClients: matching, lastIntent: intent },
      };
    }
    const draft = `Hi {{first_name}}, checking in on your account — it's been {{days_since_order}} days since your last order. Stock is ready to ship on short notice if you need a top-up. Just reply.`;
    return {
      role: 'assistant',
      id: uid(),
      content: `Here's a general restock check-in draft:\n\n---\n${draft}\n---\n\nYou can personalise this by specifying a product (e.g., "Draft a check-in for accounts who order hex bolts").`,
      context: { lastIntent: intent },
    };
  }

  // ── Create campaign from last filtered accounts ──
  if (q.match(/create.*campaign|make.*campaign|build.*campaign|launch.*campaign/) && lastContext?.lastFilteredClients) {
    intent = 'create_campaign';
    const targets = lastContext.lastFilteredClients;
    return {
      role: 'assistant',
      id: uid(),
      content: `I can set up a campaign targeting those ${targets.length} accounts. Go to the **Reactivation Campaigns** page and click "New Campaign" — the cohort targeting will match these accounts' lapse profile.\n\nAlternatively, say "save as draft" and I'll prepare it from the Campaign Copy Studio.`,
      context: { lastFilteredClients: targets, lastIntent: intent },
    };
  }

  // ── Accounts with historical value over X lapsed Y+ days ──
  if ((q.includes('spent') || q.includes('spend') || q.includes('value') || q.includes('worth')) && (q.includes('not visited') || q.includes("haven't visited") || q.includes("haven't ordered") || q.includes('lapsed') || q.includes('overdue') || q.includes("haven't been"))) {
    intent = 'value_and_lapse';
    const minSpend = extractNumber(q, [/spent over £?(\d+)/i, /spend.{0,10}£?(\d+)/i, /value over £?(\d+)/i, /over £?(\d+)/i, /more than £?(\d+)/i]) ?? 0;
    const minDays = extractDays(query) ?? 60;

    const matching = clients.filter(c => {
      const value = accountHistoricalValue(c);
      const days = accountDaysSinceOrder(c);
      return value > minSpend && days !== null && days >= minDays && accountIsLapsed(c);
    });

    if (matching.length === 0) {
      return { role: 'assistant', id: uid(), content: `No accounts found with historical value over £${minSpend} that haven't ordered in ${minDays}+ days. Try adjusting your thresholds.` };
    }

    const lines = matching.sort((a, b) => accountHistoricalValue(b) - accountHistoricalValue(a)).slice(0, 10).map((c, i) => `${i + 1}. ${fmtAccountLine(c)}`);
    const totalValue = matching.reduce((s, c) => s + accountHistoricalValue(c), 0);

    return {
      role: 'assistant',
      id: uid(),
      content: `Found **${matching.length} accounts** with historical value over £${minSpend} that haven't ordered in ${minDays}+ days:\n\n${lines.join('\n')}${matching.length > 10 ? `\n\n...and ${matching.length - 10} more.` : ''}\n\nTotal historical order value: £${totalValue.toLocaleString()} (est. recoverable pipeline £${Math.round(totalValue * REACTIVATION_RATE).toLocaleString()} at 10%)\n\nWant me to create a campaign for them? Just say "create a campaign for these accounts".`,
      context: { lastFilteredClients: matching, lastIntent: intent },
    };
  }

  // ── Top VIP lapsed accounts of a specific rep ──
  if ((q.includes('loyal') || q.includes('best') || q.includes('top') || q.includes('vip')) && (q.includes('lapsed') || q.includes('lost') || q.includes("haven't") || q.includes('churn') || q.includes('overdue'))) {
    intent = 'vip_lapsed';
    const repName = extractRepName(query, clients);
    const minDays = extractDays(query) ?? 60;

    let pool = clients.filter(c => isLapsed(c, minDays));
    if (repName) {
      pool = pool.filter(c => (c.rep_name ?? c.preferred_staff)?.toLowerCase() === repName.toLowerCase());
    }

    if (pool.length === 0) {
      return { role: 'assistant', id: uid(), content: repName
        ? `No lapsed accounts found for ${repName}. Try a different rep or time range.`
        : `No lapsed accounts found. Try importing more trade account data.` };
    }

    const sorted = pool.sort((a, b) => accountHistoricalValue(b) - accountHistoricalValue(a));
    const top = sorted.slice(0, 5);
    const lines = top.map((c, i) => `${i + 1}. ${fmtAccountLine(c)}`);
    const topValue = top.reduce((s, c) => s + accountHistoricalValue(c), 0);

    return {
      role: 'assistant',
      id: uid(),
      content: `Here are your top ${top.length} highest-value lapsed accounts${repName ? ` under ${repName}` : ''} (${minDays}+ days):\n\n${lines.join('\n')}\n\n${repName ? `${repName} has ${pool.length} lapsed accounts in total.` : `You have ${pool.length} lapsed accounts in total.`} Historical value in this top set: £${topValue.toLocaleString()} (est. pipeline £${Math.round(topValue * REACTIVATION_RATE).toLocaleString()} at 10%).\n\nWant me to create a campaign for them?`,
      context: { lastFilteredClients: sorted, lastIntent: intent },
    };
  }

  // ── Average reorder interval ──
  if (q.match(/average.*order.*interval|reorder.*frequency|how often.*order|average.*between.*order|average.*reorder|order.*interval|visit.*interval|how often.*visit/)) {
    intent = 'avg_interval';
    const withDates = clients.filter(c => (c.last_order_date ?? c.last_visit_date) !== null);
    if (withDates.length === 0) {
      return { role: 'assistant', id: uid(), content: "I don't have order date data yet. Import a CSV with a 'Last Order Date' column." };
    }
    const withFreq = withDates.filter(c => (c.order_frequency_days ?? 0) > 0);
    const freqValues = withFreq.map(c => c.order_frequency_days ?? 0).sort((a, b) => a - b);
    const avgFreq = freqValues.length > 0 ? Math.round(freqValues.reduce((a, b) => a + b, 0) / freqValues.length) : null;
    const medianFreq = freqValues.length > 0 ? freqValues[Math.floor(freqValues.length / 2)] : null;

    return {
      role: 'assistant',
      id: uid(),
      content: `Across your ${withFreq.length} accounts with a reorder cycle set:\n\n${avgFreq !== null ? `• Average reorder cycle: **${avgFreq} days** (~${Math.round(avgFreq / 7)} weeks)\n• Median: **${medianFreq} days**\n• Shortest: ${Math.min(...freqValues)} days\n• Longest: ${Math.max(...freqValues)} days` : 'No reorder cycle data found — import a CSV with an Order Frequency column.'}\n\nAccounts past their own cycle are flagged overdue and enter the reactivation pack.`,
      context: { lastIntent: intent },
    };
  }

  // ── Top N VIP lapsed ──
  if (q.match(/top.*vip|vip.*lapsed|top.*lapsed|top.*lost|lost.*top|biggest.*spend.*lost|highest.*value.*lost/) || q.match(/top \d+.*lost|top \d+.*lapsed/)) {
    intent = 'top_vip_lapsed';
    const n = extractNumber(q, [/top (\d+)/i]) ?? 5;
    const minDays = extractDays(query) ?? 60;

    const lapsed = clients
      .filter(c => accountHistoricalValue(c) > 0 && isLapsed(c, minDays))
      .sort((a, b) => accountHistoricalValue(b) - accountHistoricalValue(a))
      .slice(0, n);

    if (lapsed.length === 0) {
      return { role: 'assistant', id: uid(), content: `No accounts with order value data found that are lapsed ${minDays}+ days. Import a CSV with 'Historical Order Value' and 'Last Order Date' columns.` };
    }

    const lines = lapsed.map((c, i) => `${i + 1}. ${fmtAccountLine(c)}`);
    const totalValue = lapsed.reduce((s, c) => s + accountHistoricalValue(c), 0);

    return {
      role: 'assistant',
      id: uid(),
      content: `Here are your top ${lapsed.length} highest-value lapsed accounts (${minDays}+ days):\n\n${lines.join('\n')}\n\nTotal historical value: £${totalValue.toLocaleString()} (est. recoverable pipeline £${Math.round(totalValue * REACTIVATION_RATE).toLocaleString()} at 10%)\n\nWant me to create a campaign for them? Just say "create a campaign for these accounts".`,
      context: { lastFilteredClients: lapsed, lastIntent: intent },
    };
  }

  // ── Churn rate ──
  if (q.match(/churn rate|average churn|retention rate|overall.*churn/)) {
    intent = 'churn_rate';
    const segments = computeChurnSegments(clients);
    const atRisk = segments.filter(s => s.tier !== 'active').reduce((sum, s) => sum + s.count, 0);
    const rate = clients.length > 0 ? Math.round((atRisk / clients.length) * 100) : 0;
    const active = clients.length - atRisk;
    const breakdown = segments.filter(s => s.tier !== 'active').map(s => `• ${CHURN_TIER_CONFIG[s.tier].label}: ${s.count}`).join('\n');
    return {
      role: 'assistant',
      id: uid(),
      content: `Your current lapse rate is **${rate}%** — ${atRisk} out of ${clients.length} accounts are lapsed or overdue.\n\n• In cycle: ${active} (${100 - rate}%)\n• Lapsed/overdue: ${atRisk} (${rate}%)\n\n${breakdown}\n\n${rate > 30 ? 'That is high for wholesale distribution. Prioritise the Slipping Away and High-Value At Risk segments first.' : 'This is within a healthy range. Keep monitoring with regular rep check-ins.'}`,
      context: { lastIntent: intent },
    };
  }

  // ── Rep lapse rate ──
  if (q.match(/barber|rep|staff|stylist|account manager|which.*staff|staff.*rate|rep.*rate/)) {
    intent = 'rep_rate';
    const repName = extractRepName(query, clients);
    const repMap = new Map<string, { total: number; lapsed: number; lapsedValue: number }>();
    for (const c of clients) {
      const rep = c.rep_name ?? c.preferred_staff;
      if (!rep) continue;
      const entry = repMap.get(rep) ?? { total: 0, lapsed: 0, lapsedValue: 0 };
      entry.total++;
      if (accountIsLapsed(c)) {
        entry.lapsed++;
        entry.lapsedValue += accountHistoricalValue(c);
      }
      repMap.set(rep, entry);
    }
    if (repMap.size === 0) {
      return { role: 'assistant', id: uid(), content: "I don't have rep data for your accounts yet. Import a CSV with a 'Rep Name' or 'Account Manager' column and I'll break this down." };
    }
    const sorted = Array.from(repMap.entries()).sort((a, b) => {
      const rateA = a[1].total > 0 ? a[1].lapsed / a[1].total : 0;
      const rateB = b[1].total > 0 ? b[1].lapsed / b[1].total : 0;
      return rateB - rateA;
    });
    const lines = sorted.map(([name, data]) => {
      const rate = data.total > 0 ? Math.round((data.lapsed / data.total) * 100) : 0;
      return `• **${name}**: ${data.lapsed}/${data.total} accounts lapsed (${rate}%) — £${data.lapsedValue.toLocaleString()} historical value, est. pipeline £${Math.round(data.lapsedValue * REACTIVATION_RATE).toLocaleString()}`;
    });

    let extra = '';
    if (repName && repMap.has(repName)) {
      const data = repMap.get(repName)!;
      extra = `\n\nSpecifically for **${repName}**: ${data.lapsed} of ${data.total} accounts have lapsed, representing £${data.lapsedValue.toLocaleString()} in historical value.`;
    }

    return {
      role: 'assistant',
      id: uid(),
      content: `Here's the lapsed account rate by rep:\n\n${lines.join('\n')}${extra}\n\n${sorted[0] && sorted[0][1].lapsed / sorted[0][1].total > 0.3 ? `**${sorted[0][0]}** has the highest lapse rate. This could indicate a relationship gap, a pricing issue, or stock availability problems on their patch.` : 'Lapse rates are relatively even across the team.'}`,
      context: { lastIntent: intent },
    };
  }

  // ── Recoverable pipeline ──
  if (q.match(/recover.*revenue|how much.*recover|recoverable|revenue.*recover|how much.*lost|pipeline/)) {
    intent = 'recoverable';
    const segments = computeChurnSegments(clients);
    const total = totalRecoverableRevenue(segments);
    const breakdown = segments
      .filter(s => s.estimatedRecoverable > 0)
      .map(s => `• ${CHURN_TIER_CONFIG[s.tier].label}: £${s.estimatedRecoverable.toLocaleString()} (${s.count} accounts)`)
      .join('\n');
    return {
      role: 'assistant',
      id: uid(),
      content: `Your estimated recoverable pipeline is **£${total.toLocaleString()}** (est. 10% reactivation rate on historical order value).\n\n${breakdown}\n\nThe High-Value At Risk segment offers the best return per account contacted.`,
      context: { lastIntent: intent },
    };
  }

  // ── SKU lapse rate ──
  if (q.match(/product.*lapsed|lapsed.*product|sku.*lapsed|lapsed.*sku|which.*product|which.*sku|category.*lapsed|service.*lapsed|lapsed.*service|which.*service|service.*churn|service.*lost/)) {
    intent = 'sku_lapsed';
    const skuName = extractSkuName(query, clients);
    const skuMap = new Map<string, { total: number; lapsed: number; lapsedValue: number }>();
    for (const c of clients) {
      const sku = c.last_sku_or_category ?? c.preferred_service;
      if (!sku) continue;
      const entry = skuMap.get(sku) ?? { total: 0, lapsed: 0, lapsedValue: 0 };
      entry.total++;
      if (accountIsLapsed(c)) {
        entry.lapsed++;
        entry.lapsedValue += accountHistoricalValue(c);
      }
      skuMap.set(sku, entry);
    }
    if (skuMap.size === 0) {
      return { role: 'assistant', id: uid(), content: "I don't have product data for your accounts yet. Import a CSV with a 'Last SKU / Category' column." };
    }
    const sorted = Array.from(skuMap.entries()).sort((a, b) => b[1].lapsed - a[1].lapsed);
    const lines = sorted.map(([sku, data]) => `• **${sku}**: ${data.lapsed}/${data.total} lapsed (${data.total > 0 ? Math.round((data.lapsed / data.total) * 100) : 0}%) — £${data.lapsedValue.toLocaleString()} historical value`);

    let extra = '';
    if (skuName && skuMap.has(skuName)) {
      const data = skuMap.get(skuName)!;
      const matching = clients.filter(c => (c.last_sku_or_category ?? c.preferred_service)?.toLowerCase() === skuName.toLowerCase() && accountIsLapsed(c));
      extra = `\n\nSpecifically for **${skuName}**: ${data.lapsed} of ${data.total} accounts have lapsed, representing £${data.lapsedValue.toLocaleString()} in historical value.`;
      return {
        role: 'assistant',
        id: uid(),
        content: `Here's the lapsed rate by product:\n\n${lines.join('\n')}${extra}\n\n${matching.length} lapsed accounts last ordered ${skuName}. Want me to draft a restock check-in for them?`,
        context: { lastFilteredClients: matching, lastIntent: intent },
      };
    }

    return {
      role: 'assistant',
      id: uid(),
      content: `Here's the lapsed rate by product:\n\n${lines.join('\n')}\n\n${sorted[0] && sorted[0][1].lapsed > 0 ? `**${sorted[0][0]}** has the most lapsed accounts. Consider a targeted reactivation campaign for that category.` : 'No significant product-level lapse patterns detected.'}`,
      context: { lastIntent: intent },
    };
  }

  // ── At-risk count ──
  if (q.match(/how many.*at.risk|at.risk.*how many|at risk count|how many.*lapsed/)) {
    intent = 'at_risk_count';
    const segments = computeChurnSegments(clients);
    const atRisk = segments.filter(s => s.tier !== 'active').reduce((sum, s) => sum + s.count, 0);
    const breakdown = segments.filter(s => s.tier !== 'active').map(s => `• ${CHURN_TIER_CONFIG[s.tier].label}: ${s.count}`).join('\n');
    return {
      role: 'assistant',
      id: uid(),
      content: `You have **${atRisk} lapsed or overdue accounts** out of ${clients.length} total.\n\n${breakdown}\n\nVisit the AI Account Recovery Advisor for per-segment reactivation strategies.`,
      context: { lastIntent: intent },
    };
  }

  // ── List all ──
  if (q.match(/list.*all|show.*all|everyone|all.*clients|how many.*client/)) {
    intent = 'list_all';
    const allSegments = computeChurnSegments(clients);
    return {
      role: 'assistant',
      id: uid(),
      content: `You have **${clients.length} trade accounts** in total.\n\n${allSegments.map(s => `• ${CHURN_TIER_CONFIG[s.tier].label}: ${s.count}`).join('\n')}\n\nThe full list lives on the Trade Accounts page. Ask me to filter by value, days lapsed, rep, or product for a targeted view.`,
      context: { lastIntent: intent },
    };
  }

  // ── Greeting / help ──
  if (q.match(/^(hi|hello|hey|help|what can you|what do you)/)) {
    intent = 'help';
    return {
      role: 'assistant',
      id: uid(),
      content: `Hi. I'm your AI Account Recovery Advisor. I've analysed your ${clients.length} trade accounts. I can answer questions like:\n\n• "Which accounts spent over £100 but haven't ordered in 60 days?"\n• "Show my top 5 VIP lapsed accounts"\n• "Which rep has the highest lapsed account rate?"\n• "How much pipeline can I recover?"\n• "Draft a quick check-in for accounts who buy packaging"\n• "Calculate average reorder interval"\n\nAsk me anything about your account data, or try a suggested prompt.`,
      context: { lastIntent: intent },
    };
  }

  // ── Fallback filter ──
  const minSpend = extractNumber(q, [/spent over £?(\d+)/i, /spend.{0,10}£?(\d+)/i, /value over £?(\d+)/i, /over £?(\d+)/i, /more than £?(\d+)/i]);
  const minDays = extractDays(query);
  const repName = extractRepName(query, clients);
  const skuName = extractSkuName(query, clients);

  if (minSpend !== null || minDays !== null || repName || skuName) {
    intent = 'filtered';
    let matching = [...clients];
    if (minSpend !== null) matching = matching.filter(c => accountHistoricalValue(c) > minSpend);
    if (minDays !== null) matching = matching.filter(c => isLapsed(c, minDays));
    if (repName) matching = matching.filter(c => (c.rep_name ?? c.preferred_staff)?.toLowerCase() === repName.toLowerCase());
    if (skuName) matching = matching.filter(c => (c.last_sku_or_category ?? c.preferred_service)?.toLowerCase() === skuName.toLowerCase());

    if (matching.length === 0) {
      return { role: 'assistant', id: uid(), content: `No accounts match those criteria. Try widening your filters — a lower value threshold or fewer days.` };
    }

    const lines = matching
      .sort((a, b) => accountHistoricalValue(b) - accountHistoricalValue(a))
      .slice(0, 10)
      .map((c, i) => `${i + 1}. ${fmtAccountLine(c)}`);

    const filters: string[] = [];
    if (minSpend !== null) filters.push(`value > £${minSpend}`);
    if (minDays !== null) filters.push(`${minDays}+ days since last order`);
    if (repName) filters.push(`rep: ${repName}`);
    if (skuName) filters.push(`product: ${skuName}`);

    return {
      role: 'assistant',
      id: uid(),
      content: `Found **${matching.length} accounts** matching: ${filters.join(', ')}\n\n${lines.join('\n')}${matching.length > 10 ? `\n\n...and ${matching.length - 10} more.` : ''}\n\nWant me to create a campaign for these accounts?`,
      context: { lastFilteredClients: matching, lastIntent: intent },
    };
  }

  // ── Default fallback ──
  return {
    role: 'assistant',
    id: uid(),
    content: `I'm not sure how to answer that yet. I can help with:\n\n• **Account filtering** — "Which accounts spent over £100 but haven't ordered in 60 days?"\n• **VIP lapsed** — "Show my top 5 VIP lapsed accounts"\n• **Rep analysis** — "Which rep has the highest lapsed account rate?"\n• **Pipeline** — "How much pipeline can I recover?"\n• **Product insights** — "Which product category has the most lapsed accounts?"\n• **Message drafting** — "Draft a quick check-in for accounts who buy packaging"\n• **Order patterns** — "Calculate average reorder interval"\n\nTry one of these, or ask your own question using similar phrasing.`,
    context: { lastIntent: 'fallback' },
  };
}
