/**
 * Style-guide PDFs go through Stripe Checkout by default. For local testing without
 * payment, set ALLOW_UNPAID_PDF=true (server) and NEXT_PUBLIC_ALLOW_UNPAID_PDF=true
 * (client) so “Download PDF” skips checkout and opens the success/download page
 * directly.
 */
export function allowUnpaidPdf(): boolean {
  return process.env.ALLOW_UNPAID_PDF === "true";
}
