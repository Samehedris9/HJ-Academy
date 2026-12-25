import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import type { SmtpConfig } from './config.ts';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface EmailSendResult {
  sent: boolean;
  mode: 'smtp' | 'mock' | 'unconfigured';
  messageId?: string;
}

export class Mailer {
  private readonly config: SmtpConfig;
  private transporter: Transporter | null = null;
  private mockTransport: Transporter | null = null;
  private mockMode = false;

  constructor(
    config: SmtpConfig,
    customTransport?: Transporter,
    options: { allowMock?: boolean } = {},
  ) {
    this.config = config;
    const allowMock = options.allowMock ?? true;
    if (customTransport) {
      this.mockTransport = customTransport;
      this.mockMode = true;
    } else if (config.requestedMode === 'mock') {
      if (allowMock) {
        this.mockTransport = nodemailer.createTransport({ jsonTransport: true });
        this.mockMode = true;
      }
    } else if (config.configured) {
      this.transporter = nodemailer.createTransport({
        host: config.host,
        port: config.port,
        secure: config.secure,
        auth: config.user ? { user: config.user, pass: config.pass } : undefined,
      });
    }
  }

  public isConfigured(): boolean {
    return this.mockMode || Boolean(this.transporter);
  }

  public getMode(): 'smtp' | 'mock' | 'unconfigured' {
    if (this.mockMode) return 'mock';
    if (this.transporter) return 'smtp';
    return 'unconfigured';
  }

