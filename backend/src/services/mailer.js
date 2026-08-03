import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

/**
 * Mail transport.
 *
 * With SMTP configured (Gmail app password, SendGrid, Mailgun, …) messages go
 * out for real. Without it — local development, a fresh clone — nothing is
 * sent and the message is printed to the console instead, so the password
 * reset flow stays usable without anyone having to set up an inbox first.
 */
let transporter = null;

if (env.smtp.host && env.smtp.user && env.smtp.pass) {
  transporter = nodemailer.createTransport({
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.port === 465,
    auth: { user: env.smtp.user, pass: env.smtp.pass },
  });
}

export const mailerEnabled = Boolean(transporter);

async function send({ to, subject, text, html }) {
  if (!transporter) {
    console.log('\n──────── EMAIL (no SMTP configured — printing instead) ────────');
    console.log(`To      : ${to}`);
    console.log(`Subject : ${subject}`);
    console.log(`\n${text}`);
    console.log('───────────────────────────────────────────────────────────────\n');
    return { delivered: false };
  }

  await transporter.sendMail({ from: env.smtp.from, to, subject, text, html });
  return { delivered: true };
}

/** Bilingual reset email — the recipient may read either language. */
export function sendPasswordResetEmail({ to, fullName, resetUrl, expiresInMinutes }) {
  const subject = 'إعادة تعيين كلمة المرور · Reset your password';

  const text = [
    `مرحباً ${fullName}،`,
    '',
    'وصلنا طلب لإعادة تعيين كلمة المرور الخاصة بحسابك.',
    'افتح الرابط التالي لتعيين كلمة مرور جديدة:',
    '',
    resetUrl,
    '',
    `الرابط صالح لمدة ${expiresInMinutes} دقيقة ويُستخدم مرة واحدة فقط.`,
    'إذا لم تطلب ذلك، تجاهل هذه الرسالة — لن يتغير شيء.',
    '',
    '───────────────',
    '',
    `Hi ${fullName},`,
    '',
    'We received a request to reset your password.',
    'Open the link below to choose a new one:',
    '',
    resetUrl,
    '',
    `The link is valid for ${expiresInMinutes} minutes and can be used once.`,
    'If you did not request this, ignore this email — nothing will change.',
  ].join('\n');

  const html = `
  <div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;background:#f6f7f9;padding:32px">
    <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:14px;overflow:hidden;
                border:1px solid #e5e7eb">
      <div style="background:#111318;padding:24px 28px">
        <div style="color:#C9A227;font-size:20px;font-weight:800">Barber System</div>
        <div style="color:#9CA3AF;font-size:12px;margin-top:2px">نظام إدارة الصالونات</div>
      </div>

      <div style="padding:28px" dir="rtl">
        <p style="margin:0 0 8px;font-size:16px;font-weight:700;color:#111318">مرحباً ${fullName}،</p>
        <p style="margin:0 0 20px;font-size:14px;color:#4b5563;line-height:1.7">
          وصلنا طلب لإعادة تعيين كلمة المرور الخاصة بحسابك. اضغط الزر بالأسفل لتعيين كلمة مرور جديدة.
        </p>
        <a href="${resetUrl}"
           style="display:inline-block;background:#C9A227;color:#111318;text-decoration:none;
                  font-weight:700;font-size:14px;padding:12px 28px;border-radius:8px">
          تعيين كلمة مرور جديدة
        </a>
        <p style="margin:20px 0 0;font-size:12px;color:#6b7280;line-height:1.7">
          الرابط صالح لمدة ${expiresInMinutes} دقيقة ويُستخدم مرة واحدة فقط.<br>
          إذا لم تطلب ذلك، تجاهل هذه الرسالة — لن يتغير شيء في حسابك.
        </p>
      </div>

      <div style="padding:20px 28px;border-top:1px solid #e5e7eb" dir="ltr">
        <p style="margin:0 0 6px;font-size:13px;color:#4b5563">
          Hi ${fullName}, we received a request to reset your password.
        </p>
        <p style="margin:0;font-size:12px;color:#9CA3AF;word-break:break-all">
          ${resetUrl}
        </p>
      </div>
    </div>
  </div>`;

  return send({ to, subject, text, html });
}
