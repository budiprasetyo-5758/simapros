import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Resend } from "https://esm.sh/resend@2.0.0";

const resend = new Resend(Deno.env.get("RESEND_API_KEY"));
const supabaseAdmin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders },
  });
}

const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { email } = await req.json();

    if (typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return json({ error: "Format email tidak valid." }, 400);
    }

    const normalizedEmail = email.toLowerCase().trim();
    const siteUrl = (req.headers.get("origin") ?? Deno.env.get("SITE_URL") ?? "https://simapros.my.id")
      .replace(/\/+$/, "");

    // generateLink keeps the reset_token in GoTrue so verifyOtp on our own page
    // validates the token and its expiry, and consumes it on first use.
    const { data: link, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
      type: "recovery",
      email: normalizedEmail,
      options: { redirectTo: `${siteUrl}/reset-password` },
    });

    if (linkError || !link?.properties?.hashed_token) {
      const notFound = linkError?.status === 404 ||
        linkError?.code === "user_not_found" ||
        /not found/i.test(linkError?.message ?? "");
      if (notFound) {
        return json({ error: "Email tidak terdaftar di sistem." }, 404);
      }
      throw linkError ?? new Error("Gagal membuat tautan reset password");
    }

    const resetUrl = `${siteUrl}/reset-password?token_hash=${encodeURIComponent(link.properties.hashed_token)}&type=recovery`;

    const { error: sendError } = await resend.emails.send({
      from: "SIMAPROS <noreply@simapros.my.id>",
      to: [normalizedEmail],
      subject: "Reset Password Akun SIMAPROS",
      html: `
        <!DOCTYPE html>
        <html>
        <body style="font-family: sans-serif; max-width: 500px; margin: 0 auto; padding: 20px;">
          <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 24px; border-radius: 12px 12px 0 0; text-align: center;">
            <h1 style="color: white; margin: 0; font-size: 22px;">Reset Password SIMAPROS</h1>
          </div>
          <div style="background: #fff; padding: 24px; border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 12px 12px;">
            <p>Halo,</p>
            <p>Kami menerima permintaan untuk mengatur ulang password akun SIMAPROS Anda (${normalizedEmail}).</p>
            <p style="text-align: center; margin: 24px 0;">
              <a href="${resetUrl}" style="display: inline-block; background: #667eea; color: #fff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: bold;">Reset Password</a>
            </p>
            <p style="color: #6b7280; font-size: 13px;">Tautan ini hanya dapat digunakan satu kali dan akan kedaluwarsa setelah batas waktunya. Jika tombol tidak berfungsi, salin dan buka alamat berikut di browser Anda:</p>
            <p style="word-break: break-all; font-size: 12px; color: #4b5563;">${resetUrl}</p>
            <p style="color: #6b7280; font-size: 13px;">Jika Anda tidak meminta reset password, abaikan email ini. Password Anda tidak akan berubah.</p>
            <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 20px 0;">
            <p style="color: #9ca3af; font-size: 12px; text-align: center;">Email otomatis dari SIMAPROS. Mohon tidak membalas email ini.</p>
          </div>
        </body>
        </html>
      `,
    });

    if (sendError) {
      throw new Error(`Resend gagal mengirim email: ${sendError.message}`);
    }

    return json({ success: true });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Unknown error";
    console.error("Error in send-password-reset:", error);
    return json({ error: msg }, 500);
  }
};

serve(handler);
