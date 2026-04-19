import { headers } from "next/headers";
import { NextResponse } from "next/server";
import {
  compactAnalysisToJson,
  compactFromAnalysisResult,
  encodeSnapshotBase64Url,
} from "@/lib/analysis-snapshot";
import { savePendingAnalysis } from "@/lib/checkout-store";
import { allowUnpaidPdf } from "@/lib/pdf-access";
import { getStripe } from "@/lib/stripe";
import type { AnalysisResult } from "@/types/analysis";

const STRIPE_METADATA_MAX = 500;

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { analysis?: AnalysisResult };
    if (!body.analysis || typeof body.analysis !== "object") {
      return NextResponse.json({ error: "Missing analysis." }, { status: 400 });
    }

    const compact = compactFromAnalysisResult(body.analysis);
    if (!compact) {
      return NextResponse.json(
        { error: "Analysis is missing skin, hair, or eye color samples needed for the PDF." },
        { status: 400 },
      );
    }

    const analysisSnapshot = compactAnalysisToJson(compact);
    if (analysisSnapshot.length > STRIPE_METADATA_MAX) {
      return NextResponse.json({ error: "Analysis payload too large for checkout." }, { status: 400 });
    }

    const analysisKey = savePendingAnalysis(body.analysis);

    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
    const proto = h.get("x-forwarded-proto") ?? "http";
    const origin = `${proto}://${host}`;

    if (allowUnpaidPdf()) {
      const snapshot = encodeSnapshotBase64Url(compact);
      const url = `${origin}/guide/success?analysis_key=${encodeURIComponent(analysisKey)}&snapshot=${encodeURIComponent(snapshot)}`;
      return NextResponse.json({ url });
    }

    const stripe = getStripe();
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      line_items: [
        {
          price_data: {
            currency: "gbp",
            product_data: {
              name: "Personal Color Edit (PDF)",
              description:
                "Luxury personalized PDF style guide: your season, wardrobe palette, makeup notes, and colors to set aside.",
            },
            unit_amount: 300,
          },
          quantity: 1,
        },
      ],
      metadata: { analysisKey, analysisSnapshot },
      success_url: `${origin}/guide/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/#upload`,
    });

    if (!session.url) {
      return NextResponse.json({ error: "No checkout URL." }, { status: 500 });
    }

    return NextResponse.json({ url: session.url });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Checkout failed." }, { status: 500 });
  }
}
