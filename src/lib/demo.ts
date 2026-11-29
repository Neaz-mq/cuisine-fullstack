/**
 * src/lib/demo.ts
 *
 * This site is a portfolio demo, so clients may edit and delete freely.
 * Only the things that would lock OTHER testers out, or send real email,
 * are blocked for demo accounts. Demo accounts are recognised by email
 * domain — no database column or migration needed.
 * Edge-safe: no database or Node-only imports (proxy.ts runs on the edge).
 */
export const DEMO_EMAIL_DOMAIN = "@demo.cuisinefood.app";

export const DEMO_BLOCKED_MESSAGE =
  "Demo account: this action is disabled in the demo. Please contact the owner.";

export function isDemoEmail(email?: string | null): boolean {
  return !!email && email.toLowerCase().endsWith(DEMO_EMAIL_DOMAIN);
}

/** Writes under these paths are blocked: they would lock other testers out. */
const CREDENTIAL_PREFIXES = [
  "/api/account/password",
  "/api/account/profile",
  "/api/account/avatar",
  "/api/account/preferences",
];

/** Writes that send real emails to real people. */
const EMAIL_SENDING = [
  /^\/api\/admin\/marketing\/broadcast$/,
  /^\/api\/admin\/reviews\/[^/]+\/reply$/,
  /^\/api\/admin\/inventory\/[^/]+\/order$/,
];

/**
 * True when a demo account must NOT be allowed to make this request.
 * Reads (GET/HEAD/OPTIONS) always pass.
 */
export function isDemoBlockedRequest(method: string, pathname: string): boolean {
  const m = method.toUpperCase();
  if (m === "GET" || m === "HEAD" || m === "OPTIONS") return false;

  if (CREDENTIAL_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return true;
  if (EMAIL_SENDING.some((re) => re.test(pathname))) return true;
  return false;
}

export function demoBlockedBody() {
  return { error: DEMO_BLOCKED_MESSAGE, code: "DEMO_BLOCKED" };
}

// >>> CHANGED (১/১): ডেমো ডিপ্লয়মেন্টে "অন্য মানুষকে" ইমেইল পাঠানো বন্ধ।
//
// This site is a portfolio demo and never serves real customers, but its
// database holds sample orders, suppliers and riders. Without a guard, a
// tester changing an order's status (or placing a supplier order) would
// email whoever sits behind those sample rows.
//
// Set DEMO_MODE=true on the demo deployment (Vercel) ONLY — not in your
// local .env, so emails keep working while you develop. The flag is not a
// secret. Server-side only (read in lib/send-email.ts).
export function isDemoMode(): boolean {
  return process.env.DEMO_MODE === "true";
}

/**
 * Email tags that would reach someone OTHER than the person acting.
 * Emails that go to the person who just did something — password-reset,
 * login-code, order-confirmation — are NOT listed, so testers still get them.
 * A tag matches exactly or as a prefix before ":" (order-status:DELIVERED).
 */
const DEMO_SKIPPED_EMAIL_TAGS = [
  "order-status", // → the order's customer
  "supplier-order", // → a supplier
  "rider-earnings-summary", // → riders (daily cron, no demo user involved)
];

export function shouldSkipEmailInDemo(tag: string): boolean {
  if (!isDemoMode()) return false;
  return DEMO_SKIPPED_EMAIL_TAGS.some((t) => tag === t || tag.startsWith(`${t}:`));
}