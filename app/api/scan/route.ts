import { NextResponse } from "next/server";
import axios from "axios";
import http from "http";
import https from "https";
import { supabase } from "@/lib/supabase";
import { WATCHLIST } from "@/lib/watchlist";

type NewsItem = {
  headline: string;
  source: string;
  datetime: number;
  summary?: string;
};

type Quote = {
  c: number;
  pc: number;
};

type Profile = {
  ticker?: string;
  name?: string;
  finnhubIndustry?: string;
};

type ModelOutput = {
  event_type: string;
  sentiment: "bullish" | "bearish" | "neutral";
  predicted_move: "up" | "down" | "no_trade";
  confidence: number;
  relevance_score: number;
  materiality_score: number;
  novelty_score: number;
  priced_in_score: number;
  horizon_minutes: number;
  reasoning: string;
};

const OLLAMA_BASE_URL = "http://127.0.0.1:11434";

const ALLOWED_EVENT_TYPES = [
  "earnings",
  "guidance",
  "analyst",
  "m&a",
  "partnership",
  "product",
  "legal",
  "macro",
  "sector",
  "financing",
  "management",
  "other",
] as const;

const httpClient = axios.create({
  timeout: 15000,
  httpAgent: new http.Agent({ keepAlive: false }),
  httpsAgent: new https.Agent({ keepAlive: false }),
  headers: {
    Accept: "application/json",
    "User-Agent": "stock-agent/1.0",
  },
});

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeTickers(input: unknown): string[] {
  if (!Array.isArray(input)) return WATCHLIST;

  const cleaned = input
    .map((t) => String(t).trim().toUpperCase())
    .filter((t) => /^[A-Z.\-]{1,10}$/.test(t));

  const unique = Array.from(new Set(cleaned));
  return unique.length > 0 ? unique : WATCHLIST;
}

async function getWithRetry(url: string, params: Record<string, string | number>) {
  let lastError: unknown;

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await httpClient.get(url, { params });
    } catch (error) {
      lastError = error;
      if (attempt < 3) await sleep(1000 * attempt);
    }
  }

  throw lastError;
}

async function ensureOllamaIsReady() {
  try {
    const res = await httpClient.get(`${OLLAMA_BASE_URL}/api/tags`);
    return !!res.data;
  } catch {
    return false;
  }
}

function normalizeText(text: string) {
  return text.toLowerCase().replace(/[^a-z0-9\s&]/g, " ");
}

function getCompanyTokens(companyName: string) {
  return companyName
    .toLowerCase()
    .replace(
      /\b(inc|corp|corporation|company|co|ltd|plc|holdings|group|technologies|technology)\b/g,
      ""
    )
    .split(/\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 3);
}

function isRelevantHeadline(
  ticker: string,
  companyName: string,
  headline: string,
  summary?: string
) {
  const combined = normalizeText(`${headline} ${summary || ""}`);
  const tickerLower = ticker.toLowerCase();
  const companyTokens = getCompanyTokens(companyName);

  const mentionsTicker = combined.includes(tickerLower);
  const mentionsCompany = companyTokens.some((token) => combined.includes(token));

  return mentionsTicker || mentionsCompany;
}

