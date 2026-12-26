// vatx.bd NBR OCR autofill — Vercel serverless function (POST /api/ocr-autofill).
// Reads an A-Challan / Mushak 6.3 / Mushak 9.1 image or PDF and returns
// structured fields for the user to REVIEW and edit. It never submits
// anything to NBR and never stores the uploaded file.
//
// Provider chain (env OCR_PROVIDER, comma-separated fallback order):
//   unlimited-ocr | gemini | groq
// Keys come from environment variables only (server-side, never the browser):
//   UNLIMITED_OCR_API_URL, UNLIMITED_OCR_API_KEY, UNLIMITED_OCR_MODEL
//   GEMINI_API_KEY, GEMINI_OCR_MODEL (or GEMINI_MODEL)
//   GROQ_API_KEY, GROQ_VISION_MODEL
// Fail-closed: 503 { error: "not_configured" } when no provider is configured.
// Self-contained like api/chat.js: no project imports. The deterministic
// regex parser below validates/fills whatever the provider returns.

export const config = { maxDuration: 60 };

const MAX_BYTES = 4 * 1024 * 1024; // ~4 MB decoded upload limit
const TIMEOUT_MS = 45000;
const RAW_TEXT_LIMIT = 4000;
const DOC_TYPES = ["a-challan", "mushak-6-3", "mushak-9-1", "auto"];
const MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

export const FIELD_KEYS = {
  "a-challan": ["challanNo", "date", "amount", "economicCode", "binOrTin", "name"],
  "mushak-6-3": ["sellerBin", "invoiceNo", "invoiceDate", "buyerName", "buyerBin", "taxableValue", "vatAmount", "total"],
  "mushak-9-1": ["bin", "taxPeriod", "totalSales", "outputVat", "inputVat", "netPayable"],
};

// ---------------------------------------------------------------------------
// Text normalisation + deterministic field parser (fallback / validator)
// ---------------------------------------------------------------------------

const BN_DIGITS = { "০": "0", "১": "1", "২": "2", "৩": "3", "৪": "4", "৫": "5", "৬": "6", "৭": "7", "৮": "8", "৯": "9" };

export function normalizeText(text) {
  return String(text || "")
    .replace(/[০-৯]/g, (ch) => BN_DIGITS[ch] || ch)
    .replace(/ /g, " ")
    .replace(/\r\n?/g, "\n");
}

export function detectDocType(rawText) {
  const t = normalizeText(rawText).toLowerCase();
  if (/mushak\s*9[.\- ]?1|মূসক\s*৯[.\- ]?১|monthly (vat )?return|মাসিক রিটার্ন|tax period|কর মেয়াদ/.test(t)) return "mushak-9-1";
  if (/mushak\s*6[.\- ]?3|মূসক\s*৬[.\- ]?৩|tax invoice|কর চালান/.test(t)) return "mushak-6-3";
  if (/a[-\s]?challan|এ[-\s]?চালান|challan|চালান|economic code|অর্থনৈতিক কোড|treasury/.test(t)) return "a-challan";
  return "a-challan"; // most common upload; fields stay editable in the UI
}

function lines(text) {
  return normalizeText(text).split("\n").map((l) => l.trim()).filter(Boolean);
}

// First value after a label (same line after ":" / "-", else next line).
function labeledValue(text, labelRe) {
  const ls = lines(text);
  for (let i = 0; i < ls.length; i++) {
    const m = ls[i].match(labelRe);
    if (!m) continue;
    const rest = ls[i].slice(m.index + m[0].length).replace(/^[\s:：\-–—]+/, "").trim();
    if (rest && /[A-Za-z0-9\u0980-\u09FF]/.test(rest)) return rest;
    // Heading-only line (e.g. "A-Challan", "(Tax Invoice)"): keep searching
    // unless the next line is a plain value (not another "Label: value").
    if (!rest && ls[i + 1] && !/^[^:：]{1,40}[:：]/.test(ls[i + 1])) return ls[i + 1].trim();
  }
  return null;
}

