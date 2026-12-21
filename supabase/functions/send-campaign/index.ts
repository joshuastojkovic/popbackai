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

function daysSinceDate(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? null : Math.floor((Date.now() - t) / DAY_MS);
}

// Mirrors lib/csvParser isAccountLapsed: an account is lapsed when days since
// last order exceeds its own reorder cycle, falling back to 60+ days.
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

function replaceTags(
  template: string,
  vars: Record<string, string>
): string {
  return template
    .replace(/\{\{first_name\}\}/g, vars.first_name)
    .replace(/\{\{last_service\}\}/g, vars.last_service)
    .replace(/\{\{favorite_barber\}\}/g, vars.rep)
    .replace(/\{\{days_since_visit\}\}/g, vars.days_since)
    .replace(/\{\{days_since_order\}\}/g, vars.days_since)
    .replace(/\{\{company_name\}\}/g, vars.company_name)
    .replace(/\{\{last_order\}\}/g, vars.last_sku)
    .replace(/\[Name\]/g, vars.first_name);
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

    // ── Review Booster mode ──────────────────────────────────────────────
    if (body.reviewBooster) {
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

      // Recent active accounts (ordered within 60 days) who haven't been asked yet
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

      const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY")!;
      let sentCount = 0;
      const errors: string[] = [];
      const sentIds: string[] = [];

      for (const client of emailClients) {
        const contactName = client.company_name ?? client.name ?? "there";
        const personalisedSubject = subject.replace(/\[Name\]/g, contactName.split(" ")[0]);
        const textBody = templateBody.replace(/\[Name\]/g, contactName.split(" ")[0]);

        const emailPayload = {
          from: "hello@popbackai.com",
          to: client.email,
          subject: personalisedSubject,
          text: textBody,
          html: textBody.replace(/\n/g, "<br>"),
        };

        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${RESEND_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(emailPayload),
        });

        if (res.ok) {
          sentCount++;
          sentIds.push(client.id);
        } else {
          const errBody = await res.text();
          errors.push(`${client.email}: ${errBody}`);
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
    const { campaignId } = body;
    if (!campaignId) {
      return new Response(JSON.stringify({ error: "campaignId is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const authHeader = req.headers.get("Authorization");
    let userId: string | null = null;
    if (authHeader) {
      const token = authHeader.replace("Bearer ", "");
      const { data: { user } } = await supabase.auth.getUser(token);
      userId = user?.id ?? null;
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

    // Fetch all accounts with emails, then apply the shared lapse rule and the
    // segment window in code — last_visit_date is empty on wholesale imports.
    const { data: clients, error: clientErr } = await supabase
      .from("clients")
      .select("id, name, email, company_name, preferred_service, last_sku_or_category, preferred_staff, rep_name, last_order_date, order_frequency_days");

    if (clientErr) {
      return new Response(JSON.stringify({ error: "Failed to fetch clients" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const segment = campaign.target_segment as string;
    const emailClients = (clients ?? []).filter((c) => {
      if (!c.email) return false;
      const iso = c.last_order_date ?? c.last_visit_date;
      const days = daysSinceDate(iso);
      if (days === null) return false;
      return accountPassesSegment(days, c.order_frequency_days ?? null, segment);
    });

    if (emailClients.length === 0) {
      await supabase
        .from("campaigns")
        .update({ status: "active", recipient_count: 0, launched_at: campaign.launched_at ?? new Date().toISOString() })
        .eq("id", campaignId);
      return new Response(
        JSON.stringify({ sent: 0, total: 0, message: "No lapsed accounts with an email address match this segment." }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY")!;
    const appUrl = Deno.env.get("APP_URL") ?? "https://popbackai.com";

    // Step 1: Create recipient rows first so we have IDs for unsubscribe links
    const recipientInserts = emailClients.map((c) => ({
      campaign_id: campaignId,
      client_id: c.id,
      user_id: userId ?? campaign.user_id,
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

    // Step 2: Send emails with unsubscribe links
    let sentCount = 0;
    const errors: string[] = [];

    for (let i = 0; i < emailClients.length; i++) {
      const client = emailClients[i];
      const recipientId = recipientIds[i];

      const iso = client.last_order_date ?? client.last_visit_date;
      const daysSince = daysSinceDate(iso);
      const contactName = client.company_name ?? client.name ?? "there";

      const vars: Record<string, string> = {
        first_name: contactName.split(" ")[0] || "there",
        last_service: client.last_sku_or_category ?? client.preferred_service ?? "your usual order",
        rep: client.rep_name ?? client.preferred_staff ?? "our team",
        days_since: daysSince !== null ? String(daysSince) : "a while",
        company_name: contactName,
        last_sku: client.last_sku_or_category ?? client.preferred_service ?? "your usual order",
      };

      const personalised = replaceTags(campaign.message_body ?? "", vars);
      const personalisedSubject = replaceTags(
        campaign.message_subject ?? "A message from us",
        vars
      );

      const unsubscribeUrl = `${appUrl}/unsubscribe?token=${recipientId}`;

      const textBody = personalised + `\n\n---\nDon't want these emails? Unsubscribe: ${unsubscribeUrl}`;
      const htmlBody = personalised.replace(/\n/g, "<br>") +
        `<br><br><div style="margin-top:20px;padding-top:12px;border-top:1px solid #eee;font-size:11px;color:#999;">` +
        `Don't want these emails? <a href="${unsubscribeUrl}" style="color:#999;">Unsubscribe</a></div>`;

      const emailPayload = {
        from: "hello@popbackai.com",
        to: client.email,
        subject: personalisedSubject,
        text: textBody,
        html: htmlBody,
      };

      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(emailPayload),
      });

      if (res.ok) {
        sentCount++;
        const resBody = await res.json();
        const resendEmailId = resBody.id ?? null;
        if (!resendEmailId) {
          console.warn("Resend did not return an email ID for recipient", recipientId);
        }
        const { error: idUpdateError } = await supabase
          .from("campaign_recipients")
          .update({ resend_email_id: resendEmailId })
          .eq("id", recipientId);
        if (idUpdateError) {
          console.error("Failed to save resend_email_id for recipient", recipientId, idUpdateError);
        }
      } else {
        const errBody = await res.text();
        errors.push(`${client.email}: ${errBody}`);
        // Remove the recipient row since the email failed
        await supabase.from("campaign_recipients").delete().eq("id", recipientId);
      }
    }

    console.log("Campaign sent:", { campaignId, sentCount, recipientRows: recipientIds.length, errors });

    await supabase
      .from("campaigns")
      .update({
        status: "active",
        sent: (campaign.sent ?? 0) + sentCount,
        recipient_count: emailClients.length,
        launched_at: campaign.launched_at ?? new Date().toISOString(),
      })
      .eq("id", campaignId);

    return new Response(
      JSON.stringify({ sent: sentCount, total: emailClients.length, errors }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
