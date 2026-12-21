import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const SYSTEM_PROMPT =
  "You are a sharp, no-nonsense B2B wholesale account manager writing a quick check-in email to a dormant trade account. Never use exclamation marks, buzzwords ('hope this finds you well', 'circle back', 'miss you', 'unlock', 'synergy'), or marketing fluff. Keep every email under 80 words. Return strictly valid JSON with keys: subject_a, body_a, subject_b, body_b.";

const LAPSED_THRESHOLD_DAYS = 60;

type AccountRow = {
  id: string;
  company_name: string | null;
  contact_name: string | null;
  last_order_date: string | null;
  last_sku_or_category: string | null;
  avg_order_value: number | null;
  order_frequency_days: number | null;
  rep_name: string | null;
};

type GeneratedDraft = {
  subject_a: string;
  body_a: string;
  subject_b: string;
  body_b: string;
};

function daysSince(dateStr: string | null): number | null {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return null;
  return Math.floor((Date.now() - d.getTime()) / 86400000);
}

function computeOverdue(daysSinceOrder: number | null, orderFrequencyDays: number | null): boolean {
  if (daysSinceOrder === null) return false;
  if (orderFrequencyDays !== null && orderFrequencyDays > 0) {
    return daysSinceOrder > orderFrequencyDays;
  }
  return daysSinceOrder >= LAPSED_THRESHOLD_DAYS;
}

function buildUserPrompt(row: AccountRow, daysSinceOrder: number | null, isOverdue: boolean): string {
  const gap = daysSinceOrder !== null
    ? `${daysSinceOrder} days since their last order${isOverdue ? " (overdue)" : ""}`
    : "last order date unknown";
  const contact = row.contact_name?.trim() || "team";
  const sku = row.last_sku_or_category?.trim() || null;
  const value = row.avg_order_value !== null && row.avg_order_value !== undefined
    ? `approx ${Math.round(row.avg_order_value)} per order historically`
    : null;
  const freq = row.order_frequency_days
    ? `they normally order every ${row.order_frequency_days} days`
    : null;
  const signoff = row.rep_name?.trim() || "[Your Name]";

  return [
    `Company: ${row.company_name ?? "Unknown"}`,
    `Contact: ${contact}`,
    `Account status: ${gap}${freq ? `, ${freq}` : ""}`,
    sku ? `Last purchased: ${sku}` : null,
    value ? `Order value: ${value}` : null,
    "",
    "Write two distinct short check-in emails to this dormant trade account:",
    "Angle A (subject_a, body_a): a straight operational restock / stock-gap check-in. Reference what they last purchased (or their category) and the time gap or overdue days.",
    "Angle B (subject_b, body_b): a practical angle on margin, lead time, price-lock, or updated case-packs — whichever fits best.",
    "Subject lines: 3-5 words, lowercase, casual.",
    `Sign off as: ${signoff}`,
    "Return only valid JSON with keys: subject_a, body_a, subject_b, body_b.",
  ].filter(Boolean).join("\n");
}

// Deterministic fallback drafts when no AI provider key is configured.
// Keeps the same tone constraints: no exclamation marks, no buzzwords, under 80 words.
function fallbackDraft(row: AccountRow, daysSinceOrder: number | null, isOverdue: boolean): GeneratedDraft {
  const contact = row.contact_name?.trim() || "team";
  const firstName = contact.split(" ")[0] === "team" ? "team" : contact.split(" ")[0];
  const sku = row.last_sku_or_category?.trim() || "your usual stock";
  const signoff = row.rep_name?.trim() || "[Your Name]";

  const gap = daysSinceOrder !== null
    ? daysSinceOrder >= 30
      ? `${Math.floor(daysSinceOrder / 30)} months`
      : `${daysSinceOrder} days`
    : null;
  const overdueDays = isOverdue && row.order_frequency_days && daysSinceOrder !== null
    ? daysSinceOrder - row.order_frequency_days
    : null;

  const stockRef = overdueDays !== null
    ? `it's been about ${overdueDays} days past your usual reorder window`
    : gap
      ? `it's been about ${gap} since your last order`
      : "it's been a while since your last order";

  const valueNote = row.avg_order_value && row.avg_order_value > 0
    ? `Happy to hold your regular pricing on it.`
    : null;

  const subjectA = sku && sku !== "your usual stock"
    ? `${sku.toLowerCase().split(" ").slice(0, 3).join(" ")} reorder?`
    : "quick restock check-in";

  const bodyA = [
    `Hi ${firstName},`,
    ``,
    `Checking in on ${row.company_name ?? "your account"} — ${stockRef}. We've got ${sku} ready to ship on short notice if you need to top up.`,
    valueNote,
    ``,
    `Want a quote or a stock check? Just reply.`,
    ``,
    `${signoff}`,
  ].filter((l) => l !== undefined).join("\n");

  const angleBOptions = [
    {
      subject: "updated case packs",
      body: [
        `Hi ${firstName},`,
        ``,
        `Quick one for ${row.company_name ?? "your account"}: we've consolidated case packs on ${sku}, so smaller mixed pallets are now an option — usually a margin win on freight.`,
        ``,
        `Worth a look for your next order?`,
        ``,
        `${signoff}`,
      ].join("\n"),
    },
    {
      subject: "price lock before next run",
      body: [
        `Hi ${firstName},`,
        ``,
        `Heads up for ${row.company_name ?? "your account"}: we can lock current supplier pricing on ${sku} for your next order if you confirm this week. Lead times are steady at the moment.`,
        ``,
        `Want me to hold a price?`,
        ``,
        `${signoff}`,
      ].join("\n"),
    },
  ];

  const pick = Math.abs(hashCode(row.id)) % angleBOptions.length;

  return {
    subject_a: subjectA,
    body_a: bodyA,
    subject_b: angleBOptions[pick].subject,
    body_b: angleBOptions[pick].body,
  };
}