export function parseAmount(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const m = String(value).replace(/[৳]|tk\.?|bdt/gi, " ").match(/-?\d[\d,]*(\.\d{1,2})?/);
  if (!m) return null;
  const n = Number(m[0].replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

function amountField(text, labelRes) {
  for (const labelRe of [].concat(labelRes)) {
    const n = parseAmount(labeledValue(text, labelRe));
    if (n !== null) return { value: n, confidence: 0.9 };
  }
  return null;
}

function allAmounts(text) {
  return [...normalizeText(text).matchAll(/\d[\d,]{2,}(\.\d{1,2})?/g)]
    .filter((m) => m[0].replace(/\D/g, "").length < 12) // never a BIN/TIN
    .map((m) => Number(m[0].replace(/,/g, "")))
    .filter((n) => Number.isFinite(n) && n > 0);
}

// 13-digit BIN (allow spaces/hyphens between digit groups), 12-digit TIN.
function findIds(text, lengths) {
  const t = normalizeText(text);
  const out = [];
  for (const m of t.matchAll(/\d[\d\s-]{9,20}\d/g)) {
    const digits = m[0].replace(/\D/g, "");
    if (lengths.includes(digits.length) && !out.includes(digits)) out.push(digits);
  }
  return out;
}

function idNearLabel(text, labelRe, lengths) {
  const raw = labeledValue(text, labelRe);
  if (raw) {
    const ids = findIds(raw, lengths);
    if (ids.length) return { value: ids[0], confidence: 0.92 };
    const digits = raw.replace(/\D/g, "");
    if (lengths.includes(digits.length)) return { value: digits, confidence: 0.92 };
  }
  return null;
}

export function parseDate(value) {
  if (!value) return null;
  const s = normalizeText(value).trim();
  let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return isoDate(+m[1], +m[2], +m[3]);
  m = s.match(/(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})/); // dd/mm/yyyy (BD order)
  if (m) return isoDate(+m[3], +m[2], +m[1]);
  const months = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
    জানুয়ারি: 1, ফেব্রুয়ারি: 2, মার্চ: 3, এপ্রিল: 4, মে: 5, জুন: 6, জুলাই: 7, আগস্ট: 8, সেপ্টেম্বর: 9, অক্টোবর: 10, নভেম্বর: 11, ডিসেম্বর: 12 };
  m = s.match(/(\d{1,2})[\s\-]([A-Za-z]{3,9}|[ঀ-৿]+)[\s\-,]+(\d{4})/);
  if (m) {
    const mon = months[m[2].toLowerCase().slice(0, 3)] || months[m[2]];
    if (mon) return isoDate(+m[3], mon, +m[1]);
  }
  return null;
}

function isoDate(y, mo, d) {
  if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function dateField(text, labelRe) {
  const raw = labeledValue(text, labelRe);
  const iso = parseDate(raw);
  if (iso) return { value: iso, confidence: 0.9 };
  const any = parseDate(normalizeText(text));
  return any ? { value: any, confidence: 0.6 } : null;
}

// First alphanumeric token (may contain - or /) that includes a digit.
function idToken(raw, minLen) {
  if (!raw) return null;
  for (const m of raw.matchAll(/[A-Za-z0-9][A-Za-z0-9\-/]{1,24}/g)) {
    if (m[0].length >= minLen && /\d/.test(m[0])) return m[0];
  }
  return null;
}

function textField(text, labelRe, maxLen = 120) {
  const raw = labeledValue(text, labelRe);
  if (!raw) return null;
  const value = raw.replace(/\s+/g, " ").slice(0, maxLen).trim();
  if (!value || /^[\d\s-]+$/.test(value)) return null; // e.g. "Buyer BIN: 0012..." line
  return { value, confidence: 0.8 };
}

function parseTaxPeriod(text) {
  const raw = labeledValue(text, /tax period|কর মেয়াদ|মেয়াদ|period/i);
  const src = raw || normalizeText(text);
  let m = src.match(/(\d{4})-(\d{1,2})/) || src.match(/(\d{1,2})[\/.\-](\d{4})/);
  if (m) {
    const y = m[1].length === 4 ? +m[1] : +m[2];
    const mo = m[1].length === 4 ? +m[2] : +m[1];
    if (mo >= 1 && mo <= 12) return { value: `${y}-${String(mo).padStart(2, "0")}`, confidence: raw ? 0.9 : 0.6 };
  }
  const months = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
    জানুয়ারি: 1, ফেব্রুয়ারি: 2, মার্চ: 3, এপ্রিল: 4, মে: 5, জুন: 6, জুলাই: 7, আগস্ট: 8, সেপ্টেম্বর: 9, অক্টোবর: 10, নভেম্বর: 11, ডিসেম্বর: 12 };
  m = src.match(/([A-Za-z]{3,9}|[ঀ-৿]+)[\s\-,]+(\d{4})/);
  if (m) {
    const mon = months[m[1].toLowerCase()] || months[m[1]];
    if (mon) return { value: `${m[2]}-${String(mon).padStart(2, "0")}`, confidence: raw ? 0.9 : 0.6 };
  }
  return raw ? { value: raw.slice(0, 40), confidence: 0.5 } : null;
}

