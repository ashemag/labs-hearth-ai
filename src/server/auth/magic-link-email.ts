import { Resend } from "resend";

function signInHtml(origin: string, actionLink: string) {
  const href = actionLink.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
  </head>
  <body style="margin: 0; padding: 0; background-color: #ffffff; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 480px; margin: 0 auto; padding: 48px 24px;">
      <tr>
        <td align="center" style="padding-bottom: 32px;">
          <img src="${origin}/brand/logo_square_new.png" alt="Hearth" width="40" height="40" style="display: block;">
        </td>
      </tr>
      <tr>
        <td style="padding-bottom: 24px;">
          <h1 style="margin: 0; font-size: 24px; font-weight: 500; color: #1a1a2e; text-align: center;">
            Sign in to Hearth
          </h1>
        </td>
      </tr>
      <tr>
        <td style="padding-bottom: 32px;">
          <p style="margin: 0; font-size: 15px; line-height: 1.6; color: #666; text-align: center;">
            Click the button below to sign in. This link can only be used once.
          </p>
        </td>
      </tr>
      <tr>
        <td align="center" style="padding-bottom: 32px;">
          <a href="${href}" style="display: inline-block; padding: 14px 32px; background-color: #1a1a2e; color: #ffffff; text-decoration: none; font-size: 15px; font-weight: 500; border-radius: 8px;">
            Sign in
          </a>
        </td>
      </tr>
      <tr>
        <td style="padding-bottom: 24px;">
          <p style="margin: 0; font-size: 13px; line-height: 1.6; color: #999; text-align: center;">
            If you didn't request this email, you can safely ignore it.
          </p>
        </td>
      </tr>
      <tr>
        <td style="border-top: 1px solid #eee; padding-top: 24px;">
          <p style="margin: 0; font-size: 12px; color: #999; text-align: center;">
            Hearth · Relational Intelligence
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export async function sendSignInEmail(email: string, origin: string, actionLink: string) {
  const resend = new Resend(process.env.RESEND_API_KEY);
  const { error } = await resend.emails.send({
    from: "Hearth Labs <noreply@hearth.ai>",
    to: email,
    subject: "Sign in to Hearth",
    html: signInHtml(origin, actionLink),
    text: `Sign in to Hearth using this one-time link: ${actionLink}\n\nIf you didn't request this email, ignore it.`,
  });
  if (error) throw new Error("Email delivery failed");
}
