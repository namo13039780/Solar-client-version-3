// Password-recovery email. Uses SMTP when SMTP_HOST is configured;
// otherwise (development only) the reset link is printed to the server console.
import nodemailer from 'nodemailer';
import { HttpError } from './security.ts';

const transport = process.env.SMTP_HOST
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT ?? 587),
      secure: process.env.SMTP_SECURE === 'true',
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    })
  : null;

export const mailConfigured = !!transport;

export async function sendResetEmail(to: string, username: string, link: string) {
  const subject = 'ANIME CHESS: AWAKENING — ตั้งรหัสผ่านใหม่';
  const text = `สวัสดี ${username}\n\nเราได้รับคำขอตั้งรหัสผ่านใหม่สำหรับบัญชีของคุณ\nคลิกลิงก์นี้ภายใน 30 นาที:\n${link}\n\nหากคุณไม่ได้ขอ สามารถเพิกเฉยอีเมลนี้ได้`;
  if (!transport) {
    if (process.env.NODE_ENV === 'production') throw new HttpError(503, 'ระบบส่งอีเมลยังไม่ได้ตั้งค่า กรุณาติดต่อผู้ดูแล');
    console.log(`\n[DEV MAIL] to=${to}\n${text}\n`);
    return;
  }
  await transport.sendMail({ from: process.env.MAIL_FROM ?? 'no-reply@anime-chess.local', to, subject, text });
}
