import { NextResponse } from "next/server";
import { isStoreOpen, buildStoreHoursLabel } from "@/lib/storeHours";
import { getStoreHours } from "@/lib/actions/settings";

export async function GET() {
  const [open, config] = await Promise.all([isStoreOpen(), getStoreHours()]);
  return NextResponse.json({ open, label: buildStoreHoursLabel(config) });
}
