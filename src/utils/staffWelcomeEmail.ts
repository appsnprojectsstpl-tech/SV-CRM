/**
 * SV CRM - Pure Staff Welcome & Login-Ready Notification Builder
 * Zero passwords are ever placed into welcome emails.
 */

import { User } from '../types/crm';

export const DEFAULT_CRM_PORTAL_URL =
  'https://ais-pre-qnlacx7kmrwfdvmuwx4xfg-1001637382493.asia-southeast1.run.app';

export type StaffOnboardingMode = 'email_setup_link' | 'manual_handover';

export interface StaffWelcomeEmailContent {
  to: string[];
  subject: string;
  text: string;
  html: string;
  bodyPreview: string;
  signInUrl: string;
}

function escapeHtml(input: unknown): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function resolveCrmSignInUrl(explicitUrl?: string): string {
  const candidate = String(
    explicitUrl ||
      (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '') ||
      DEFAULT_CRM_PORTAL_URL
  )
    .trim()
    .replace(/\/+$/, '');
  return candidate || DEFAULT_CRM_PORTAL_URL;
}

export function buildStaffWelcomeEmailContent(
  user: Pick<User, 'Name' | 'Email' | 'Username' | 'UserRoleName' | 'ProfileName' | 'Department'>,
  options: {
    appUrl?: string;
    createdByName?: string;
    onboardingMode?: StaffOnboardingMode;
  } = {}
): StaffWelcomeEmailContent {
  const recipientEmail = String(user.Email || user.Username || '').trim().toLowerCase();
  const fullName = String(user.Name || 'Team Member').trim() || 'Team Member';
  const roleName = String(user.UserRoleName || 'Counsellor').trim() || 'Counsellor';
  const profileName = String(user.ProfileName || roleName).trim() || roleName;
  const department = String(user.Department || 'Admissions & Sales').trim();
  const signInUrl = resolveCrmSignInUrl(options.appUrl);
  const onboardingMode: StaffOnboardingMode = options.onboardingMode || 'email_setup_link';
  const actorNote = options.createdByName ? ` by ${options.createdByName}` : '';

  const subject = `Welcome to SV CRM — Your ${roleName} Account is Active`;

  const stepsLines =
    onboardingMode === 'email_setup_link'
      ? [
          'How to Set Your Password & Sign In:',
          `1. Check your inbox (and spam folder) for the "Reset your password for SV CRM" email to choose your own password in one click.`,
          `   (Or open ${signInUrl}, click "Forgot password?", and enter ${recipientEmail} anytime to get a fresh link.)`,
          `2. Sign in at ${signInUrl} with your Login Email (${recipientEmail}) and your new password.`,
        ]
      : [
          'How to Sign In:',
          `1. Open ${signInUrl}`,
          `2. Enter your Login Email (${recipientEmail}) on the Staff Sign In tab.`,
          '3. Enter the initial password shared with you by your SV CRM Administrator.',
          '   (For security reasons, passwords are never sent inside welcome emails.)',
          '4. You can update your password anytime after signing in from your profile menu.',
        ];

  const text = [
    `Hello ${fullName},`,
    '',
    `Your SV Professionals CRM staff account has been activated${actorNote} and is ready to sign in.`,
    '',
    `Login Email: ${recipientEmail}`,
    `Assigned Role: ${roleName}`,
    `Profile: ${profileName}`,
    `Department: ${department}`,
    `Sign-In Portal: ${signInUrl}`,
    '',
    ...stepsLines,
    '',
    'Regards,',
    'SV Professionals India · CRM Administration',
  ].join('\n');

  const safeName = escapeHtml(fullName);
  const safeEmail = escapeHtml(recipientEmail);
  const safeRole = escapeHtml(roleName);
  const safeProfile = escapeHtml(profileName);
  const safeDept = escapeHtml(department);
  const safeUrl = escapeHtml(signInUrl);
  const safeActor = options.createdByName ? ` by <strong>${escapeHtml(options.createdByName)}</strong>` : '';

  const guidanceBoxHtml =
    onboardingMode === 'email_setup_link'
      ? `
        <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:12px 14px;font-size:12px;color:#1e3a8a;">
          <strong>Set Your Own Password:</strong> A separate secure password-setup link has been sent to <strong>${safeEmail}</strong> (check Spam/Promotions if not in Inbox). Click that link to create your password directly—no admin password handover required. You can also click <strong>Forgot password?</strong> on the sign-in screen anytime.
        </div>
      `
      : `
        <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:12px 14px;font-size:12px;color:#1e3a8a;">
          <strong>Password Security Notice:</strong> For security reasons, your initial password is not included in this email. Please use the initial password provided by your SV CRM Administrator, or click <strong>Forgot password?</strong> on the sign-in screen to set your own password directly.
        </div>
      `;

  const html = `
    <div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;max-width:620px;margin:0 auto;border:1px solid #d8dde6;border-radius:10px;overflow:hidden;background:#ffffff;color:#0f172a;">
      <div style="background:#0b2545;color:#ffffff;padding:20px 24px;">
        <div style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#93c5fd;font-weight:700;">SV CRM · SV Professionals India</div>
        <div style="font-size:18px;font-weight:700;margin-top:6px;">Your Staff Account Is Active</div>
      </div>
      <div style="padding:24px;font-size:14px;line-height:1.6;">
        <p style="margin:0 0 14px 0;">Hello <strong>${safeName}</strong>,</p>
        <p style="margin:0 0 16px 0;color:#334155;">
          Your SV Professionals CRM account has been created and activated${safeActor}. You can set your password and sign in using your assigned staff role.
        </p>

        <table style="width:100%;border-collapse:collapse;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;margin-bottom:18px;font-size:13px;">
          <tr>
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;width:150px;">Login Email</td>
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-family:monospace;font-weight:700;color:#0f172a;">${safeEmail}</td>
          </tr>
          <tr>
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;">Assigned Role</td>
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;font-weight:700;color:#1e5bc6;">${safeRole}</td>
          </tr>
          <tr>
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;">Profile</td>
            <td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#0f172a;">${safeProfile}</td>
          </tr>
          <tr>
            <td style="padding:10px 14px;color:#64748b;">Department</td>
            <td style="padding:10px 14px;color:#0f172a;">${safeDept}</td>
          </tr>
        </table>

        <div style="margin:20px 0;">
          <a href="${safeUrl}" style="display:inline-block;background:#1e5bc6;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;padding:11px 20px;border-radius:7px;">
            Open SV CRM Sign-In Portal
          </a>
        </div>

        ${guidanceBoxHtml}
      </div>
      <div style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:12px 24px;font-size:11px;color:#64748b;">
        Sent automatically by SV CRM User Management · ${safeUrl}
      </div>
    </div>
  `.trim();

  const bodyPreview =
    onboardingMode === 'email_setup_link'
      ? `Welcome & self-service password setup instructions sent to ${fullName} (${recipientEmail}) · Role: ${roleName}.`
      : `Welcome & account activation notice sent to ${fullName} (${recipientEmail}) · Role: ${roleName}.`;

  return {
    to: recipientEmail ? [recipientEmail] : [],
    subject,
    text,
    html,
    bodyPreview,
    signInUrl,
  };
}
