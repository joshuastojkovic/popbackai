import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const SEGMENT_DAYS: Record<string, number> = {
  lapsed_60: 60,
  lapsed_90: 90,
  lapsed_180: 180,
  lapsed_365: 365,
  all_lapsed: 60,
};

const NEXT_TIER: Record<string, number> = {
  lapsed_60: 90,
  lapsed_90: 180,
  lapsed_180: 365,
};

const DAY_MS = 86400000;

type Row = {
  id: string;
  name: string | null;
  email: string | null;
  company_name: string | null;
  contact_name: string | null;
  preferred_service: string | null;
  last_sku_or_category: string | null;
  preferred_staff: string | null;
  rep_name: string | null;
  last_visit_date: string | null;
  last_order_date: string | null;
  order_frequency_days: number | null;
};

function daysSinceDate(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? null : Math.floor((Date.now() - t) / DAY_MS);
}

// Mirrors lib/csvParser isAccountLapsed: lapsed when days since last order
// exceeds the account's own reorder cycle, falling back to 60+ days.
function isAccountLapsed(days: number, orderFrequencyDays: number | null | undefined): boolean {
  if (orderFrequencyDays && orderFrequencyDays > 0) return days > orderFrequencyDays;
  return days >= 60;
}

function accountPassesSegment(
  days: number,
  orderFrequencyDays: number | null | undefined,
  segment: string
): boolean {
  const min = SEGMENT_DAYS[segment] ?? 60;
  if (days < min) return false;
  const max = NEXT_TIER[segment];
  if (max !== undefined && days >= max) return false;
  return isAccountLapsed(days, orderFrequencyDays);
}

function replaceTags(template: string, vars: Record<string, string>): string {
  return template
    .replace(/\{\{first_name\}\}/g, vars.first_name)
    .replace(/\{\{last_service\}\}/g, vars.last_sku)
    .replace(/\{\{last_order\}\}/g, vars.last_sku)
    .replace(/\{\{company_name\}\}/g, vars.company_name)
    .replace(/\{\{rep_name\}\}/g, vars.rep)
    .replace(/\{\{favorite_barber\}\}/g, vars.rep)
    .replace(/\{\{days_since_order\}\}/g, vars.days_since)
    .replace(/\{\{days_since_visit\}\}/g, vars.days_since)
    .replace(/\[Name\]/g, vars.first_name);
}

function renderVars(row: Row): Record<string, string> {
  const displayName = row.company_name ?? row.contact_name ?? row.name ?? "there";
  const daysSince = daysSinceDate(row.last_order_date ?? row.last_visit_date);
  return {
    first_name: row.contact_name?.split(" ")[0] ?? displayName.split(" ")[0] ?? "there",
    company_name: displayName,
    last_sku: row.last_sku_or_category ?? row.preferred_service ?? "your usual order",
    rep: row.rep_name ?? row.preferred_staff ?? "our team",
    days_since: daysSince !== null ? String(daysSince) : "a while",
  };
}

