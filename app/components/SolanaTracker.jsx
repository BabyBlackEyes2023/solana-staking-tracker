"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import {
  LineChart, Line, AreaChart, Area, BarChart, Bar, XAxis, YAxis,
  Tooltip, ResponsiveContainer, CartesianGrid, ComposedChart, ReferenceLine, Cell,
} from "recharts";

// ═══════════════════════════════════════════════════════════════════════════════
// CONFIG
// ═══════════════════════════════════════════════════════════════════════════════

const POOLS_CONFIG = [
  {
    id: "marinade",
    name: "Marinade",
    icon: "🌊",
    color: "#06d6a0",
    defaultApy: 8.45,
    defaultStaked: 123,
    description: "Liquid staking via mSOL",
    commission: 0,
  },
  {
    id: "blazestake",
    name: "BlazeStake",
    icon: "🔥",
    color: "#fbbf24",
    defaultApy: 8.2,
    defaultStaked: 23,
    description: "Liquid staking via bSOL",
    commission: 0,
  },
  {
    id: "helius",
    name: "Helius",
    icon: "⚡",
    color: "#a78bfa",
    defaultApy: 7.2,
    defaultStaked: 76,
    description: "Native validator staking",
    commission: 5,
  },
];

const PRICE_SCENARIOS = [25, 50, 75, 100, 150, 200, 300, 500, 750, 1000];

// ── HELPERS ──────────────────────────────────────────────────────────────────

