import { NextResponse } from "next/server";

let cached = null;
let cacheTime = 0;
const CACHE_TTL = 5 * 60 * 1000;

export async function GET() {
  const now = Date.now();

  if (cached && now - cacheTime < CACHE_TTL) {
    return NextResponse.json({ ...cached, cached: true });
  }

  try {
    const res = await fetch("https://stake.solblaze.org/api/v1/stats", {
      headers: { Accept: "application/json" },
      next: { revalidate: 300 },
    });

    if (!res.ok) throw new Error(`BlazeStake API returned ${res.status}`);

    const data = await res.json();

    let apy = null;
    if (data?.apy) {
      // BlazeStake may return as decimal or percentage depending on version
      apy = data.apy > 1 ? data.apy : data.apy * 100;
    }

    if (!apy || apy <= 0 || apy > 50) {
      throw new Error(`Invalid APY: ${JSON.stringify(data)}`);
    }

    const result = {
      pool: "blazestake",
      name: "BlazeStake",
      token: "bSOL",
      apy: +apy.toFixed(4),
      totalStaked: data?.total_sol_staked || null,
      validators: data?.validator_count || null,
      status: "active",
      source: "blazestake_api",
      timestamp: new Date().toISOString(),
      cached: false,
    };

    cached = result;
    cacheTime = now;

    return NextResponse.json(result);
  } catch (error) {
    console.error("BlazeStake fetch error:", error.message);

    if (cached) {
      return NextResponse.json({ ...cached, cached: true, stale: true });
    }

    return NextResponse.json(
      {
        pool: "blazestake",
        status: "unreachable",
        error: error.message,
        timestamp: new Date().toISOString(),
      },
      { status: 502 }
    );
  }
}