async function sendEmail(
  apiKey: string,
  payload: { from: string; to: string; subject: string; text: string; html: string }
): Promise<{ ok: boolean; id: string | null; error: string | null }> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  if (res.ok) {
    const body = await res.json().catch(() => ({}));
    return { ok: true, id: body.id ?? null, error: null };
  }
  const errText = await res.text();
  return { ok: false, id: null, error: errText };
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

    const authHeader = req.headers.get("Authorization");
    let user: { id: string; email?: string } | null = null;
    if (authHeader) {
      const token = authHeader.replace("Bearer ", "");
      const { data } = await supabase.auth.getUser(token);
      user = data.user ? { id: data.user.id, email: data.user.email } : null;
    }

    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY")!;

    // ── Test send mode: render one draft and send it to the logged-in user ──
    if (body.testSend) {
      if (!user) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (!user.email) {
        return new Response(JSON.stringify({ error: "Your account has no email address to send the test to." }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: sample } = await supabase
        .from("clients")
        .select("id, name, email, company_name, contact_name, preferred_service, last_sku_or_category, preferred_staff, rep_name, last_visit_date, last_order_date, order_frequency_days")
        .eq("user_id", user.id)
        .not("last_order_date", "is", null)
        .order("last_order_date", { ascending: true })
        .limit(1)
        .maybeSingle();

      const sampleRow: Row = sample ?? {
        id: "", name: null, email: null,
        company_name: "Acme Trading Co", contact_name: "Sam Buyer",
        preferred_service: null, last_sku_or_category: body.lastSku ?? "your usual range",
        preferred_staff: null, rep_name: body.repName ?? null,
        last_visit_date: null,
        last_order_date: new Date(Date.now() - 90 * DAY_MS).toISOString().split("T")[0],
        order_frequency_days: 30,
      };

      const vars = renderVars(sampleRow);
      const subject = replaceTags(body.subject ?? "Reactivation draft preview", vars);
      const text = replaceTags(body.body ?? "", vars);

      const result = await sendEmail(RESEND_API_KEY, {
        from: "hello@popbackai.com",
        to: user.email,
        subject: `[TEST] ${subject}`,
        text,
        html: text.replace(/\n/g, "<br>"),
      });

      if (!result.ok) {
        return new Response(JSON.stringify({ error: `Resend rejected the test email: ${result.error}` }), {
          status: 502,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ sent: 1, to: user.email }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ── Review Booster mode (legacy tool) ─────────────────────────────────
    if (body.reviewBooster) {
      if (!user) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("google_review_url, business_name, review_email_subject, review_email_body, review_booster_sent")
        .eq("id", user.id)
        .maybeSingle();

      if (!profile?.google_review_url) {
        return new Response(JSON.stringify({ error: "No Google review URL saved. Add your link in Review Booster settings first." }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const businessName = profile.business_name ?? "us";
      const defaultSubject = `How was your visit to ${businessName}?`;
      const defaultBody =
        `Hi [Name],\n\nThank you for visiting ${businessName} recently. We'd love to hear about your experience!\n\n` +
        `If you enjoyed your visit, could you take 30 seconds to leave us a Google review? It really helps us grow:\n` +
        `${profile.google_review_url}\n\n` +
        `If something wasn't right, just reply to this email and we'll make it right.\n\n` +
        `Thank you,\n${businessName}`;

      const subject = (body.subject ?? profile.review_email_subject ?? defaultSubject).trim();
      const templateBody = (body.body ?? profile.review_email_body ?? defaultBody).trim();

      const cutoff = new Date(Date.now() - 60 * DAY_MS).toISOString().split("T")[0];
      const { data: clients, error: clientErr } = await supabase
        .from("clients")
        .select("id, company_name, name, email, last_order_date")
        .not("email", "is", null)
        .gte("last_order_date", cutoff)
        .eq("review_requested", false);

      if (clientErr) {
        return new Response(JSON.stringify({ error: "Failed to fetch clients" }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const emailClients = (clients ?? []).filter((c) => c.email);
      if (emailClients.length === 0) {
        return new Response(JSON.stringify({ sent: 0, message: "No eligible clients to ask for reviews right now." }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      let sentCount = 0;
      const errors: string[] = [];
      const sentIds: string[] = [];

      for (const client of emailClients) {
        const contactName = client.company_name ?? client.name ?? "there";
        const personalisedSubject = subject.replace(/\[Name\]/g, contactName.split(" ")[0]);
        const textBody = templateBody.replace(/\[Name\]/g, contactName.split(" ")[0]);

        const result = await sendEmail(RESEND_API_KEY, {
          from: "hello@popbackai.com",
          to: client.email,
          subject: personalisedSubject,
          text: textBody,
          html: textBody.replace(/\n/g, "<br>"),
        });

        if (result.ok) {
          sentCount++;
          sentIds.push(client.id);
        } else {
          errors.push(`${client.email}: ${result.error}`);
        }
      }

      if (sentIds.length > 0) {
        await supabase
          .from("clients")
          .update({ review_requested: true, review_requested_at: new Date().toISOString() })
          .in("id", sentIds);

        await supabase
          .from("profiles")
          .update({
            review_email_subject: subject,
            review_email_body: templateBody,
            review_booster_sent: (profile.review_booster_sent ?? 0) + sentIds.length,
            review_booster_last_sent_at: new Date().toISOString(),
          })
          .eq("id", user.id);
      }

      return new Response(
        JSON.stringify({ sent: sentCount, total: emailClients.length, errors }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ── Campaign mode ─────────────────────────────────────────────────────
    const { campaignId, angle } = body;
    if (!campaignId) {
      return new Response(JSON.stringify({ error: "campaignId is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: campaign, error: campErr } = await supabase
      .from("campaigns")
      .select("*")
      .eq("id", campaignId)
      .maybeSingle();

    if (campErr || !campaign) {
      return new Response(JSON.stringify({ error: "Campaign not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Private beta guard: bulk sending is unlocked per-account after verification.
    const { data: senderProfile } = await supabase
      .from("profiles")
      .select("can_bulk_send")
      .eq("id", campaign.user_id)
      .maybeSingle();
    if (!senderProfile?.can_bulk_send) {
      return new Response(
        JSON.stringify({ error: "Bulk sending is enabled after account verification—use Send Test Email to Me to preview your drafts." }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { data: allRows, error: clientErr } = await supabase
      .from("clients")
      .select("id, name, email, company_name, contact_name, preferred_service, last_sku_or_category, preferred_staff, rep_name, last_visit_date, last_order_date, order_frequency_days")
      .eq("user_id", campaign.user_id);

    if (clientErr) {
      return new Response(JSON.stringify({ error: "Failed to fetch accounts" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const segment = campaign.target_segment as string;
    const eligible = (allRows ?? []).filter((c: Row) => {
      if (!c.email) return false;
      const days = daysSinceDate(c.last_order_date ?? c.last_visit_date);
      if (days === null) return false;
      return accountPassesSegment(days, c.order_frequency_days ?? null, segment);
    });

    if (eligible.length === 0) {
      await supabase
        .from("campaigns")
        .update({ status: "active", recipient_count: 0, launched_at: campaign.launched_at ?? new Date().toISOString() })
        .eq("id", campaignId);
      return new Response(
        JSON.stringify({ sent: 0, total: 0, skipped: 0, message: "No lapsed accounts with an email address match this segment." }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Suppression check — skip opted-out / bounced addresses
    const { data: suppressedRows } = await supabase
      .from("suppressed_emails")
      .select("email")
      .eq("user_id", campaign.user_id);
    const suppressedSet = new Set((suppressedRows ?? []).map((s: { email: string }) => s.email.toLowerCase()));

    const sendable = eligible.filter((c: Row) => !suppressedSet.has(c.email!.toLowerCase()));
    const skipped = eligible.length - sendable.length;

    if (sendable.length === 0) {
      await supabase
        .from("campaigns")
        .update({ status: "active", recipient_count: 0, launched_at: campaign.launched_at ?? new Date().toISOString() })
        .eq("id", campaignId);
      return new Response(
        JSON.stringify({ sent: 0, total: 0, skipped, message: `All ${skipped} matching accounts are on the do-not-contact list.` }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const appUrl = Deno.env.get("APP_URL") ?? "https://popbackai.com";

    // Step 1: recipient rows for tracking + unsubscribe links
    const recipientInserts = sendable.map((c: Row) => ({
      campaign_id: campaignId,
      client_id: c.id,
      user_id: user?.id ?? campaign.user_id,
      sent_at: new Date().toISOString(),
    }));

    let recipientIds: string[] = [];
    const CHUNK = 500;
    for (let i = 0; i < recipientInserts.length; i += CHUNK) {
      const { data: inserted, error: insErr } = await supabase
        .from("campaign_recipients")
        .insert(recipientInserts.slice(i, i + CHUNK))
        .select("id");
      if (insErr) {
        return new Response(
          JSON.stringify({ error: `Failed to create tracking records: ${insErr.message}` }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      recipientIds.push(...(inserted ?? []).map((r: { id: string }) => r.id));
    }

    // Step 2: send with per-row status
    let sentCount = 0;
    const results: { email: string; status: "sent" | "failed"; error?: string }[] = [];

    for (let i = 0; i < sendable.length; i++) {
      const client = sendable[i];
      const recipientId = recipientIds[i];
      const vars = renderVars(client);

      // Angle selection: A = subject_a/body_a, B = subject_b/body_b.
      // Falls back to the campaign's own message fields when angle drafts are absent.
      const useAngle = angle === "b" ? "b" : "a";
      const angleSubject = useAngle === "b" ? campaign.subject_b : campaign.subject_a;
      const angleBody = useAngle === "b" ? campaign.body_b : campaign.body_a;
      const baseSubject = angleSubject || campaign.message_subject || "A note about your account";
      const baseBody = angleBody || campaign.message_body || "";

      const personalised = replaceTags(baseBody, vars);
      const personalisedSubject = replaceTags(baseSubject, vars);

      const unsubscribeUrl = `${appUrl}/unsubscribe?token=${recipientId}`;
      const textBody = personalised + `\n\n---\nDon't want these emails? Unsubscribe: ${unsubscribeUrl}`;
      const htmlBody = personalised.replace(/\n/g, "<br>") +
        `<br><br><div style="margin-top:20px;padding-top:12px;border-top:1px solid #eee;font-size:11px;color:#999;">` +
        `Don't want these emails? <a href="${unsubscribeUrl}" style="color:#999;">Unsubscribe</a></div>`;

      const result = await sendEmail(RESEND_API_KEY, {
        from: "hello@popbackai.com",
        to: client.email,
        subject: personalisedSubject,
        text: textBody,
        html: htmlBody,
      });

      if (result.ok) {
        sentCount++;
        results.push({ email: client.email, status: "sent" });
        const { error: idUpdateError } = await supabase
          .from("campaign_recipients")
          .update({ resend_email_id: result.id })
          .eq("id", recipientId);
        if (idUpdateError) {
          console.error("Failed to save resend_email_id for recipient", recipientId, idUpdateError);
        }
      } else {
        results.push({ email: client.email, status: "failed", error: result.error ?? "Unknown Resend error" });
        await supabase.from("campaign_recipients").delete().eq("id", recipientId);
      }
    }

    const failures = results.filter((r) => r.status === "failed");

    await supabase
      .from("campaigns")
      .update({
        status: "active",
        sent: (campaign.sent ?? 0) + sentCount,
        recipient_count: sendable.length,
        launched_at: campaign.launched_at ?? new Date().toISOString(),
      })
      .eq("id", campaignId);

    return new Response(
      JSON.stringify({
        sent: sentCount,
        total: sendable.length,
        skipped,
        failed: failures.length,
        errors: failures.map((f) => `${f.email}: ${f.error}`),
        results,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : String(err) }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
