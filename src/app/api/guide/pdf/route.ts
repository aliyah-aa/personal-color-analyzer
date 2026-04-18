import { NextResponse } from "next/server";
import { peekPendingAnalysis } from "@/lib/checkout-store";
import { buildStyleGuidePdf, styleGuidePdfBaseName } from "@/lib/pdf-guide";
import { getStripe } from "@/lib/stripe";

export async function GET(req: Request) {
  const sessionId = new URL(req.url).searchParams.get("session_id");
  if (!sessionId) {
    return NextResponse.json({ error: "Missing session." }, { status: 400 });
  }

  try {
    const stripe = getStripe();
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (session.payment_status !== "paid") {
      return NextResponse.json({ error: "Payment not completed." }, { status: 402 });
    }

    const analysisKey = session.metadata?.analysisKey;
    if (!analysisKey) {
      return NextResponse.json({ error: "Invalid session." }, { status: 400 });
    }

    const analysis = peekPendingAnalysis(analysisKey);
    if (!analysis) {
      return NextResponse.json(
        {
          error:
            "Guide data expired. Run a new analysis and unlock within 2 hours of starting checkout.",
        },
        { status: 410 },
      );
    }

    const pdf = await buildStyleGuidePdf(analysis);
    const filename = `${styleGuidePdfBaseName(analysis)}.pdf`;
    return new NextResponse(Buffer.from(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Could not generate PDF." }, { status: 500 });
  }
}
