import { NextResponse } from "next/server";

let cached = null;
let cacheTime = 0;
const CACHE_TTL = 15 * 60 * 1000; // 15 minutes — validator data changes slowly

export async function GET() {
  const now = Date.now();

  if (cached && now - cacheTime < CACHE_TTL) {
    return NextResponse.json({ ...cached, cached: true });
  }

  try {
    // Helius is a native validator — no liquid staking API
    // We fetch the Solana network staking APY from StakeWiz or validators.app
    // then subtract the validator commission (Helius charges 5%)

    const res = await fetch(
      "https://api.stakewiz.com/global_stats",
      {
        headers: { Accept: "application/json" },
        next: { revalidate: 900 },
      }
    );

    let networkApy = null;

    if (res.ok) {
      const data = await res.json();
      // StakeWiz returns network APY
      if (data?.network_apy) {
        networkApy = typeof data.network_apy === "number"
          ? (data.network_apy > 1 ? data.network_apy : data.network_apy * 100)
          : null;
      } else if (data?.apy) {
        networkApy = typeof data.apy === "number"
          ? (data.apy > 1 ? data.apy : data.apy * 100)
          : null;
      }
    }

    // Fallback: try Solana Beach / validators.app
    if (!networkApy) {
      try {
        const res2 = await fetch("https://www.validators.app/api/v1/ping", {
          next: { revalidate: 900 },
        });
        // If reachable, use typical Solana staking APY estimate
        if (res2.ok) {
          networkApy = 7.2; // Conservative fallback based on typical network yield
        }
      } catch {
        networkApy = 7.2; // Hard fallback
      }
    }

    const HELIUS_COMMISSION = 5; // 5% commission
    const effectiveApy = networkApy * (1 - HELIUS_COMMISSION / 100);

    const result = {
      pool: "helius",
      name: "Helius Validator",
      type: "native_stake",
      networkApy: +networkApy.toFixed(4),
      commission: HELIUS_COMMISSION,
      apy: +effectiveApy.toFixed(4),
      status: "active",
      source: networkApy === 7.2 ? "fallback_estimate" : "stakewiz_api",
      note: "Native validator staking. APY = network rate minus 5% commission.",
      timestamp: new Date().toISOString(),
      cached: false,
    };

    cached = result;
    cacheTime = now;

    return NextResponse.json(result);
  } catch (error) {
    console.error("Helius/network APY fetch error:", error.message);

    if (cached) {
      return NextResponse.json({ ...cached, cached: true, stale: true });
    }

    // Hard fallback — Solana native staking is ~7.2% after 5% commission = ~6.84%
    return NextResponse.json({
      pool: "helius",
      name: "Helius Validator",
      apy: 6.84,
      commission: 5,
      status: "estimate",
      source: "hardcoded_fallback",
      note: "Could not reach any validator API. Using conservative estimate.",
      timestamp: new Date().toISOString(),
    });
  }
}