const fmt = (n) => {
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${n.toFixed(2)}`;
};
const fmtFull = (n) =>
  `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtSol = (n) =>
  n >= 1000
    ? `${n.toLocaleString(undefined, { maximumFractionDigits: 2 })} SOL`
    : `${n.toFixed(4)} SOL`;
const pct = (n) => `${n.toFixed(2)}%`;

const MONO = "'JetBrains Mono', monospace";

const DarkTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div
      style={{
        background: "rgba(6,6,14,0.97)",
        border: "1px solid rgba(255,255,255,0.1)",
        borderRadius: 14,
        padding: "16px 20px",
        fontSize: 13,
        lineHeight: 2,
        backdropFilter: "blur(16px)",
        boxShadow: "0 12px 48px rgba(0,0,0,0.7)",
        maxWidth: 340,
        fontFamily: MONO,
      }}
    >
      <div style={{ color: "#9ca3af", fontWeight: 800, marginBottom: 4, fontSize: 12, letterSpacing: 2, textTransform: "uppercase" }}>
        {label}
      </div>
      {payload
        .filter((p) => p.value != null)
        .map((p, i) => (
          <div key={i} style={{ color: p.color || "#fff", display: "flex", gap: 10, alignItems: "center" }}>
            <span style={{ width: 8, height: 8, borderRadius: "50%", background: p.color, flexShrink: 0 }} />
            <span style={{ color: "#6b7280", fontSize: 12 }}>{p.name}:</span>
            <span style={{ fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
              {typeof p.value === "number"
                ? p.name.includes("SOL")
                  ? fmtSol(p.value)
                  : p.name.includes("%") || p.name.includes("APY")
                  ? pct(p.value)
                  : fmtFull(p.value)
                : p.value}
            </span>
          </div>
        ))}
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════════════════════

export default function SolanaTracker() {
  const [solPrice, setSolPrice] = useState(84.69);
  const [solPriceInput, setSolPriceInput] = useState("84.69");
  const [priceStatus, setPriceStatus] = useState("idle");
  const [priceChange24h, setPriceChange24h] = useState(null);
  const [lastPriceUpdate, setLastPriceUpdate] = useState(null);

  const [pools, setPools] = useState(
    POOLS_CONFIG.map((p) => ({
      ...p,
      staked: p.defaultStaked,
      stakedInput: String(p.defaultStaked),
      apy: p.defaultApy,
      apyInput: String(p.defaultApy),
      status: "unknown",
      lastChecked: null,
      apySource: "manual",
    }))
  );

  const [activeTab, setActiveTab] = useState("dashboard");
  const [projectionYears, setProjectionYears] = useState(5);
  const [projectionPriceGrowth, setProjectionPriceGrowth] = useState(15);
  const [refreshing, setRefreshing] = useState(false);

  // ── FETCH SOL PRICE via our API route ───────────────────────────────────────

  const fetchSolPrice = useCallback(async () => {
    setPriceStatus("loading");
    try {
      const res = await fetch("/api/sol-price");
      if (!res.ok) throw new Error(`API returned ${res.status}`);
      const data = await res.json();

      if (data.price) {
        setSolPrice(data.price);
        setSolPriceInput(String(data.price));
        setPriceStatus("live");
        setLastPriceUpdate(new Date(data.timestamp));
        if (data.change24h) setPriceChange24h(data.change24h);
      } else {
        throw new Error(data.error || "No price data");
      }
    } catch (err) {
      console.warn("Price fetch failed:", err);
      setPriceStatus("error");
    }
  }, []);

  // ── FETCH POOL APYs via our API routes ──────────────────────────────────────

  const checkPool = useCallback(async (poolId) => {
    setPools((prev) => prev.map((p) => (p.id === poolId ? { ...p, status: "checking" } : p)));

    try {
      const res = await fetch(`/api/pools/${poolId}`);
      if (!res.ok) throw new Error(`API returned ${res.status}`);
      const data = await res.json();

      if (data.apy && data.apy > 0) {
        setPools((prev) =>
          prev.map((p) =>
            p.id === poolId
              ? {
                  ...p,
                  apy: +data.apy.toFixed(2),
                  apyInput: data.apy.toFixed(2),
                  status: data.status === "active" ? "active" : data.status === "estimate" ? "warning" : "active",
                  lastChecked: new Date(),
                  apySource: data.source?.includes("fallback") ? "fallback" : "live",
                  commission: data.commission ?? p.commission,
                }
              : p
          )
        );
      } else {
        throw new Error("No valid APY");
      }
    } catch (err) {
      console.warn(`Pool ${poolId} check failed:`, err);
      setPools((prev) =>
        prev.map((p) =>
          p.id === poolId ? { ...p, status: "warning", lastChecked: new Date(), apySource: "manual" } : p
        )
      );
    }
  }, []);

  const refreshAll = useCallback(async () => {
    setRefreshing(true);
    await fetchSolPrice();
    for (const pool of POOLS_CONFIG) {
      await checkPool(pool.id);
    }
    setRefreshing(false);
  }, [fetchSolPrice, checkPool]);

  // Auto-fetch on mount
  useEffect(() => {
    refreshAll();
    // Refresh price every 2 minutes
    const interval = setInterval(fetchSolPrice, 120000);
    return () => clearInterval(interval);
  }, []);

  // ── CALCULATIONS ────────────────────────────────────────────────────────────

  const totalStaked = pools.reduce((s, p) => s + p.staked, 0);
  const weightedApy = totalStaked > 0 ? pools.reduce((s, p) => s + (p.staked / totalStaked) * p.apy, 0) : 0;
  const totalValueUsd = totalStaked * solPrice;

  const yieldData = pools.map((p) => {
    const dailySol = (p.staked * (p.apy / 100)) / 365;
    const monthlySol = dailySol * 30.44;
    const annualSol = p.staked * (p.apy / 100);
    return {
      ...p,
      dailySol, monthlySol, annualSol,
      dailyUsd: dailySol * solPrice,
      monthlyUsd: monthlySol * solPrice,
      annualUsd: annualSol * solPrice,
    };
  });

  const totalDaily = yieldData.reduce((s, p) => s + p.dailySol, 0);
  const totalMonthly = yieldData.reduce((s, p) => s + p.monthlySol, 0);
  const totalAnnual = yieldData.reduce((s, p) => s + p.annualSol, 0);

  // ── 5-YEAR PROJECTION ──────────────────────────────────────────────────────

  const projectionData = useMemo(() => {
    const months = projectionYears * 12;
    const data = [];
    let cumSol = totalStaked;
    let cumRewards = 0;
    const monthlyApyRate = weightedApy / 100 / 12;
    const monthlyPriceGrowth = projectionPriceGrowth / 100 / 12;

    for (let m = 0; m <= months; m++) {
      const price = solPrice * Math.pow(1 + monthlyPriceGrowth, m);
      const monthReward = m === 0 ? 0 : cumSol * monthlyApyRate;
      cumRewards += monthReward;
      cumSol += monthReward;

      const yr = Math.floor(m / 12);
      const mo = m % 12;
      const label = m === 0 ? "Now" : m % 12 === 0 ? `Y${yr}` : `Y${yr}M${mo}`;

      if (m % 3 === 0 || m === months) {
        data.push({
          month: m, label,
          totalSol: +cumSol.toFixed(4),
          rewardsSol: +cumRewards.toFixed(4),
          principalSol: totalStaked,
          valueUsd: +(cumSol * price).toFixed(2),
          principalUsd: +(totalStaked * price).toFixed(2),
          rewardsUsd: +(cumRewards * price).toFixed(2),
          price: +price.toFixed(2),
        });
      }
    }
    return data;
  }, [totalStaked, weightedApy, solPrice, projectionYears, projectionPriceGrowth]);

  // ── PRICE GRID ──────────────────────────────────────────────────────────────

  const priceGrid = useMemo(() => {
    return PRICE_SCENARIOS.map((price) => {
      const portfolioVal = totalStaked * price;
      const annualYieldUsd = totalAnnual * price;
      const y1Sol = totalStaked + totalAnnual;
      const y1Val = y1Sol * price;
      const y5Sol = totalStaked * Math.pow(1 + weightedApy / 100, 5);
      const y5Val = y5Sol * price;
      return { price, portfolioVal, annualYieldUsd, y1Sol, y1Val, y5Sol: +y5Sol.toFixed(2), y5Val };
    });
  }, [totalStaked, totalAnnual, weightedApy]);

  // ── UPDATE HANDLERS ─────────────────────────────────────────────────────────

  const updatePool = (id, field, value) => {
    setPools((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        if (field === "staked") {
          const num = parseFloat(value);
          return { ...p, stakedInput: value, staked: isNaN(num) ? 0 : Math.max(0, num) };
        }
        if (field === "apy") {
          const num = parseFloat(value);
          return { ...p, apyInput: value, apy: isNaN(num) ? 0 : Math.max(0, Math.min(99, num)), apySource: "manual" };
        }
        return p;
      })
    );
  };

  const handlePriceInput = (val) => {
    setSolPriceInput(val);
    const num = parseFloat(val);
    if (!isNaN(num) && num > 0) setSolPrice(num);
  };

  // ── STATUS BADGE ────────────────────────────────────────────────────────────

  const StatusBadge = ({ status }) => {
    const config = {
      active: { bg: "rgba(6,214,160,0.15)", border: "rgba(6,214,160,0.3)", color: "#06d6a0", text: "LIVE", dot: "#06d6a0" },
      warning: { bg: "rgba(251,191,36,0.12)", border: "rgba(251,191,36,0.25)", color: "#fbbf24", text: "MANUAL", dot: "#fbbf24" },
      inactive: { bg: "rgba(239,68,68,0.12)", border: "rgba(239,68,68,0.25)", color: "#ef4444", text: "INACTIVE", dot: "#ef4444" },
      checking: { bg: "rgba(167,139,250,0.12)", border: "rgba(167,139,250,0.25)", color: "#a78bfa", text: "CHECKING…", dot: "#a78bfa" },
      unknown: { bg: "rgba(107,114,128,0.12)", border: "rgba(107,114,128,0.25)", color: "#6b7280", text: "UNCHECKED", dot: "#6b7280" },
    };
    const c = config[status] || config.unknown;
    return (
      <span
        style={{
          display: "inline-flex", alignItems: "center", gap: 6,
          background: c.bg, border: `1px solid ${c.border}`,
          padding: "4px 12px", borderRadius: 20, fontSize: 10,
          fontWeight: 800, letterSpacing: 1.5, color: c.color, textTransform: "uppercase",
        }}
      >
        <span
          style={{
            width: 6, height: 6, borderRadius: "50%", background: c.dot,
            boxShadow: status === "active" ? `0 0 8px ${c.dot}` : "none",
            animation: status === "checking" ? "pulse 1s infinite" : status === "active" ? "glow 2s infinite" : "none",
          }}
        />
        {c.text}
      </span>
    );
  };

  // ── SHARED ──────────────────────────────────────────────────────────────────

  const C = { cyan: "#22d3ee", magenta: "#f472b6", green: "#06d6a0", amber: "#fbbf24", purple: "#a78bfa", red: "#ef4444", blue: "#60a5fa", sol: "#9945FF" };
  const AX = { tick: { fill: "#6b7280", fontSize: 12, fontFamily: MONO }, axisLine: { stroke: "rgba(255,255,255,0.06)" } };
  const GR = { stroke: "rgba(255,255,255,0.04)", strokeDasharray: "3 3" };

  const inputStyle = {
    background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.1)",
    borderRadius: 10, padding: "12px 16px", color: "#f0f0f5", fontSize: 18,
    fontWeight: 700, fontFamily: MONO, width: "100%",
    outline: "none", fontVariantNumeric: "tabular-nums", boxSizing: "border-box",
  };

  const TabBtn = ({ active, onClick, children }) => (
    <button
      onClick={onClick}
      style={{
        background: active ? "rgba(153,69,255,0.15)" : "transparent",
        border: active ? "1px solid rgba(153,69,255,0.3)" : "1px solid transparent",
        color: active ? "#c4a7ff" : "#6b7280", fontSize: 14, fontWeight: 700,
        padding: "10px 20px", borderRadius: 10, cursor: "pointer",
        transition: "all 0.25s", letterSpacing: 0.5, fontFamily: MONO,
      }}
    >
      {children}
    </button>
  );

  // ═══════════════════════════════════════════════════════════════════════════════
  // RENDER
  // ═══════════════════════════════════════════════════════════════════════════════

  return (
    <div style={{ minHeight: "100vh" }}>
      {/* ═══ HERO ═══ */}
      <div
        style={{
          background: "linear-gradient(155deg, #0a0a1a 0%, #1a0a2e 30%, #0c0c18 100%)",
          borderBottom: "1px solid rgba(153,69,255,0.15)", padding: "40px 28px 36px",
          position: "relative", overflow: "hidden",
        }}
      >
        <div style={{ position: "absolute", top: -100, right: -60, width: 400, height: 400, background: "radial-gradient(circle, rgba(153,69,255,0.1), transparent 60%)", borderRadius: "50%" }} />
        <div style={{ position: "absolute", bottom: -80, left: -40, width: 300, height: 300, background: "radial-gradient(circle, rgba(6,214,160,0.06), transparent 60%)", borderRadius: "50%" }} />

        <div style={{ position: "relative", zIndex: 1, maxWidth: 1020, margin: "0 auto" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 16, marginBottom: 20 }}>
            <div>
              <div style={{ fontSize: 12, color: C.sol, letterSpacing: 4, textTransform: "uppercase", fontWeight: 800, marginBottom: 8, fontFamily: MONO }}>
                Solana Staking Intelligence
              </div>
              <h1 style={{ fontSize: 40, fontWeight: 900, color: "#f8fafc", margin: 0, lineHeight: 1.1, letterSpacing: -1.5 }}>
                Yield Tracker{" "}
                <span style={{ background: "linear-gradient(90deg, #9945FF, #14F195)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>
                  & Projector
                </span>
              </h1>
            </div>
            <button
              onClick={refreshAll}
              disabled={refreshing}
              style={{
                background: "linear-gradient(135deg, rgba(153,69,255,0.2), rgba(20,241,149,0.15))",
                border: "1px solid rgba(153,69,255,0.3)", borderRadius: 12,
                padding: "12px 24px", color: "#c4a7ff", fontSize: 14, fontWeight: 700,
                cursor: refreshing ? "wait" : "pointer", display: "flex", alignItems: "center", gap: 8,
                fontFamily: MONO, letterSpacing: 0.5, opacity: refreshing ? 0.6 : 1,
              }}
            >
              {refreshing ? "⏳ Refreshing…" : "🔄 Refresh All"}
            </button>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 13, color: "#6b7280", fontFamily: MONO, flexWrap: "wrap" }}>
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ width: 8, height: 8, borderRadius: "50%", background: priceStatus === "live" ? C.green : priceStatus === "error" ? C.red : "#6b7280", boxShadow: priceStatus === "live" ? `0 0 8px ${C.green}` : "none" }} />
              Price: {priceStatus === "live" ? "Live" : priceStatus === "loading" ? "Fetching…" : "Manual"}
            </span>
            {priceChange24h && (
              <span style={{ color: priceChange24h >= 0 ? C.green : C.red, fontWeight: 700 }}>
                {priceChange24h >= 0 ? "▲" : "▼"} {Math.abs(priceChange24h).toFixed(2)}% (24h)
              </span>
            )}
            {lastPriceUpdate && <span>Updated: {lastPriceUpdate.toLocaleTimeString()}</span>}
          </div>

          {/* Top stat cards */}
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 24 }}>
            {[
              { label: "SOL Price", value: `$${solPrice.toFixed(2)}`, color: C.green, sub: null, hasInput: true },
              { label: "Total Staked", value: `${totalStaked.toFixed(2)}`, color: "#f0f0f5", sub: fmtFull(totalValueUsd) },
              { label: "Wtd Avg APY", value: pct(weightedApy), color: C.amber, sub: `Across ${pools.length} pools` },
              { label: "Annual Yield", value: `${totalAnnual.toFixed(2)} SOL`, color: C.magenta, sub: `${fmtFull(totalAnnual * solPrice)} / yr` },
            ].map((card) => (
              <div
                key={card.label}
                style={{
                  background: `linear-gradient(145deg, ${card.color}0A, rgba(255,255,255,0.02))`,
                  border: `1px solid ${card.color}20`, borderRadius: 18,
                  padding: "22px 24px", flex: "1 1 200px", minWidth: 180,
                }}
              >
                <div style={{ fontSize: 11, color: "#6b7280", letterSpacing: 2, textTransform: "uppercase", fontWeight: 800, marginBottom: 8, fontFamily: MONO }}>{card.label}</div>
                <div style={{ fontSize: 32, fontWeight: 900, color: card.color, fontFamily: MONO, fontVariantNumeric: "tabular-nums" }}>{card.value}</div>
                {card.hasInput && (
                  <input type="number" value={solPriceInput} onChange={(e) => handlePriceInput(e.target.value)}
                    style={{ ...inputStyle, fontSize: 14, padding: "8px 12px", marginTop: 8, background: "rgba(255,255,255,0.03)" }} />
                )}
                {card.sub && <div style={{ fontSize: 13, color: card.color, fontWeight: 600, marginTop: 4, fontFamily: MONO }}>{card.sub}</div>}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ═══ NAV ═══ */}
      <div style={{ maxWidth: 1020, margin: "0 auto", padding: "18px 28px 0", display: "flex", gap: 6, flexWrap: "wrap", borderBottom: "1px solid rgba(255,255,255,0.05)", paddingBottom: 16 }}>
        {[
          { id: "dashboard", label: "⚡ Dashboard" },
          { id: "projection", label: "📈 Projection" },
          { id: "sensitivity", label: "🎯 Price Scenarios" },
        ].map((s) => (
          <TabBtn key={s.id} active={activeTab === s.id} onClick={() => setActiveTab(s.id)}>
            {s.label}
          </TabBtn>
        ))}
      </div>

      <div style={{ maxWidth: 1020, margin: "0 auto", padding: "28px 28px 0" }}>
        {/* ═══ DASHBOARD ═══ */}
        {activeTab === "dashboard" && (
          <>
            <div style={{ marginBottom: 48 }}>
              <h2 style={{ fontSize: 26, fontWeight: 900, color: "#f0f0f5", margin: "0 0 20px" }}>Staking Pools</h2>
              <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
                {pools.map((pool) => {
                  const yd = yieldData.find((y) => y.id === pool.id);
                  return (
                    <div
                      key={pool.id}
                      style={{
                        flex: "1 1 280px", minWidth: 280,
                        background: "linear-gradient(145deg, rgba(255,255,255,0.03), rgba(255,255,255,0.01))",
                        border: `1px solid ${pool.color}20`, borderRadius: 20,
                        padding: "24px 24px 20px", position: "relative", overflow: "hidden",
                      }}
                    >
                      <div style={{ position: "absolute", top: 0, left: 0, width: "100%", height: 3, background: `linear-gradient(90deg, ${pool.color}, transparent)` }} />
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <span style={{ fontSize: 28 }}>{pool.icon}</span>
                          <span style={{ fontSize: 20, fontWeight: 800, color: "#f0f0f5" }}>{pool.name}</span>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <StatusBadge status={pool.status} />
                          <button onClick={() => checkPool(pool.id)} style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 8, padding: "4px 8px", cursor: "pointer", fontSize: 12, color: "#6b7280" }}>🔍</button>
                        </div>
                      </div>

                      <div style={{ fontSize: 12, color: "#4b5563", marginBottom: 12, fontFamily: MONO }}>
                        {pool.description}
                        {pool.commission > 0 ? ` · ${pool.commission}% commission` : ""}
                      </div>

                      <div style={{ marginBottom: 14 }}>
                        <div style={{ fontSize: 11, color: "#6b7280", fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 6 }}>Staked (SOL)</div>
                        <input type="number" value={pool.stakedInput} onChange={(e) => updatePool(pool.id, "staked", e.target.value)} style={{ ...inputStyle, fontSize: 16, padding: "10px 14px" }} />
                      </div>

                      <div style={{ marginBottom: 16 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                          <span style={{ fontSize: 11, color: "#6b7280", fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase" }}>APY %</span>
                          {pool.apySource === "live" && <span style={{ fontSize: 10, color: C.green, fontWeight: 700, fontFamily: MONO }}>LIVE</span>}
                        </div>
                        <input type="number" value={pool.apyInput} onChange={(e) => updatePool(pool.id, "apy", e.target.value)} style={{ ...inputStyle, fontSize: 16, padding: "10px 14px" }} />
                      </div>

                      <div style={{ background: `${pool.color}0A`, border: `1px solid ${pool.color}18`, borderRadius: 12, padding: "14px 16px" }}>
                        <div style={{ fontSize: 28, fontWeight: 900, color: pool.color, fontFamily: MONO, marginBottom: 4 }}>
                          {pct(pool.apy)} <span style={{ fontSize: 14, fontWeight: 600, color: "#6b7280" }}>APY</span>
                        </div>
                        <div style={{ fontSize: 13, color: "#9ca3af", lineHeight: 1.8, fontFamily: MONO }}>
                          Daily: {yd?.dailySol.toFixed(4)} SOL ({fmtFull(yd?.dailyUsd || 0)})<br />
                          Monthly: {yd?.monthlySol.toFixed(3)} SOL ({fmtFull(yd?.monthlyUsd || 0)})<br />
                          Annual: {yd?.annualSol.toFixed(2)} SOL ({fmtFull(yd?.annualUsd || 0)})
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {pools.some((p) => p.status === "inactive") && (
                <div style={{ marginTop: 16, padding: "18px 24px", borderRadius: 14, background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.2)", fontSize: 15, color: "#fca5a5", display: "flex", gap: 12, alignItems: "center" }}>
                  <span style={{ fontSize: 24 }}>🚨</span>
                  <span><strong>Pool Alert:</strong> One or more pools appear inactive. Your SOL may not be earning rewards!</span>
                </div>
              )}
            </div>

            {/* Yield Summary Table */}
            <div style={{ marginBottom: 48 }}>
              <h2 style={{ fontSize: 26, fontWeight: 900, color: "#f0f0f5", margin: "0 0 20px" }}>📊 Yield Summary</h2>
              <div style={{ overflowX: "auto", borderRadius: 16, border: "1px solid rgba(255,255,255,0.06)" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14, fontFamily: MONO }}>
                  <thead>
                    <tr style={{ background: "rgba(255,255,255,0.03)" }}>
                      {["Pool", "Staked", "APY", "Daily", "Monthly", "Annual", "Annual USD"].map((h) => (
                        <th key={h} style={{ padding: "14px 16px", textAlign: "left", color: "#6b7280", fontWeight: 800, fontSize: 10, letterSpacing: 1.5, textTransform: "uppercase", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {yieldData.map((d, i) => (
                      <tr key={d.id} style={{ background: i % 2 ? "rgba(255,255,255,0.015)" : "transparent" }}>
                        <td style={{ padding: "14px 16px", fontWeight: 700, color: d.color, borderBottom: "1px solid rgba(255,255,255,0.04)" }}>{d.icon} {d.name}</td>
                        <td style={{ padding: "14px 16px", color: "#e5e7eb", borderBottom: "1px solid rgba(255,255,255,0.04)" }}>{d.staked.toFixed(2)}</td>
                        <td style={{ padding: "14px 16px", color: d.color, fontWeight: 700, borderBottom: "1px solid rgba(255,255,255,0.04)" }}>{pct(d.apy)}</td>
                        <td style={{ padding: "14px 16px", color: "#9ca3af", borderBottom: "1px solid rgba(255,255,255,0.04)" }}>{d.dailySol.toFixed(4)}</td>
                        <td style={{ padding: "14px 16px", color: "#9ca3af", borderBottom: "1px solid rgba(255,255,255,0.04)" }}>{d.monthlySol.toFixed(3)}</td>
                        <td style={{ padding: "14px 16px", color: "#e5e7eb", fontWeight: 600, borderBottom: "1px solid rgba(255,255,255,0.04)" }}>{d.annualSol.toFixed(2)}</td>
                        <td style={{ padding: "14px 16px", color: C.green, fontWeight: 700, borderBottom: "1px solid rgba(255,255,255,0.04)" }}>{fmtFull(d.annualUsd)}</td>
                      </tr>
                    ))}
                    <tr style={{ background: "rgba(153,69,255,0.05)" }}>
                      <td style={{ padding: "14px 16px", fontWeight: 800, color: "#f0f0f5" }}>TOTAL</td>
                      <td style={{ padding: "14px 16px", fontWeight: 800, color: "#f0f0f5" }}>{totalStaked.toFixed(2)}</td>
                      <td style={{ padding: "14px 16px", fontWeight: 700, color: C.amber }}>{pct(weightedApy)}</td>
                      <td style={{ padding: "14px 16px", color: "#9ca3af" }}>{totalDaily.toFixed(4)}</td>
                      <td style={{ padding: "14px 16px", color: "#9ca3af" }}>{totalMonthly.toFixed(3)}</td>
                      <td style={{ padding: "14px 16px", fontWeight: 800, color: "#f0f0f5" }}>{totalAnnual.toFixed(2)}</td>
                      <td style={{ padding: "14px 16px", fontWeight: 800, color: C.green, fontSize: 16 }}>{fmtFull(totalAnnual * solPrice)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Allocation Bar */}
            <div style={{ marginBottom: 48 }}>
              <h2 style={{ fontSize: 26, fontWeight: 900, color: "#f0f0f5", margin: "0 0 20px" }}>Allocation</h2>
              <div style={{ display: "flex", borderRadius: 12, overflow: "hidden", height: 48 }}>
                {pools.map((p) => {
                  const share = totalStaked > 0 ? (p.staked / totalStaked) * 100 : 0;
                  return (
                    <div key={p.id} style={{ width: `${share}%`, background: p.color, display: "flex", alignItems: "center", justifyContent: "center", transition: "width 0.5s", minWidth: share > 5 ? 60 : 0 }}>
                      {share > 8 && <span style={{ fontSize: 12, fontWeight: 800, color: "rgba(0,0,0,0.8)", fontFamily: MONO }}>{p.icon} {share.toFixed(0)}%</span>}
                    </div>
                  );
                })}
              </div>
              <div style={{ display: "flex", gap: 20, marginTop: 12, flexWrap: "wrap" }}>
                {pools.map((p) => (
                  <span key={p.id} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, color: "#9ca3af" }}>
                    <span style={{ width: 12, height: 12, borderRadius: 4, background: p.color }} />
                    {p.icon} {p.name}: {p.staked} SOL ({totalStaked > 0 ? ((p.staked / totalStaked) * 100).toFixed(1) : 0}%)
                  </span>
                ))}
              </div>
            </div>
          </>
        )}

        {/* ═══ PROJECTION ═══ */}
        {activeTab === "projection" && (
          <div style={{ marginBottom: 48 }}>
            <h2 style={{ fontSize: 26, fontWeight: 900, color: "#f0f0f5", margin: "0 0 8px" }}>Compound Staking Projection</h2>
            <p style={{ fontSize: 15, color: "#6b7280", margin: "0 0 24px", lineHeight: 1.6 }}>
              Rewards auto-compounded monthly at your weighted {pct(weightedApy)} APY.
            </p>

            <div style={{ display: "flex", gap: 20, flexWrap: "wrap", marginBottom: 28 }}>
              <div>
                <div style={{ fontSize: 11, color: "#6b7280", fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 8 }}>Period</div>
                <div style={{ display: "flex", gap: 6 }}>
                  {[1, 3, 5, 10].map((y) => (
                    <button key={y} onClick={() => setProjectionYears(y)} style={{
                      background: projectionYears === y ? "rgba(153,69,255,0.2)" : "rgba(255,255,255,0.04)",
                      border: projectionYears === y ? "1px solid rgba(153,69,255,0.4)" : "1px solid rgba(255,255,255,0.08)",
                      color: projectionYears === y ? "#c4a7ff" : "#6b7280",
                      borderRadius: 8, padding: "10px 18px", cursor: "pointer", fontSize: 14, fontWeight: 700, fontFamily: MONO,
                    }}>{y}Y</button>
                  ))}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: "#6b7280", fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 8 }}>SOL Price Growth / yr</div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {[0, 10, 15, 25, 50].map((g) => (
                    <button key={g} onClick={() => setProjectionPriceGrowth(g)} style={{
                      background: projectionPriceGrowth === g ? "rgba(6,214,160,0.15)" : "rgba(255,255,255,0.04)",
                      border: projectionPriceGrowth === g ? "1px solid rgba(6,214,160,0.3)" : "1px solid rgba(255,255,255,0.08)",
                      color: projectionPriceGrowth === g ? C.green : "#6b7280",
                      borderRadius: 8, padding: "10px 14px", cursor: "pointer", fontSize: 13, fontWeight: 700, fontFamily: MONO,
                    }}>{g === 0 ? "Flat" : `+${g}%`}</button>
                  ))}
                </div>
              </div>
            </div>

            {projectionData.length > 1 && (() => {
              const end = projectionData[projectionData.length - 1];
              return (
                <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 28 }}>
                  {[
                    { label: `Total SOL Y${projectionYears}`, value: end.totalSol.toFixed(2), sub: `+${(end.totalSol - totalStaked).toFixed(2)} earned`, color: "#f0f0f5", border: C.sol },
                    { label: "Portfolio Value", value: fmt(end.valueUsd), sub: `SOL @ $${end.price.toFixed(0)}`, color: C.green, border: C.green },
                    { label: "Rewards Value", value: fmt(end.rewardsUsd), sub: `${end.rewardsSol.toFixed(2)} SOL`, color: C.magenta, border: C.magenta },
                  ].map((c) => (
                    <div key={c.label} style={{ flex: "1 1 200px", background: `${c.border}0A`, border: `1px solid ${c.border}20`, borderRadius: 16, padding: "20px 22px" }}>
                      <div style={{ fontSize: 11, color: "#6b7280", fontWeight: 800, letterSpacing: 2, textTransform: "uppercase", marginBottom: 8, fontFamily: MONO }}>{c.label}</div>
                      <div style={{ fontSize: 30, fontWeight: 900, color: c.color, fontFamily: MONO }}>{c.value}</div>
                      <div style={{ fontSize: 13, color: c.border, fontWeight: 600, marginTop: 4, fontFamily: MONO }}>{c.sub}</div>
                    </div>
                  ))}
                </div>
              );
            })()}

            <div style={{ background: "rgba(255,255,255,0.02)", borderRadius: 16, border: "1px solid rgba(255,255,255,0.06)", padding: "24px 12px 12px", marginBottom: 28 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: "#6b7280", padding: "0 10px 12px", fontFamily: MONO }}>SOL Holdings (Compound Growth)</div>
              <ResponsiveContainer width="100%" height={380}>
                <AreaChart data={projectionData} margin={{ top: 10, right: 20, bottom: 0, left: 10 }}>
                  <defs>
                    <linearGradient id="solG" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#9945FF" stopOpacity={0.35} /><stop offset="95%" stopColor="#9945FF" stopOpacity={0} /></linearGradient>
                    <linearGradient id="rewG" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor={C.green} stopOpacity={0.3} /><stop offset="95%" stopColor={C.green} stopOpacity={0} /></linearGradient>
                  </defs>
                  <CartesianGrid {...GR} /><XAxis dataKey="label" {...AX} /><YAxis {...AX} tickFormatter={(v) => v.toFixed(0)} /><Tooltip content={<DarkTooltip />} />
                  <Area type="monotone" dataKey="totalSol" name="Total SOL" stroke="#9945FF" fill="url(#solG)" strokeWidth={3} dot={false} />
                  <Area type="monotone" dataKey="rewardsSol" name="Rewards SOL" stroke={C.green} fill="url(#rewG)" strokeWidth={2} dot={false} />
                  <ReferenceLine y={totalStaked} stroke="rgba(255,255,255,0.15)" strokeDasharray="5 5" />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div style={{ background: "rgba(255,255,255,0.02)", borderRadius: 16, border: "1px solid rgba(255,255,255,0.06)", padding: "24px 12px 12px" }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: "#6b7280", padding: "0 10px 12px", fontFamily: MONO }}>USD Value ({projectionPriceGrowth > 0 ? `+${projectionPriceGrowth}%/yr` : "flat"})</div>
              <ResponsiveContainer width="100%" height={380}>
                <ComposedChart data={projectionData} margin={{ top: 10, right: 20, bottom: 0, left: 10 }}>
                  <defs><linearGradient id="valG" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor={C.green} stopOpacity={0.3} /><stop offset="95%" stopColor={C.green} stopOpacity={0} /></linearGradient></defs>
                  <CartesianGrid {...GR} /><XAxis dataKey="label" {...AX} /><YAxis {...AX} tickFormatter={fmt} /><Tooltip content={<DarkTooltip />} />
                  <Area type="monotone" dataKey="valueUsd" name="Total USD" stroke={C.green} fill="url(#valG)" strokeWidth={3} dot={false} />
                  <Line type="monotone" dataKey="principalUsd" name="Principal USD" stroke="rgba(255,255,255,0.2)" strokeWidth={2} strokeDasharray="6 3" dot={false} />
                  <Line type="monotone" dataKey="rewardsUsd" name="Rewards USD" stroke={C.magenta} strokeWidth={2} dot={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* ═══ PRICE SCENARIOS ═══ */}
        {activeTab === "sensitivity" && (
          <div style={{ marginBottom: 48 }}>
            <h2 style={{ fontSize: 26, fontWeight: 900, color: "#f0f0f5", margin: "0 0 8px" }}>Price Scenario Analysis</h2>
            <p style={{ fontSize: 15, color: "#6b7280", margin: "0 0 24px", lineHeight: 1.6 }}>
              Your {totalStaked.toFixed(0)} SOL at every price level — now, 1yr staking, 5yr compound.
            </p>

            <div style={{ background: "rgba(255,255,255,0.02)", borderRadius: 16, border: "1px solid rgba(255,255,255,0.06)", padding: "24px 12px 12px", marginBottom: 28 }}>
              <ResponsiveContainer width="100%" height={400}>
                <BarChart data={priceGrid} margin={{ top: 10, right: 20, bottom: 0, left: 10 }}>
                  <CartesianGrid {...GR} /><XAxis dataKey="price" {...AX} tickFormatter={(v) => `$${v}`} /><YAxis {...AX} tickFormatter={fmt} /><Tooltip content={<DarkTooltip />} />
                  <Bar dataKey="portfolioVal" name="Current" fill="rgba(153,69,255,0.5)" radius={[4, 4, 0, 0]} barSize={18} />
                  <Bar dataKey="y1Val" name="1yr Staking" fill="rgba(6,214,160,0.5)" radius={[4, 4, 0, 0]} barSize={18} />
                  <Bar dataKey="y5Val" name="5yr Compound" fill="rgba(251,191,36,0.5)" radius={[4, 4, 0, 0]} barSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div style={{ overflowX: "auto", borderRadius: 16, border: "1px solid rgba(255,255,255,0.06)" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14, fontFamily: MONO }}>
                <thead>
                  <tr style={{ background: "rgba(255,255,255,0.03)" }}>
                    {["SOL Price", "Portfolio", "Yield/yr", "After 1yr", "After 5yr", "5yr SOL"].map((h) => (
                      <th key={h} style={{ padding: "14px 16px", textAlign: "left", color: "#6b7280", fontWeight: 800, fontSize: 10, letterSpacing: 1.5, textTransform: "uppercase", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {priceGrid.map((row, i) => {
                    const isNear = Math.abs(row.price - solPrice) < solPrice * 0.15;
                    return (
                      <tr key={row.price} style={{ background: isNear ? "rgba(153,69,255,0.06)" : i % 2 ? "rgba(255,255,255,0.015)" : "transparent" }}>
                        <td style={{ padding: "14px 16px", fontWeight: 800, color: isNear ? "#c4a7ff" : "#f0f0f5", fontSize: 16, borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
                          ${row.price}{isNear && <span style={{ fontSize: 10, color: C.green, marginLeft: 8 }}>CURRENT</span>}
                        </td>
                        <td style={{ padding: "14px 16px", color: "#e5e7eb", borderBottom: "1px solid rgba(255,255,255,0.04)" }}>{fmt(row.portfolioVal)}</td>
                        <td style={{ padding: "14px 16px", color: C.green, borderBottom: "1px solid rgba(255,255,255,0.04)" }}>{fmt(row.annualYieldUsd)}</td>
                        <td style={{ padding: "14px 16px", color: C.cyan, fontWeight: 600, borderBottom: "1px solid rgba(255,255,255,0.04)" }}>{fmt(row.y1Val)}</td>
                        <td style={{ padding: "14px 16px", color: C.amber, fontWeight: 700, borderBottom: "1px solid rgba(255,255,255,0.04)", fontSize: 15 }}>{fmt(row.y5Val)}</td>
                        <td style={{ padding: "14px 16px", color: "#6b7280", borderBottom: "1px solid rgba(255,255,255,0.04)" }}>{row.y5Sol.toFixed(1)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Footer */}
        <div style={{ marginTop: 36, padding: "22px 0", borderTop: "1px solid rgba(255,255,255,0.05)", fontSize: 12, color: "#4b5563", lineHeight: 1.9, fontFamily: MONO }}>
          <strong style={{ color: "#6b7280" }}>Data:</strong> SOL price via CoinGecko (server-side, cached 60s). Pool APYs from Marinade Finance API, BlazeStake API, StakeWiz (Helius/validator). Health checks run every 6 hours via Vercel cron. Telegram alerts on pool issues.
          <br />
          <strong style={{ color: "#6b7280" }}>Assumptions:</strong> Monthly auto-compound. 20% down on mortgage calculations. Price projections are hypothetical. Not financial advice.
        </div>
      </div>
    </div>
  );
}
