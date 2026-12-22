import { NextResponse } from "next/server";
import { getStore } from "@/lib/singleton";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      businessId?: string;
      greeting?: string;
      ownerPhone?: string;
    };
    if (!body.businessId) {
      return NextResponse.json({ ok: false, error: "businessId is required" }, { status: 400 });
    }
    const store = getStore();
    const updated = store.setActiveBusiness(body.businessId, {
      ...(body.greeting ? { greeting: body.greeting } : {}),
      ...(body.ownerPhone ? { ownerPhone: body.ownerPhone } : {})
    });
    return NextResponse.json({
      ok: true,
      activeBusiness: updated,
      dashboard: store.getDashboardSnapshot()
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 400 }
    );
  }
}