function dedupeNews(items: NewsItem[]) {
  const seen = new Set<string>();

  return items.filter((item) => {
    const key = normalizeText(item.headline || "");
    if (!item.headline || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function normalizeEventType(value: unknown): string {
  if (typeof value !== "string") return "other";

  const cleaned = value.toLowerCase().trim();

  if (ALLOWED_EVENT_TYPES.includes(cleaned as (typeof ALLOWED_EVENT_TYPES)[number])) {
    return cleaned;
  }

  for (const eventType of ALLOWED_EVENT_TYPES) {
    if (cleaned.includes(eventType)) {
      return eventType;
    }
  }

  return "other";
}

function normalizeSentiment(value: unknown): "bullish" | "bearish" | "neutral" {
  if (typeof value !== "string") return "neutral";
  const cleaned = value.toLowerCase();
  if (cleaned.includes("bull")) return "bullish";
  if (cleaned.includes("bear")) return "bearish";
  return "neutral";
}

function normalizePredictedMove(value: unknown): "up" | "down" | "no_trade" {
  if (typeof value !== "string") return "no_trade";
  const cleaned = value.toLowerCase();
  if (cleaned.includes("up")) return "up";
  if (cleaned.includes("down")) return "down";
  return "no_trade";
}

async function classifyWithOllama(input: {
  ticker: string;
  companyName: string;
  headlines: string[];
  summary?: string;
  source: string;
  currentPrice: number;
  previousClose: number;
  intradayPercent: number;
}): Promise<ModelOutput | null> {
  const model = process.env.OLLAMA_MODEL || "llama3.2:3b";

  const prompt = `
You are a stock-news trading classifier.

Return ONLY valid JSON in this exact shape:
{"event_type":"string","sentiment":"bullish|bearish|neutral","predicted_move":"up|down|no_trade","confidence":number,"relevance_score":number,"materiality_score":number,"novelty_score":number,"priced_in_score":number,"horizon_minutes":number,"reasoning":"string"}

Allowed event_type values:
earnings
guidance
analyst
m&a
partnership
product
legal
macro
sector
financing
management
other

Rules:
- event_type must be exactly one allowed value.
- Do not return the full list of options.
- All scores must be integers from 0 to 100.
- horizon_minutes must be 30 or 60.
- reasoning must be under 18 words.
- Use only information clearly present in the headlines and summary.
- relevance_score = how clearly the news is about this company.
- materiality_score = how important this news is for short-term price.
- novelty_score = how new/non-repetitive the information is.
- priced_in_score = how likely the move is already reflected in price.
- Use "no_trade" only when relevance is low, materiality is low, or priced_in is high.
- Do not include markdown.
- Do not include any text before or after the JSON.

Ticker: ${input.ticker}
Company: ${input.companyName}
Source: ${input.source}
Current price: ${input.currentPrice}
Previous close: ${input.previousClose}
Intraday change percent: ${input.intradayPercent.toFixed(2)}

Headlines:
${input.headlines.map((h, i) => `${i + 1}. ${h}`).join("\n")}

Summary:
${input.summary || "N/A"}
`.trim();

  try {
    const res = await httpClient.post(
      `${OLLAMA_BASE_URL}/api/generate`,
      {
        model,
        prompt,
        stream: false,
        format: "json",
        options: {
          temperature: 0.1,
        },
      },
      {
        headers: {
          "Content-Type": "application/json",
        },
      }
    );

    const raw = res.data?.response?.trim();
    if (!raw) return null;

    let parsed: any;

    try {
      parsed = JSON.parse(raw);
    } catch {
      const firstBrace = raw.indexOf("{");
      const lastBrace = raw.lastIndexOf("}");
      if (firstBrace === -1 || lastBrace === -1) return null;
      parsed = JSON.parse(raw.slice(firstBrace, lastBrace + 1));
    }

    parsed.event_type = normalizeEventType(parsed.event_type);
    parsed.sentiment = normalizeSentiment(parsed.sentiment);
    parsed.predicted_move = normalizePredictedMove(parsed.predicted_move);

    if (
      !parsed ||
      typeof parsed.event_type !== "string" ||
      typeof parsed.confidence !== "number" ||
      typeof parsed.relevance_score !== "number" ||
      typeof parsed.materiality_score !== "number" ||
      typeof parsed.novelty_score !== "number" ||
      typeof parsed.priced_in_score !== "number" ||
      typeof parsed.horizon_minutes !== "number" ||
      typeof parsed.reasoning !== "string"
    ) {
      return null;
    }

    parsed.confidence = Math.max(0, Math.min(100, Math.round(parsed.confidence)));
    parsed.relevance_score = Math.max(0, Math.min(100, Math.round(parsed.relevance_score)));
    parsed.materiality_score = Math.max(0, Math.min(100, Math.round(parsed.materiality_score)));
    parsed.novelty_score = Math.max(0, Math.min(100, Math.round(parsed.novelty_score)));
    parsed.priced_in_score = Math.max(0, Math.min(100, Math.round(parsed.priced_in_score)));

    if (![30, 60].includes(parsed.horizon_minutes)) {
      parsed.horizon_minutes = 60;
    }

    return parsed as ModelOutput;
  } catch (error) {
    console.error("Ollama classify error:", error);
    return null;
  }
}

async function runScanForTickers(tickers: string[]) {
  const finnhubKey = process.env.FINNHUB_API_KEY;

  if (!finnhubKey) {
    return NextResponse.json(
      { error: "Missing FINNHUB_API_KEY" },
      { status: 500 }
    );
  }

  const ollamaReady = await ensureOllamaIsReady();
  if (!ollamaReady) {
    return NextResponse.json(
      { error: "Ollama is not running on localhost:11434" },
      { status: 500 }
    );
  }

  const today = new Date();
  const from = new Date(today);
  from.setDate(today.getDate() - 2);

  const toDate = today.toISOString().slice(0, 10);
  const fromDate = from.toISOString().slice(0, 10);

  const savedPredictions: unknown[] = [];

  for (const ticker of tickers) {
    try {
      const [profileRes, newsRes, quoteRes] = await Promise.all([
        getWithRetry("https://finnhub.io/api/v1/stock/profile2", {
          symbol: ticker,
          token: finnhubKey,
        }),
        getWithRetry("https://finnhub.io/api/v1/company-news", {
          symbol: ticker,
          from: fromDate,
          to: toDate,
          token: finnhubKey,
        }),
        getWithRetry("https://finnhub.io/api/v1/quote", {
          symbol: ticker,
          token: finnhubKey,
        }),
      ]);

      const profile: Profile = profileRes.data || {};
      const news: NewsItem[] = dedupeNews(newsRes.data || []);
      const quote: Quote = quoteRes.data;

      if (!news.length || !quote?.c) continue;

      const companyName = profile.name?.trim() || ticker;

      const filteredNews = news.filter((item) => {
        if (!item.headline) return false;
        return isRelevantHeadline(ticker, companyName, item.headline, item.summary);
      });

      const selectedNews = (filteredNews.length > 0 ? filteredNews : news).slice(0, 3);
      const latest = selectedNews[0];
      const selectedHeadlines = selectedNews.map((item) => item.headline).filter(Boolean);

      if (!latest?.headline || selectedHeadlines.length === 0) continue;

      const intradayPercent =
        quote.pc && quote.pc !== 0
          ? ((quote.c - quote.pc) / quote.pc) * 100
          : 0;

      const parsed = await classifyWithOllama({
        ticker,
        companyName,
        headlines: selectedHeadlines,
        summary: latest.summary,
        source: latest.source,
        currentPrice: quote.c,
        previousClose: quote.pc,
        intradayPercent,
      });

      const finalPrediction =
        parsed ?? {
          event_type: "other",
          sentiment: intradayPercent >= 0 ? "bullish" : "bearish",
          predicted_move: intradayPercent >= 0 ? "up" : "down",
          confidence: 35,
          relevance_score: 35,
          materiality_score: 30,
          novelty_score: 25,
          priced_in_score: 20,
          horizon_minutes: 60,
          reasoning: "Fallback signal based on price direction and recent news.",
        };

      const finalScore =
        0.35 * finalPrediction.confidence +
        0.25 * finalPrediction.relevance_score +
        0.2 * finalPrediction.materiality_score +
        0.15 * finalPrediction.novelty_score -
        0.2 * finalPrediction.priced_in_score;

      if (finalScore < 10) continue;

      const { data, error } = await supabase
        .from("predictions")
        .insert({
          ticker,
          company_name: companyName,
          headline: latest.headline,
          summary: latest.summary || null,
          source: latest.source,
          headlines_json: selectedHeadlines,
          event_type: finalPrediction.event_type,
          sentiment: finalPrediction.sentiment,
          predicted_move: finalPrediction.predicted_move,
          confidence: finalPrediction.confidence,
          relevance_score: finalPrediction.relevance_score,
          materiality_score: finalPrediction.materiality_score,
          novelty_score: finalPrediction.novelty_score,
          priced_in_score: finalPrediction.priced_in_score,
          final_score: finalScore,
          horizon_minutes: finalPrediction.horizon_minutes,
          price_at_prediction: quote.c,
          reasoning: finalPrediction.reasoning,
        })
        .select();

      if (error) {
        console.error("Supabase insert error:", error);
        continue;
      }

      if (data?.[0]) savedPredictions.push(data[0]);

      await sleep(300);
    } catch (err) {
      console.error(`Error scanning ${ticker}:`, err);
      continue;
    }
  }

  return NextResponse.json({
    success: true,
    count: savedPredictions.length,
    scanned_tickers: tickers,
    predictions: savedPredictions,
  });
}

export async function GET() {
  return runScanForTickers(WATCHLIST);
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const tickers = normalizeTickers(body?.tickers);
    return runScanForTickers(tickers);
  } catch {
    return runScanForTickers(WATCHLIST);
  }
}