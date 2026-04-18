import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { savePendingAnalysis } from "@/lib/checkout-store";
import { getStripe } from "@/lib/stripe";
import type { AnalysisResult } from "@/types/analysis";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { analysis?: AnalysisResult };
    if (!body.analysis || typeof body.analysis !== "object") {
      return NextResponse.json({ error: "Missing analysis." }, { status: 400 });
    }

    const analysisKey = savePendingAnalysis(body.analysis);

    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
    const proto = h.get("x-forwarded-proto") ?? "http";
    const origin = `${proto}://${host}`;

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
      metadata: { analysisKey },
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