  public async send(message: EmailMessage): Promise<EmailSendResult> {
    const active = this.mockTransport ?? this.transporter;
    if (!active) {
      return { sent: false, mode: 'unconfigured' };
    }

    const from = this.config.from || 'no-reply@hjacademy.local';
    const info = await active.sendMail({
      from,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });

    return {
      sent: true,
      mode: this.mockMode ? 'mock' : 'smtp',
      messageId: typeof info?.messageId === 'string' ? info.messageId : undefined,
    };
  }
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildAdminVerificationEmail(code: string, expiresMinutes: number): EmailMessage {
  const safeCode = escapeHtml(code);
  return {
    to: '',
    subject: 'HJ Academy — رمز التحقق من البريد الإلكتروني / Email Verification Code',
    text: [
      'HJ Academy — التحقق من بريد حساب الإدارة',
      '',
      `رمز التحقق الخاص بك هو: ${code}`,
      `ينتهي هذا الرمز خلال ${expiresMinutes} دقائق.`,
      '',
      'Your HJ Academy Admin verification code is: ' + code,
      `This code expires in ${expiresMinutes} minutes.`,
      'If you did not request this code, ignore this message.',
    ].join('\n'),
    html: `
      <div dir="rtl" style="font-family: Arial, sans-serif; color:#1c3a2c; background:#f5fbf7; padding:24px; border-radius:12px;">
        <h2 style="margin:0 0 12px; color:#24573d;">HJ Academy</h2>
        <p style="margin:0 0 12px;">رمز التحقق من البريد الإلكتروني لحساب الإدارة:</p>
        <div style="font-size:28px; font-weight:700; letter-spacing:6px; background:#ffffff; border:1px solid #d7eade; border-radius:10px; padding:12px 18px; display:inline-block; color:#24573d;" dir="ltr">${safeCode}</div>
        <p style="margin:12px 0 0; font-size:13px; color:#415e4f;">ينتهي الرمز خلال ${expiresMinutes} دقائق. لا تشارك هذا الرمز مع أي شخص.</p>
        <hr style="border:none; border-top:1px solid #d7eade; margin:20px 0;" />
        <div dir="ltr" style="font-size:13px; color:#415e4f;">
          Your HJ Academy verification code expires in ${expiresMinutes} minutes. Never share this code.
        </div>
      </div>
    `,
  };
}

export function buildPasswordResetEmail(code: string, expiresMinutes: number): EmailMessage {
  const safeCode = escapeHtml(code);
  return {
    to: '',
    subject: 'HJ Academy — رمز إعادة تعيين كلمة المرور / Password Reset Code',
    text: [
      'HJ Academy — إعادة تعيين كلمة المرور',
      '',
      `رمز إعادة تعيين كلمة المرور الخاص بك هو: ${code}`,
      `ينتهي هذا الرمز خلال ${expiresMinutes} دقائق.`,
      '',
      'Your HJ Academy password reset code is: ' + code,
      `This code expires in ${expiresMinutes} minutes.`,
      'If you did not request a password reset, you can safely ignore this email.',
    ].join('\n'),
    html: `
      <div dir="rtl" style="font-family: Arial, sans-serif; color:#1c3a2c; background:#f5fbf7; padding:24px; border-radius:12px;">
        <h2 style="margin:0 0 12px; color:#24573d;">HJ Academy</h2>
        <p style="margin:0 0 12px;">تم طلب إعادة تعيين كلمة المرور لحسابك. رمز التحقق:</p>
        <div style="font-size:28px; font-weight:700; letter-spacing:6px; background:#ffffff; border:1px solid #d7eade; border-radius:10px; padding:12px 18px; display:inline-block; color:#24573d;" dir="ltr">${safeCode}</div>
        <p style="margin:12px 0 0; font-size:13px; color:#415e4f;">ينتهي الرمز خلال ${expiresMinutes} دقائق. إذا لم تطلب إعادة التعيين يمكنك تجاهل هذه الرسالة.</p>
        <hr style="border:none; border-top:1px solid #d7eade; margin:20px 0;" />
        <div dir="ltr" style="font-size:13px; color:#415e4f;">
          A password reset was requested for your account. This code expires in ${expiresMinutes} minutes.
        </div>
      </div>
    `,
  };
}

export function buildStudentVerificationEmail(
  fullName: string,
  code: string,
  expiresMinutes: number,
): EmailMessage {
  const safeName = escapeHtml(fullName);
  const safeCode = escapeHtml(code);
  return {
    to: '',
    subject: 'HJ Academy — تأكيد البريد الإلكتروني للطالب / Verify Student Email',
    text: [
      `مرحباً ${fullName} — HJ Academy`,
      '',
      `رمز تأكيد بريدك الإلكتروني هو: ${code}`,
      `ينتهي هذا الرمز خلال ${expiresMinutes} دقائق.`,
      'ملاحظة: تأكيد البريد الإلكتروني لا يفعّل الحساب تلقائياً؛ يجب انتظار موافقة الإدارة.',
      '',
      `Hello ${fullName}, your HJ Academy verification code is: ${code}`,
      `This code expires in ${expiresMinutes} minutes.`,
      'Note: verifying your email moves your registration to Pending Approval.',
    ].join('\n'),
    html: `
      <div dir="rtl" style="font-family: Arial, sans-serif; color:#1c3a2c; background:#f5fbf7; padding:24px; border-radius:12px;">
        <h2 style="margin:0 0 12px; color:#24573d;">HJ Academy</h2>
        <p style="margin:0 0 10px;">مرحباً <strong>${safeName}</strong>،</p>
        <p style="margin:0 0 12px;">رمز تأكيد البريد الإلكتروني الخاص بتسجيلك كطالب هو:</p>
        <div style="font-size:28px; font-weight:700; letter-spacing:6px; background:#ffffff; border:1px solid #d7eade; border-radius:10px; padding:12px 18px; display:inline-block; color:#24573d;" dir="ltr">${safeCode}</div>
        <p style="margin:12px 0 0; font-size:13px; color:#415e4f;">ينتهي الرمز خلال ${expiresMinutes} دقائق. بعد التأكيد سيصبح طلبك قيد موافقة الإدارة.</p>
        <hr style="border:none; border-top:1px solid #d7eade; margin:20px 0;" />
        <div dir="ltr" style="font-size:13px; color:#415e4f;">
          Hello ${safeName}, your code expires in ${expiresMinutes} minutes. After verification your registration will remain Pending Approval.
        </div>
      </div>
    `,
  };
}

export function buildStudentApprovedEmail(fullName: string): EmailMessage {
  const safeName = escapeHtml(fullName);
  return {
    to: '',
    subject: 'HJ Academy — تمت الموافقة على حسابك / Registration Approved',
    text: [
      `مرحباً ${fullName}،`,
      'تمت الموافقة على طلب تسجيلك في أكاديمية HJ Academy وتفعيل حسابك.',
      'يمكنك الآن تسجيل الدخول عبر بوابة الأكاديمية.',
      '',
      `Hello ${fullName}, your HJ Academy student registration has been approved. You can now sign in.`,
    ].join('\n'),
    html: `
      <div dir="rtl" style="font-family: Arial, sans-serif; color:#1c3a2c; background:#f5fbf7; padding:24px; border-radius:12px;">
        <h2 style="margin:0 0 12px; color:#24573d;">HJ Academy</h2>
        <p style="margin:0 0 10px;">مرحباً <strong>${safeName}</strong>،</p>
        <p style="margin:0 0 12px;">تمت الموافقة على طلب تسجيلك وتفعيل حسابك بنجاح. يمكنك الآن تسجيل الدخول إلى بوابة الطلاب.</p>
        <hr style="border:none; border-top:1px solid #d7eade; margin:20px 0;" />
        <div dir="ltr" style="font-size:13px; color:#415e4f;">
          Your HJ Academy student registration has been approved. You can now sign in.
        </div>
      </div>
    `,
  };
}

export function buildStudentRejectedEmail(fullName: string, reason: string): EmailMessage {
  const safeName = escapeHtml(fullName);
  const safeReason = escapeHtml(reason);
  return {
    to: '',
    subject: 'HJ Academy — تحديث بخصوص طلب التسجيل / Registration Update',
    text: [
      `مرحباً ${fullName}،`,
      'نأسف لإبلاغك بأنه لم يتم قبول طلب تسجيلك في HJ Academy حالياً.',
      `السبب: ${reason}`,
      '',
      `Hello ${fullName}, your HJ Academy registration was not approved.`,
      `Reason: ${reason}`,
    ].join('\n'),
    html: `
      <div dir="rtl" style="font-family: Arial, sans-serif; color:#1c3a2c; background:#f5fbf7; padding:24px; border-radius:12px;">
        <h2 style="margin:0 0 12px; color:#24573d;">HJ Academy</h2>
        <p style="margin:0 0 10px;">مرحباً <strong>${safeName}</strong>،</p>
        <p style="margin:0 0 10px;">لم يتم قبول طلب تسجيلك حالياً للسبب التالي:</p>
        <div style="background:#fef3f2; border:1px solid #f2c8c4; color:#b42318; border-radius:10px; padding:12px 14px;">${safeReason}</div>
        <hr style="border:none; border-top:1px solid #d7eade; margin:20px 0;" />
        <div dir="ltr" style="font-size:13px; color:#415e4f;">
          Your HJ Academy registration was not approved. Reason: ${safeReason}
        </div>
      </div>
    `,
  };
}

