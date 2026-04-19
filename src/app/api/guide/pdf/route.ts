import { NextResponse } from "next/server";

/** pdf-lib + Buffer snapshot decode require Node (not Edge). */
export const runtime = "nodejs";
import {
  analysisFromCompact,
  compactAnalysisFromJson,
  decodeSnapshotBase64Url,
} from "@/lib/analysis-snapshot";
import { peekPendingAnalysis } from "@/lib/checkout-store";
import { allowUnpaidPdf } from "@/lib/pdf-access";
import { buildStyleGuidePdf, styleGuidePdfFilename } from "@/lib/pdf-guide";
import { getStripe } from "@/lib/stripe";
import type { AnalysisResult } from "@/types/analysis";

/** Prefer ASCII `filename` plus RFC 5987 `filename*` so browsers save as `.pdf`, not `.json` or extensionless. */
function contentDispositionAttachment(filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7E]/g, "_");
  const star = encodeURIComponent(filename);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${star}`;
}

async function pdfResponseForAnalysis(analysis: AnalysisResult) {
  const pdf = await buildStyleGuidePdf(analysis);
  const filename = styleGuidePdfFilename(analysis);
  return new NextResponse(Buffer.from(pdf), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": contentDispositionAttachment(filename),
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const sessionId = url.searchParams.get("session_id");
  const analysisKeyParam = url.searchParams.get("analysis_key");
  const snapshotParam = url.searchParams.get("snapshot");

  try {
    if (snapshotParam) {
      const compact = decodeSnapshotBase64Url(snapshotParam);
      if (compact) {
        return await pdfResponseForAnalysis(analysisFromCompact(compact));
      }
      return NextResponse.json({ error: "Invalid or corrupted guide link." }, { status: 400 });
    }

    if (allowUnpaidPdf() && analysisKeyParam) {
      const analysis = peekPendingAnalysis(analysisKeyParam);
      if (analysis) {
        return await pdfResponseForAnalysis(analysis);
      }
      return NextResponse.json(
        {
          error:
            "Could not load this guide on the server (common after deploy or on cloud hosting). Run a new analysis and unlock the PDF again, or use the download link from your latest session.",
        },
        { status: 410 },
      );
    }

    if (!sessionId) {
      return NextResponse.json({ error: "Missing session." }, { status: 400 });
    }

    if (!process.env.STRIPE_SECRET_KEY?.trim()) {
      return NextResponse.json(
        {
          error:
            "Paid PDF download requires STRIPE_SECRET_KEY. For local testing without Stripe, set ALLOW_UNPAID_PDF=true and NEXT_PUBLIC_ALLOW_UNPAID_PDF=true, then run a new analysis.",
        },
        { status: 503 },
      );
    }

    const stripe = getStripe();
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (session.payment_status !== "paid") {
      return NextResponse.json({ error: "Payment not completed." }, { status: 402 });
    }

    const snapRaw = session.metadata?.analysisSnapshot;
    if (snapRaw) {
      const compact = compactAnalysisFromJson(snapRaw);
      if (compact) {
        return await pdfResponseForAnalysis(analysisFromCompact(compact));
      }
    }

    const analysisKey = session.metadata?.analysisKey;
    if (analysisKey) {
      const analysis = peekPendingAnalysis(analysisKey);
      if (analysis) {
        return await pdfResponseForAnalysis(analysis);
      }
    }

    return NextResponse.json(
      {
        error:
          "Could not retrieve your guide from this payment session. Contact support with your receipt, or run a new analysis and purchase again.",
      },
      { status: 410 },
    );
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Could not generate PDF." }, { status: 500 });
  }
}
