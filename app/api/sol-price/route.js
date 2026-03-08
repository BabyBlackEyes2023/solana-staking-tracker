import { NextResponse } from "next/server";

// Cache price for 60 seconds to avoid rate limits
let cachedPrice = null;
let cacheTime = 0;
const CACHE_TTL = 60 * 1000; // 60 seconds

export async function GET() {
  const now = Date.now();

  // Return cached if fresh
  if (cachedPrice && now - cacheTime < CACHE_TTL) {
    return NextResponse.json({
      ...cachedPrice,
      cached: true,
      cacheAge: Math.round((now - cacheTime) / 1000),
    });
  }

  try {
    const apiKey = process.env.COINGECKO_API_KEY;
    const headers = { Accept: "application/json" };
    if (apiKey) {
      headers["x-cg-pro-api-key"] = apiKey;
    }

    const res = await fetch(
      "https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd&include_24hr_change=true&include_24hr_vol=true&include_market_cap=true",
      { headers, next: { revalidate: 60 } }
    );

    if (!res.ok) {
      throw new Error(`CoinGecko returned ${res.status}`);
    }

    const data = await res.json();
    const sol = data?.solana;

    if (!sol?.usd) {
      throw new Error("No price data in response");
    }

    const result = {
      price: sol.usd,
      change24h: sol.usd_24h_change || null,
      volume24h: sol.usd_24h_vol || null,
      marketCap: sol.usd_market_cap || null,
      source: "coingecko",
      timestamp: new Date().toISOString(),
      cached: false,
    };

    // Update cache
    cachedPrice = result;
    cacheTime = now;

    return NextResponse.json(result);
  } catch (error) {
    console.error("SOL price fetch error:", error.message);

    // Return stale cache if available
    if (cachedPrice) {
      return NextResponse.json({
        ...cachedPrice,
        cached: true,
        stale: true,
        error: error.message,
      });
    }

    return NextResponse.json(
      {
        error: "Failed to fetch SOL price",
        detail: error.message,
        source: "error",
        timestamp: new Date().toISOString(),
      },
      { status: 502 }
    );
  }
}
