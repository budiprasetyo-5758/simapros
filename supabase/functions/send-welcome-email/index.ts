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
    const { email, name, password } = await req.json();

    if (!email || typeof email !== "string") {
      return json({ error: "Email diperlukan" }, 400);
    }

    const normalizedEmail = email.toLowerCase().trim();
    if (!normalizedEmail.endsWith("@gmail.com")) {
      return json({ error: "Hanya email @gmail.com yang diizinkan." }, 400);
    }
    const userName = typeof name === "string" && name.trim() ? name.trim() : "User";

    let created = false;
    if (typeof password === "string" && password) {
      const { error: createError } = await supabaseAdmin.auth.admin.createUser({
        email: normalizedEmail,
        password,
        email_confirm: false,
        user_metadata: { name: userName },
      });
      if (createError) {
        const exists = createError.code === "email_exists" ||
          createError.code === "user_already_exists";
        if (!exists) return json({ error: createError.message }, 400);
      } else {
        created = true;
      }
    }

    // Signup link confirms the email and keeps the password set at registration.
    // magiclink would clear that password for unconfirmed users.
    // Origin comes from the browser, so the link points at whichever site the
    // user signed up from (localhost, Vercel preview, or production).
    const siteUrl = (req.headers.get("origin") ?? Deno.env.get("SITE_URL") ?? "https://simapros.my.id")
      .replace(/\/+$/, "");
    const { data: link, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
      type: "signup",
      email: normalizedEmail,
      // Ignored because the user exists; empty so a missing user is rejected, not created.
      password: "",
      options: { redirectTo: siteUrl },
    });

    const actionLink = link?.properties?.action_link;
    if (linkError || !actionLink) {
      if (linkError?.code === "email_exists") {
        return json({ error: "Email sudah terdaftar dan terverifikasi. Silakan masuk." }, 409);
      }
      if (!created) {
        return json({ error: "Email belum terdaftar atau sudah terverifikasi." }, 400);
      }
      throw linkError ?? new Error("Gagal membuat link verifikasi");
    }

    // Verify on our own page with the hashed token. Supabase's hosted /verify
    // link only redirects to allowlisted URLs and silently falls back to the
    // project Site URL otherwise, which is why it worked locally but not in
    // production. verifyOtp needs no redirect allowlist.
    const hashedToken = link?.properties?.hashed_token;
    const verifyUrl = hashedToken
      ? `${siteUrl}/auth/confirm?token_hash=${encodeURIComponent(hashedToken)}&type=signup`
      : actionLink;

    const { error: sendError } = await resend.emails.send({
      from: "SIMAPROS <noreply@simapros.my.id>",
      to: [normalizedEmail],
      subject: "🎉 Selamat Datang di SIMAPROS!",
      html: `
        <!DOCTYPE html>
        <html>
        <body style="font-family: sans-serif; max-width: 500px; margin: 0 auto; padding: 20px;">
          <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 24px; border-radius: 12px 12px 0 0; text-align: center;">
            <h1 style="color: white; margin: 0; font-size: 22px;">Selamat Datang di SIMAPROS!</h1>
          </div>
          <div style="background: #fff; padding: 24px; border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 12px 12px;">
            <p>Halo <strong>${userName}</strong>,</p>
            <p>Terima kasih telah mendaftar di <strong>SIMAPROS</strong> (Sistem Manajemen Proyek Strategis).</p>
            <p>Klik tombol di bawah ini untuk memverifikasi email dan langsung masuk ke akun Anda:</p>
            <p style="text-align: center; margin: 24px 0;">
              <a href="${verifyUrl}" style="display: inline-block; background: #667eea; color: #fff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: bold;">Verifikasi &amp; Masuk</a>
            </p>
            <p style="color: #6b7280; font-size: 13px;">Link berlaku layaknya login sekali pakai. Jika Anda tidak merasa mendaftar, abaikan email ini.</p>
            <p>Dengan SIMAPROS, Anda dapat:</p>
            <ul style="color: #4b5563; font-size: 14px; line-height: 1.8;">
              <li>📋 Mengajukan dan mengelola proyek strategis</li>
              <li>📊 Memantau progres dengan Gantt Chart</li>
              <li>🤖 Mendapatkan evaluasi AI (Monev)</li>
              <li>🔔 Menerima notifikasi & reminder otomatis</li>
            </ul>
            <p style="color: #6b7280; font-size: 14px;">Langkah selanjutnya: lengkapi profil Anda dan mulai kelola proyek!</p>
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
    console.error("Error in send-welcome-email:", error);
    return json({ error: msg }, 500);
  }
};

serve(handler);
