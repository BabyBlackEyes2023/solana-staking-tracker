import { NextResponse } from "next/server";

let cached = null;
let cacheTime = 0;
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

export async function GET() {
  const now = Date.now();

  if (cached && now - cacheTime < CACHE_TTL) {
    return NextResponse.json({ ...cached, cached: true });
  }

  try {
    // Marinade's public APY endpoint
    const res = await fetch("https://api.marinade.finance/msol/apy/1y", {
      headers: { Accept: "application/json" },
      next: { revalidate: 300 },
    });

    if (!res.ok) throw new Error(`Marinade API returned ${res.status}`);

    const data = await res.json();

    // Marinade returns APY as a decimal (e.g., 0.0845 = 8.45%)
    let apy = null;
    if (typeof data === "number") {
      apy = data * 100;
    } else if (data?.apy) {
      apy = data.apy * 100;
    } else if (data?.value) {
      apy = data.value * 100;
    }

    if (!apy || apy <= 0 || apy > 50) {
      throw new Error(`Invalid APY value: ${JSON.stringify(data)}`);
    }

    const result = {
      pool: "marinade",
      name: "Marinade Finance",
      token: "mSOL",
      apy: +apy.toFixed(4),
      status: "active",
      source: "marinade_api",
      timestamp: new Date().toISOString(),
      cached: false,
    };

    cached = result;
    cacheTime = now;

    return NextResponse.json(result);
  } catch (error) {
    console.error("Marinade fetch error:", error.message);

    if (cached) {
      return NextResponse.json({ ...cached, cached: true, stale: true });
    }

    return NextResponse.json(
      {
        pool: "marinade",
        status: "unreachable",
        error: error.message,
        timestamp: new Date().toISOString(),
      },
      { status: 502 }
    );
  }
}
