// Unit tests for api/ocr-autofill.js — no dependencies, run: node --test tests/
// All samples are synthetic; no real taxpayer data.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import handler, {
  parseOcrText, detectDocType, mergeFields, parseDate, _resetRateLimit,
} from "../api/ocr-autofill.js";

const A_CHALLAN_TEXT = `
Government of Bangladesh
A-Challan
Challan No: 2526-0012345678
Date: 15/07/2025
Name: Example Trading Ltd
BIN: 0012345678901
Economic Code: 1-1133-0000-0311
Total Amount: 45,500.00
`;

const MUSHak_63_TEXT = `
মূসক ৬.৩ কর চালানপত্র (Tax Invoice)
Seller BIN: 0012345678901
Invoice No: INV-2025-0042
Invoice Date: 02/08/2025
Buyer: Sample Buyer Enterprise
Buyer BIN: 0098765432109
Taxable Value: 100,000
VAT Amount: 15,000
Grand Total: 115,000
`;

const MUSHak_91_TEXT = `
Mushak 9.1 Monthly VAT Return
BIN: 0012345678901
Tax Period: July 2025
Total Sales: 2,500,000
Output VAT: 375,000
Input VAT: 210,000
Net Payable: 165,000
`;

test("parser: A-Challan fields", () => {
  const f = parseOcrText("a-challan", A_CHALLAN_TEXT);
  assert.equal(f.challanNo.value, "2526-0012345678");
  assert.equal(f.date.value, "2025-07-15");
  assert.equal(f.amount.value, 45500);
  assert.equal(f.economicCode.value, "1-1133-0000-0311");
  assert.equal(f.binOrTin.value, "0012345678901");
  assert.match(f.name.value, /Example Trading/);
});

test("parser: Mushak 6.3 fields (Bangla heading)", () => {
  const f = parseOcrText("mushak-6-3", MUSHak_63_TEXT);
  assert.equal(f.sellerBin.value, "0012345678901");
  assert.equal(f.invoiceNo.value, "INV-2025-0042");
  assert.equal(f.invoiceDate.value, "2025-08-02");
  assert.match(f.buyerName.value, /Sample Buyer/);
  assert.equal(f.buyerBin.value, "0098765432109");
  assert.equal(f.taxableValue.value, 100000);
  assert.equal(f.vatAmount.value, 15000);
  assert.equal(f.total.value, 115000);
});

test("parser: Mushak 9.1 fields", () => {
  const f = parseOcrText("mushak-9-1", MUSHak_91_TEXT);
  assert.equal(f.bin.value, "0012345678901");
  assert.equal(f.taxPeriod.value, "2025-07");
  assert.equal(f.totalSales.value, 2500000);
  assert.equal(f.outputVat.value, 375000);
  assert.equal(f.inputVat.value, 210000);
  assert.equal(f.netPayable.value, 165000);
});

test("parser: Bengali digits normalised", () => {
  const f = parseOcrText("a-challan", "এ-চালান\nচালান নম্বর: ১২৩৪৫৬৭৮\nতারিখ: ০৫/০১/২০২৬\nটাকার পরিমাণ: ১২,৫০০");
  assert.equal(f.date.value, "2026-01-05");
  assert.equal(f.amount.value, 12500);
});

test("detectDocType", () => {
  assert.equal(detectDocType(A_CHALLAN_TEXT), "a-challan");
  assert.equal(detectDocType(MUSHak_63_TEXT), "mushak-6-3");
  assert.equal(detectDocType(MUSHak_91_TEXT), "mushak-9-1");
});

test("parseDate rejects impossible dates", () => {
  assert.equal(parseDate("32/13/2025"), null);
  assert.equal(parseDate("2025-07-15"), "2025-07-15");
});

test("mergeFields: invalid structured BIN falls back to regex; disagreement lowers confidence", () => {
  const merged = mergeFields("mushak-9-1",
    { bin: { value: "123", confidence: 0.99 }, netPayable: "1,65,000" }, MUSHak_91_TEXT);
  assert.equal(merged.bin.value, "0012345678901");
  assert.equal(merged.netPayable.value, 165000);
  const disagree = mergeFields("mushak-9-1",
    { bin: { value: "0098765432109", confidence: 0.95 } }, MUSHak_91_TEXT);
  assert.equal(disagree.bin.value, "0012345678901"); // regex (labelled) wins
  assert.ok(disagree.bin.confidence <= 0.7);
});

// --- Handler tests with mock req/res + stubbed global fetch ----------------

function mockReq(body, { method = "POST", ip = "203.0.113.7" } = {}) {
  return { method, body, headers: { "x-forwarded-for": ip }, socket: {} };
}
function mockRes() {
  return {
    statusCode: null, headers: {}, body: null,
    setHeader(k, v) { this.headers[k] = v; },
    end(s) { this.body = JSON.parse(s); },
  };
}
// Minimal valid-magic PNG header bytes, base64.
const PNG_B64 = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64),
]).toString("base64");
const PDF_B64 = Buffer.from("%PDF-1.4 synthetic").toString("base64");

const ENV_KEYS = ["OCR_PROVIDER", "UNLIMITED_OCR_API_URL", "UNLIMITED_OCR_API_KEY",
  "GEMINI_API_KEY", "GROQ_API_KEY", "OCR_RATE_LIMIT_PER_10MIN"];
