import { NextResponse } from "next/server";

// ═══════════════════════════════════════════════════════════════
// CRON: Runs every 6 hours via Vercel cron
// Checks all pool health + sends Telegram alert if issues found
// ═══════════════════════════════════════════════════════════════

async function sendTelegramAlert(message) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  if (!token || !chatId) {
    console.log("Telegram not configured, skipping alert");
    return false;
  }

  try {
    const res = await fetch(
      `https://api.telegram.org/bot${token}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: message,
          parse_mode: "HTML",
        }),
      }
    );
    return res.ok;
  } catch (err) {
    console.error("Telegram send failed:", err.message);
    return false;
  }
}

async function checkPool(url) {
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return { status: "error", code: res.status };
    const data = await res.json();
    return data;
  } catch (err) {
    return { status: "error", error: err.message };
  }
}

export async function GET(request) {
  // Verify cron secret in production
  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;

  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    // Allow in development or if no secret set
    if (process.env.NODE_ENV === "production" && cronSecret) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const baseUrl =
    process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : "http://localhost:3000";

  const results = {
    timestamp: new Date().toISOString(),
    pools: {},
    alerts: [],
  };

  // Check SOL price
  const priceData = await checkPool(`${baseUrl}/api/sol-price`);
  results.solPrice = priceData?.price || null;

  // Check each pool
  const poolEndpoints = [
    { id: "marinade", url: `${baseUrl}/api/pools/marinade` },
    { id: "blazestake", url: `${baseUrl}/api/pools/blazestake` },
    { id: "helius", url: `${baseUrl}/api/pools/helius` },
  ];

  for (const pool of poolEndpoints) {
    const data = await checkPool(pool.url);
    results.pools[pool.id] = data;

    // Flag issues
    if (data.status === "error" || data.status === "unreachable") {
      results.alerts.push({
        pool: pool.id,
        severity: "warning",
        message: `${pool.id} pool API unreachable`,
      });
    } else if (data.apy && data.apy < 3) {
      results.alerts.push({
        pool: pool.id,
        severity: "critical",
        message: `${pool.id} APY suspiciously low: ${data.apy}%`,
      });
    } else if (data.source === "hardcoded_fallback" || data.source === "fallback_estimate") {
      results.alerts.push({
        pool: pool.id,
        severity: "info",
        message: `${pool.id} using fallback APY estimate`,
      });
    }
  }

  // Send Telegram alert if there are issues
  if (results.alerts.length > 0) {
    const criticals = results.alerts.filter((a) => a.severity === "critical");
    const warnings = results.alerts.filter((a) => a.severity === "warning");

    if (criticals.length > 0 || warnings.length > 0) {
      let msg = "🚨 <b>SOL Staking Alert</b>\n\n";

      if (results.solPrice) {
        msg += `💰 SOL: $${results.solPrice.toFixed(2)}\n\n`;
      }

      for (const alert of results.alerts) {
        const icon =
          alert.severity === "critical"
            ? "🔴"
            : alert.severity === "warning"
            ? "🟡"
            : "ℹ️";
        msg += `${icon} ${alert.message}\n`;
      }

      msg += `\n⏰ ${new Date().toLocaleString("en-US", { timeZone: "America/New_York" })}`;

      await sendTelegramAlert(msg);
      results.telegramSent = true;
    }
  }

  // Always send a daily summary at the 00:00 UTC check
  const hour = new Date().getUTCHours();
  if (hour === 0) {
    let summary = "📊 <b>Daily SOL Staking Summary</b>\n\n";
    summary += `💰 SOL Price: $${(results.solPrice || 0).toFixed(2)}\n\n`;

    for (const [id, data] of Object.entries(results.pools)) {
      const icon = data.status === "active" ? "✅" : data.status === "estimate" ? "⚠️" : "❌";
      summary += `${icon} <b>${id}</b>: ${data.apy ? data.apy.toFixed(2) + "% APY" : "N/A"} (${data.source || "unknown"})\n`;
    }

    summary += `\n${results.alerts.length === 0 ? "✅ All pools healthy" : `⚠️ ${results.alerts.length} alert(s)`}`;
    await sendTelegramAlert(summary);
  }

  return NextResponse.json(results);
}
