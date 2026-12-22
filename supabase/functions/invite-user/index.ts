import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const ADMIN_EMAIL = "joshuastojkovic@gmail.com";
const INVITE_URL = "https://popbackai.com/login";

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const token = authHeader.replace("Bearer ", "");
    const { data: userData } = await supabase.auth.getUser(token);
    if (!userData.user || userData.user.email?.toLowerCase() !== ADMIN_EMAIL) {
      return new Response(JSON.stringify({ error: "Only the platform admin can send invites." }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json();
    const inviteEmail = (body.email ?? "").trim().toLowerCase();
    if (!inviteEmail || !inviteEmail.includes("@")) {
      return new Response(JSON.stringify({ error: "A valid email address is required." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: linkData, error: linkError } = await supabase.auth.admin.generateLink({
      type: "invite",
      email: inviteEmail,
    });

    if (linkError || !linkData?.properties?.hashed_token) {
      const message = linkError?.message ?? "Supabase did not return an invite token.";
      const alreadyRegistered = linkError?.status === 422 || /already/i.test(message);
      return new Response(
        JSON.stringify({
          error: alreadyRegistered
            ? "This email already has a PopBackAI account — no invite needed; they can sign in or reset their password."
            : `Could not create the invite: ${message}`,
        }),
        {
          status: alreadyRegistered ? 409 : 502,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const inviteUrl = `${INVITE_URL}?token_hash=${encodeURIComponent(linkData.properties.hashed_token)}&type=invite`;
    const resendKey = Deno.env.get("RESEND_API_KEY");
    if (!resendKey) {
      return new Response(JSON.stringify({ error: "Email delivery is not configured." }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const emailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "hello@popbackai.com",
        to: inviteEmail,
        subject: "Your PopBackAI beta invite",
        text: `You have been invited to PopBackAI. Create your password and open your workspace here:\n\n${inviteUrl}\n\nThis invite link is for you and can only be used once.`,
        html: `<p>You have been invited to PopBackAI.</p><p><a href="${inviteUrl}" style="display:inline-block;padding:12px 18px;background:#C2591B;color:#fff;text-decoration:none;border-radius:6px;font-weight:600;">Create your password</a></p><p>This invite link is for you and can only be used once.</p>`,
      }),
    });

    if (!emailResponse.ok) {
      const reason = await emailResponse.text();
      return new Response(JSON.stringify({ error: `Could not send the invite email: ${reason}` }), {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ ok: true, email: inviteEmail }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : String(err) }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