beforeEach(() => {
  for (const k of ENV_KEYS) delete process.env[k];
  _resetRateLimit();
});

test("handler: 503 not_configured when no provider env set", async () => {
  const res = mockRes();
  await handler(mockReq({ docType: "auto", mimeType: "image/png", dataBase64: PNG_B64 }), res);
  assert.equal(res.statusCode, 503);
  assert.equal(res.body.error, "not_configured");
});

test("handler: validation errors", async () => {
  const cases = [
    [{ docType: "nope", mimeType: "image/png", dataBase64: PNG_B64 }, 400, "invalid_doc_type"],
    [{ docType: "auto", mimeType: "image/gif", dataBase64: PNG_B64 }, 415, "unsupported_file_type"],
    [{ docType: "auto", mimeType: "image/png", dataBase64: "" }, 400, "file_required"],
    [{ docType: "auto", mimeType: "image/png", dataBase64: "!!!not-base64!!!" }, 400, "invalid_base64"],
    // PDF bytes claiming to be PNG -> magic mismatch
    [{ docType: "auto", mimeType: "image/png", dataBase64: PDF_B64 }, 400, "file_type_mismatch"],
  ];
  for (const [body, status, error] of cases) {
    const res = mockRes();
    await handler(mockReq(body), res);
    assert.equal(res.statusCode, status, error);
    assert.equal(res.body.error, error);
  }
  const res = mockRes();
  await handler(mockReq(null, { method: "GET" }), res);
  assert.equal(res.statusCode, 405);
});

test("handler: oversize upload rejected (413)", async () => {
  const big = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(4 * 1024 * 1024 + 1024)]).toString("base64");
  const res = mockRes();
  await handler(mockReq({ docType: "auto", mimeType: "image/png", dataBase64: big }), res);
  assert.equal(res.statusCode, 413);
  assert.equal(res.body.error, "file_too_large");
});

test("handler: mock Gemini structured extraction", async () => {
  process.env.OCR_PROVIDER = "gemini";
  process.env.GEMINI_API_KEY = "test-key-not-real";
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    assert.match(String(url), /generativelanguage\.googleapis\.com/);
    assert.equal(opts.headers["x-goog-api-key"], "test-key-not-real");
    const payload = JSON.parse(opts.body);
    assert.equal(payload.contents[0].parts[1].inlineData.mimeType, "image/png");
    return {
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: JSON.stringify({
          docType: "a-challan",
          fields: { challanNo: { value: "2526-0012345678", confidence: 0.95 }, amount: 45500 },
          rawText: A_CHALLAN_TEXT,
        }) }] } }],
      }),
    };
  };
  try {
    const res = mockRes();
    await handler(mockReq({ docType: "auto", mimeType: "image/png", dataBase64: PNG_B64 }), res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.provider, "gemini");
    assert.equal(res.body.docType, "a-challan");
    assert.equal(res.body.fields.challanNo.value, "2526-0012345678");
    assert.equal(res.body.fields.amount.value, 45500);
    assert.equal(res.body.fields.binOrTin.value, "0012345678901"); // regex fill-in
  } finally { globalThis.fetch = realFetch; }
});

test("handler: mock Unlimited-OCR text -> regex extraction + fallback order", async () => {
  process.env.OCR_PROVIDER = "unlimited-ocr,gemini";
  process.env.UNLIMITED_OCR_API_URL = "https://ocr.example.test";
  process.env.GEMINI_API_KEY = "test-key-not-real";
  const realFetch = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (url) => {
    seen.push(String(url));
    return { ok: true, json: async () => ({ choices: [{ message: { content: MUSHak_91_TEXT } }] }) };
  };
  try {
    const res = mockRes();
    await handler(mockReq({ docType: "auto", mimeType: "image/png", dataBase64: PNG_B64 }), res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.provider, "unlimited-ocr");
    assert.equal(res.body.docType, "mushak-9-1");
    assert.equal(res.body.fields.netPayable.value, 165000);
    assert.match(seen[0], /ocr\.example\.test\/v1\/chat\/completions$/);
  } finally { globalThis.fetch = realFetch; }
});

test("handler: PDF with groq-only chain -> clear 415", async () => {
  process.env.OCR_PROVIDER = "groq";
  process.env.GROQ_API_KEY = "test-key-not-real";
  const res = mockRes();
  await handler(mockReq({ docType: "auto", mimeType: "application/pdf", dataBase64: PDF_B64 }), res);
  assert.equal(res.statusCode, 415);
  assert.equal(res.body.error, "pdf_not_supported_by_provider");
});

test("handler: per-IP rate limit (429)", async () => {
  process.env.OCR_RATE_LIMIT_PER_10MIN = "2";
  for (let i = 0; i < 2; i++) {
    const res = mockRes();
    await handler(mockReq({ docType: "auto", mimeType: "image/png", dataBase64: PNG_B64 }), res);
    assert.equal(res.statusCode, 503); // not_configured, but counted
  }
  const res = mockRes();
  await handler(mockReq({ docType: "auto", mimeType: "image/png", dataBase64: PNG_B64 }), res);
  assert.equal(res.statusCode, 429);
  assert.equal(res.body.error, "rate_limited");
});