function hashCode(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h << 5) - h + s.charCodeAt(i);
    h |= 0;
  }
  return h;
}

function validateDraft(raw: unknown): GeneratedDraft | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const keys = ["subject_a", "body_a", "subject_b", "body_b"];
  for (const k of keys) {
    if (typeof r[k] !== "string" || (r[k] as string).trim().length === 0) return null;
  }
  return {
    subject_a: (r.subject_a as string).trim(),
    body_a: (r.body_a as string).trim(),
    subject_b: (r.subject_b as string).trim(),
    body_b: (r.body_b as string).trim(),
  };
}

async function callAiProvider(
  systemPrompt: string,
  userPrompt: string,
  apiKey: string,
  model: string
): Promise<GeneratedDraft | null> {
  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        response_format: { type: "json_object" },
        temperature: 0.7,
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== "string") return null;
    return validateDraft(JSON.parse(content));
  } catch {
    return null;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    // Authenticate the caller — drafts are written only for the owning user's rows
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const token = authHeader.replace("Bearer ", "");
    const { data: { user } } = await supabase.auth.getUser(token);
    if (!user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const accountIds: string[] = Array.isArray(body.accountIds) ? body.accountIds : [];
    if (accountIds.length === 0) {
      return new Response(JSON.stringify({ error: "accountIds array is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Load only this user's rows for the requested ids
    const { data: accounts, error: fetchErr } = await supabase
      .from("clients")
      .select("id, company_name, contact_name, last_order_date, last_sku_or_category, avg_order_value, order_frequency_days, rep_name")
      .eq("user_id", user.id)
      .in("id", accountIds);

    if (fetchErr) {
      return new Response(JSON.stringify({ error: "Failed to load accounts" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const rows = (accounts ?? []) as AccountRow[];
    if (rows.length === 0) {
      return new Response(JSON.stringify({ error: "No matching accounts found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const aiKey = Deno.env.get("OPENAI_API_KEY") ?? Deno.env.get("ANTHROPIC_API_KEY");
    const aiModel = Deno.env.get("OPENAI_MODEL") ?? "gpt-4o-mini";

    const results: Array<{
      id: string;
      subject_a: string;
      body_a: string;
      subject_b: string;
      body_b: string;
      days_since_last_order: number | null;
      is_overdue: boolean;
    }> = [];
    const failed: Array<{ id: string; error: string }> = [];

    for (const row of rows) {
      const daysSinceOrder = daysSince(row.last_order_date);
      const isOverdue = computeOverdue(daysSinceOrder, row.order_frequency_days);

      let draft: GeneratedDraft | null = null;
      let source = "template";

      if (aiKey) {
        draft = await callAiProvider(SYSTEM_PROMPT, buildUserPrompt(row, daysSinceOrder, isOverdue), aiKey, aiModel);
        if (draft) source = "ai";
      }
      if (!draft) {
        draft = fallbackDraft(row, daysSinceOrder, isOverdue);
      }

      const { error: updateErr } = await supabase
        .from("clients")
        .update({
          subject_a: draft.subject_a,
          body_a: draft.body_a,
          subject_b: draft.subject_b,
          body_b: draft.body_b,
          days_since_last_order: daysSinceOrder,
          is_overdue: isOverdue,
        })
        .eq("id", row.id)
        .eq("user_id", user.id);

      if (updateErr) {
        failed.push({ id: row.id, error: updateErr.message });
      } else {
        results.push({
          id: row.id,
          ...draft,
          days_since_last_order: daysSinceOrder,
          is_overdue: isOverdue,
        });
      }
    }

    if (results.length === 0) {
      return new Response(JSON.stringify({ error: "All drafts failed to save", failed }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ drafts: results, failed, source }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Unexpected error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
