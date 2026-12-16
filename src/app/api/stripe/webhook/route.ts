import { NextResponse, type NextRequest } from "next/server";
import { handleEvent, stripe } from "@/lib/billing";

const BAD_REQUEST = 400;
const UNAVAILABLE = 503;
const SERVER_ERROR = 500;

/** Stripe calls this for checkout and subscription changes. The signature proves the call came from Stripe. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const api = stripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!api || !secret) return NextResponse.json({ error: "Billing is not set up" }, { status: UNAVAILABLE });
  const signature = request.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "Missing signature" }, { status: BAD_REQUEST });
  const body = await request.text();
  const event = (() => {
    try {
      return api.webhooks.constructEvent(body, signature, secret);
    } catch {
      return undefined;
    }
  })();
  if (!event) return NextResponse.json({ error: "Bad signature" }, { status: BAD_REQUEST });
  try {
    const handled = await handleEvent(api, event);
    return NextResponse.json({ received: true, handled });
  } catch (error) {
    console.error(`[billing] ${event.type} ${event.id} failed: ${error instanceof Error ? error.message : String(error)}`);
    return NextResponse.json({ error: "Could not handle the event" }, { status: SERVER_ERROR });
  }
}