/** Deterministic extraction from OCR text. Returns { key: {value, confidence} }. */
export function parseOcrText(docType, rawText) {
  const text = normalizeText(rawText);
  const fields = {};
  const set = (key, field) => { if (field && field.value !== null && field.value !== "") fields[key] = field; };
  const bins = findIds(text, [13]);

  if (docType === "a-challan") {
    const challanRaw = labeledValue(text, /challan\s*(no|number|#)?|চালান\s*(নম্বর|নং)?/i);
    const challan = idToken(challanRaw, 5);
    if (challan) set("challanNo", { value: challan, confidence: 0.88 });
    set("date", dateField(text, /date|তারিখ/i));
    set("amount", amountField(text, /total amount|amount|পরিমাণ|টাকার পরিমাণ|মোট টাকা/i) ||
      (allAmounts(text).length ? { value: Math.max(...allAmounts(text)), confidence: 0.5 } : null));
    const econRaw = labeledValue(text, /economic code|অর্থনৈতিক কোড|code/i);
    const econ = (econRaw && econRaw.match(/\d(?:-\d{3,4}){2,3}|\d{4}-\d{4}/)) ||
      text.match(/\b\d(?:-\d{4}){2,3}\b/);
    if (econ) set("economicCode", { value: econ[0], confidence: econRaw ? 0.9 : 0.65 });
    set("binOrTin", idNearLabel(text, /\bBIN\b|\bTIN\b|বিআইএন|টিআইএন/i, [13, 12]) ||
      (bins.length ? { value: bins[0], confidence: 0.7 } : null) ||
      (findIds(text, [12]).length ? { value: findIds(text, [12])[0], confidence: 0.65 } : null));
    set("name", textField(text, /name of (the )?(taxpayer|depositor|person)|taxpayer name|depositor|\bname\b|নাম|জমাদানকারী/i));
  } else if (docType === "mushak-6-3") {
    set("sellerBin", idNearLabel(text, /seller.{0,20}BIN|বিক্রেতা.{0,20}(BIN|বিআইএন)|BIN/i, [13]) ||
      (bins[0] ? { value: bins[0], confidence: 0.65 } : null));
    const invRaw = labeledValue(text, /invoice\s*(no|number|#)?|চালান\s*(নম্বর|নং)/i);
    const inv = idToken(invRaw, 3);
    if (inv) set("invoiceNo", { value: inv, confidence: 0.88 });
    set("invoiceDate", dateField(text, /invoice date|date|তারিখ/i));
    set("buyerName", textField(text, /buyer|ক্রেতা/i));
    set("buyerBin", idNearLabel(text, /buyer.{0,20}BIN|ক্রেতা.{0,20}(BIN|বিআইএন)/i, [13]) ||
      (bins.length > 1 ? { value: bins[1], confidence: 0.6 } : null));
    set("taxableValue", amountField(text, /taxable value|taxable amount|করযোগ্য মূল্য|মূল্য/i));
    set("vatAmount", amountField(text, [/vat amount|মূসক পরিমাণ|ভ্যাট পরিমাণ/i, /\bvat\b/i]));
    set("total", amountField(text, /grand total|total|সর্বমোট|মোট/i) ||
      (allAmounts(text).length ? { value: Math.max(...allAmounts(text)), confidence: 0.5 } : null));
  } else if (docType === "mushak-9-1") {
    set("bin", idNearLabel(text, /\bBIN\b|বিআইএন/i, [13]) ||
      (bins[0] ? { value: bins[0], confidence: 0.7 } : null));
    set("taxPeriod", parseTaxPeriod(text));
    set("totalSales", amountField(text, /total sales|sales|মোট বিক্রয়|বিক্রয়/i));
    set("outputVat", amountField(text, /output (vat|tax)|প্রদেয় মূসক|উৎপাদন মূসক/i));
    set("inputVat", amountField(text, /input (vat|tax)|credit|রেয়াত|উপকরণ মূসক/i));
    set("netPayable", amountField(text, /net payable|payable|পরিশোধযোগ্য|নিট/i));
  }
  return fields;
}

// Validate provider-structured values; fall back to the regex parser per field.
export function mergeFields(docType, structured, rawText) {
  const regexFields = parseOcrText(docType, rawText || "");
  const out = {};
  for (const key of FIELD_KEYS[docType] || []) {
    let field = null;
    const raw = structured ? structured[key] : undefined;
    const rawValue = raw && typeof raw === "object" ? raw.value : raw;
    const rawConf = raw && typeof raw === "object" && typeof raw.confidence === "number" ? raw.confidence : 0.85;
    if (rawValue !== undefined && rawValue !== null && rawValue !== "") {
      if (/bin|tin/i.test(key)) {
        const digits = String(rawValue).replace(/\D/g, "");
        if (digits.length === 13 || (key === "binOrTin" && digits.length === 12)) field = { value: digits, confidence: rawConf };
      } else if (/amount|value|total|vat|sales|payable/i.test(key)) {
        const n = parseAmount(rawValue);
        if (n !== null) field = { value: n, confidence: rawConf };
      } else if (/date/i.test(key)) {
        const iso = parseDate(String(rawValue));
        if (iso) field = { value: iso, confidence: rawConf };
      } else {
        field = { value: String(rawValue).trim().slice(0, 160), confidence: rawConf };
      }
    }
    if (!field && regexFields[key]) field = regexFields[key];
    // Deterministic ID/date disagreement: trust the regex value, flag via lower confidence.
    if (field && regexFields[key] && /bin|tin|date/i.test(key) &&
        String(field.value) !== String(regexFields[key].value)) {
      field = { value: regexFields[key].value, confidence: Math.min(field.confidence, 0.7) };
    }
    if (field) out[key] = { value: field.value, confidence: Math.max(0, Math.min(1, field.confidence)) };
  }
  return out;
}

// ---------------------------------------------------------------------------
// Provider adapters. Each returns { docType?, structured?, rawText }.
// ---------------------------------------------------------------------------

function extractionPrompt(docType) {
  const wanted = docType === "auto"
    ? Object.entries(FIELD_KEYS).map(([d, ks]) => `${d}: ${ks.join(", ")}`).join("; ")
    : `${docType}: ${FIELD_KEYS[docType].join(", ")}`;
  return [
    "You are reading a Bangladesh NBR document (A-Challan, Mushak 6.3 tax invoice, or Mushak 9.1 VAT return).",
    `Requested docType: ${docType}. Fields: ${wanted}.`,
    "Return ONLY a JSON object: {\"docType\": \"a-challan|mushak-6-3|mushak-9-1\", \"fields\": {\"<key>\": {\"value\": <string or number>, \"confidence\": <0..1>}}, \"rawText\": \"<full transcription>\"}.",
    "BIN is 13 digits, TIN is 12 digits. Dates as YYYY-MM-DD. Amounts as plain numbers (no commas, no currency sign). taxPeriod as YYYY-MM.",
    "Omit fields you cannot read. Never guess a BIN, TIN, challan number or amount.",
  ].join("\n");
}

function parseJsonLoose(text) {
  if (!text) return null;
  const cleaned = String(text).replace(/```(?:json)?/gi, "").trim();
  try { return JSON.parse(cleaned); } catch { /* fall through */ }
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try { return JSON.parse(cleaned.slice(start, end + 1)); } catch { return null; }
  }
  return null;
}

async function fetchWithTimeout(url, options) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

class ProviderError extends Error {
  constructor(code) { super(code); this.code = code; }
}

async function tryUnlimitedOcr({ docType, mimeType, dataBase64 }) {
  const base = process.env.UNLIMITED_OCR_API_URL;
  if (!base) return null;
  if (mimeType === "application/pdf") throw new ProviderError("pdf_not_supported");
  const url = /\/chat\/completions\/?$/.test(base) ? base
    : /\/v1\/?$/.test(base) ? `${base.replace(/\/$/, "")}/chat/completions`
    : `${base.replace(/\/$/, "")}/v1/chat/completions`;
  const headers = { "Content-Type": "application/json" };
  if (process.env.UNLIMITED_OCR_API_KEY) headers.Authorization = `Bearer ${process.env.UNLIMITED_OCR_API_KEY}`;
  const res = await fetchWithTimeout(url, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: process.env.UNLIMITED_OCR_MODEL || "Unlimited-OCR",
      messages: [{
        role: "user",
        content: [
          { type: "text", text: "Transcribe all text in this Bangladesh tax document exactly as printed, preserving line breaks, labels, numbers and dates. Output only the transcription." },
          { type: "image_url", image_url: { url: `data:${mimeType};base64,${dataBase64}` } },
        ],
      }],
      temperature: 0,
    }),
  });
  if (!res.ok) throw new ProviderError(`unlimited_http_${res.status}`);
  const data = await res.json();
  const rawText = (data?.choices?.[0]?.message?.content || "").trim();
  if (!rawText) throw new ProviderError("unlimited_empty");
  const resolved = docType === "auto" ? detectDocType(rawText) : docType;
  return { docType: resolved, structured: null, rawText };
}

async function tryGemini({ docType, mimeType, dataBase64 }) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const model = process.env.GEMINI_OCR_MODEL || process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const res = await fetchWithTimeout(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{
          role: "user",
          parts: [
            { text: extractionPrompt(docType) },
            { inlineData: { mimeType, data: dataBase64 } },
          ],
        }],
        generationConfig: { responseMimeType: "application/json", temperature: 0 },
      }),
    }
  );
  if (!res.ok) throw new ProviderError(`gemini_http_${res.status}`);
  const data = await res.json();
  const text = (data?.candidates?.[0]?.content?.parts || []).map((p) => p?.text || "").join("").trim();
  const parsed = parseJsonLoose(text);
  if (!parsed) throw new ProviderError("gemini_unparseable");
  const resolved = docType !== "auto" ? docType
    : (DOC_TYPES.includes(parsed.docType) && parsed.docType !== "auto" ? parsed.docType : detectDocType(parsed.rawText || ""));
  return { docType: resolved, structured: parsed.fields || null, rawText: parsed.rawText || "" };
}

async function tryGroq({ docType, mimeType, dataBase64 }) {
  const key = process.env.GROQ_API_KEY;
  if (!key) return null;
  if (mimeType === "application/pdf") throw new ProviderError("pdf_not_supported");
  const model = process.env.GROQ_VISION_MODEL || "meta-llama/llama-4-scout-17b-16e-instruct";
  const res = await fetchWithTimeout("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [{
        role: "user",
        content: [
          { type: "text", text: extractionPrompt(docType) },
          { type: "image_url", image_url: { url: `data:${mimeType};base64,${dataBase64}` } },
        ],
      }],
    }),
  });
  if (!res.ok) throw new ProviderError(`groq_http_${res.status}`);
  const data = await res.json();
  const parsed = parseJsonLoose(data?.choices?.[0]?.message?.content || "");
  if (!parsed) throw new ProviderError("groq_unparseable");
  const resolved = docType !== "auto" ? docType
    : (DOC_TYPES.includes(parsed.docType) && parsed.docType !== "auto" ? parsed.docType : detectDocType(parsed.rawText || ""));
  return { docType: resolved, structured: parsed.fields || null, rawText: parsed.rawText || "" };
}

const PROVIDERS = {
  "unlimited-ocr": { run: tryUnlimitedOcr, configured: () => Boolean(process.env.UNLIMITED_OCR_API_URL) },
  gemini: { run: tryGemini, configured: () => Boolean(process.env.GEMINI_API_KEY) },
  groq: { run: tryGroq, configured: () => Boolean(process.env.GROQ_API_KEY) },
};

export function providerChain() {
  const raw = (process.env.OCR_PROVIDER || "").trim();
  const names = raw
    ? raw.split(",").map((s) => s.trim().toLowerCase()).filter((s) => PROVIDERS[s])
    : Object.keys(PROVIDERS);
  return [...new Set(names)];
}

// ---------------------------------------------------------------------------
// Validation + in-memory per-IP rate limit (best-effort per serverless
// instance, same spirit as the site's login throttling; chat.js has none).
// ---------------------------------------------------------------------------

const rateBuckets = new Map();
export function _resetRateLimit() { rateBuckets.clear(); }

function rateLimited(ip) {
  const limit = Number(process.env.OCR_RATE_LIMIT_PER_10MIN) || 5;
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const hits = (rateBuckets.get(ip) || []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) { rateBuckets.set(ip, hits); return true; }
  hits.push(now);
  rateBuckets.set(ip, hits);
  if (rateBuckets.size > 5000) rateBuckets.clear(); // crude memory guard
  return false;
}

function magicMatches(mimeType, buf) {
  if (mimeType === "image/jpeg") return buf[0] === 0xff && buf[1] === 0xd8;
  if (mimeType === "image/png") return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  if (mimeType === "image/webp") return buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP";
  if (mimeType === "application/pdf") return buf.toString("ascii", 0, 4) === "%PDF";
  return false;
}

export function validateRequest(body) {
  if (!body || typeof body !== "object") return { error: "invalid_body", status: 400 };
  const docType = body.docType === undefined ? "auto" : body.docType;
  if (!DOC_TYPES.includes(docType)) return { error: "invalid_doc_type", status: 400 };
  if (!MIME_TYPES.includes(body.mimeType)) return { error: "unsupported_file_type", status: 415 };
  if (typeof body.dataBase64 !== "string" || !body.dataBase64) return { error: "file_required", status: 400 };
  const dataBase64 = body.dataBase64.replace(/^data:[^;]+;base64,/, "").replace(/\s/g, "");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(dataBase64)) return { error: "invalid_base64", status: 400 };
  const approxBytes = Math.floor((dataBase64.length * 3) / 4);
  if (approxBytes > MAX_BYTES) return { error: "file_too_large", status: 413 };
  const head = Buffer.from(dataBase64.slice(0, 64), "base64");
  if (!magicMatches(body.mimeType, head)) return { error: "file_type_mismatch", status: 400 };
  return { docType, mimeType: body.mimeType, dataBase64 };
}

// ---------------------------------------------------------------------------
// Handler (same readBody/sendJson shape as api/chat.js)
// ---------------------------------------------------------------------------

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

async function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string" && req.body.length > 0) return JSON.parse(req.body);
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) return null;
  return JSON.parse(raw);
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return sendJson(res, 405, { error: "method_not_allowed" });
  }

  const ip = String(req.headers?.["x-forwarded-for"] || req.socket?.remoteAddress || "unknown").split(",")[0].trim();
  if (rateLimited(ip)) {
    res.setHeader("Retry-After", "600");
    return sendJson(res, 429, { error: "rate_limited" });
  }

  let body;
  try {
    body = await readBody(req);
  } catch {
    return sendJson(res, 400, { error: "invalid_json" });
  }

  const validated = validateRequest(body);
  if (validated.error) return sendJson(res, validated.status, { error: validated.error });

  const chain = providerChain().filter((name) => PROVIDERS[name].configured());
  if (chain.length === 0) return sendJson(res, 503, { error: "not_configured" });

  let sawPdfUnsupported = false;
  for (const name of chain) {
    try {
      const result = await PROVIDERS[name].run(validated);
      if (!result) continue;
      const fields = mergeFields(result.docType, result.structured, result.rawText);
      return sendJson(res, 200, {
        docType: result.docType,
        fields,
        rawText: String(result.rawText || "").slice(0, RAW_TEXT_LIMIT),
        provider: name,
        warning: "OCR ফলাফল যাচাই করে ব্যবহার করুন — NBR-এ কিছু জমা দেওয়া হয়নি।",
      });
    } catch (err) {
      if (err && err.code === "pdf_not_supported") sawPdfUnsupported = true;
      // Fall through to the next provider; never leak provider error bodies.
    }
  }

  if (sawPdfUnsupported && validated.mimeType === "application/pdf") {
    return sendJson(res, 415, {
      error: "pdf_not_supported_by_provider",
      hint: "PDF-এর জন্য Gemini provider লাগবে, অথবা ছবি (JPEG/PNG/WebP) আপলোড করুন।",
    });
  }
  return sendJson(res, 502, { error: "provider_failed" });
}
