"use client";

import { useEffect, useMemo, useState } from "react";

type Prediction = {
  id?: number;
  created_at?: string;
  ticker: string;
  company_name?: string;
  headline: string;
  summary?: string;
  source?: string;
  event_type?: string;
  sentiment?: string;
  predicted_move?: string;
  confidence?: number;
  relevance_score?: number;
  materiality_score?: number;
  novelty_score?: number;
  priced_in_score?: number;
  final_score?: number;
  horizon_minutes?: number;
  price_at_prediction?: number;
  reasoning?: string;
  headlines_json?: string[];
  actual_price_30m?: number;
  actual_return_30m?: number;
  actual_price_60m?: number;
  actual_return_60m?: number;
  was_correct_30m?: boolean;
  was_correct_60m?: boolean;
  settled_at?: string;
};

export default function HomePage() {
  const [savedPredictions, setSavedPredictions] = useState<Prediction[]>([]);
  const [latestScanPredictions, setLatestScanPredictions] = useState<Prediction[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [tickerInput, setTickerInput] = useState("NVDA, AMD, TSLA");

  async function loadSavedPredictions() {
    try {
      const res = await fetch("/api/predictions", { cache: "no-store" });
      const data = await res.json();

      if (!res.ok) {
        setStatusMessage(data.error || "Failed to load saved predictions");
        return;
      }

      setSavedPredictions(Array.isArray(data.predictions) ? data.predictions : []);
    } catch (error) {
      console.error(error);
      setStatusMessage("Failed to load saved predictions");
    }
  }

  function parseTickerInput(raw: string) {
    return Array.from(
      new Set(
        raw
          .split(/[,\s]+/)
          .map((t) => t.trim().toUpperCase())
          .filter(Boolean)
      )
    );
  }

  async function runScan() {
    try {
      setLoading(true);
      setStatusMessage("Running scan...");

      const tickers = parseTickerInput(tickerInput);

      const res = await fetch("/api/scan", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ tickers }),
      });

      const data = await res.json();

      if (!res.ok) {
        setStatusMessage(data.error || "Scan failed");
        return;
      }

      const newPredictions = Array.isArray(data.predictions) ? data.predictions : [];
      setLatestScanPredictions(newPredictions);

      if (newPredictions.length === 0) {
        setStatusMessage("Scan ran successfully, but no signals were created.");
      } else {
        setStatusMessage(
          `Scan complete: ${newPredictions.length} result(s) across ${data.scanned_tickers?.length ?? tickers.length} ticker(s)`
        );
      }

      await loadSavedPredictions();
    } catch (error) {
      console.error(error);
      setStatusMessage("Scan failed");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSavedPredictions();
  }, []);

  const visiblePredictions = useMemo(() => {
    return latestScanPredictions.length > 0 ? latestScanPredictions : savedPredictions;
  }, [latestScanPredictions, savedPredictions]);

  function getSignalLabel(move?: string) {
    if (move === "up") return "Bullish";
    if (move === "down") return "Bearish";
    return "No Trade";
  }

  function getSuggestedAction(
    move?: string,
    confidence?: number,
    finalScore?: number
  ) {
    const c = confidence ?? 0;
    const s = finalScore ?? 0;

    if (move === "up" && c >= 85 && s >= 55) return "Strong long watch";
    if (move === "up" && c >= 60) return "Bullish watchlist candidate";
    if (move === "down" && c >= 85 && s >= 55) return "Strong short watch";
    if (move === "down" && c >= 60) return "Bearish watchlist candidate";
    return "Monitor only";
  }

  function getSignalColor(move?: string) {
    if (move === "up") return "#15803d";
    if (move === "down") return "#b91c1c";
    return "#475569";
  }

  function getSignalBg(move?: string) {
    if (move === "up") return "#dcfce7";
    if (move === "down") return "#fee2e2";
    return "#e2e8f0";
  }

  function pretty(value?: string) {
    if (!value) return "N/A";
    return value.charAt(0).toUpperCase() + value.slice(1);
  }

  function fmtScore(value?: number) {
    return value !== undefined && value !== null ? `${Math.round(value)}/100` : "N/A";
  }

  function PredictionCard({ item }: { item: Prediction }) {
    const signalLabel = getSignalLabel(item.predicted_move);
    const suggestedAction = getSuggestedAction(
      item.predicted_move,
      item.confidence,
      item.final_score
    );

    return (
      <div
        style={{
          background: "#ffffff",
          border: "1px solid #e5e7eb",
          borderRadius: 18,
          padding: 22,
          boxShadow: "0 8px 24px rgba(15, 23, 42, 0.06)",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 16,
            marginBottom: 18,
            flexWrap: "wrap",
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
              <div style={{ fontSize: 30, fontWeight: 800, color: "#111827" }}>
                {item.ticker}
              </div>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: "#1d4ed8",
                  background: "#dbeafe",
                  padding: "6px 10px",
                  borderRadius: 999,
                }}
              >
                LIVE SIGNAL
              </div>
            </div>
            <div style={{ fontSize: 15, color: "#475569", fontWeight: 600, marginBottom: 4 }}>
              {item.company_name || item.ticker}
            </div>
            <div style={{ fontSize: 14, color: "#6b7280" }}>
              Source: {item.source || "Unknown"}
            </div>
          </div>

          <div
            style={{
              minWidth: 170,
              background: "#f8fafc",
              border: "1px solid #e5e7eb",
              borderRadius: 14,
              padding: 14,
            }}
          >
            <div style={{ fontSize: 12, color: "#64748b", fontWeight: 700, marginBottom: 6 }}>
              CONFIDENCE
            </div>
            <div style={{ fontSize: 30, fontWeight: 800, color: "#111827" }}>
              {item.confidence ?? 0}%
            </div>
          </div>
        </div>

        <div
          style={{
            marginBottom: 18,
            background: "#f8fafc",
            border: "1px solid #e5e7eb",
            borderRadius: 14,
            padding: 16,
          }}
        >
          <div style={{ fontSize: 12, color: "#64748b", fontWeight: 700, marginBottom: 8 }}>
            WHAT HAPPENED
          </div>
          <div style={{ fontSize: 20, lineHeight: 1.45, fontWeight: 700, color: "#111827" }}>
            {item.headline}
          </div>
        </div>

        {item.summary ? (
          <div
            style={{
              marginBottom: 18,
              background: "#ffffff",
              border: "1px solid #e5e7eb",
              borderRadius: 14,
              padding: 16,
            }}
          >
            <div style={{ fontSize: 12, color: "#64748b", fontWeight: 700, marginBottom: 8 }}>
              CONTEXT
            </div>
            <div style={{ fontSize: 15, lineHeight: 1.6, color: "#334155" }}>
              {item.summary}
            </div>
          </div>
        ) : null}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: 14,
            marginBottom: 18,
          }}
        >
          <InfoBox
            label="Signal"
            value={signalLabel}
            highlight
            valueColor={getSignalColor(item.predicted_move)}
            valueBg={getSignalBg(item.predicted_move)}
          />
          <InfoBox label="Suggested Action" value={suggestedAction} />
          <InfoBox label="Event Type" value={pretty(item.event_type)} />
          <InfoBox label="Sentiment" value={pretty(item.sentiment)} />
          <InfoBox
            label="Time Horizon"
            value={item.horizon_minutes ? `${item.horizon_minutes} min` : "N/A"}
          />
          <InfoBox
            label="Price at Signal"
            value={
              typeof item.price_at_prediction === "number"
                ? `$${item.price_at_prediction}`
                : "N/A"
            }
          />
          <InfoBox
            label="Final Score"
            value={item.final_score !== undefined ? `${Math.round(item.final_score)}` : "N/A"}
          />
          <InfoBox label="Relevance" value={fmtScore(item.relevance_score)} />
          <InfoBox label="Materiality" value={fmtScore(item.materiality_score)} />
          <InfoBox label="Novelty" value={fmtScore(item.novelty_score)} />
          <InfoBox label="Priced In Risk" value={fmtScore(item.priced_in_score)} />
        </div>

        <div
          style={{
            marginBottom: 14,
            background: "#ffffff",
            border: "1px solid #e5e7eb",
            borderRadius: 14,
            padding: 16,
          }}
        >
          <div style={{ fontSize: 12, color: "#64748b", fontWeight: 700, marginBottom: 8 }}>
            WHY THE MODEL THINKS THIS
          </div>
          <div style={{ fontSize: 16, lineHeight: 1.6, color: "#111827" }}>
            {item.reasoning || "No reasoning available"}
          </div>
        </div>

        <div style={{ fontSize: 13, color: "#6b7280" }}>
          Created: {item.created_at ? new Date(item.created_at).toLocaleString() : "N/A"}
        </div>
      </div>
    );
  }

  function InfoBox({
    label,
    value,
    highlight = false,
    valueColor,
    valueBg,
  }: {
    label: string;
    value: string;
    highlight?: boolean;
    valueColor?: string;
    valueBg?: string;
  }) {
    return (
      <div
        style={{
          border: "1px solid #e5e7eb",
          borderRadius: 14,
          padding: 14,
          background: "#ffffff",
        }}
      >
        <div style={{ fontSize: 12, color: "#64748b", fontWeight: 700, marginBottom: 8 }}>
          {label.toUpperCase()}
        </div>

        {highlight ? (
          <div
            style={{
              display: "inline-block",
              padding: "8px 12px",
              borderRadius: 999,
              fontWeight: 800,
              fontSize: 15,
              color: valueColor || "#111827",
              background: valueBg || "#f1f5f9",
            }}
          >
            {value}
          </div>
        ) : (
          <div style={{ fontSize: 16, fontWeight: 700, color: "#111827", lineHeight: 1.5 }}>
            {value}
          </div>
        )}
      </div>
    );
  }

  return (
    <main
      style={{
        minHeight: "100vh",
        background: "#f8fafc",
        padding: "36px 20px",
        fontFamily:
          'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      }}
    >
      <div style={{ maxWidth: 1400, margin: "0 auto" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 16,
            flexWrap: "wrap",
            marginBottom: 24,
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: 42, fontWeight: 900, color: "#0f172a" }}>
              Market Signal Dashboard
            </h1>
            <p style={{ marginTop: 10, fontSize: 16, color: "#475569" }}>
              Clear signals, confidence, and actionable summaries.
            </p>
          </div>

          <button
            onClick={runScan}
            disabled={loading}
            style={{
              background: "#111827",
              color: "#ffffff",
              border: "none",
              borderRadius: 14,
              padding: "14px 20px",
              fontSize: 15,
              fontWeight: 800,
              cursor: loading ? "not-allowed" : "pointer",
              opacity: loading ? 0.6 : 1,
            }}
          >
            {loading ? "Scanning..." : "Run New Scan"}
          </button>
        </div>

        <div
          style={{
            background: "#ffffff",
            border: "1px solid #e5e7eb",
            borderRadius: 16,
            padding: 18,
            marginBottom: 24,
          }}
        >
          <div style={{ fontSize: 13, color: "#64748b", fontWeight: 700, marginBottom: 10 }}>
            TICKERS TO SCAN
          </div>
          <input
            value={tickerInput}
            onChange={(e) => setTickerInput(e.target.value)}
            placeholder="NVDA, AMD, TSLA"
            style={{
              width: "100%",
              padding: "14px 16px",
              borderRadius: 12,
              border: "1px solid #cbd5e1",
              fontSize: 15,
              outline: "none",
              color: "#0f172a",
            }}
          />
          <div style={{ marginTop: 10, fontSize: 13, color: "#64748b" }}>
            Enter one or more tickers separated by commas or spaces.
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: 16,
            marginBottom: 24,
          }}
        >
          <StatCard label="Visible Signals" value={String(visiblePredictions.length)} />
          <StatCard
            label="Bullish Signals"
            value={String(visiblePredictions.filter((p) => p.predicted_move === "up").length)}
          />
          <StatCard
            label="Bearish Signals"
            value={String(visiblePredictions.filter((p) => p.predicted_move === "down").length)}
          />
          <StatCard label="Saved Signals" value={String(savedPredictions.length)} />
        </div>

        {statusMessage ? (
          <div
            style={{
              marginBottom: 24,
              background: "#ffffff",
              border: "1px solid #e5e7eb",
              borderRadius: 14,
              padding: 16,
              color: "#334155",
              fontSize: 14,
              fontWeight: 600,
            }}
          >
            {statusMessage}
          </div>
        ) : null}

        {visiblePredictions.length === 0 ? (
          <div
            style={{
              background: "#ffffff",
              border: "1px dashed #cbd5e1",
              borderRadius: 18,
              padding: 36,
              textAlign: "center",
              color: "#64748b",
              fontSize: 16,
            }}
          >
            No signals yet. Run a new scan.
          </div>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(460px, 1fr))",
              gap: 18,
            }}
          >
            {visiblePredictions.map((item, index) => (
              <PredictionCard key={`${item.id ?? item.ticker}-${index}`} item={item} />
            ))}
          </div>
        )}
      </div>
    </main>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div
      style={{
        background: "#ffffff",
        border: "1px solid #e5e7eb",
        borderRadius: 16,
        padding: 18,
        boxShadow: "0 4px 14px rgba(15, 23, 42, 0.04)",
      }}
    >
      <div style={{ fontSize: 13, color: "#64748b", fontWeight: 700, marginBottom: 8 }}>
        {label.toUpperCase()}
      </div>
      <div style={{ fontSize: 34, fontWeight: 900, color: "#0f172a" }}>{value}</div>
    </div>
  );
}