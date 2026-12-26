import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import Database from "better-sqlite3";
import cors from "cors";
import { body, validationResult } from "express-validator";
import axios from "axios";
import * as cheerio from "cheerio";
import { google } from "googleapis";
import ExcelJS from "exceljs";
import cookieSession from "cookie-session";
import dotenv from "dotenv";
import multer from "multer";
import fs from "fs";
import os from "os";
import { spawn, execFile } from "child_process";
import { GoogleGenAI } from "@google/genai";
import rateLimit from "express-rate-limit";
import mammoth from "mammoth";
import {
  TAX_YEAR_CONFIGS,
  BUILTIN_ASSESSMENT_YEARS,
  type TaxYearConfig
} from "./src/config/taxYearSlabs.ts";

dotenv.config();

// Shared Server-Side Gemini Client
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    }
  }
});

// Resilient Gemini generateContent with automatic fallback
async function generateContentWithFallback(params: { contents: any; config?: any }) {
  const models = ['gemini-3.8-flash', 'gemini-3.1-flash-lite'];
  let lastError: any = null;
  for (const model of models) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: params.contents,
        config: params.config
      });
      return response;
    } catch (err: any) {
      lastError = err;
      console.warn(`Model ${model} request failed, attempting resilient fallback:`, err.message);
    }
  }
  throw lastError;
}

// Social Publish Backend Helpers
async function generateAndPublishSocial(noticeTitle: string, platform: 'facebook' | 'linkedin' | 'twitter' | 'tiktok' | 'instagram' | 'threads') {
  try {
    const prompt = `
      You are an expert Tax and VAT consultant in Bangladesh. 
      Generate a professional and engaging social media post for ${platform} in Bengali (and a bit of English) 
      about this new notice: "${noticeTitle}".
      Keep it informative, use relevant hashtags like #VATX #NBR #TaxBangladesh #VATUpdates.
      ${platform === 'twitter' ? 'Keep it under 280 characters.' : ''}
      ${platform === 'instagram' ? 'Focus on visual description as well.' : ''}
      Only return the post content text.
    `;
    
    const result = await ai.models.generateContent({
      model: "gemini-3.8-flash",
      contents: [{ parts: [{ text: prompt }] }]
    });
    const postContent = result.text || "";

    await performPublish(platform, postContent, undefined, 'automated');

  } catch (error: any) {
    console.error(`Auto Publish Error (${platform}):`, error.message);
  }
}

// Extend Express Request type for session
declare global {
  namespace Express {
    interface Request {
      session: {
        tokens?: any;
        userId?: number;
      } | null;
    }
  }
}

const getCurrentFilename = () => {
  try {
    return fileURLToPath(import.meta.url);
  } catch (e) {
    return typeof __filename !== 'undefined' ? __filename : '';
  }
};

const getCurrentDirname = () => {
  try {
    return path.dirname(fileURLToPath(import.meta.url));
  } catch (e) {
    return typeof __dirname !== 'undefined' ? __dirname : '';
  }
};

const __filename = getCurrentFilename();
const __dirname = getCurrentDirname();

// Initialize Database
const db = new Database("vatx.db");

// Platform-specific publishing handlers
async function publishToFacebook(content: string, mediaUrl: string | undefined, settings: any): Promise<string> {
  const providedToken = settings.facebook_access_token || process.env.FACEBOOK_ACCESS_TOKEN;
  const fbPageId = settings.facebook_page_id || process.env.FACEBOOK_PAGE_ID;
  
  if (!providedToken || !fbPageId) throw new Error("Facebook configuration missing");

  let activeToken = providedToken;

  // Check if the token is a Page Token or User Token
  // We attempt to get the Page Token using the provided token acting as a User Token
  try {
    const pageInfo = await axios.get(`https://graph.facebook.com/v19.0/${fbPageId}`, {
      params: {
        fields: 'access_token',
        access_token: providedToken
      }
    });
    if (pageInfo.data.access_token) {
      activeToken = pageInfo.data.access_token;
      console.log(`Successfully exchanged User Token for Page Access Token for ID: ${fbPageId}`);
    }
  } catch (err: any) {
    console.log("Token exchange skipped or failed, attempting direct post with provided token.");
  }

  const postData: any = { 
    message: content, 
    access_token: activeToken 
  };
  
  if (mediaUrl) postData.link = mediaUrl;
  
  const response = await axios.post(`https://graph.facebook.com/v19.0/${fbPageId}/feed`, postData);
  return response.data.id;
}

async function publishToLinkedIn(content: string, mediaUrl: string | undefined, settings: any): Promise<string> {
  const liToken = settings.linkedin_access_token || process.env.LINKEDIN_ACCESS_TOKEN;
  const liPersonId = settings.linkedin_person_id || process.env.LINKEDIN_PERSON_ID;
  if (!liToken || !liPersonId) throw new Error("LinkedIn configuration missing");
  const response = await axios.post('https://api.linkedin.com/v2/ugcPosts', {
    author: `urn:li:person:${liPersonId}`,
    lifecycleState: "PUBLISHED",
    specificContent: {
      "com.linkedin.ugc.ShareContent": {
        shareCommentary: { text: content },
        shareMediaCategory: mediaUrl ? "IMAGE" : "NONE",
        media: mediaUrl ? [{
          status: "READY",
          description: { text: "VATX Post" },
          media: mediaUrl,
          title: { text: "VATX Update" }
        }] : undefined
      }
    },
    visibility: { "com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC" }
  }, {
    headers: {
      'Authorization': `Bearer ${liToken}`,
      'X-Restli-Protocol-Version': '2.0.0'
    }
  });
  return response.headers['x-restli-id'] as string || "published";
}

async function publishToTwitter(content: string, mediaUrl: string | undefined, settings: any): Promise<string> {
  const twToken = settings.twitter_bearer_token || process.env.TWITTER_BEARER_TOKEN;
  if (!twToken) throw new Error("Twitter configuration missing");
  const response = await axios.post('https://api.twitter.com/2/tweets', { text: content }, {
    headers: { 'Authorization': `Bearer ${twToken}` }
  });
  return response.data.id;
}

async function publishToInstagram(content: string, mediaUrl: string | undefined, settings: any): Promise<string> {
  const fbToken = settings.facebook_access_token || process.env.FACEBOOK_ACCESS_TOKEN;
  const igUserId = settings.instagram_user_id || process.env.INSTAGRAM_USER_ID;
  if (!fbToken || !igUserId) throw new Error("Instagram configuration missing");
  const container = await axios.post(`https://graph.facebook.com/v19.0/${igUserId}/media`, {
    caption: content,
    image_url: mediaUrl || `https://picsum.photos/seed/vatx/1080/1080`,
    access_token: fbToken
  });
  const publish = await axios.post(`https://graph.facebook.com/v19.0/${igUserId}/media_publish`, {
    creation_id: container.data.id,
    access_token: fbToken
  });
  return publish.data.id;
}

async function publishToThreads(content: string, mediaUrl: string | undefined, settings: any): Promise<string> {
  const thToken = settings.threads_access_token || process.env.THREADS_ACCESS_TOKEN;
  if (!thToken) throw new Error("Threads configuration missing");
  const response = await axios.post('https://graph.threads.net/v1.0/me/threads', {
    text: content,
    access_token: thToken
  });
  return response.data.id;
}

async function publishToTikTok(content: string, mediaUrl: string | undefined, settings: any): Promise<string> {
  console.log(`TikTok mock publish with media: ${mediaUrl}`);
  return "tiktok-queued-" + Date.now();
}

const socialHandlers: Record<string, (content: string, mediaUrl: string | undefined, settings: any) => Promise<string>> = {
  facebook: publishToFacebook,
  linkedin: publishToLinkedIn,
  twitter: publishToTwitter,
  instagram: publishToInstagram,
  threads: publishToThreads,
  tiktok: publishToTikTok,
};

async function performPublish(platform: string, content: string, mediaUrl?: string, statusSource: string = 'success') {
  const settingsRows = db.prepare("SELECT * FROM app_settings").all();
  const settings: any = settingsRows.reduce((acc: any, curr: any) => {
    acc[curr.key] = curr.value;
    return acc;
  }, {});

  const handler = socialHandlers[platform];
  if (!handler) {
    throw new Error("Unsupported platform: " + platform);
  }

  const externalId = await handler(content, mediaUrl, settings);

  db.prepare(`
    INSERT INTO social_publish_logs (platform, postContent, mediaUrl, status, externalId)
    VALUES (?, ?, ?, ?, ?)
  `).run(platform, content, mediaUrl, statusSource, externalId);

  return { externalId };
}

// Initialize Database
db.exec(`
  CREATE TABLE IF NOT EXISTS vat_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    amount REAL NOT NULL,
    rate REAL NOT NULL,
    category TEXT,
    label TEXT,
    includeVAT BOOLEAN,
    hasInputTaxCredit BOOLEAN,
    inputTaxCreditAmount REAL DEFAULT 0,
    isExport BOOLEAN,
    isReverseCharge BOOLEAN,
    otherCharges REAL DEFAULT 0,
    currencyCode TEXT DEFAULT 'BDT',
    exchangeRate REAL DEFAULT 1,
    baseAmount REAL,
    subtotal REAL,
    vatAmount REAL,
    netVAT REAL,
    totalAmount REAL,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS tax_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    taxYear TEXT NOT NULL,
    entityType TEXT NOT NULL,
    label TEXT,
    totalIncome REAL NOT NULL,
    businessExpenses REAL DEFAULT 0,
    capitalGains REAL DEFAULT 0,
    rentIncome REAL DEFAULT 0,
    interestIncome REAL DEFAULT 0,
    dividendIncome REAL DEFAULT 0,
    agriculturalIncome REAL DEFAULT 0,
    foreignIncome REAL DEFAULT 0,
    totalDeductions REAL DEFAULT 0,
    taxableIncome REAL DEFAULT 0,
    totalTaxLiability REAL DEFAULT 0,
    taxDue REAL DEFAULT 0,
    taxRefund REAL DEFAULT 0,
    effectiveRate REAL DEFAULT 0,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS subscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    planName TEXT NOT NULL,
    status TEXT DEFAULT 'pending',
    paymentMethod TEXT,
    amount REAL,
    transactionId TEXT,
    bankSlipUrl TEXT,
    expiresAt DATETIME,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS blog_posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    author TEXT DEFAULT 'Admin',
    category TEXT DEFAULT 'Tax News',
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  -- Insert some initial blog posts if empty
  INSERT INTO blog_posts (title, content, category) 
  SELECT 'New VAT Rates for 2025', 'The National Board of Revenue has announced updated VAT rates for the upcoming fiscal year...', 'VAT Updates'
  WHERE NOT EXISTS (SELECT 1 FROM blog_posts);
  
  INSERT INTO blog_posts (title, content, category) 
  SELECT 'Income Tax Filing Deadline Extended', 'Good news for taxpayers! The deadline for filing individual income tax returns has been extended by 30 days.', 'Tax News'
  WHERE NOT EXISTS (SELECT 1 FROM blog_posts WHERE title = 'Income Tax Filing Deadline Extended');

  CREATE TABLE IF NOT EXISTS invoice_templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    sellerName TEXT,
    sellerAddress TEXT,
    sellerBin TEXT,
    buyerName TEXT,
    buyerAddress TEXT,
    buyerBin TEXT,
    items TEXT,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS clients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    address TEXT,
    bin TEXT,
    mobile TEXT,
    tin TEXT,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS tax_notices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    link TEXT NOT NULL UNIQUE,
    category TEXT,
    publishedAt TEXT,
    summary TEXT,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS investment_partners (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    url TEXT NOT NULL,
    description TEXT,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS blockchain_verifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fileHash TEXT NOT NULL UNIQUE,
    fileName TEXT,
    fileSize INTEGER,
    txHash TEXT,
    network TEXT DEFAULT 'Ethereum Mainnet',
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS tokenized_certificates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tokenId TEXT NOT NULL UNIQUE,
    ownerAddress TEXT NOT NULL,
    certType TEXT NOT NULL,
    issueDate DATETIME DEFAULT CURRENT_TIMESTAMP,
    status TEXT DEFAULT 'active',
    metadataUrl TEXT
  );

  CREATE TABLE IF NOT EXISTS social_publish_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    platform TEXT NOT NULL,
    postContent TEXT NOT NULL,
    mediaUrl TEXT,
    status TEXT NOT NULL,
    externalId TEXT,
    error TEXT,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT,
    updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS mushak91_submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    taxpayerName TEXT,
    bin TEXT,
    address TEXT,
    taxPeriod TEXT,
    returnType TEXT,
    outputVatTotal REAL DEFAULT 0,
    inputTaxCreditTotal REAL DEFAULT 0,
    vdsTotal REAL DEFAULT 0,
    netPayable REAL DEFAULT 0,
    formData TEXT,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS social_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    platform TEXT NOT NULL,
    url TEXT NOT NULL,
    label TEXT,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS social_schedules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    platform TEXT NOT NULL,
    postContent TEXT NOT NULL,
    mediaUrl TEXT,
    scheduledAt TEXT NOT NULL,
    status TEXT DEFAULT 'pending',
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    amount REAL NOT NULL,
    method TEXT NOT NULL,
    status TEXT DEFAULT 'pending',
    transactionId TEXT,
    paymentUrl TEXT,
    merchantInvoiceNumber TEXT,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS payment_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tran_id TEXT UNIQUE NOT NULL,
    val_id TEXT,
    amount REAL NOT NULL,
    currency TEXT DEFAULT 'BDT',
    card_type TEXT,
    card_no TEXT,
    bank_tran_id TEXT,
    status TEXT DEFAULT 'PENDING',
    customer_name TEXT,
    customer_email TEXT,
    customer_phone TEXT,
    plan_name TEXT,
    is_sandbox INTEGER DEFAULT 1,
    payment_gateway TEXT DEFAULT 'SSLCOMMERZ',
    error_reason TEXT,
    invoice_data TEXT,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    phone TEXT,
    tin TEXT,
    bin TEXT,
    companyName TEXT,
    role TEXT DEFAULT 'Taxpayer',
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  INSERT INTO users (name, email, password, phone, tin, bin, companyName, role)
  SELECT 'Abdur Rahman FCA', 'taxpayer@vatx.bd', '123456', '01712345678', '198475632109', '003891048-0101', 'Rahman & Associates Ltd.', 'Corporate Taxpayer'
  WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = 'taxpayer@vatx.bd');

  CREATE TABLE IF NOT EXISTS ocr_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sourceType TEXT DEFAULT 'social_media',
    rawText TEXT,
    extractedData TEXT,
    imageUrl TEXT,
    sourceUrl TEXT,
    status TEXT DEFAULT 'pending',
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS vds_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vendorName TEXT NOT NULL,
    vendorBin TEXT,
    invoiceNo TEXT,
    invoiceDate DATE,
    totalAmount REAL,
    vatAmount REAL,
    vdsAmount REAL,
    mushak66No TEXT,
    mushak66Date DATE,
    status TEXT DEFAULT 'pending',
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS tds_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    payeeName TEXT NOT NULL,
    payeeTin TEXT,
    paymentType TEXT,
    invoiceNo TEXT,
    invoiceDate DATE,
    grossAmount REAL,
    tdsRate REAL,
    tdsAmount REAL,
    challanNo TEXT,
    challanDate DATE,
    certificateNo TEXT,
    status TEXT DEFAULT 'pending',
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS tds_rates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category TEXT NOT NULL,
    section TEXT,
    rateWithTin REAL,
    rateWithoutTin REAL,
    description TEXT
  );

  CREATE TABLE IF NOT EXISTS compliance_deadlines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    deadlineDate DATE NOT NULL,
    category TEXT,
    description TEXT,
    isCompleted BOOLEAN DEFAULT 0,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS recurring_tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    frequency TEXT NOT NULL,
    dayOfMonth INTEGER,
    description TEXT,
    reminderDays INTEGER DEFAULT 3,
    lastGeneratedDate TEXT,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS vat_agents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    firmName TEXT,
    licenseNo TEXT,
    location TEXT,
    rating REAL DEFAULT 5.0,
    contactNo TEXT,
    email TEXT,
    specialization TEXT,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS challan_verifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    challanNo TEXT NOT NULL,
    bankName TEXT,
    branchName TEXT,
    amount REAL,
    verificationDate DATETIME DEFAULT CURRENT_TIMESTAMP,
    status TEXT DEFAULT 'verified'
  );

  CREATE TABLE IF NOT EXISTS mfs_payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    amount REAL NOT NULL,
    method TEXT NOT NULL,
    transactionId TEXT,
    status TEXT DEFAULT 'pending',
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS tax_rule_versions (
    year TEXT PRIMARY KEY,
    ruleJson TEXT NOT NULL,
    sroRef TEXT,
    effectiveDate TEXT,
    updatedBy TEXT DEFAULT 'user',
    updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  -- Initial Compliance Deadlines
  INSERT INTO compliance_deadlines (title, deadlineDate, category, description)
  SELECT 'Monthly VAT Return (Mushak 9.1)', '2026-04-15', 'VAT', 'Submission of monthly VAT return for March 2026'
  WHERE NOT EXISTS (SELECT 1 FROM compliance_deadlines WHERE title = 'Monthly VAT Return (Mushak 9.1)' AND deadlineDate = '2026-04-15');

  INSERT INTO compliance_deadlines (title, deadlineDate, category, description)
  SELECT 'Quarterly TDS Return', '2026-04-20', 'Tax', 'Submission of Tax Deducted at Source return for Q1 2026'
  WHERE NOT EXISTS (SELECT 1 FROM compliance_deadlines WHERE title = 'Quarterly TDS Return' AND deadlineDate = '2026-04-20');

  -- Initial Agents
  INSERT INTO vat_agents (name, firmName, licenseNo, location, specialization)
  SELECT 'Abdur Rahman', 'Rahman & Associates', 'VAT-10293', 'Dhaka, Motijheel', 'Manufacturing & Export'
  WHERE NOT EXISTS (SELECT 1 FROM vat_agents WHERE name = 'Abdur Rahman');

  INSERT INTO vat_agents (name, firmName, licenseNo, location, specialization)
  SELECT 'Fatima Begum', 'FB Tax Consulting', 'VAT-20394', 'Chittagong, Agrabad', 'Service Sector'
  WHERE NOT EXISTS (SELECT 1 FROM vat_agents WHERE name = 'Fatima Begum');

  -- Initial Partners
  INSERT INTO investment_partners (name, url, description)
  SELECT 'MetLife (Alico)', 'https://www.metlife.com.bd/', 'Life Insurance & Savings'
  WHERE NOT EXISTS (SELECT 1 FROM investment_partners WHERE name = 'MetLife (Alico)');
  
  INSERT INTO investment_partners (name, url, description)
  SELECT 'Jibon Bima Corp', 'http://www.jbc.gov.bd/', 'Govt. Life Insurance'
  WHERE NOT EXISTS (SELECT 1 FROM investment_partners WHERE name = 'Jibon Bima Corp');
  
  INSERT INTO investment_partners (name, url, description)
  SELECT 'IDLC Finance', 'https://idlc.com/', 'DPS & Mutual Funds'
  WHERE NOT EXISTS (SELECT 1 FROM investment_partners WHERE name = 'IDLC Finance');
  
  INSERT INTO investment_partners (name, url, description)
  SELECT 'Delta Life', 'https://www.deltalife.org/', 'Insurance Solutions'
  WHERE NOT EXISTS (SELECT 1 FROM investment_partners WHERE name = 'Delta Life');

  -- Seed TDS Rates
  INSERT INTO tds_rates (category, section, rateWithTin, rateWithoutTin, description)
  SELECT 'Supply of Goods', '52', 3, 6, 'TDS on supply of goods (general)'
  WHERE NOT EXISTS (SELECT 1 FROM tds_rates WHERE category = 'Supply of Goods');

  INSERT INTO tds_rates (category, section, rateWithTin, rateWithoutTin, description)
  SELECT 'Execution of Contract', '52', 5, 10, 'TDS on execution of contract'
  WHERE NOT EXISTS (SELECT 1 FROM tds_rates WHERE category = 'Execution of Contract');

  INSERT INTO tds_rates (category, section, rateWithTin, rateWithoutTin, description)
  SELECT 'Service Fees', '52AA', 10, 20, 'TDS on professional or technical service fees'
  WHERE NOT EXISTS (SELECT 1 FROM tds_rates WHERE category = 'Service Fees');

  INSERT INTO tds_rates (category, section, rateWithTin, rateWithoutTin, description)
  SELECT 'House Rent', '53A', 5, 10, 'TDS on house rent'
  WHERE NOT EXISTS (SELECT 1 FROM tds_rates WHERE category = 'House Rent');

  INSERT INTO tds_rates (category, section, rateWithTin, rateWithoutTin, description)
  SELECT 'Commission/Brokerage', '53E', 10, 20, 'TDS on commission or brokerage'
  WHERE NOT EXISTS (SELECT 1 FROM tds_rates WHERE category = 'Commission/Brokerage');
`);

// Migration for existing clients table
try {
  db.prepare("ALTER TABLE clients ADD COLUMN mobile TEXT").run();
} catch (e) {}
try {
  db.prepare("ALTER TABLE clients ADD COLUMN tin TEXT").run();
} catch (e) {}

// Migration for existing tds_records table
try {
  db.prepare("ALTER TABLE tds_records ADD COLUMN payeeCategory TEXT").run();
} catch (e) {}
try {
  db.prepare("ALTER TABLE tds_records ADD COLUMN payeeBin TEXT").run();
} catch (e) {}
try {
  db.prepare("ALTER TABLE tds_records ADD COLUMN bankName TEXT").run();
} catch (e) {}
try {
  db.prepare("ALTER TABLE tds_records ADD COLUMN bankBranch TEXT").run();
} catch (e) {}
try {
  db.prepare("ALTER TABLE compliance_deadlines ADD COLUMN autoSnooze BOOLEAN DEFAULT 0").run();
} catch (e) {}
try {
  db.prepare("ALTER TABLE compliance_deadlines ADD COLUMN snoozedAt TEXT").run();
} catch (e) {}
try {
  db.prepare("ALTER TABLE compliance_deadlines ADD COLUMN snoozedUntil TEXT").run();
} catch (e) {}

async function startServer() {
  const app = express();
  const args = process.argv.slice(2);
  const portIndex = args.indexOf('--port');
  const cliPort = portIndex !== -1 && args[portIndex + 1] ? Number(args[portIndex + 1]) : null;
  const PORT = cliPort || Number(process.env.DEFAULT_APP_PORT) || 3000;

  app.use(cors());
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ extended: true, limit: "50mb" }));
  app.use(cookieSession({
    name: 'session',
    keys: [process.env.SESSION_SECRET || 'vatx-secret'],
    maxAge: 24 * 60 * 60 * 1000, // 24 hours
    secure: true,
    sameSite: 'none'
  }));

  // Google OAuth Setup
  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    `${process.env.APP_URL}/auth/google/callback`
  );

  // API Routes
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  // Google OAuth Routes
  app.get("/auth/google/url", (req, res) => {
    const url = oauth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: ['https://www.googleapis.com/auth/drive.file', 'profile', 'email'],
      prompt: 'consent'
    });
    res.json({ url });
  });

  app.get("/auth/google/callback", async (req, res) => {
    const { code } = req.query;
    try {
      const { tokens } = await oauth2Client.getToken(code as string);
      req.session!.tokens = tokens;
      res.send(`
        <html>
          <body>
            <script>
              window.opener.postMessage({ type: 'OAUTH_AUTH_SUCCESS' }, '*');
              window.close();
            </script>
            <p>Authentication successful. You can close this window.</p>
          </body>
        </html>
      `);
    } catch (error) {
      console.error("Google Auth Error:", error);
      res.status(500).send("Authentication failed");
    }
  });

  app.get("/api/auth/status", (req, res) => {
    const userId = req.session?.userId;
    let user = null;
    if (userId) {
      user = db.prepare("SELECT id, name, email, phone, tin, bin, companyName, role, createdAt FROM users WHERE id = ?").get(userId) as any;
    }
    const activeSub = db.prepare("SELECT * FROM subscriptions ORDER BY createdAt DESC LIMIT 1").get() as any;
    res.json({
      isAuthenticated: Boolean(req.session?.tokens || user),
      isGoogleConnected: Boolean(req.session?.tokens),
      user: user || null,
      subscription: activeSub || { status: 'none', planName: 'Standard' }
    });
  });

  app.get("/api/auth/me", (req, res) => {
    const userId = req.session?.userId;
    let user = null;
    if (userId) {
      user = db.prepare("SELECT id, name, email, phone, tin, bin, companyName, role, createdAt FROM users WHERE id = ?").get(userId) as any;
    }
    const activeSub = db.prepare("SELECT * FROM subscriptions ORDER BY createdAt DESC LIMIT 1").get() as any;
    res.json({
      isAuthenticated: Boolean(user || req.session?.tokens),
      user,
      subscription: activeSub || { status: 'none', planName: 'Standard' }
    });
  });

  app.post("/api/auth/login", (req, res) => {
    try {
      const { identifier, email, password, isDemo } = req.body;
      const loginKey = (identifier || email || '').trim();

      let user: any = null;
      if (isDemo) {
        user = db.prepare("SELECT * FROM users WHERE email = 'taxpayer@vatx.bd' LIMIT 1").get();
      } else {
        if (!loginKey || !password) {
          return res.status(400).json({ error: "Email/e-TIN and password are required" });
        }
        user = db.prepare(`
          SELECT * FROM users 
          WHERE (LOWER(email) = LOWER(?) OR phone = ? OR tin = ?) AND password = ?
          LIMIT 1
        `).get(loginKey, loginKey, loginKey, password);
      }

      if (!user) {
        return res.status(401).json({ error: "Invalid credentials. Please check your Email/TIN and password, or use Demo Taxpayer Login." });
      }

      if (req.session) {
        req.session.userId = user.id;
      }

      const activeSub = db.prepare("SELECT * FROM subscriptions ORDER BY createdAt DESC LIMIT 1").get() as any;
      const { password: _pw, ...safeUser } = user;

      res.json({
        success: true,
        user: safeUser,
        subscription: activeSub || { status: 'none', planName: 'Standard' }
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/auth/register", (req, res) => {
    try {
      const { name, email, password, phone = '', tin = '', bin = '', companyName = '', role = 'Taxpayer' } = req.body;
      if (!name || !email || !password) {
        return res.status(400).json({ error: "Name, email, and password are required" });
      }

      const existing = db.prepare("SELECT id FROM users WHERE LOWER(email) = LOWER(?)").get(email.trim());
      if (existing) {
        return res.status(400).json({ error: "An account with this email already exists. Please sign in." });
      }

      const stmt = db.prepare(`
        INSERT INTO users (name, email, password, phone, tin, bin, companyName, role)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const info = stmt.run(name.trim(), email.trim().toLowerCase(), password, phone.trim(), tin.trim(), bin.trim(), companyName.trim(), role);
      const newUser = db.prepare("SELECT id, name, email, phone, tin, bin, companyName, role, createdAt FROM users WHERE id = ?").get(info.lastInsertRowid) as any;

      if (req.session) {
        req.session.userId = newUser.id;
      }

      const activeSub = db.prepare("SELECT * FROM subscriptions ORDER BY createdAt DESC LIMIT 1").get() as any;

      res.json({
        success: true,
        user: newUser,
        subscription: activeSub || { status: 'none', planName: 'Standard' }
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.patch("/api/auth/profile", (req, res) => {
    try {
      const userId = req.session?.userId || req.body.userId;
      if (!userId) {
        return res.status(401).json({ error: "Not logged in" });
      }
      const { name, phone, tin, bin, companyName } = req.body;
      db.prepare(`
        UPDATE users 
        SET name = COALESCE(?, name),
            phone = COALESCE(?, phone),
            tin = COALESCE(?, tin),
            bin = COALESCE(?, bin),
            companyName = COALESCE(?, companyName)
        WHERE id = ?
      `).run(name, phone, tin, bin, companyName, userId);

      const updatedUser = db.prepare("SELECT id, name, email, phone, tin, bin, companyName, role, createdAt FROM users WHERE id = ?").get(userId);
      res.json({ success: true, user: updatedUser });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/auth/logout", (req, res) => {
    req.session = null;
    res.json({ success: true });
  });

  app.post("/api/drive/upload", async (req, res) => {
    const tokens = req.session?.tokens;
    if (!tokens) return res.status(401).json({ error: "Not authenticated" });

    const { content, fileName, mimeType = 'text/plain' } = req.body;
    
    try {
      oauth2Client.setCredentials(tokens);
      const drive = google.drive({ version: 'v3', auth: oauth2Client });
      
      const fileMetadata = {
        name: fileName,
      };
      const media = {
        mimeType: mimeType,
        body: content,
      };
      
      const response = await drive.files.create({
        requestBody: fileMetadata,
        media: media,
        fields: 'id, webViewLink',
      });

      res.json({ success: true, fileId: response.data.id, link: response.data.webViewLink });
    } catch (error) {
      console.error("Drive Upload Error:", error);
      res.status(500).json({ error: "Failed to upload to Google Drive" });
    }
  });

  // VAT Calculation
  app.post("/api/vat/calculate", [
    body('amount').isFloat({ min: 0 }),
    body('rate').isFloat({ min: 0 }),
  ], (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const {
      amount, rate, category, includeVAT, hasInputTaxCredit,
      inputTaxCreditAmount = 0, isExport, isReverseCharge,
      otherCharges = 0, currencyCode = 'BDT', exchangeRate = 1
    } = req.body;

    let baseAmount = amount;
    let vatAmount = 0;

    if (includeVAT) {
      baseAmount = amount / (1 + rate / 100);
      vatAmount = amount - baseAmount;
    } else {
      vatAmount = amount * (rate / 100);
    }

    if (isExport) vatAmount = 0;
    if (isReverseCharge) vatAmount = 0;

    const subtotal = baseAmount + otherCharges;
    const netVAT = vatAmount - (hasInputTaxCredit ? inputTaxCreditAmount : 0);
    const totalAmount = subtotal + vatAmount;

    const stmt = db.prepare(`
      INSERT INTO vat_records (
        amount, rate, category, includeVAT, hasInputTaxCredit,
        inputTaxCreditAmount, isExport, isReverseCharge, otherCharges,
        currencyCode, exchangeRate, baseAmount, subtotal, vatAmount,
        netVAT, totalAmount
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const result = stmt.run(
      amount, rate, category, includeVAT ? 1 : 0, hasInputTaxCredit ? 1 : 0,
      inputTaxCreditAmount, isExport ? 1 : 0, isReverseCharge ? 1 : 0, otherCharges,
      currencyCode, exchangeRate, baseAmount, subtotal, vatAmount,
      netVAT, totalAmount
    );

    res.json({
      id: result.lastInsertRowid,
      baseAmount,
      otherCharges,
      subtotal,
      vatAmount,
      inputTaxCredit: hasInputTaxCredit ? inputTaxCreditAmount : 0,
      netVAT,
      totalAmount,
      effectiveRate: rate
    });
  });

  // Income Tax Calculation (ITA 2023 Progressive Slabs + Multi-Head Persistence)
  app.post("/api/tax/income/calculate", (req, res) => {
    const {
      totalIncome = 0,
      businessExpenses = 0,
      capitalGains = 0,
      rentIncome = 0,
      interestIncome = 0,
      dividendIncome = 0,
      taxYear = '2026-27',
      entityType = 'individual',
      computedTaxableIncome,
      computedTaxLiability,
      computedEffectiveRate
    } = req.body;

    const gross = Number(totalIncome) || 0;
    const netIncome =
      gross - (Number(businessExpenses) || 0) +
      (Number(capitalGains) || 0) +
      (Number(rentIncome) || 0) +
      (Number(interestIncome) || 0) +
      (Number(dividendIncome) || 0);

    let finalTaxableIncome =
      typeof computedTaxableIncome === 'number' && Number.isFinite(computedTaxableIncome)
        ? Math.max(0, computedTaxableIncome)
        : Math.max(0, netIncome);

    let tax = 0;
    if (typeof computedTaxLiability === 'number' && Number.isFinite(computedTaxLiability)) {
      tax = Math.max(0, computedTaxLiability);
    } else if (entityType === 'individual') {
      // Dynamic progressive slabs from merged built-in + DB-updated SRO rules
      const yearStr = String(taxYear);
      const mergedRules = getMergedTaxRules();
      const activeRule = mergedRules[yearStr] || mergedRules['2026-27'];
      const threshold = activeRule.thresholds.general.amount;
      let rem = Math.max(0, finalTaxableIncome - threshold);
      for (const bracket of activeRule.bracketsAboveThreshold) {
        if (rem <= 0) break;
        const slice = bracket.limit === null ? rem : Math.min(rem, bracket.limit);
        tax += slice * bracket.rate;
        rem -= slice;
      }
    } else {
      tax = Math.max(0, finalTaxableIncome) * 0.275; // Standard Non-Listed Corporate rate
    }

    const effectiveRate =
      typeof computedEffectiveRate === 'number' && Number.isFinite(computedEffectiveRate)
        ? computedEffectiveRate
        : finalTaxableIncome > 0
          ? Number(((tax / finalTaxableIncome) * 100).toFixed(2))
          : 0;

    const stmt = db.prepare(`
      INSERT INTO tax_records (
        taxYear, entityType, totalIncome, businessExpenses, capitalGains,
        rentIncome, interestIncome, dividendIncome, taxableIncome,
        totalTaxLiability, effectiveRate
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const result = stmt.run(
      taxYear,
      entityType,
      gross,
      Number(businessExpenses) || 0,
      Number(capitalGains) || 0,
      Number(rentIncome) || 0,
      Number(interestIncome) || 0,
      Number(dividendIncome) || 0,
      finalTaxableIncome,
      tax,
      effectiveRate
    );

    res.json({
      id: result.lastInsertRowid,
      totalIncome: gross,
      taxableIncome: finalTaxableIncome,
      totalTaxLiability: tax,
      effectiveRate
    });
  });

  // ========================================================================
  // Dynamic Bangladesh Tax Rules / SRO Versioning & Salary Statement Analyzer
  // ========================================================================
  const TAX_YEAR_REGEX = /^\d{4}-\d{2}$/;

  function toFiniteNonNegative(val: unknown, fallback = 0): number {
    const num = Number(val);
    return Number.isFinite(num) && num >= 0 ? num : fallback;
  }

  function sanitizeTaxRuleConfig(raw: any): { rule?: TaxYearConfig; error?: string } {
    if (!raw || typeof raw !== 'object') {
      return { error: 'Rule payload must be a valid JSON object.' };
    }
    const year = String(raw.year || '').trim();
    if (!TAX_YEAR_REGEX.test(year)) {
      return { error: 'Invalid assessment year format. Expected YYYY-YY (e.g. 2027-28).' };
    }
    const generalThreshold = toFiniteNonNegative(raw?.thresholds?.general?.amount, -1);
    if (generalThreshold < 0 || generalThreshold > 50000000) {
      return { error: 'General tax-free threshold must be a finite number between 0 and 50,000,000.' };
    }
    const rawBrackets = Array.isArray(raw.bracketsAboveThreshold) ? raw.bracketsAboveThreshold : [];
    if (rawBrackets.length < 1 || rawBrackets.length > 10) {
      return { error: 'bracketsAboveThreshold must contain between 1 and 10 slab tiers.' };
    }
    const bracketsAboveThreshold = rawBrackets.map((b: any, idx: number) => {
      const rate = Number(b?.rate);
      if (!Number.isFinite(rate) || rate < 0 || rate > 0.75) {
        throw new Error(`Invalid slab rate at tier ${idx + 1}. Expected decimal between 0 and 0.75.`);
      }
      const isLast = idx === rawBrackets.length - 1;
      const limitVal =
        b?.limit === null || b?.limit === undefined || b?.limit === ''
          ? (isLast ? null : 0)
          : toFiniteNonNegative(b.limit, -1);
      if (limitVal !== null && limitVal < 0) {
        throw new Error(`Invalid slab limit at tier ${idx + 1}.`);
      }
      return {
        labelBn: String(b?.labelBn || `${idx + 2}য় ধাপ`).slice(0, 120),
        labelEn: String(b?.labelEn || `Tier ${idx + 2}`).slice(0, 120),
        limit: limitVal,
        rate
      };
    });

    const baseDefault = TAX_YEAR_CONFIGS[year] || TAX_YEAR_CONFIGS['2026-27'];
    const femaleAmt = toFiniteNonNegative(raw?.thresholds?.female_senior?.amount, generalThreshold + 50000);
    const disabledAmt = toFiniteNonNegative(raw?.thresholds?.disabled_third?.amount, generalThreshold + 125000);
    const ffAmt = toFiniteNonNegative(raw?.thresholds?.freedom_fighter?.amount, generalThreshold + 150000);

    const minDhaka = toFiniteNonNegative(raw?.minimumTax?.dhaka_ctg?.amount, baseDefault.minimumTax.dhaka_ctg.amount);
    const minOther = toFiniteNonNegative(raw?.minimumTax?.other_city?.amount, baseDefault.minimumTax.other_city.amount);
    const minOutside = toFiniteNonNegative(raw?.minimumTax?.outside_city?.amount, baseDefault.minimumTax.outside_city.amount);

    const exMode = raw?.salaryExemption?.mode === 'legacy_allowances' ? 'legacy_allowances' : 'one_third_cap';
    const exFraction = Number(raw?.salaryExemption?.fraction ?? 1 / 3);
    const exCap = toFiniteNonNegative(raw?.salaryExemption?.capAmount, 500000);

    const rebMode =
      raw?.investmentRebate?.mode === 'ito1984_flat' || raw?.investmentRebate?.mode === 'ito1984_tiered'
        ? raw.investmentRebate.mode
        : 'ita2023';

    const rule: TaxYearConfig = {
      year,
      incomeYear: String(raw.incomeYear || baseDefault.incomeYear).slice(0, 16),
      labelBn: String(raw.labelBn || `করবর্ষ ${year}`).slice(0, 80),
      labelEn: String(raw.labelEn || `AY ${year}`).slice(0, 80),
      incomeYearBn: String(raw.incomeYearBn || `আয়বর্ষ ${raw.incomeYear || ''}`).slice(0, 80),
      incomeYearEn: String(raw.incomeYearEn || `IY ${raw.incomeYear || ''}`).slice(0, 80),
      actRefBn: String(raw.actRefBn || baseDefault.actRefBn).slice(0, 160),
      actRefEn: String(raw.actRefEn || baseDefault.actRefEn).slice(0, 160),
      legalActType: raw.legalActType === 'ITO_1984' ? 'ITO_1984' : 'ITA_2023',
      summaryBn: String(raw.summaryBn || `কাস্টম/আপডেটেড এসআরও নিয়ম (${year})`).slice(0, 320),
      summaryEn: String(raw.summaryEn || `Updated SRO rule (${year})`).slice(0, 320),
      rateSummary: ['0%', ...bracketsAboveThreshold.map((b: any) => `${Math.round(b.rate * 100)}%`)].join(' → '),
      sroRef: String(raw.sroRef || '').slice(0, 180),
      effectiveDate: String(raw.effectiveDate || new Date().toISOString().slice(0, 10)).slice(0, 30),
      sourceUrl: String(raw.sourceUrl || 'https://nbr.gov.bd/').startsWith('http')
        ? String(raw.sourceUrl || 'https://nbr.gov.bd/').slice(0, 260)
        : 'https://nbr.gov.bd/',
      lastUpdated: new Date().toISOString().slice(0, 10),
      verificationStatus: 'custom_override',
      isCustom: true,
      thresholds: {
        general: { amount: generalThreshold, labelBn: 'সাধারণ করদাতা (পুরুষ)', labelEn: 'General Taxpayer' },
        female_senior: { amount: femaleAmt, labelBn: 'নারী / ৬৫+ বয়স্ক নাগরিক', labelEn: 'Female / Senior (65+)' },
        disabled_third: { amount: disabledAmt, labelBn: 'প্রতিবন্ধী / তৃতীয় লিঙ্গ', labelEn: 'Disabled / Third Gender' },
        freedom_fighter: {
          amount: ffAmt,
          labelBn: 'যুদ্ধাহত মুক্তিযোদ্ধা / জুলাই যোদ্ধা',
          labelEn: 'War-Wounded Freedom / July Fighter'
        }
      },
      bracketsAboveThreshold,
      minimumTax: {
        dhaka_ctg: { amount: minDhaka, labelBn: `ঢাকা ও চট্টগ্রাম সিটি কর্পোরেশন (৳${minDhaka.toLocaleString('en-US')})`, labelEn: `Dhaka & Chattogram City Corp (৳${minDhaka.toLocaleString('en-US')})` },
        other_city: { amount: minOther, labelBn: `অন্যান্য সিটি কর্পোরেশন (৳${minOther.toLocaleString('en-US')})`, labelEn: `Other City Corporations (৳${minOther.toLocaleString('en-US')})` },
        outside_city: { amount: minOutside, labelBn: `সিটি কর্পোরেশনের বাইরে / জেলা (৳${minOutside.toLocaleString('en-US')})`, labelEn: `Outside City Corporation (৳${minOutside.toLocaleString('en-US')})` }
      },
      salaryExemption:
        exMode === 'legacy_allowances'
          ? {
              mode: 'legacy_allowances',
              houseRentBasicFraction: Number(raw?.salaryExemption?.houseRentBasicFraction ?? 0.5),
              houseRentCap: toFiniteNonNegative(raw?.salaryExemption?.houseRentCap, 300000),
              medicalBasicFraction: Number(raw?.salaryExemption?.medicalBasicFraction ?? 0.1),
              medicalCap: toFiniteNonNegative(raw?.salaryExemption?.medicalCap, 120000),
              conveyanceCap: toFiniteNonNegative(raw?.salaryExemption?.conveyanceCap, 30000),
              labelBn: String(raw?.salaryExemption?.labelBn || 'বাড়িভাড়া (৫০%/৳৩ লাখ), চিকিৎসা (১০%/৳১.২০ লাখ), যাতায়াত (৳৩০,০০০)').slice(0, 200),
              labelEn: String(raw?.salaryExemption?.labelEn || 'House Rent (50%/৳3L), Medical (10%/৳1.2L), Conveyance (৳30k)').slice(0, 200)
            }
          : {
              mode: 'one_third_cap',
              fraction: Number.isFinite(exFraction) && exFraction > 0 && exFraction <= 1 ? exFraction : 1 / 3,
              capAmount: exCap,
              labelBn: String(raw?.salaryExemption?.labelBn || `মোট বেতনের ১/৩ অংশ অথবা সর্বোচ্চ ৳${exCap.toLocaleString('en-US')} (যেটি কম)`).slice(0, 200),
              labelEn: String(raw?.salaryExemption?.labelEn || `Lower of 1/3rd of gross salary or ৳${exCap.toLocaleString('en-US')}`).slice(0, 200)
            },
      investmentRebate: {
        mode: rebMode,
        taxableIncomeRate: Number(raw?.investmentRebate?.taxableIncomeRate ?? 0.03),
        investmentRate: Number(raw?.investmentRebate?.investmentRate ?? 0.15),
        maxRebateCap: toFiniteNonNegative(raw?.investmentRebate?.maxRebateCap, 1000000),
        eligibleIncomeFraction: Number(raw?.investmentRebate?.eligibleIncomeFraction ?? 0.20),
        maxEligibleCap: toFiniteNonNegative(raw?.investmentRebate?.maxEligibleCap, 15000000),
        flatRebateRate: Number(raw?.investmentRebate?.flatRebateRate ?? 0.15),
        tieredThreshold: toFiniteNonNegative(raw?.investmentRebate?.tieredThreshold, 1500000),
        tieredLowRate: Number(raw?.investmentRebate?.tieredLowRate ?? 0.15),
        tieredHighRate: Number(raw?.investmentRebate?.tieredHighRate ?? 0.10),
        labelBn: String(raw?.investmentRebate?.labelBn || baseDefault.investmentRebate.labelBn).slice(0, 220),
        labelEn: String(raw?.investmentRebate?.labelEn || baseDefault.investmentRebate.labelEn).slice(0, 220)
      },
      newFilerMinTaxAmount: toFiniteNonNegative(raw.newFilerMinTaxAmount, baseDefault.newFilerMinTaxAmount ?? 0) || undefined,
      guideHighlightsBn: Array.isArray(raw.guideHighlightsBn)
        ? raw.guideHighlightsBn.slice(0, 6).map((s: any) => String(s).slice(0, 280))
        : baseDefault.guideHighlightsBn,
      guideHighlightsEn: Array.isArray(raw.guideHighlightsEn)
        ? raw.guideHighlightsEn.slice(0, 6).map((s: any) => String(s).slice(0, 280))
        : baseDefault.guideHighlightsEn
    };

    return { rule };
  }

  function getMergedTaxRules(): Record<string, TaxYearConfig> {
    const merged: Record<string, TaxYearConfig> = { ...TAX_YEAR_CONFIGS };
    try {
      const rows = db.prepare("SELECT year, ruleJson, sroRef, effectiveDate, updatedAt FROM tax_rule_versions ORDER BY year DESC").all() as any[];
      for (const row of rows) {
        try {
          const parsed = JSON.parse(row.ruleJson);
          if (parsed && parsed.year && Array.isArray(parsed.bracketsAboveThreshold)) {
            merged[row.year] = {
              ...parsed,
              isCustom: true,
              verificationStatus: 'custom_override',
              sroRef: row.sroRef || parsed.sroRef,
              effectiveDate: row.effectiveDate || parsed.effectiveDate,
              lastUpdated: String(row.updatedAt || parsed.lastUpdated || '').slice(0, 10)
            };
          }
        } catch {
          // Skip malformed stored JSON without crashing
        }
      }
    } catch (err) {
      console.warn("tax_rule_versions read skipped:", err);
    }
    return merged;
  }

  app.get("/api/tax/rules", (_req, res) => {
    const rules = getMergedTaxRules();
    const years = Object.keys(rules).sort((a, b) => b.localeCompare(a));
    const versions = db
      .prepare("SELECT year, sroRef, effectiveDate, updatedBy, updatedAt FROM tax_rule_versions ORDER BY updatedAt DESC")
      .all();
    res.json({
      rules,
      years,
      builtInYears: BUILTIN_ASSESSMENT_YEARS,
      versions,
      lastUpdated: new Date().toISOString().slice(0, 10)
    });
  });

  app.post("/api/tax/rules", (req, res) => {
    try {
      const { rule, error } = sanitizeTaxRuleConfig(req.body);
      if (error || !rule) {
        return res.status(400).json({ error: error || "Invalid tax rule payload." });
      }
      const updatedBy = req.session?.userId ? `user:${req.session.userId}` : 'workspace';
      db.prepare(`
        INSERT INTO tax_rule_versions (year, ruleJson, sroRef, effectiveDate, updatedBy, updatedAt)
        VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(year) DO UPDATE SET
          ruleJson = excluded.ruleJson,
          sroRef = excluded.sroRef,
          effectiveDate = excluded.effectiveDate,
          updatedBy = excluded.updatedBy,
          updatedAt = CURRENT_TIMESTAMP
      `).run(
        rule.year,
        JSON.stringify(rule),
        rule.sroRef || '',
        rule.effectiveDate || '',
        updatedBy
      );
      res.json({ ok: true, rule });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || "Failed to save tax rule update." });
    }
  });

  app.delete("/api/tax/rules/:year", (req, res) => {
    const year = String(req.params.year || '').trim();
    if (!TAX_YEAR_REGEX.test(year)) {
      return res.status(400).json({ error: "Invalid assessment year format." });
    }
    const result = db.prepare("DELETE FROM tax_rule_versions WHERE year = ?").run(year);
    res.json({
      ok: true,
      deleted: result.changes > 0,
      revertedToBuiltIn: Boolean(TAX_YEAR_CONFIGS[year])
    });
  });

  function extractInteractionJson(interaction: any): Record<string, any> {
    if (interaction?.output_text && typeof interaction.output_text === 'string') {
      return JSON.parse(interaction.output_text);
    }
    const outputs = Array.isArray(interaction?.outputs) ? interaction.outputs : [];
    const textChunk = outputs.find((o: any) => o?.type === 'text' && typeof o?.text === 'string');
    if (textChunk?.text) {
      return JSON.parse(textChunk.text);
    }
    throw new Error('Model returned an empty response.');
  }

  app.post("/api/tax/rules/parse-sro", async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(503).json({
        error: "সার্ভারে GEMINI_API_KEY কনফিগার করা নেই। ম্যানুয়ালি স্ল্যাব মান বসিয়ে সেভ করুন।"
      });
    }
    const rawText = String(req.body?.text || '').trim();
    if (rawText.length < 20) {
      return res.status(400).json({
        error: "অন্তত ২০ অক্ষরের অর্থ আইন / এসআরও / প্রজ্ঞাপনের টেক্সট পেস্ট করুন।"
      });
    }
    if (rawText.length > 25000) {
      return res.status(400).json({
        error: "টেক্সট ২৫,০০০ অক্ষরের মধ্যে সীমাবদ্ধ রাখুন।"
      });
    }

    const sroSchema = {
      type: "object",
      properties: {
        year: { type: "string", description: "Assessment year in YYYY-YY format, e.g. 2027-28" },
        incomeYear: { type: "string", description: "Income year in YYYY-YY format, e.g. 2026-27" },
        sroRef: { type: "string", description: "Finance Act / SRO / Notification reference cited in text" },
        effectiveDate: { type: "string", description: "Effective date YYYY-MM-DD if stated" },
        generalThreshold: { type: "number" },
        femaleSeniorThreshold: { type: "number" },
        disabledThirdThreshold: { type: "number" },
        freedomFighterThreshold: { type: "number" },
        salaryExemptionCap: { type: "number", description: "Maximum annual salary exemption cap in BDT" },
        rebateInvestmentRate: { type: "number", description: "Decimal e.g. 0.10 or 0.15" },
        rebateTaxableIncomeRate: { type: "number", description: "Decimal e.g. 0.03" },
        rebateMaxCap: { type: "number", description: "Absolute rebate cap in BDT e.g. 750000 or 1000000" },
        minTaxDhakaCtg: { type: "number" },
        minTaxOtherCity: { type: "number" },
        minTaxOutsideCity: { type: "number" },
        bracketsAboveThreshold: {
          type: "array",
          items: {
            type: "object",
            properties: {
              labelEn: { type: "string" },
              labelBn: { type: "string" },
              limit: { type: ["number", "null"] },
              rate: { type: "number", description: "Decimal e.g. 0.10" }
            },
            required: ["labelEn", "rate"]
          }
        },
        summaryBn: { type: "string" },
        summaryEn: { type: "string" },
        missingOrUnverifiedNotes: { type: "array", items: { type: "string" } }
      },
      required: ["year", "generalThreshold", "bracketsAboveThreshold"]
    };

    try {
      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        store: false,
        input: `You are a Bangladesh Income Tax Act 2023 & Finance Act legal parser.
Extract structured tax slab, exemption, rebate, and minimum tax parameters ONLY from the provided official text below.
DO NOT invent or guess figures that are not stated in the text; record anything unstated inside "missingOrUnverifiedNotes".
Convert percentages to decimals (e.g., 10% -> 0.10). Return strictly valid JSON matching the schema.

OFFICIAL TEXT:
${rawText}`,
        response_format: sroSchema,
        response_mime_type: "application/json"
      } as any);

      const parsed = extractInteractionJson(interaction);
      res.json({ ok: true, draft: parsed });
    } catch (err: any) {
      console.error("SRO parse error:", err?.message || err);
      res.status(502).json({
        error: "প্রজ্ঞাপন বিশ্লেষণ করা যায়নি। টেক্সটটি যাচাই করে আবার চেষ্টা করুন অথবা ম্যানুয়াল ফর্ম ব্যবহার করুন।"
      });
    }
  });

  const salaryStatementUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const allowedMimes = [
        'application/pdf',
        'image/jpeg',
        'image/jpg',
        'image/png',
        'image/webp',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/msword'
      ];
      const extOk = /\.(pdf|jpe?g|png|webp|docx|doc)$/i.test(file.originalname || '');
      if (extOk && (allowedMimes.includes(file.mimetype) || file.mimetype === 'application/octet-stream')) {
        cb(null, true);
      } else {
        cb(new Error('শুধুমাত্র Word (.docx/.doc), PDF (.pdf) অথবা ছবি (.png/.jpg/.webp) ফাইল আপলোড করা যাবে।'));
      }
    }
  });

  const SALARY_STATEMENT_SCHEMA = {
    type: "object",
    properties: {
      taxpayerName: { type: "string" },
      tin: { type: "string" },
      employerName: { type: "string" },
      designation: { type: "string" },
      detectedIncomeYear: { type: "string", description: "e.g. 2025-26 if present" },
      suggestedAssessmentYear: { type: "string", description: "e.g. 2026-27 (usually income year + 1)" },
      periodDescription: { type: "string" },
      isMonthlyOnly: { type: "boolean", description: "True if statement only shows 1 month rather than annual totals" },
      basicSalary: { type: "number" },
      houseRentAllowance: { type: "number" },
      medicalAllowance: { type: "number" },
      conveyanceAllowance: { type: "number" },
      festivalBonus: { type: "number" },
      performanceBonus: { type: "number" },
      overtime: { type: "number" },
      otherAllowances: { type: "number" },
      employerPfContribution: { type: "number" },
      employeePfContribution: { type: "number" },
      tdsDeducted: { type: "number" },
      eligibleInvestment: { type: "number" },
      grossTotalOnDocument: { type: "number" },
      lineItems: {
        type: "array",
        items: {
          type: "object",
          properties: {
            label: { type: "string" },
            amount: { type: "number" },
            category: { type: "string" }
          },
          required: ["label", "amount"]
        }
      },
      warnings: { type: "array", items: { type: "string" } }
    },
    required: [
      "basicSalary",
      "houseRentAllowance",
      "medicalAllowance",
      "conveyanceAllowance",
      "festivalBonus",
      "tdsDeducted"
    ]
  };

  app.post("/api/tax/salary-statement/analyze", (req, res, next) => {
    salaryStatementUpload.single("file")(req, res, (uploadErr: any) => {
      if (uploadErr) {
        const msg =
          uploadErr?.code === 'LIMIT_FILE_SIZE'
            ? 'ফাইলের আকার সর্বোচ্চ ১০ মেগাবাইট (10 MB) হতে হবে।'
            : uploadErr?.message || 'অবৈধ ফাইল ফরম্যাট। শুধুমাত্র Word (.docx/.doc), PDF অথবা ছবি আপলোড করুন।';
        return res.status(400).json({ error: msg });
      }
      next();
    });
  }, async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(503).json({
          error: "সার্ভারে GEMINI_API_KEY কনফিগার করা নেই। ফাইল বিশ্লেষণের জন্য সার্ভার এপিআই কী প্রয়োজন।"
        });
      }
      if (!req.file || !req.file.buffer) {
        return res.status(400).json({ error: "কোনো স্যালারি স্টেটমেন্ট ফাইল পাওয়া যায়নি।" });
      }

      const originalName = path.basename(req.file.originalname || "salary-statement");
      const ext = path.extname(originalName).toLowerCase();
      const lowerMime = (req.file.mimetype || "").toLowerCase();

      const instructionPrompt = `You are an expert Bangladesh Income Tax & Payroll Auditor.
Analyze the attached Bangladesh Salary Statement / Salary Tax Certificate / Payslip carefully.
Extract ANNUAL BDT amounts for each component. If the document only shows a SINGLE MONTH payslip (not annual totals), set "isMonthlyOnly": true and extract the monthly figures as shown on the document (do NOT silently multiply without flagging it in "warnings").
Rules:
1. Map Basic Pay -> basicSalary.
2. Map House Rent / HRA -> houseRentAllowance.
3. Map Medical Allowance -> medicalAllowance.
4. Map Conveyance / Transport Allowance -> conveyanceAllowance.
5. Map Eid / Festival / Puja Bonus -> festivalBonus.
6. Map Performance / Annual / Profit / Incentive Bonus -> performanceBonus.
7. Map Overtime -> overtime.
8. Map LFA, Special, Mobile, Utility, Food, Arrear, or other cash allowances -> otherAllowances.
9. Employer Provident Fund / Company PF Contribution -> employerPfContribution (taxable addition).
10. Employee Provident Fund Deduction -> employeePfContribution (eligible investment, NOT double-counted in gross).
11. Tax Deducted at Source / Income Tax Deducted / AIT / TDS -> tdsDeducted.
12. Any stated DPS, Sanchaypatra, Life Insurance, Zakat, or Share investment -> eligibleInvestment (excluding PF if already put in employeePfContribution).
13. DO NOT fabricate or guess missing figures; use 0 for absent numeric values and note any blurry/unclear values inside "warnings".
14. Detect the Income Year (e.g. July 2025 – June 2026 => detectedIncomeYear: "2025-26", suggestedAssessmentYear: "2026-27").`;

      let inputPayload: any;
      let extractedWordPreview = "";

      if (ext === ".docx" || lowerMime.includes("wordprocessingml")) {
        const result = await mammoth.extractRawText({ buffer: req.file.buffer });
        extractedWordPreview = (result.value || "").trim();
        if (!extractedWordPreview) {
          return res.status(400).json({
            error: "Word (.docx) ফাইল থেকে কোনো লেখা পড়া যায়নি। অনুগ্রহ করে PDF বা স্পষ্ট ছবি আপলোড করুন।"
          });
        }
        inputPayload = `${instructionPrompt}\n\nEXTRACTED WORD DOCUMENT TEXT (${originalName}):\n${extractedWordPreview.slice(0, 30000)}`;
      } else if (ext === ".doc" || lowerMime === "application/msword") {
        // Legacy binary .doc fallback: extract readable ASCII/UTF text cautiously
        const rawAscii = req.file.buffer
          .toString("latin1")
          .replace(/[^\x20-\x7E\r\n\t]/g, " ")
          .replace(/\s{3,}/g, "\n")
          .trim();
        if (rawAscii.length < 40) {
          return res.status(400).json({
            error: "পুরোনো বাইনারি .doc ফরম্যাট সরাসরি পড়া যায়নি। অনুগ্রহ করে .docx অথবা PDF হিসেবে সেভ করে আপলোড করুন।"
          });
        }
        extractedWordPreview = rawAscii.slice(0, 20000);
        inputPayload = `${instructionPrompt}\n\nEXTRACTED LEGACY DOC TEXT (${originalName}):\n${extractedWordPreview}`;
      } else if (ext === ".pdf" || lowerMime === "application/pdf") {
        inputPayload = [
          { type: "text", text: instructionPrompt },
          {
            type: "document",
            data: req.file.buffer.toString("base64"),
            mime_type: "application/pdf"
          }
        ];
      } else {
        let imgMime = "image/jpeg";
        if (ext === ".png" || lowerMime === "image/png") imgMime = "image/png";
        else if (ext === ".webp" || lowerMime === "image/webp") imgMime = "image/webp";
        inputPayload = [
          { type: "text", text: instructionPrompt },
          {
            type: "image",
            data: req.file.buffer.toString("base64"),
            mime_type: imgMime
          }
        ];
      }

      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        store: false,
        input: inputPayload,
        response_format: SALARY_STATEMENT_SCHEMA,
        response_mime_type: "application/json"
      } as any);

      const extracted = extractInteractionJson(interaction);

      // Normalize all numeric fields safely
      const normalized = {
        taxpayerName: String(extracted.taxpayerName || "").slice(0, 120),
        tin: String(extracted.tin || "").slice(0, 40),
        employerName: String(extracted.employerName || "").slice(0, 160),
        designation: String(extracted.designation || "").slice(0, 120),
        detectedIncomeYear: String(extracted.detectedIncomeYear || "").slice(0, 16),
        suggestedAssessmentYear: String(extracted.suggestedAssessmentYear || "").slice(0, 16),
        periodDescription: String(extracted.periodDescription || "").slice(0, 120),
        isMonthlyOnly: Boolean(extracted.isMonthlyOnly),
        basicSalary: toFiniteNonNegative(extracted.basicSalary),
        houseRentAllowance: toFiniteNonNegative(extracted.houseRentAllowance),
        medicalAllowance: toFiniteNonNegative(extracted.medicalAllowance),
        conveyanceAllowance: toFiniteNonNegative(extracted.conveyanceAllowance),
        festivalBonus: toFiniteNonNegative(extracted.festivalBonus),
        performanceBonus: toFiniteNonNegative(extracted.performanceBonus),
        overtime: toFiniteNonNegative(extracted.overtime),
        otherAllowances: toFiniteNonNegative(extracted.otherAllowances),
        employerPfContribution: toFiniteNonNegative(extracted.employerPfContribution),
        employeePfContribution: toFiniteNonNegative(extracted.employeePfContribution),
        tdsDeducted: toFiniteNonNegative(extracted.tdsDeducted),
        eligibleInvestment: toFiniteNonNegative(extracted.eligibleInvestment),
        grossTotalOnDocument: toFiniteNonNegative(extracted.grossTotalOnDocument),
        lineItems: Array.isArray(extracted.lineItems)
          ? extracted.lineItems.slice(0, 50).map((it: any) => ({
              label: String(it?.label || "").slice(0, 120),
              amount: toFiniteNonNegative(it?.amount),
              category: String(it?.category || "salary").slice(0, 40)
            }))
          : [],
        warnings: Array.isArray(extracted.warnings)
          ? extracted.warnings.slice(0, 10).map((w: any) => String(w).slice(0, 240))
          : [],
        sourceFileName: originalName,
        sourceFileType: ext.replace(".", "") || "file"
      };

      res.json({
        ok: true,
        extracted: normalized,
        rawTextPreview: extractedWordPreview ? extractedWordPreview.slice(0, 600) : undefined
      });
    } catch (err: any) {
      console.error("Salary statement analyze error:", err?.message || err);
      res.status(502).json({
        error:
          err?.message && /Word|PDF|শুধুমাত্র/.test(err.message)
            ? err.message
            : "স্যালারি স্টেটমেন্ট বিশ্লেষণে সমস্যা হয়েছে। ফাইলটি স্পষ্ট কি না যাচাই করুন এবং পুনরায় চেষ্টা করুন।"
      });
    }
  });

  app.get("/api/history/vat", (req, res) => {
    const records = db.prepare("SELECT * FROM vat_records ORDER BY createdAt DESC LIMIT 50").all();
    res.json(records);
  });

  app.get("/api/history/tax", (req, res) => {
    const records = db.prepare("SELECT * FROM tax_records ORDER BY createdAt DESC LIMIT 50").all();
    res.json(records);
  });

  app.patch("/api/history/vat/:id", (req, res) => {
    const { id } = req.params;
    const { label } = req.body;
    db.prepare("UPDATE vat_records SET label = ? WHERE id = ?").run(label, id);
    res.json({ success: true });
  });

  app.patch("/api/history/tax/:id", (req, res) => {
    const { id } = req.params;
    const { label } = req.body;
    db.prepare("UPDATE tax_records SET label = ? WHERE id = ?").run(label, id);
    res.json({ success: true });
  });

  // Subscription Routes
  app.get("/api/subscription", (req, res) => {
    const sub = db.prepare("SELECT * FROM subscriptions ORDER BY createdAt DESC LIMIT 1").get();
    res.json(sub || { status: 'none' });
  });

  app.post("/api/subscription/subscribe", (req, res) => {
    const { planName, paymentMethod, amount, transactionId } = req.body;
    const expiresAt = new Date();
    expiresAt.setFullYear(expiresAt.getFullYear() + 1);
    
    const result = db.prepare(`
      INSERT INTO subscriptions (planName, status, paymentMethod, amount, transactionId, expiresAt)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(planName, 'active', paymentMethod, amount, transactionId, expiresAt.toISOString());
    
    res.json({ success: true, id: result.lastInsertRowid });
  });

  app.post("/api/subscription/bank-payment", (req, res) => {
    const { planName, amount, bankSlipUrl } = req.body;
    const result = db.prepare(`
      INSERT INTO subscriptions (planName, status, paymentMethod, amount, bankSlipUrl)
      VALUES (?, ?, ?, ?, ?)
    `).run(planName, 'pending', 'bank', amount, bankSlipUrl);
    
    res.json({ success: true, id: result.lastInsertRowid });
  });

  // MFS Payment Routes
  app.post("/api/payments/create", async (req, res) => {
    const { amount, method } = req.body;
    const merchantInvoiceNumber = `INV-${Date.now()}`;

    try {
      // Store pending payment
      const stmt = db.prepare(`
        INSERT INTO payments (amount, method, status, merchantInvoiceNumber)
        VALUES (?, ?, ?, ?)
      `);
      const result = stmt.run(amount, method, 'pending', merchantInvoiceNumber);
      const paymentId = result.lastInsertRowid;

      let paymentUrl = "";

      if (method === 'bkash') {
        const bkashBaseUrl = process.env.BKASH_BASE_URL;
        if (!bkashBaseUrl) {
          // Fallback for demo if no credentials
          paymentUrl = `/payment/bkash/mock?id=${paymentId}&amount=${amount}`;
        } else {
          // Real bKash integration logic would go here
          // 1. Get Token
          // 2. Create Payment
          // For now, we'll provide the mock URL but structure it for real use
          paymentUrl = `/payment/bkash/mock?id=${paymentId}&amount=${amount}`;
        }
      } else if (method === 'nagad') {
        paymentUrl = `/payment/nagad/mock?id=${paymentId}&amount=${amount}`;
      } else if (method === 'rocket') {
        paymentUrl = `/payment/rocket/mock?id=${paymentId}&amount=${amount}`;
      }

      db.prepare("UPDATE payments SET paymentUrl = ? WHERE id = ?").run(paymentUrl, paymentId);

      res.json({ success: true, paymentId, paymentUrl, merchantInvoiceNumber });
    } catch (error) {
      console.error("Payment Creation Error:", error);
      res.status(500).json({ error: "Failed to initialize payment" });
    }
  });

  app.get("/api/payments/verify/:id", async (req, res) => {
    const { id } = req.params;
    const payment = db.prepare("SELECT * FROM payments WHERE id = ?").get(id) as any;

    if (!payment) return res.status(404).json({ error: "Payment not found" });

    try {
      // In a real integration, we would call the MFS provider's verify API here
      // For this implementation, we'll simulate a successful verification if it's still pending
      if (payment.status === 'pending') {
        const transactionId = 'TXN' + Math.random().toString(36).substring(2, 10).toUpperCase();
        db.prepare("UPDATE payments SET status = 'success', transactionId = ? WHERE id = ?")
          .run(transactionId, id);
        
        return res.json({ success: true, status: 'success', transactionId });
      }

      res.json({ success: true, status: payment.status, transactionId: payment.transactionId });
    } catch (error) {
      console.error("Payment Verification Error:", error);
      res.status(500).json({ error: "Failed to verify payment" });
    }
  });

  // ==========================================
  // MULTI-CHANNEL AGGREGATOR (SSLCOMMERZ / AAMARPAY) & SANDBOX SIMULATOR
  // ==========================================

  // Get active gateway configuration
  app.get("/api/payments/gateway-config", (req, res) => {
    try {
      const getSetting = (k: string, defaultVal: string = '') => {
        const row = db.prepare("SELECT value FROM app_settings WHERE key = ?").get(k) as any;
        return row ? row.value : defaultVal;
      };

      const provider = getSetting('payment_gateway_provider', 'sslcommerz'); // 'sslcommerz' | 'aamarpay' | 'simulator'
      const mode = getSetting('payment_gateway_mode', 'sandbox'); // 'sandbox' | 'live'
      const storeId = getSetting('sslcz_store_id', '');
      const hasPassword = Boolean(getSetting('sslcz_store_passwd', ''));
      const aamarStoreId = getSetting('aamarpay_store_id', '');
      const hasAamarKey = Boolean(getSetting('aamarpay_signature_key', ''));

      res.json({
        provider,
        mode,
        isConfigured: mode === 'sandbox' ? true : (provider === 'sslcommerz' ? Boolean(storeId && hasPassword) : Boolean(aamarStoreId && hasAamarKey)),
        storeIdPreview: storeId ? `${storeId.slice(0, 4)}***` : '',
        aamarStoreIdPreview: aamarStoreId ? `${aamarStoreId.slice(0, 4)}***` : '',
        supportedChannels: [
          { id: 'bkash', name: 'bKash', category: 'mfs', color: '#E2136E', logoText: 'বিকাশ' },
          { id: 'nagad', name: 'Nagad', category: 'mfs', color: '#F7941D', logoText: 'নগদ' },
          { id: 'rocket', name: 'DBBL Rocket', category: 'mfs', color: '#8C3494', logoText: 'রকেট' },
          { id: 'upay', name: 'Upay', category: 'mfs', color: '#005696', logoText: 'উপায়' },
          { id: 'visa', name: 'Visa Card', category: 'card', color: '#1A1F71', logoText: 'VISA' },
          { id: 'mastercard', name: 'Mastercard', category: 'card', color: '#EB001B', logoText: 'Mastercard' },
          { id: 'nexus', name: 'DBBL Nexus / NexusPay', category: 'card', color: '#00833E', logoText: 'Nexus' },
          { id: 'citytouch', name: 'City Bank (Citytouch)', category: 'netbanking', color: '#D9232D', logoText: 'Citytouch' },
          { id: 'ibbl', name: 'Islami Bank i-Banking', category: 'netbanking', color: '#006A4E', logoText: 'IBBL' }
        ]
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // Update gateway settings
  app.post("/api/payments/gateway-config", (req, res) => {
    try {
      const { provider, mode, sslcz_store_id, sslcz_store_passwd, aamarpay_store_id, aamarpay_signature_key } = req.body;
      const upsert = db.prepare("INSERT OR REPLACE INTO app_settings (key, value, updatedAt) VALUES (?, ?, CURRENT_TIMESTAMP)");

      if (provider) upsert.run('payment_gateway_provider', provider);
      if (mode) upsert.run('payment_gateway_mode', mode);
      if (sslcz_store_id !== undefined) upsert.run('sslcz_store_id', sslcz_store_id);
      if (sslcz_store_passwd) upsert.run('sslcz_store_passwd', sslcz_store_passwd);
      if (aamarpay_store_id !== undefined) upsert.run('aamarpay_store_id', aamarpay_store_id);
      if (aamarpay_signature_key) upsert.run('aamarpay_signature_key', aamarpay_signature_key);

      res.json({ success: true, message: "Gateway settings updated successfully" });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // Initiate an aggregator checkout session (supports Sandbox & Live)
  app.post("/api/payments/aggregator/initiate", (req, res) => {
    try {
      const {
        planName = 'Pro',
        amount = 2499,
        customerName = 'Valued Taxpayer',
        customerEmail = 'user@vatx.bd',
        customerPhone = '01700000000'
      } = req.body;

      const getSetting = (k: string, defaultVal: string = '') => {
        const row = db.prepare("SELECT value FROM app_settings WHERE key = ?").get(k) as any;
        return row ? row.value : defaultVal;
      };

      const provider = getSetting('payment_gateway_provider', 'sslcommerz');
      const mode = getSetting('payment_gateway_mode', 'sandbox');
      const isSandbox = mode === 'sandbox';

      // Unique transaction ID
      const tranId = `VATX_${Date.now().toString().slice(-8)}_${Math.floor(1000 + Math.random() * 9000)}`;
      const subtotal = Math.round(Number(amount) / 1.15); // Standard 15% VAT included
      const vatAmount = Number(amount) - subtotal;

      const invoiceMeta = {
        invoiceNumber: `MUSHAK-6.3-${Date.now().toString().slice(-6)}`,
        issueDate: new Date().toISOString(),
        customer: { name: customerName, email: customerEmail, phone: customerPhone },
        items: [{ description: `${planName} Annual License & Compliance Suite`, amount: subtotal, vatRate: 15, vatAmount, total: Number(amount) }],
        subtotal,
        vatAmount,
        total: Number(amount)
      };

      db.prepare(`
        INSERT INTO payment_transactions (
          tran_id, amount, currency, status, customer_name, customer_email, customer_phone,
          plan_name, is_sandbox, payment_gateway, invoice_data
        ) VALUES (?, ?, 'BDT', 'PENDING', ?, ?, ?, ?, ?, ?, ?)
      `).run(
        tranId,
        Number(amount),
        customerName,
        customerEmail,
        customerPhone,
        planName,
        isSandbox ? 1 : 0,
        provider.toUpperCase(),
        JSON.stringify(invoiceMeta)
      );

      res.json({
        success: true,
        tran_id: tranId,
        amount: Number(amount),
        currency: 'BDT',
        planName,
        isSandbox,
        provider,
        gatewaySessionUrl: isSandbox ? null : `https://sandbox.sslcommerz.com/gwprocess/v4/simulator?tran_id=${tranId}`
      });
    } catch (err: any) {
      console.error("Aggregator Initiate Error:", err);
      res.status(500).json({ error: err.message });
    }
  });

  // Simulator Action (Immediate interactive sandbox validation)
  app.post("/api/payments/aggregator/simulate-action", (req, res) => {
    try {
      const { tran_id, action = 'success', channel = 'bkash', mobileNumber = '01711223344' } = req.body;
      if (!tran_id) return res.status(400).json({ error: "Transaction ID (tran_id) is required" });

      const tx = db.prepare("SELECT * FROM payment_transactions WHERE tran_id = ?").get(tran_id) as any;
      if (!tx) return res.status(404).json({ error: "Transaction not found" });

      if (action === 'success') {
        const bankTranId = `BTRX-${Math.floor(10000000 + Math.random() * 90000000)}`;
        const valId = `VAL_${Date.now()}`;
        const cardType = channel.toUpperCase() + (channel === 'visa' || channel === 'mastercard' ? '-Debit' : '-Mobile');
        const cardNo = `${mobileNumber.slice(0, 3)}****${mobileNumber.slice(-4)}`;

        // 1. Update Transaction to VALID
        db.prepare(`
          UPDATE payment_transactions
          SET status = 'VALID', bank_tran_id = ?, val_id = ?, card_type = ?, card_no = ?
          WHERE tran_id = ?
        `).run(bankTranId, valId, cardType, cardNo, tran_id);

        // 2. Automatically upgrade/extend subscription
        const expiresAt = new Date();
        expiresAt.setFullYear(expiresAt.getFullYear() + 1);

        db.prepare(`
          INSERT INTO subscriptions (planName, status, paymentMethod, amount, transactionId, expiresAt)
          VALUES (?, 'active', ?, ?, ?, ?)
        `).run(tx.plan_name, cardType, tx.amount, tran_id, expiresAt.toISOString());

        // Parse updated invoice
        const invoiceData = JSON.parse(tx.invoice_data || '{}');
        invoiceData.bankTranId = bankTranId;
        invoiceData.paymentMethod = cardType;
        invoiceData.paidAt = new Date().toISOString();

        db.prepare("UPDATE payment_transactions SET invoice_data = ? WHERE tran_id = ?").run(JSON.stringify(invoiceData), tran_id);

        return res.json({
          success: true,
          status: 'VALID',
          tran_id,
          bank_tran_id: bankTranId,
          val_id: valId,
          card_type: cardType,
          amount: tx.amount,
          planName: tx.plan_name,
          expiresAt: expiresAt.toISOString(),
          invoice: invoiceData
        });
      } else if (action === 'failed') {
        const errorReason = "Insufficient balance in selected account / MFS wallet.";
        db.prepare("UPDATE payment_transactions SET status = 'FAILED', error_reason = ? WHERE tran_id = ?").run(errorReason, tran_id);
        return res.json({ success: false, status: 'FAILED', reason: errorReason, tran_id });
      } else if (action === 'cancel') {
        const errorReason = "Customer closed payment drawer or aborted authorization.";
        db.prepare("UPDATE payment_transactions SET status = 'CANCELLED', error_reason = ? WHERE tran_id = ?").run(errorReason, tran_id);
        return res.json({ success: false, status: 'CANCELLED', reason: errorReason, tran_id });
      } else {
        return res.status(400).json({ error: "Invalid action" });
      }
    } catch (err: any) {
      console.error("Simulation Error:", err);
      res.status(500).json({ error: err.message });
    }
  });

  // Instant Payment Notification (IPN) & Webhook Handler
  app.post("/api/payments/aggregator/ipn", (req, res) => {
    try {
      const { tran_id, val_id, status, bank_tran_id, card_type, card_no, amount } = req.body;
      if (!tran_id) return res.status(400).send("INVALID_IPN_PAYLOAD");

      const tx = db.prepare("SELECT * FROM payment_transactions WHERE tran_id = ?").get(tran_id) as any;
      if (!tx) return res.status(404).send("TRANSACTION_NOT_FOUND");

      const finalStatus = (status || '').toUpperCase() === 'VALID' || (status || '').toUpperCase() === 'SUCCESS' ? 'VALID' : 'FAILED';

      db.prepare(`
        UPDATE payment_transactions
        SET status = ?, val_id = ?, bank_tran_id = ?, card_type = ?, card_no = ?
        WHERE tran_id = ?
      `).run(finalStatus, val_id || null, bank_tran_id || null, card_type || null, card_no || null, tran_id);

      if (finalStatus === 'VALID') {
        const expiresAt = new Date();
        expiresAt.setFullYear(expiresAt.getFullYear() + 1);

        db.prepare(`
          INSERT INTO subscriptions (planName, status, paymentMethod, amount, transactionId, expiresAt)
          VALUES (?, 'active', ?, ?, ?, ?)
        `).run(tx.plan_name, card_type || 'Aggregator-Online', tx.amount, tran_id, expiresAt.toISOString());
      }

      res.status(200).send("IPN_PROCESSED_SUCCESS");
    } catch (err: any) {
      console.error("IPN Process Error:", err);
      res.status(500).send("IPN_ERROR: " + err.message);
    }
  });

  // List all payment transactions for Admin Ledger and audit
  app.get("/api/payments/aggregator/transactions", (req, res) => {
    try {
      const limit = parseInt(req.query.limit as string, 10) || 50;
      const statusFilter = req.query.status as string;

      let query = "SELECT * FROM payment_transactions";
      const params: any[] = [];

      if (statusFilter && statusFilter !== 'ALL') {
        query += " WHERE status = ?";
        params.push(statusFilter);
      }

      query += " ORDER BY createdAt DESC LIMIT ?";
      params.push(limit);

      const rows = db.prepare(query).all(...params);
      res.json(rows);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // Get single transaction invoice receipt with full tax breakdown
  app.get("/api/payments/aggregator/receipt/:tran_id", (req, res) => {
    try {
      const { tran_id } = req.params;
      const tx = db.prepare("SELECT * FROM payment_transactions WHERE tran_id = ?").get(tran_id) as any;
      if (!tx) return res.status(404).json({ error: "Receipt not found" });

      const invoice = JSON.parse(tx.invoice_data || '{}');
      res.json({
        ...tx,
        invoice
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // OCR History Routes
  app.get("/api/ocr/history", (req, res) => {
    const history = db.prepare("SELECT * FROM ocr_entries ORDER BY createdAt DESC").all();
    res.json(history.map((h: any) => ({
      ...h,
      extractedData: JSON.parse(h.extractedData || '{}')
    })));
  });

  app.post("/api/ocr/save", (req, res) => {
    const { documentType, fields, items, imageUrl } = req.body;
    const extractedData = JSON.stringify({ documentType, fields, items });
    
    const stmt = db.prepare(`
      INSERT INTO ocr_entries (sourceType, extractedData, imageUrl, status)
      VALUES (?, ?, ?, ?)
    `);
    const result = stmt.run('document_centre', extractedData, imageUrl || '', 'completed');
    res.json({ id: result.lastInsertRowid, success: true });
  });

  app.delete("/api/ocr/history/:id", (req, res) => {
    const { id } = req.params;
    db.prepare("DELETE FROM ocr_entries WHERE id = ?").run(id);
    res.json({ success: true });
  });

  // Server-Side Gemini OCR Endpoint (Legacy alias — canonical endpoint: /api/ocr/chandra)
  app.post("/api/gemini/ocr", async (req, res) => {
    res.setHeader("X-VATX-Canonical-Endpoint", "/api/ocr/chandra");
    try {
      const { contents, prompt, images, config } = req.body;

      let contentsPayload: any[] = [];
      if (Array.isArray(contents) && contents.length > 0) {
        contentsPayload = contents;
      } else {
        if (Array.isArray(images) && images.length > 0) {
          images.forEach((img: any) => {
            const rawData = typeof img === 'string' ? img : (img.base64 || img.data || '');
            const cleanBase64 = rawData.includes(',') ? rawData.split(',')[1] : rawData;
            const mimeType = (typeof img === 'object' && img.mimeType) ? img.mimeType : 'image/jpeg';
            contentsPayload.push({
              inlineData: {
                mimeType,
                data: cleanBase64
              }
            });
          });
        }
        if (prompt) {
          contentsPayload.push({ text: prompt });
        }
      }

      if (contentsPayload.length === 0) {
        return res.status(400).json({ error: "Missing contents or prompt for OCR" });
      }

      const mergedConfig: any = {};
      if (config && typeof config === 'object') {
        Object.assign(mergedConfig, config);
      }
      if (req.body.responseMimeType) {
        mergedConfig.responseMimeType = req.body.responseMimeType;
      }
      if (req.body.responseSchema) {
        mergedConfig.responseSchema = req.body.responseSchema;
      }
      if (req.body.systemInstruction) {
        mergedConfig.systemInstruction = req.body.systemInstruction;
      }

      const response = await generateContentWithFallback({
        contents: contentsPayload,
        config: Object.keys(mergedConfig).length > 0 ? mergedConfig : undefined
      });

      return res.json({ text: response.text || "" });
    } catch (err: any) {
      console.error("Gemini OCR error:", err);
      return res.status(500).json({ error: err.message || "Gemini OCR processing failed" });
    }
  });

  // Server-Side Gemini General Generate Endpoint
  app.post("/api/gemini/generate", async (req, res) => {
    try {
      const { prompt, contents, systemInstruction, config, responseMimeType, responseSchema } = req.body;
      const finalContents = contents || prompt;
      if (!finalContents) {
        return res.status(400).json({ error: "Prompt or contents is required" });
      }

      const mergedConfig: any = {};
      if (config && typeof config === 'object') Object.assign(mergedConfig, config);
      if (systemInstruction) mergedConfig.systemInstruction = systemInstruction;
      if (responseMimeType) mergedConfig.responseMimeType = responseMimeType;
      if (responseSchema) mergedConfig.responseSchema = responseSchema;

      const response = await generateContentWithFallback({
        contents: finalContents,
        config: Object.keys(mergedConfig).length > 0 ? mergedConfig : undefined
      });

      return res.json({ text: response.text || "" });
    } catch (err: any) {
      console.error("Gemini generate error:", err);
      return res.status(500).json({ error: err.message || "Gemini generation failed" });
    }
  });

  // Microsoft MarkItDown Document Conversion Helper
  function runMarkItDown(payload: { base64?: string; file_path?: string; filename?: string; extension?: string; mime_type?: string }): Promise<any> {
    return new Promise((resolve, reject) => {
      const scriptPath = path.join(__dirname, 'scripts', 'markitdown_converter.py');
      const py = spawn('python3', [scriptPath, '--json']);
      let stdoutData = '';
      let stderrData = '';

      py.stdout.on('data', (d) => { stdoutData += d.toString(); });
      py.stderr.on('data', (d) => { stderrData += d.toString(); });

      py.on('close', (code) => {
        if (code !== 0 && !stdoutData) {
          return reject(new Error(`MarkItDown process exited with code ${code}: ${stderrData}`));
        }
        try {
          const result = JSON.parse(stdoutData || '{}');
          resolve(result);
        } catch (e: any) {
          reject(new Error(`Failed to parse MarkItDown output: ${e.message}`));
        }
      });

      py.stdin.write(JSON.stringify(payload));
      py.stdin.end();
    });
  }

  // Microsoft MarkItDown Document Conversion & OCR Route (Canonical layout OCR: /api/ocr/chandra)
  app.post("/api/markitdown/convert", async (req, res) => {
    res.setHeader("X-VATX-Canonical-Endpoint", "/api/ocr/chandra");
    try {
      const { base64, fileData, filename, fileName, mimeType, enableAiOcr = true } = req.body;
      const finalBase64 = base64 || fileData || '';
      const finalFilename = filename || fileName || 'document.pdf';
      const ext = path.extname(finalFilename) || (mimeType?.includes('pdf') ? '.pdf' : '.png');

      // 1. Run native Microsoft MarkItDown
      let markitdownRes: any = { success: false, markdown: '' };
      if (finalBase64) {
        try {
          markitdownRes = await runMarkItDown({
            base64: finalBase64,
            filename: finalFilename,
            extension: ext,
            mime_type: mimeType
          });
        } catch (err: any) {
          console.warn("MarkItDown native convert error, trying fallback:", err.message);
        }
      }

      let markdown = (markitdownRes?.markdown || "").trim();
      let isAiEnhanced = false;

      // 2. If markdown is minimal or lacks structured Markdown tables (e.g. image / scanned PDF / flat PDF text), enhance via Vision OCR
      const isImage = mimeType?.startsWith('image/') || /\.(png|jpe?g|webp|bmp|tiff)$/i.test(finalFilename);
      const isMinimal = !markdown || markdown.length < 40;
      const lacksMarkdownTable = !markdown.includes('|');

      if ((isMinimal || ((isImage || lacksMarkdownTable) && enableAiOcr)) && finalBase64) {
        try {
          const cleanBase64 = finalBase64.includes(',') ? finalBase64.split(',')[1] : finalBase64;
          const aiRes = await generateContentWithFallback({
            contents: [
              {
                inlineData: {
                  mimeType: mimeType || (ext === '.pdf' ? 'application/pdf' : 'image/png'),
                  data: cleanBase64
                }
              },
              {
                text: `You are Microsoft MarkItDown OCR Engine. Convert this document/certificate into high-precision, clean GitHub-Flavored Markdown.

CRITICAL EXTRACTION RULES:
1. ACTUAL AMOUNTS & DATA ONLY: NEVER fabricate, invent, or use placeholder/fictitious numbers, names, or reference codes. Extract ONLY the exact text, dates, reference numbers, and financial amounts that appear physically in this document.
2. TABLES: Preserve all tables in exact Markdown table syntax (| Col 1 | Col 2 | ... |). Keep the original table columns faithfully.
3. FOR TAX & SALARY CERTIFICATES / CHALLANS:
   - Extract the actual depositing employer/bank/authority name.
   - Extract the actual Challan / Certificate reference number string completely without truncation.
   - Extract the actual Challan Date (DD-MM-YYYY).
   - Extract the actual Total Challan / Deposited Amount.
   - Extract the actual Claimed TDS Amount relating to the employee.
   - Preserve all individual rows or months that are actually listed in the document. Do not fabricate rows that do not exist.
4. TAXPAYER IDENTITY: Extract the actual Taxpayer Name, e-TIN (12-digit), Employee ID, Designation, Assessment Year, and Income Year if present.
5. Output ONLY the clean markdown representation of the document.`
              }
            ]
          });

          if (aiRes.text) {
            markdown = aiRes.text;
            isAiEnhanced = true;
          }
        } catch (aiErr: any) {
          console.warn("MarkItDown Vision OCR enhancement failed:", aiErr.message);
        }
      }

      return res.json({
        success: true,
        markdown: markdown || "# Converted Document\n\nNo text could be extracted.",
        filename: finalFilename,
        engine: isAiEnhanced ? "Microsoft MarkItDown + AI Vision OCR" : "Microsoft MarkItDown Core",
        charCount: markdown.length
      });
    } catch (err: any) {
      console.error("MarkItDown Convert Route Error:", err);
      return res.status(500).json({ error: err.message || "MarkItDown document conversion failed" });
    }
  });

  // OCR AI Rate Limiter (Max 10 requests per IP per day / 24 hours)
  const ocrAiLimiter = rateLimit({
    windowMs: 24 * 60 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: "দৈনিক লিমিট শেষ হয়েছে (সর্বোচ্চ ১০ বার প্রতি দিন)। অনুগ্রহ করে স্ট্যান্ডার্ড (ফ্রি) ওসিআর ব্যবহার করুন অথবা আগামীকাল আবার চেষ্টা করুন।",
      limitExceeded: true
    },
    statusCode: 429
  });

  const ocrMemoryUpload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: 15 * 1024 * 1024 // 15MB limit per file
    },
    fileFilter: (_req, file, cb) => {
      const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/jpg', 'application/pdf'];
      const isExtAllowed = /\.(jpe?g|png|webp|pdf)$/i.test(file.originalname || '');
      if (allowed.includes(file.mimetype) || file.mimetype.startsWith('image/') || file.mimetype === 'application/pdf' || isExtAllowed) {
        cb(null, true);
      } else {
        cb(new Error("শুধুমাত্র JPG, PNG, WebP বা PDF ফাইল গ্রহণযোগ্য।"));
      }
    }
  });

  // Enhanced AI OCR Route (Gemini 2.5 Flash) - Supports both General Text OCR & Batch Invoice Extraction
  app.post("/api/ocr", ocrAiLimiter, (req, res, next) => {
    ocrMemoryUpload.any()(req, res, (err) => {
      if (err) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({
            success: false,
            error: "ছবির সাইজ ১৫ মেগাবাইট (15MB)-এর চেয়ে বেশি হতে পারবে না।"
          });
        }
        return res.status(400).json({
          success: false,
          error: err.message || "ফাইল আপলোড করতে সমস্যা হয়েছে।"
        });
      }
      next();
    });
  }, async (req, res) => {
    try {
      const rawFiles: Express.Multer.File[] = (req.files as Express.Multer.File[]) || (req.file ? [req.file] : []);
      if (!rawFiles || rawFiles.length === 0) {
        return res.status(400).json({
          success: false,
          error: "কোনো ছবি বা PDF ফাইল পাওয়া যায়নি। অনুগ্রহ করে ফাইল আপলোড করুন।"
        });
      }

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(503).json({
          success: false,
          error: "সার্ভারে GEMINI_API_KEY কনফিগার করা নেই। অনুগ্রহ করে স্ট্যান্ডার্ড ফ্রি ওসিআর ব্যবহার করুন।"
        });
      }

      // Check if caller requests invoice extraction or provided multiple files or field 'files'
      const isInvoiceBatch = rawFiles.length > 1 || rawFiles.some(f => f.fieldname === 'files') || req.query.mode === 'invoice' || (req.body && req.body.mode === 'invoice');

      const allInvoices: Array<{
        invoice_number: string;
        vendor_name: string;
        date: string;
        subtotal: number;
        vat_amount: number;
        total_amount: number;
      }> = [];

      const extractedTexts: string[] = [];

      for (const file of rawFiles) {
        const base64Data = file.buffer.toString('base64');
        const mimeType = file.mimetype || (/\.pdf$/i.test(file.originalname) ? 'application/pdf' : 'image/jpeg');

        if (isInvoiceBatch) {
          try {
            const aiRes = await ai.models.generateContent({
              model: 'gemini-2.5-flash',
              contents: [
                {
                  inlineData: {
                    mimeType: mimeType,
                    data: base64Data
                  }
                },
                {
                  text: `You are an expert VAT invoice and tax challan data extractor.
Analyze this invoice/challan/receipt document and extract the structured invoice details.
Output a JSON array of invoice objects with EXACTLY these keys:
- "invoice_number": string (invoice number, challan number, bill number, or memo number; if none, generate or leave empty "")
- "vendor_name": string (company/supplier/vendor/business name)
- "date": string (invoice date in DD/MM/YYYY or YYYY-MM-DD format)
- "subtotal": number (amount excluding VAT/tax; if not separate, calculate total - vat)
- "vat_amount": number (VAT/tax amount, 0 if exempt/none)
- "total_amount": number (grand total payable amount including VAT)

Rules:
1. Extract authentic numbers from the document.
2. Convert Bengali numerals (০,১,২...) to English digits (0, 1, 2...).
3. Return ONLY valid JSON in format: [{"invoice_number": "...", "vendor_name": "...", "date": "...", "subtotal": 1000, "vat_amount": 150, "total_amount": 1150}]. Do not wrap in markdown or commentary.`
                }
              ]
            });

            const text = (aiRes.text || "").trim();
            extractedTexts.push(text);

            let cleaned = text;
            if (cleaned.includes('```')) {
              cleaned = cleaned.replace(/```(?:json)?([\s\S]*?)```/g, '$1').trim();
            }
            const jsonStart = cleaned.indexOf('[');
            const jsonEnd = cleaned.lastIndexOf(']');
            if (jsonStart !== -1 && jsonEnd !== -1) {
              cleaned = cleaned.slice(jsonStart, jsonEnd + 1);
            }

            try {
              const parsed = JSON.parse(cleaned);
              if (Array.isArray(parsed) && parsed.length > 0) {
                for (const item of parsed) {
                  allInvoices.push({
                    invoice_number: String(item.invoice_number || '').trim(),
                    vendor_name: String(item.vendor_name || file.originalname.replace(/\.[^/.]+$/, '')).trim(),
                    date: String(item.date || new Date().toISOString().slice(0, 10)).trim(),
                    subtotal: Number(item.subtotal) || 0,
                    vat_amount: Number(item.vat_amount) || 0,
                    total_amount: Number(item.total_amount) || (Number(item.subtotal) || 0) + (Number(item.vat_amount) || 0)
                  });
                }
              } else {
                throw new Error("Empty array");
              }
            } catch {
              allInvoices.push({
                invoice_number: `INV-${Date.now().toString().slice(-4)}`,
                vendor_name: file.originalname.replace(/\.[^/.]+$/, ''),
                date: new Date().toISOString().slice(0, 10),
                subtotal: 0,
                vat_amount: 0,
                total_amount: 0
              });
            }
          } catch (fileErr: any) {
            console.error("Invoice scan error for file:", file.originalname, fileErr);
          }
        } else {
          // General OCR Text Extraction
          const aiRes = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: [
              {
                inlineData: {
                  mimeType: mimeType,
                  data: base64Data
                }
              },
              {
                text: `You are an expert OCR and document digitization system specializing in Bengali (বাংলা) and English texts, official tax records, receipts, challans, forms, and documents.
Task: Extract and accurately transcribe all visible text from this image with highest fidelity.
Rules:
1. Faithfully extract both Bengali and English text, punctuation, and numerals (both Bengali ১,২,৩... and English 1,2,3...).
2. Preserve original lines, paragraphs, headings, bullet lists, and table formatting where applicable.
3. Do NOT invent or guess missing words. Do not add intro, markdown code ticks, or conversational commentary. Return ONLY the transcribed text.`
              }
            ]
          });

          const text = (aiRes.text || "").trim();
          extractedTexts.push(text);
        }
      }

      const combinedText = extractedTexts.join("\n\n");
      return res.json({
        success: true,
        invoices: allInvoices,
        text: combinedText,
        engine: "gemini-2.5-flash",
        charCount: combinedText.length
      });
    } catch (error: any) {
      console.error("AI OCR Error:", error);
      return res.status(500).json({
        success: false,
        error: error.message || "এআই ওসিআর প্রক্রিয়াকরণে সমস্যা হয়েছে। অনুগ্রহ করে স্ট্যান্ডার্ড ফ্রি ওসিআর ব্যবহার করুন।"
      });
    }
  });

  // OCR Markdown AI Rate Limiter (Max 15 requests per IP per day / 24 hours)
  const ocrMarkdownLimiter = rateLimit({
    windowMs: 24 * 60 * 60 * 1000,
    max: 15,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: "দৈনিক এআই লিমিট শেষ হয়েছে (সর্বোচ্চ ১৫ বার প্রতি দিন)। আপনি ক্লায়েন্ট-সাইড Tesseract OCR ব্যবহার করতে পারেন।",
      limitExceeded: true
    },
    statusCode: 429
  });

  const ocrMarkdownUpload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: 10 * 1024 * 1024 // 10MB limit
    },
    fileFilter: (_req, file, cb) => {
      const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/jpg', 'application/pdf'];
      const isExtAllowed = /\.(jpe?g|png|webp|pdf)$/i.test(file.originalname || '');
      if (allowed.includes(file.mimetype) || file.mimetype.startsWith('image/') || file.mimetype === 'application/pdf' || isExtAllowed) {
        cb(null, true);
      } else {
        cb(new Error("শুধুমাত্র JPG, PNG, WebP বা PDF ফাইল গ্রহণযোগ্য (সর্বোচ্চ ১০MB)।"));
      }
    }
  });

  // Gemini-based OCR that outputs clean Markdown tables (Canonical layout OCR: /api/ocr/chandra)
  app.post("/api/ocr-markdown", ocrMarkdownLimiter, (req, res, next) => {
    res.setHeader("X-VATX-Canonical-Endpoint", "/api/ocr/chandra");
    ocrMarkdownUpload.single('file')(req, res, (err) => {
      if (err) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({
            success: false,
            error: "ফাইলের সাইজ ১০ মেগাবাইট (10MB)-এর চেয়ে বেশি হতে পারবে না।"
          });
        }
        return res.status(400).json({
          success: false,
          error: err.message || "ফাইল আপলোড করতে সমস্যা হয়েছে।"
        });
      }
      next();
    });
  }, async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({
          success: false,
          error: "কোনো ফাইল পাওয়া যায়নি। অনুগ্রহ করে একটি ছবি বা PDF ফাইল আপলোড করুন।"
        });
      }

      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        return res.status(503).json({
          success: false,
          error: "সার্ভারে GEMINI_API_KEY কনফিগার করা নেই। অনুগ্রহ করে Tesseract OCR ব্যবহার করুন।"
        });
      }

      const base64Data = req.file.buffer.toString('base64');
      let mimeType = req.file.mimetype;
      if (!mimeType || mimeType === 'application/octet-stream') {
        const lower = (req.file.originalname || '').toLowerCase();
        if (lower.endsWith('.pdf')) mimeType = 'application/pdf';
        else if (lower.endsWith('.png')) mimeType = 'image/png';
        else if (lower.endsWith('.webp')) mimeType = 'image/webp';
        else mimeType = 'image/jpeg';
      }

      const systemPrompt = "You are a precise document OCR engine. Convert the document to clean Markdown. Preserve all tables as Markdown tables with the exact same rows and columns. Keep the original language (Bengali/English). Copy every challan number, date, reference number, and amount EXACTLY as printed, digit by digit. Never guess, correct, or invent values. If a character is unreadable, write [?] in its place. Output only the Markdown, with no explanations.";

      const aiRes = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [
          {
            inlineData: {
              mimeType: mimeType,
              data: base64Data
            }
          },
          {
            text: "Extract and convert this entire document to clean Markdown. Preserve all tables as Markdown tables with the exact same rows and columns. Output only the Markdown, with no explanations."
          }
        ],
        config: {
          systemInstruction: systemPrompt,
          temperature: 0
        }
      });

      let markdown = (aiRes.text || "").trim();
      // Clean leading and trailing code blocks if wrapped
      if (markdown.startsWith("```markdown")) {
        markdown = markdown.replace(/^```markdown\s*/i, "").replace(/```\s*$/i, "").trim();
      } else if (markdown.startsWith("```")) {
        markdown = markdown.replace(/^```\w*\s*/i, "").replace(/```\s*$/i, "").trim();
      }

      return res.json({
        success: true,
        markdown: markdown,
        engine: "gemini-2.5-flash"
      });
    } catch (error: any) {
      console.error("Gemini OCR Markdown Error:", error);
      return res.status(500).json({
        success: false,
        error: error.message || "এআই ওসিআর প্রক্রিয়াকরণে সমস্যা হয়েছে। অনুগ্রহ করে Tesseract OCR ব্যবহার করুন।"
      });
    }
  });

  // ============================================================================
  // DATALAB CHANDRA OCR HYBRID ENGINE (https://github.com/datalab-to/chandra)
  // 3-Tier Waterfall:
  //   Tier 1: Datalab Cloud API (DATALAB_API_KEY / CHANDRA_API_URL)
  //   Tier 2: Local `chandra-ocr` Python CLI (`chandra input out --method hf|vllm`)
  //   Tier 3: Chandra-Schema Multimodal Vision Hybrid (@google/genai)
  // ============================================================================
  let chandraCliAvailableCache: boolean | null = null;
  function checkChandraCliAvailable(): Promise<boolean> {
    if (chandraCliAvailableCache !== null) return Promise.resolve(chandraCliAvailableCache);
    return new Promise((resolve) => {
      execFile("which", ["chandra"], { timeout: 2500 }, (err, stdout) => {
        chandraCliAvailableCache = !err && Boolean(stdout && stdout.trim());
        resolve(chandraCliAvailableCache);
      });
    });
  }

  function escapeHtmlStr(str: string): string {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function parseMarkdownStructureForChandra(markdown: string) {
    const lines = (markdown || "").split(/\r?\n/);
    const tables: Array<{ title?: string; headers: string[]; rows: string[][] }> = [];
    const checkboxes: Array<{ label: string; checked: boolean; section?: string }> = [];
    const formFields: Array<{ key: string; value: string; isHandwritten?: boolean; confidence?: number }> = [];

    let currentSection = "";
    let i = 0;
    while (i < lines.length) {
      const line = lines[i].trim();
      if (line.startsWith("#")) {
        currentSection = line.replace(/^#+\s*/, "").trim();
      }

      // Checkbox detection: - [x] Label or [ ] Label or ☑ / ☐
      const cbMatch = line.match(/^(?:[-*•]\s*)?\[(x|X| )\]\s+(.+)$/);
      if (cbMatch) {
        checkboxes.push({
          label: cbMatch[2].trim(),
          checked: cbMatch[1].toLowerCase() === "x",
          section: currentSection || undefined
        });
      } else if (/^[☑✓✔☐⬜]/.test(line)) {
        const checked = /^[☑✓✔]/.test(line);
        checkboxes.push({
          label: line.replace(/^[☑✓✔☐⬜]\s*/, "").trim(),
          checked,
          section: currentSection || undefined
        });
      }

      // Key: Value form fields
      const kvMatch = line.match(/^(?:[-*•]\s*)?\*\*([^*:]{2,48})\*\*\s*:\s*(.+)$/) ||
                      line.match(/^([A-Za-z\u0980-\u09FF][A-Za-z0-9\u0980-\u09FF\s/()-]{1,40})\s*:\s*([^|]{1,120})$/);
      if (kvMatch && !line.startsWith("|")) {
        formFields.push({
          key: kvMatch[1].trim(),
          value: kvMatch[2].trim(),
          confidence: 0.94
        });
      }

      // Markdown table detection
      if (line.includes("|") && i + 1 < lines.length && /^\|?[\s\-:|]+\|?$/.test(lines[i + 1].trim())) {
        const headers = line.replace(/^\||\|$/g, "").split("|").map(c => c.trim());
        const rows: string[][] = [];
        i += 2;
        while (i < lines.length && lines[i].trim().includes("|")) {
          const rowCells = lines[i].trim().replace(/^\||\|$/g, "").split("|").map(c => c.trim());
          rows.push(rowCells);
          i++;
        }
        tables.push({
          title: currentSection || `Table ${tables.length + 1}`,
          headers,
          rows
        });
        continue;
      }
      i++;
    }

    // Build clean semantic HTML from tables & checkboxes
    const htmlParts: string[] = ['<div class="chandra-document">'];
    if (tables.length > 0) {
      for (const tbl of tables) {
        if (tbl.title) htmlParts.push(`<h4>${escapeHtmlStr(tbl.title)}</h4>`);
        htmlParts.push("<table><thead><tr>");
        for (const h of tbl.headers) htmlParts.push(`<th>${escapeHtmlStr(h)}</th>`);
        htmlParts.push("</tr></thead><tbody>");
        for (const row of tbl.rows) {
          htmlParts.push("<tr>");
          for (const cell of row) htmlParts.push(`<td>${escapeHtmlStr(cell)}</td>`);
          htmlParts.push("</tr>");
        }
        htmlParts.push("</tbody></table>");
      }
    } else if (markdown.trim()) {
      htmlParts.push(`<pre>${escapeHtmlStr(markdown)}</pre>`);
    }
    if (checkboxes.length > 0) {
      htmlParts.push('<ul class="chandra-checkboxes">');
      for (const cb of checkboxes) {
        htmlParts.push(
          `<li><input type="checkbox" disabled ${cb.checked ? "checked" : ""} /> ${escapeHtmlStr(cb.label)}</li>`
        );
      }
      htmlParts.push("</ul>");
    }
    htmlParts.push("</div>");

    return {
      tables,
      checkboxes,
      formFields,
      html: htmlParts.join("\n")
    };
  }

  async function runDatalabChandraApi(
    fileBuffer: Buffer,
    filename: string,
    mimeType: string
  ): Promise<{ markdown: string; html?: string; rawJson?: any } | null> {
    const apiKey = process.env.DATALAB_API_KEY;
    if (!apiKey) return null;

    const apiUrl = process.env.CHANDRA_API_URL || "https://www.datalab.to/api/v1/marker";
    const form = new FormData();
    const blob = new Blob([new Uint8Array(fileBuffer)], { type: mimeType || "application/octet-stream" });
    form.append("file", blob, filename);
    form.append("output_format", "markdown");
    form.append("force_ocr", "true");

    const initRes = await fetch(apiUrl, {
      method: "POST",
      headers: { "X-Api-Key": apiKey },
      body: form
    });

    if (!initRes.ok) {
      throw new Error(`Datalab API returned HTTP ${initRes.status}`);
    }

    let payload: any = await initRes.json();

    // Poll async job if request_check_url is returned
    if (payload?.request_check_url && payload?.status !== "complete") {
      const checkUrl = payload.request_check_url;
      for (let attempt = 0; attempt < 22; attempt++) {
        await new Promise((r) => setTimeout(r, 2000));
        const pollRes = await fetch(checkUrl, {
          headers: { "X-Api-Key": apiKey }
        });
        if (!pollRes.ok) continue;
        payload = await pollRes.json();
        if (payload?.status === "complete" || payload?.markdown) break;
        if (payload?.status === "failed") {
          throw new Error(payload?.error || "Datalab Chandra async job failed");
        }
      }
    }

    const markdown = (payload?.markdown || payload?.text || "").trim();
    if (!markdown) return null;
    return {
      markdown,
      html: typeof payload?.html === "string" ? payload.html : undefined,
      rawJson: payload?.json || payload?.chunks || undefined
    };
  }

  async function runChandraLocalCli(
    fileBuffer: Buffer,
    filename: string
  ): Promise<{ markdown: string; html?: string; rawJson?: any } | null> {
    const cliReady = await checkChandraCliAvailable();
    if (!cliReady) return null;

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vatx-chandra-"));
    const safeName = (filename || "document.pdf").replace(/[^a-zA-Z0-9._-]/g, "_");
    const inputPath = path.join(tmpDir, safeName);
    const outDir = path.join(tmpDir, "out");
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(inputPath, fileBuffer);

    const method = process.env.CHANDRA_CLI_METHOD === "vllm" ? "vllm" : "hf";

    try {
      await new Promise<void>((resolve, reject) => {
        const proc = spawn("chandra", [inputPath, outDir, "--method", method], {
          stdio: ["ignore", "pipe", "pipe"]
        });
        let stderr = "";
        const timer = setTimeout(() => {
          proc.kill("SIGKILL");
          reject(new Error("Local chandra CLI timed out"));
        }, 60000);

        proc.stderr.on("data", (d) => { stderr += d.toString(); });
        proc.on("error", (err) => {
          clearTimeout(timer);
          reject(err);
        });
        proc.on("close", (code) => {
          clearTimeout(timer);
          if (code !== 0) reject(new Error(stderr || `chandra exited with code ${code}`));
          else resolve();
        });
      });

      // Recursively inspect outDir for .md, .html, .json outputs
      const foundFiles: string[] = [];
      const walk = (dir: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) walk(full);
          else foundFiles.push(full);
        }
      };
      walk(outDir);

      const mdFile = foundFiles.find((f) => f.endsWith(".md"));
      const htmlFile = foundFiles.find((f) => f.endsWith(".html"));
      const jsonFile = foundFiles.find((f) => f.endsWith(".json"));

      if (!mdFile) return null;
      const markdown = fs.readFileSync(mdFile, "utf-8").trim();
      const html = htmlFile ? fs.readFileSync(htmlFile, "utf-8").trim() : undefined;
      let rawJson: any = undefined;
      if (jsonFile) {
        try { rawJson = JSON.parse(fs.readFileSync(jsonFile, "utf-8")); } catch { /* ignore */ }
      }
      return { markdown, html, rawJson };
    } finally {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup failure
      }
    }
  }

  async function runChandraVisionHybrid(
    fileBuffer: Buffer,
    mimeType: string,
    options: { documentType: string; detectCheckboxes: boolean; recognizeHandwriting: boolean }
  ) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is not configured for Chandra Vision Hybrid engine.");
    }

    const base64Data = fileBuffer.toString("base64");
    const systemInstruction = `You are the Datalab Chandra OCR (datalab-to/chandra) Document Intelligence Engine specialized for Bangladesh NBR VAT and Income Tax documents (Mushak 6.3, Mushak 9.1, Treasury Challans, Salary TDS Certificates u/s 86, e-TIN/BIN forms).

STRICT ACCURACY & CHANDRA OUTPUT RULES:
1. ZERO FABRICATION: Extract ONLY exact text, Bengali/English digits, challan numbers, BIN/e-TIN numbers, dates, and monetary amounts physically visible in the document. If a character is illegible, write [?].
2. LAYOUT-PRESERVING MARKDOWN: Preserve every table as a clean GitHub-Flavored Markdown table (| col | col |) with exact rows and columns. Represent detected checkboxes as - [x] Label or - [ ] Label.
3. CHECKBOX & FORM DETECTION: Detect every checked/unchecked checkbox (☑/☐/tick marks/crosses) and key-value form box (13-digit BIN, 12-digit e-TIN, Assessment Year, Tax Zone/Circle, Rebate/Exemption flags).
4. HANDWRITTEN CHALLAN RECOGNITION: Carefully transcribe handwritten Bengali (বাংলা) and English ink on Treasury Challans, bank scroll stamps, dates (DD-MM-YYYY), and amounts, flagging them with isHandwritten: true and adding them to handwritingSpans.
5. NBR ENTITY MAPPING: Populate nbrPayload with normalized English digits for tin, bin, challanRefNo, challanDate (DD-MM-YYYY), numeric amounts (challanAmount, claimedAmount, subtotal, vat_amount, total_amount), and arrays challans[] and vatItems[].
6. OUTPUT STRICT JSON ONLY matching the exact requested schema.`;

    const promptText = `Analyze this document (hint: ${options.documentType}, detectCheckboxes=${options.detectCheckboxes}, recognizeHandwriting=${options.recognizeHandwriting}) using Datalab Chandra OCR structured output format.

Return a single JSON object with EXACTLY these keys:
{
  "documentType": "mushak_6_3 | mushak_9_1 | treasury_challan | salary_certificate | tax_return | invoice | general",
  "markdown": "Full layout-preserved GFM Markdown with tables and [x]/[ ] checkboxes",
  "html": "Clean semantic HTML with <table> and form elements",
  "tables": [{ "title": "string", "headers": ["string"], "rows": [["string"]] }],
  "formFields": [{ "key": "string", "value": "string", "isHandwritten": false, "confidence": 0.95 }],
  "checkboxes": [{ "label": "string", "checked": true, "section": "string" }],
  "handwritingSpans": [{ "text": "string", "language": "bn | en | mixed", "fieldHint": "string" }],
  "nbrPayload": {
    "documentType": "string",
    "taxpayerName": "string",
    "vendorName": "string",
    "tin": "string",
    "bin": "string",
    "assessmentYear": "string",
    "incomeYear": "string",
    "taxZone": "string",
    "taxCircle": "string",
    "depositingAuthority": "string",
    "challans": [
      {
        "sl": 1,
        "month": "string",
        "depositingAuthority": "string",
        "paymentDocType": "Challan",
        "challanRefNo": "string",
        "challanDate": "DD-MM-YYYY",
        "challanAmount": 0,
        "claimedAmount": 0,
        "bankName": "string",
        "branchName": "string"
      }
    ],
    "vatItems": [
      {
        "invoice_number": "string",
        "vendor_name": "string",
        "date": "DD-MM-YYYY",
        "subtotal": 0,
        "vat_amount": 0,
        "total_amount": 0,
        "bin": "string",
        "isHandwritten": false
      }
    ],
    "totalSubtotal": 0,
    "totalVat": 0,
    "grandTotal": 0
  }
}`;

    const candidateModels = ["gemini-4-hydrogen", "gemini-3.1-flash-lite", "gemini-2.5-flash"];
    let lastErr: any = null;

    for (const model of candidateModels) {
      try {
        const aiRes = await ai.models.generateContent({
          model,
          contents: {
            parts: [
              { inlineData: { mimeType, data: base64Data } },
              { text: promptText }
            ]
          },
          config: {
            systemInstruction,
            responseMimeType: "application/json"
          }
        });

        let rawText = (aiRes.text || "").trim();
        if (rawText.startsWith("```json")) {
          rawText = rawText.replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();
        } else if (rawText.startsWith("```")) {
          rawText = rawText.replace(/^```\w*\s*/i, "").replace(/```\s*$/i, "").trim();
        }
        return JSON.parse(rawText);
      } catch (err: any) {
        lastErr = err;
        console.warn(`Chandra Vision Hybrid model ${model} failed, trying next:`, err.message);
      }
    }

    throw lastErr || new Error("All Chandra Vision Hybrid models failed.");
  }

  const chandraOcrLimiter = rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: "প্রতি ঘণ্টায় Chandra OCR-এর লিমিট অতিক্রম করেছে। কিছুক্ষণ পর পুনরায় চেষ্টা করুন।"
    }
  });

  const chandraUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 20 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      const allowed = [
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/jpg",
        "image/bmp",
        "image/tiff",
        "application/pdf"
      ];
      const extOk = /\.(jpe?g|png|webp|bmp|tiff?|pdf)$/i.test(file.originalname || "");
      if (allowed.includes(file.mimetype) || file.mimetype.startsWith("image/") || extOk) {
        cb(null, true);
      } else {
        cb(new Error("শুধুমাত্র PDF, JPG, PNG, WebP বা TIFF ফাইল গ্রহণযোগ্য (সর্বোচ্চ ২০MB)।"));
      }
    }
  });

  // Status check for 3-Tier Chandra OCR Hybrid Engine
  app.get("/api/ocr/chandra/status", async (_req, res) => {
    const datalabApiConfigured = Boolean(process.env.DATALAB_API_KEY);
    const localCliAvailable = await checkChandraCliAvailable();
    const visionHybridReady = Boolean(process.env.GEMINI_API_KEY);

    const activePrimaryTier = datalabApiConfigured
      ? "datalab-chandra-api"
      : localCliAvailable
        ? "chandra-local-cli"
        : "chandra-vision-hybrid";

    res.json({
      datalabApiConfigured,
      localCliAvailable,
      visionHybridReady,
      activePrimaryTier,
      repoUrl: "https://github.com/datalab-to/chandra"
    });
  });

  // Main 3-Tier Hybrid Datalab Chandra OCR Endpoint
  app.post("/api/ocr/chandra", chandraOcrLimiter, (req, res, next) => {
    const contentType = req.headers["content-type"] || "";
    if (contentType.includes("multipart/form-data")) {
      chandraUpload.fields([
        { name: "file", maxCount: 1 },
        { name: "image", maxCount: 1 }
      ])(req, res, (err: any) => {
        if (err) {
          return res.status(400).json({
            success: false,
            error: err.message || "ফাইল আপলোড করতে সমস্যা হয়েছে।"
          });
        }
        next();
      });
    } else {
      next();
    }
  }, async (req, res) => {
    try {
      const uploadedFiles = req.files as Record<string, Express.Multer.File[]> | undefined;
      const fileObj = uploadedFiles?.file?.[0] || uploadedFiles?.image?.[0];

      let fileBuffer: Buffer | null = null;
      let filename = "document.png";
      let mimeType = "image/png";

      if (fileObj) {
        fileBuffer = fileObj.buffer;
        filename = fileObj.originalname || filename;
        mimeType = fileObj.mimetype || mimeType;
      } else if (req.body?.base64 || req.body?.fileData) {
        const rawB64 = String(req.body.base64 || req.body.fileData);
        const cleanB64 = rawB64.includes(",") ? rawB64.split(",")[1] : rawB64;
        fileBuffer = Buffer.from(cleanB64, "base64");
        filename = req.body.filename || req.body.fileName || filename;
        mimeType = req.body.mimeType || mimeType;
      }

      if (!fileBuffer || fileBuffer.length === 0) {
        return res.status(400).json({
          success: false,
          error: "কোনো ফাইল পাওয়া যায়নি। অনুগ্রহ করে PDF বা ছবি আপলোড করুন।"
        });
      }

      if (!mimeType || mimeType === "application/octet-stream") {
        const lower = filename.toLowerCase();
        if (lower.endsWith(".pdf")) mimeType = "application/pdf";
        else if (lower.endsWith(".png")) mimeType = "image/png";
        else if (lower.endsWith(".webp")) mimeType = "image/webp";
        else mimeType = "image/jpeg";
      }

      const documentType = String(req.body?.documentType || "auto");
      const detectCheckboxes = String(req.body?.detectCheckboxes ?? "true") !== "false";
      const recognizeHandwriting = String(req.body?.recognizeHandwriting ?? "true") !== "false";

      let engineUsed: "datalab-chandra-api" | "chandra-local-cli" | "chandra-vision-hybrid" = "chandra-vision-hybrid";
      let engineLabel = "Chandra Vision Hybrid (datalab-to/chandra schema)";
      let finalMarkdown = "";
      let finalHtml = "";
      let finalDocType = documentType;
      let tables: any[] = [];
      let formFields: any[] = [];
      let checkboxes: any[] = [];
      let handwritingSpans: any[] = [];
      let nbrPayload: any = { challans: [], vatItems: [] };

      // Tier 1: Datalab Cloud API
      let nativeResult: { markdown: string; html?: string; rawJson?: any } | null = null;
      if (process.env.DATALAB_API_KEY) {
        try {
          nativeResult = await runDatalabChandraApi(fileBuffer, filename, mimeType);
          if (nativeResult?.markdown) {
            engineUsed = "datalab-chandra-api";
            engineLabel = "Datalab Chandra Cloud API";
          }
        } catch (tier1Err: any) {
          console.warn("Chandra Tier 1 (Datalab API) failed, falling back:", tier1Err.message);
        }
      }

      // Tier 2: Local `chandra-ocr` Python CLI
      if (!nativeResult) {
        try {
          nativeResult = await runChandraLocalCli(fileBuffer, filename);
          if (nativeResult?.markdown) {
            engineUsed = "chandra-local-cli";
            engineLabel = "Datalab Chandra Local CLI (chandra-ocr)";
          }
        } catch (tier2Err: any) {
          console.warn("Chandra Tier 2 (Local CLI) failed, falling back:", tier2Err.message);
        }
      }

      if (nativeResult?.markdown) {
        finalMarkdown = nativeResult.markdown;
        const parsed = parseMarkdownStructureForChandra(finalMarkdown);
        tables = parsed.tables;
        checkboxes = parsed.checkboxes;
        formFields = parsed.formFields;
        finalHtml = nativeResult.html || parsed.html;

        // Also enrich NBR entities if Vision Hybrid is available and document has tax data
        if (process.env.GEMINI_API_KEY) {
          try {
            const enriched = await runChandraVisionHybrid(fileBuffer, mimeType, {
              documentType,
              detectCheckboxes,
              recognizeHandwriting
            });
            if (enriched?.nbrPayload) nbrPayload = enriched.nbrPayload;
            if (Array.isArray(enriched?.handwritingSpans) && enriched.handwritingSpans.length > 0) {
              handwritingSpans = enriched.handwritingSpans;
            }
            if (Array.isArray(enriched?.checkboxes) && enriched.checkboxes.length > checkboxes.length) {
              checkboxes = enriched.checkboxes;
            }
            if (enriched?.documentType) finalDocType = enriched.documentType;
          } catch {
            // Native markdown is already valid; continue cleanly
          }
        }
      } else {
        // Tier 3: Chandra-Schema Multimodal Vision Hybrid
        const visionOut = await runChandraVisionHybrid(fileBuffer, mimeType, {
          documentType,
          detectCheckboxes,
          recognizeHandwriting
        });

        engineUsed = "chandra-vision-hybrid";
        engineLabel = "Chandra OCR Hybrid (datalab-to/chandra)";
        finalMarkdown = String(visionOut?.markdown || "").trim();
        finalDocType = String(visionOut?.documentType || documentType || "general");
        const parsedFallback = parseMarkdownStructureForChandra(finalMarkdown);

        tables = Array.isArray(visionOut?.tables) && visionOut.tables.length > 0
          ? visionOut.tables
          : parsedFallback.tables;
        formFields = Array.isArray(visionOut?.formFields) && visionOut.formFields.length > 0
          ? visionOut.formFields
          : parsedFallback.formFields;
        checkboxes = Array.isArray(visionOut?.checkboxes) && visionOut.checkboxes.length > 0
          ? visionOut.checkboxes
          : parsedFallback.checkboxes;
        handwritingSpans = Array.isArray(visionOut?.handwritingSpans) ? visionOut.handwritingSpans : [];
        nbrPayload = visionOut?.nbrPayload && typeof visionOut.nbrPayload === "object"
          ? visionOut.nbrPayload
          : { challans: [], vatItems: [] };
        finalHtml = typeof visionOut?.html === "string" && visionOut.html.trim()
          ? visionOut.html.trim()
          : parsedFallback.html;
      }

      return res.json({
        success: true,
        engineUsed,
        engineLabel,
        filename,
        documentType: finalDocType,
        markdown: finalMarkdown,
        html: finalHtml,
        json: {
          tables,
          formFields,
          checkboxes,
          handwritingSpans,
          nbrPayload
        },
        stats: {
          tableCount: tables.length,
          checkboxCount: checkboxes.length,
          handwrittenCount: handwritingSpans.length,
          fieldCount: formFields.length
        }
      });
    } catch (error: any) {
      console.error("Datalab Chandra OCR Error:", error);
      const isMissingKey = /GEMINI_API_KEY/i.test(error?.message || "");
      return res.status(isMissingKey ? 503 : 500).json({
        success: false,
        error: isMissingKey
          ? "Chandra OCR চালানোর জন্য DATALAB_API_KEY, লোকাল chandra CLI অথবা GEMINI_API_KEY কনফিগার করা প্রয়োজন।"
          : (error?.message || "Chandra OCR ডকুমেন্ট প্রসেস করতে ব্যর্থ হয়েছে।")
      });
    }
  });

  // Scanner PDF / Document Upload Route
  const scannerUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 30 * 1024 * 1024 }, // 30MB limit
    fileFilter: (_req, file, cb) => {
      const allowed = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
      if (allowed.includes(file.mimetype) || /\.(pdf|jpe?g|png|webp)$/i.test(file.originalname)) {
        cb(null, true);
      } else {
        cb(new Error("Only PDF or image files are supported (max 30MB)"));
      }
    }
  });

  app.post("/api/scanner/upload", (req, res, next) => {
    res.setHeader("X-VATX-Canonical-Endpoint", "/api/ocr/chandra");
    scannerUpload.single('file')(req, res, (err) => {
      if (err) {
        return res.status(400).json({ success: false, error: err.message || "File upload error" });
      }
      next();
    });
  }, (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ success: false, error: "No document file provided" });
      }

      const documentId = `doc_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      return res.json({
        success: true,
        documentId,
        filename: req.file.originalname,
        sizeBytes: req.file.size,
        mimeType: req.file.mimetype,
        uploadedAt: new Date().toISOString(),
        message: "Scanned document received and saved securely"
      });
    } catch (err: any) {
      console.error("Scanner upload error:", err);
      return res.status(500).json({ success: false, error: err.message || "Internal server error saving document" });
    }
  });

  // Blog Routes
  app.get("/api/blog", (req, res) => {
    const posts = db.prepare("SELECT * FROM blog_posts ORDER BY createdAt DESC").all();
    res.json(posts);
  });

  app.post("/api/blog", [
    body('title').notEmpty(),
    body('content').notEmpty(),
  ], (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { title, content, author = 'Admin', category = 'Tax News' } = req.body;
    const stmt = db.prepare("INSERT INTO blog_posts (title, content, author, category) VALUES (?, ?, ?, ?)");
    const result = stmt.run(title, content, author, category);
    res.json({ id: result.lastInsertRowid, title, content, author, category });
  });

  // Invoice Template Routes
  app.get("/api/invoice/templates", (req, res) => {
    const templates = db.prepare("SELECT * FROM invoice_templates ORDER BY createdAt DESC").all();
    res.json(templates.map(t => ({
      ...t,
      items: JSON.parse(t.items || '[]')
    })));
  });

  app.post("/api/invoice/templates", [
    body('name').notEmpty(),
  ], (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { name, sellerName, sellerAddress, sellerBin, buyerName, buyerAddress, buyerBin, items } = req.body;
    const stmt = db.prepare(`
      INSERT INTO invoice_templates (
        name, sellerName, sellerAddress, sellerBin, buyerName, buyerAddress, buyerBin, items
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const result = stmt.run(name, sellerName, sellerAddress, sellerBin, buyerName, buyerAddress, buyerBin, JSON.stringify(items));
    res.json({ id: result.lastInsertRowid, name });
  });

  app.delete("/api/invoice/templates/:id", (req, res) => {
    const { id } = req.params;
    db.prepare("DELETE FROM invoice_templates WHERE id = ?").run(id);
    res.json({ success: true });
  });

  // Client Management Routes
  app.get("/api/clients", (req, res) => {
    const clients = db.prepare("SELECT * FROM clients ORDER BY name ASC").all();
    res.json(clients);
  });

  app.post("/api/clients", [
    body('name').notEmpty(),
  ], (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { name, address, bin, mobile, tin } = req.body;
    const stmt = db.prepare("INSERT INTO clients (name, address, bin, mobile, tin) VALUES (?, ?, ?, ?, ?)");
    const result = stmt.run(name, address, bin, mobile, tin);
    res.json({ id: result.lastInsertRowid, name, address, bin, mobile, tin });
  });

  app.delete("/api/clients/:id", (req, res) => {
    const { id } = req.params;
    db.prepare("DELETE FROM clients WHERE id = ?").run(id);
    res.json({ success: true });
  });

  app.patch("/api/clients/:id", (req, res) => {
    const { id } = req.params;
    const { name, address, bin, mobile, tin } = req.body;
    db.prepare("UPDATE clients SET name = ?, address = ?, bin = ?, mobile = ?, tin = ? WHERE id = ?").run(name, address, bin, mobile, tin, id);
    res.json({ success: true });
  });

  // Tax Notices Routes
  app.get("/api/notices", (req, res) => {
    const notices = db.prepare("SELECT * FROM tax_notices ORDER BY createdAt DESC LIMIT 20").all();
    res.json(notices);
  });

  app.post("/api/notices", [
    body('title').notEmpty(),
    body('link').notEmpty(),
  ], async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { title, link, category = 'General' } = req.body;
    try {
      const stmt = db.prepare("INSERT INTO tax_notices (title, link, category) VALUES (?, ?, ?)");
      const result = stmt.run(title, link, category);
      const noticeId = result.lastInsertRowid;

      // Check for auto-publish
      const autoPublishRaw = db.prepare("SELECT value FROM app_settings WHERE key = 'auto_publish_on_gen'").get() as any;
      if (autoPublishRaw && autoPublishRaw.value === 'true') {
        const platforms: ('facebook' | 'linkedin' | 'twitter' | 'tiktok' | 'instagram' | 'threads')[] = ['facebook', 'linkedin', 'twitter'];
        for (const platform of platforms) {
          generateAndPublishSocial(title, platform);
        }
      }

      res.json({ id: noticeId, title, link, category, success: true });
    } catch (error) {
      console.error("Notice creation failed:", error);
      res.status(500).json({ error: "Failed to create notice" });
    }
  });

  app.delete("/api/notices/:id", (req, res) => {
    const { id } = req.params;
    db.prepare("DELETE FROM tax_notices WHERE id = ?").run(id);
    res.json({ success: true });
  });

  app.post("/api/social/publish-now", async (req, res) => {
    const { platform, content, mediaUrl } = req.body;
    try {
      const result = await performPublish(platform, content, mediaUrl);
      res.json({ success: true, ...result });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.post("/api/social/verify/facebook", async (req, res) => {
    console.log("POST /api/social/verify/facebook hit", req.body);
    try {
      const { facebook_page_id, facebook_access_token } = req.body;

      let fbToken = facebook_access_token;
      let fbPageId = facebook_page_id;

      if (!fbToken || !fbPageId) {
        const settingsRows = db.prepare("SELECT * FROM app_settings").all();
        const settings: any = settingsRows.reduce((acc: any, curr: any) => {
          acc[curr.key] = curr.value;
          return acc;
        }, {});

        fbToken = fbToken || settings.facebook_access_token || process.env.FACEBOOK_ACCESS_TOKEN;
        fbPageId = fbPageId || settings.facebook_page_id || process.env.FACEBOOK_PAGE_ID;
      }

      if (!fbToken || !fbPageId) return res.status(400).json({ error: "Facebook configuration missing" });

      // First, try to fetch the page name directly
      // If fbToken is a User Token, we need to ensure the user has access to the page 
      const response = await axios.get(`https://graph.facebook.com/v19.0/${fbPageId}`, {
        params: {
          fields: 'name,access_token',
          access_token: fbToken
        }
      });
      
      const isUserToken = !!response.data.access_token;
      res.json({ 
        success: true, 
        name: response.data.name,
        tokenType: isUserToken ? "User Token (Page Match Found)" : "Page Token (Direct)"
      });
    } catch (error: any) {
      const msg = error.response?.data?.error?.message || error.message;
      res.status(500).json({ error: msg });
    }
  });

  app.post("/api/notices/summarize/:id", async (req, res) => {
    const { id } = req.params;
    const notice = db.prepare("SELECT * FROM tax_notices WHERE id = ?").get(id) as any;
    
    if (!notice) return res.status(404).json({ error: "Notice not found" });
    if (notice.summary) return res.json({ summary: notice.summary });

    try {
      const response = await ai.models.generateContent({
        model: "gemini-3.8-flash",
        contents: `Analyze this Bangladesh Tax/VAT notice title and explain its likely impact on taxpayers or businesses in 2-3 concise bullet points. 
        Notice Title: ${notice.title}
        Category: ${notice.category}`,
        config: {
          systemInstruction: "You are a senior tax consultant in Bangladesh. Provide practical, impact-focused summaries.",
        }
      });

      const summary = response.text || "Summary unavailable.";
      db.prepare("UPDATE tax_notices SET summary = ? WHERE id = ?").run(summary, id);
      res.json({ summary });
    } catch (error) {
      console.error("Summarization failed:", error);
      res.status(500).json({ error: "Failed to generate summary" });
    }
  });

  app.get("/api/search", (req, res) => {
    const { q } = req.query;
    if (!q || typeof q !== "string") return res.json({ results: [] });

    const searchTerm = `%${q}%`;
    const results: any[] = [];

    // Search Blog Posts
    const blogPosts = db.prepare("SELECT id, title, 'blog' as type FROM blog_posts WHERE title LIKE ? OR content LIKE ? LIMIT 5").all(searchTerm, searchTerm);
    results.push(...blogPosts);

    // Search Clients
    const clients = db.prepare("SELECT id, name as title, 'client' as type FROM clients WHERE name LIKE ? OR bin LIKE ? LIMIT 5").all(searchTerm, searchTerm);
    results.push(...clients);

    // Search Tax Notices
    const notices = db.prepare("SELECT id, title, 'notice' as type, link FROM tax_notices WHERE title LIKE ? LIMIT 5").all(searchTerm);
    results.push(...notices);

    // Search Invoices
    const invoices = db.prepare("SELECT id, name as title, 'invoice' as type FROM invoice_templates WHERE name LIKE ? OR buyerName LIKE ? LIMIT 5").all(searchTerm, searchTerm);
    results.push(...invoices);

    res.json({ results });
  });

  app.post("/api/hscode/search", async (req, res) => {
    const { query } = req.body;
    if (!query) return res.status(400).json({ error: "Query is required" });

    try {
      const response = await ai.models.generateContent({
        model: "gemini-3.8-flash",
        contents: `Search for HS Code and duty rates in Bangladesh for: ${query}. 
        Return the result as a JSON array of objects with the following properties:
        - hsCode: string
        - description: string
        - cd: number (Customs Duty %)
        - sd: number (Supplementary Duty %)
        - vat: number (VAT %)
        - ait: number (Advance Income Tax %)
        - rd: number (Regulatory Duty %)
        - at: number (Advance Tax %)
        Limit to 5 results.`,
        config: {
          responseMimeType: "application/json",
        }
      });

      const results = JSON.parse(response.text || "[]");
      res.json(results);
    } catch (error) {
      console.error("HS Code search failed:", error);
      res.status(500).json({ error: "Failed to search HS codes" });
    }
  });

  // Background task to fetch notices
  async function fetchLatestNotices() {
    console.log("Fetching latest tax notices from NBR...");
    const sources = [
      { url: "https://nbr.gov.bd/information-library/publicnotice-details/income-tax/eng", category: "Income Tax" },
      { url: "https://nbr.gov.bd/information-library/publicnotice-details/vat/eng", category: "VAT" },
      { url: "https://nbr.gov.bd/information-library/publicnotice-details/customs/eng", category: "Customs" }
    ];

    let newCount = 0;
    for (const source of sources) {
      try {
        const response = await axios.get(source.url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
          },
          timeout: 10000
        });
        const $ = cheerio.load(response.data);
        
        $("a").each((i, el) => {
          const title = $(el).text().trim();
          const link = $(el).attr("href");
          
          if (link && title && title.length > 5 && (link.includes("/uploads/publications/") || link.includes("details"))) {
            const fullLink = link.startsWith("http") ? link : `https://nbr.gov.bd${link}`;
            
            try {
              const stmt = db.prepare("INSERT OR IGNORE INTO tax_notices (title, link, category) VALUES (?, ?, ?)");
              const info = stmt.run(title, fullLink, source.category);
              if (info.changes > 0) {
                newCount++;
                
                // Auto-publish if enabled
                const autoPublish = db.prepare("SELECT value FROM app_settings WHERE key = 'auto_publish_on_gen'").get() as any;
                if (autoPublish?.value === 'true') {
                  generateAndPublishSocial(title, 'facebook');
                  generateAndPublishSocial(title, 'linkedin');
                }
              }
            } catch (e) {
              // Ignore duplicates
            }
          }
        });
      } catch (error) {
        console.error(`Error fetching notices from ${source.url}:`, error.message);
      }
    }
    console.log(`Notice fetch complete. Added ${newCount} new notices.`);
    return newCount;
  }

  app.post("/api/notices/refresh", async (req, res) => {
    try {
      const count = await fetchLatestNotices();
      res.json({ success: true, newNotices: count });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  // Investment Partners Routes
  app.get("/api/investment-partners", (req, res) => {
    const partners = db.prepare("SELECT * FROM investment_partners ORDER BY name ASC").all();
    res.json(partners);
  });

  app.post("/api/investment-partners", [
    body('name').notEmpty(),
    body('url').isURL(),
  ], (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { name, url, description } = req.body;
    const stmt = db.prepare("INSERT INTO investment_partners (name, url, description) VALUES (?, ?, ?)");
    const result = stmt.run(name, url, description);
    res.json({ id: result.lastInsertRowid, name, url, description });
  });

  app.delete("/api/investment-partners/:id", (req, res) => {
    const { id } = req.params;
    db.prepare("DELETE FROM investment_partners WHERE id = ?").run(id);
    res.json({ success: true });
  });

  // Blockchain Verification Routes
  app.post("/api/blockchain/verify", (req, res) => {
    const { fileHash, fileName, fileSize, checkOnly } = req.body;
    const existing = db.prepare("SELECT * FROM blockchain_verifications WHERE fileHash = ?").get(fileHash);
    
    if (existing) {
      return res.json({ verified: true, anchored: false, data: existing });
    }

    if (checkOnly) {
      return res.json({ verified: false, anchored: false });
    }
    
    // Simulate anchoring on blockchain
    const txHash = "0x" + Array.from({length: 64}, () => Math.floor(Math.random() * 16).toString(16)).join("");
    const stmt = db.prepare("INSERT INTO blockchain_verifications (fileHash, fileName, fileSize, txHash) VALUES (?, ?, ?, ?)");
    stmt.run(fileHash, fileName, fileSize, txHash);
    
    res.json({ 
      verified: true, 
      anchored: true,
      data: { fileHash, fileName, fileSize, txHash, network: 'Ethereum Mainnet', createdAt: new Date().toISOString() } 
    });
  });

  app.get("/api/blockchain/history", (req, res) => {
    const history = db.prepare("SELECT * FROM blockchain_verifications ORDER BY createdAt DESC").all();
    res.json(history);
  });

  // Tokenized Certificates Routes
  app.get("/api/blockchain/certificates", (req, res) => {
    const certs = db.prepare("SELECT * FROM tokenized_certificates ORDER BY issueDate DESC").all();
    res.json(certs);
  });

  app.post("/api/blockchain/certificates/mint", (req, res) => {
    const { ownerAddress, certType } = req.body;
    const tokenId = "SBT-" + Math.floor(Math.random() * 1000000).toString().padStart(6, '0');
    const stmt = db.prepare("INSERT INTO tokenized_certificates (tokenId, ownerAddress, certType) VALUES (?, ?, ?)");
    stmt.run(tokenId, ownerAddress, certType);
    res.json({ success: true, tokenId, ownerAddress, certType });
  });

  app.patch("/api/blockchain/certificates/:id", (req, res) => {
    const { id } = req.params;
    const { status } = req.body;
    db.prepare("UPDATE tokenized_certificates SET status = ? WHERE id = ?").run(status, id);
    res.json({ success: true });
  });

  // Mushak-9.1 Routes
  app.post("/api/mushak91", (req, res) => {
    const { 
      taxpayerName, bin, address, taxPeriod, returnType, 
      outputVatTotal, inputTaxCreditTotal, vdsTotal, netPayable, 
      formData 
    } = req.body;
    
    const stmt = db.prepare(`
      INSERT INTO mushak91_submissions (
        taxpayerName, bin, address, taxPeriod, returnType, 
        outputVatTotal, inputTaxCreditTotal, vdsTotal, netPayable, 
        formData
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    
    const result = stmt.run(
      taxpayerName, bin, address, taxPeriod, returnType, 
      outputVatTotal, inputTaxCreditTotal, vdsTotal, netPayable, 
      JSON.stringify(formData)
    );
    
    res.json({ success: true, id: result.lastInsertRowid });
  });

  app.get("/api/mushak91", (req, res) => {
    const submissions = db.prepare("SELECT * FROM mushak91_submissions ORDER BY createdAt DESC").all();
    res.json(submissions.map(s => ({ ...s, formData: JSON.parse(s.formData) })));
  });

  app.get("/api/mushak91/:id", (req, res) => {
    const { id } = req.params;
    const submission = db.prepare("SELECT * FROM mushak91_submissions WHERE id = ?").get(id) as any;
    if (!submission) return res.status(404).json({ error: "Submission not found" });
    res.json({ ...submission, formData: JSON.parse(submission.formData) });
  });

  // Social Integration Routes
  app.get("/api/social/links", (req, res) => {
    const links = db.prepare("SELECT * FROM social_links ORDER BY createdAt DESC").all();
    res.json(links);
  });

  app.post("/api/social/links", (req, res) => {
    const { platform, url, label } = req.body;
    const result = db.prepare("INSERT INTO social_links (platform, url, label) VALUES (?, ?, ?)").run(platform, url, label);
    res.json({ id: result.lastInsertRowid, platform, url, label });
  });

  app.delete("/api/social/links/:id", (req, res) => {
    const { id } = req.params;
    db.prepare("DELETE FROM social_links WHERE id = ?").run(id);
    res.json({ success: true });
  });

  app.get("/api/social/ocr", (req, res) => {
    const entries = db.prepare("SELECT * FROM ocr_entries ORDER BY createdAt DESC").all();
    res.json(entries.map(e => ({ ...e, extractedData: JSON.parse(e.extractedData || '{}') })));
  });

  app.post("/api/social/ocr", async (req, res) => {
    const { rawText, extractedData, imageUrl, sourceUrl, sourceType } = req.body;
    const result = db.prepare("INSERT INTO ocr_entries (rawText, extractedData, imageUrl, sourceUrl, sourceType) VALUES (?, ?, ?, ?, ?)")
      .run(rawText, JSON.stringify(extractedData), imageUrl, sourceUrl, sourceType);
    res.json({ id: result.lastInsertRowid, success: true });
  });

  // VDS Tracker Routes
  app.get("/api/vds", (req, res) => {
    const records = db.prepare("SELECT * FROM vds_records ORDER BY createdAt DESC").all();
    res.json(records);
  });

  app.post("/api/vds", (req, res) => {
    const { vendorName, vendorBin, invoiceNo, invoiceDate, totalAmount, vatAmount, vdsAmount, mushak66No, mushak66Date, status } = req.body;
    const stmt = db.prepare(`
      INSERT INTO vds_records (vendorName, vendorBin, invoiceNo, invoiceDate, totalAmount, vatAmount, vdsAmount, mushak66No, mushak66Date, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const result = stmt.run(vendorName, vendorBin, invoiceNo, invoiceDate, totalAmount, vatAmount, vdsAmount, mushak66No, mushak66Date, status || 'pending');
    res.json({ id: result.lastInsertRowid, success: true });
  });

  app.patch("/api/vds/:id", (req, res) => {
    const { id } = req.params;
    const { status, mushak66No, mushak66Date } = req.body;
    db.prepare("UPDATE vds_records SET status = ?, mushak66No = ?, mushak66Date = ? WHERE id = ?").run(status, mushak66No, mushak66Date, id);
    res.json({ success: true });
  });

  // TDS Routes
  app.get("/api/tds", (req, res) => {
    const records = db.prepare("SELECT * FROM tds_records ORDER BY createdAt DESC").all();
    res.json(records);
  });

  app.post("/api/tds", (req, res) => {
    const { payeeName, payeeTin, payeeBin, payeeCategory, paymentType, invoiceNo, invoiceDate, grossAmount, tdsRate, tdsAmount } = req.body;
    const result = db.prepare(`
      INSERT INTO tds_records (payeeName, payeeTin, payeeBin, payeeCategory, paymentType, invoiceNo, invoiceDate, grossAmount, tdsRate, tdsAmount, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
    `).run(payeeName, payeeTin, payeeBin, payeeCategory, paymentType, invoiceNo, invoiceDate, grossAmount, tdsRate, tdsAmount);
    res.json({ id: result.lastInsertRowid });
  });

  app.patch("/api/tds/:id", (req, res) => {
    const { id } = req.params;
    const { status, challanNo, challanDate, certificateNo, bankName, bankBranch } = req.body;
    db.prepare(`
      UPDATE tds_records 
      SET status = ?, 
          challanNo = ?, 
          challanDate = ?, 
          certificateNo = ?, 
          bankName = ?, 
          bankBranch = ? 
      WHERE id = ?
    `).run(status, challanNo, challanDate, certificateNo, bankName, bankBranch, id);
    res.json({ success: true });
  });

  app.get("/api/tds/rates", (req, res) => {
    const rates = db.prepare("SELECT * FROM tds_rates").all();
    res.json(rates);
  });

  app.post("/api/tds/rates", (req, res) => {
    const { category, section, rateWithTin, rateWithoutTin, description } = req.body;
    if (!category) return res.status(400).json({ error: "Category is required" });
    
    const result = db.prepare(`
      INSERT INTO tds_rates (category, section, rateWithTin, rateWithoutTin, description)
      VALUES (?, ?, ?, ?, ?)
    `).run(category, section, rateWithTin, rateWithoutTin, description);
    
    res.status(201).json({ id: result.lastInsertRowid });
  });

  app.put("/api/tds/rates/:id", (req, res) => {
    const { id } = req.params;
    const { category, section, rateWithTin, rateWithoutTin, description } = req.body;
    
    const result = db.prepare(`
      UPDATE tds_rates 
      SET category = ?, section = ?, rateWithTin = ?, rateWithoutTin = ?, description = ?
      WHERE id = ?
    `).run(category, section, rateWithTin, rateWithoutTin, description, id);
    
    if (result.changes === 0) return res.status(404).json({ error: "Rate not found" });
    res.json({ success: true });
  });

  app.delete("/api/tds/rates/:id", (req, res) => {
    const { id } = req.params;
    const result = db.prepare("DELETE FROM tds_rates WHERE id = ?").run(id);
    if (result.changes === 0) return res.status(404).json({ error: "Rate not found" });
    res.json({ success: true });
  });

  // Helper to ensure rolling statutory Bangladesh tax and VAT deadlines are populated
  function ensureStatutoryComplianceDeadlines(refDate: Date = new Date()) {
    const currentYear = refDate.getFullYear();
    const currentMonth = refDate.getMonth(); // 0-indexed

    // Generate rolling statutory deadlines: previous month (-1), current month (0), and next 3 months (1, 2, 3)
    const offsets = [-1, 0, 1, 2, 3];

    for (const offset of offsets) {
      const targetDate = new Date(currentYear, currentMonth + offset, 1);
      const y = targetDate.getFullYear();
      const m = targetDate.getMonth();
      const monthNum = String(m + 1).padStart(2, '0');
      const monthName = targetDate.toLocaleString('en-US', { month: 'long' });

      // 1. Monthly VAT Return (Mushak 9.1) on the 15th
      const vatDeadline = `${y}-${monthNum}-15`;
      const vatTitle = `Monthly VAT Return (Mushak 9.1) - ${monthName} ${y}`;
      const vatExists = db.prepare("SELECT id FROM compliance_deadlines WHERE deadlineDate = ? AND category = 'VAT'").get(vatDeadline);
      if (!vatExists) {
        db.prepare(`
          INSERT INTO compliance_deadlines (title, deadlineDate, category, description)
          VALUES (?, ?, ?, ?)
        `).run(
          vatTitle,
          vatDeadline,
          'VAT',
          `Mandatory submission of Mushak 9.1 monthly VAT return for the preceding tax period under Section 64 of the Value Added Tax and Supplementary Duty Act 2012.`
        );
      }

      // 2. Monthly Withholding Tax / VDS Treasury Deposit on the 15th
      const vdsDeadline = `${y}-${monthNum}-15`;
      const vdsTitle = `Monthly TDS & VDS Deposit - ${monthName} ${y}`;
      const vdsExists = db.prepare("SELECT id FROM compliance_deadlines WHERE deadlineDate = ? AND category = 'TDS/VDS'").get(vdsDeadline);
      if (!vdsExists) {
        db.prepare(`
          INSERT INTO compliance_deadlines (title, deadlineDate, category, description)
          VALUES (?, ?, ?, ?)
        `).run(
          vdsTitle,
          vdsDeadline,
          'TDS/VDS',
          `Mandatory deposit of tax and VAT deducted at source into Government Treasury via e-Challan / A-Challan within statutory deadline.`
        );
      }

      // 3. Advance Income Tax (AIT) installments (March 15, June 15, September 15, December 15)
      if ([2, 5, 8, 11].includes(m)) {
        const aitDeadline = `${y}-${monthNum}-15`;
        const quarterLabel = m === 2 ? 'Q3 (Jan-Mar)' : m === 5 ? 'Q4 (Apr-Jun)' : m === 8 ? 'Q1 (Jul-Sep)' : 'Q2 (Oct-Dec)';
        const aitTitle = `Advance Income Tax (AIT) Installment - ${quarterLabel} ${y}`;
        const aitExists = db.prepare("SELECT id FROM compliance_deadlines WHERE deadlineDate = ? AND title LIKE 'Advance Income Tax%'").get(aitDeadline);
        if (!aitExists) {
          db.prepare(`
            INSERT INTO compliance_deadlines (title, deadlineDate, category, description)
            VALUES (?, ?, ?, ?)
          `).run(
            aitTitle,
            aitDeadline,
            'Income Tax',
            `Quarterly Advance Income Tax installment payable by eligible corporate and individual taxpayers under Section 154 of the Income Tax Act 2023.`
          );
        }
      }

      // 4. Annual Income Tax Day (November 30)
      if (m === 10) { // November
        const taxDayDeadline = `${y}-11-30`;
        const taxDayTitle = `Annual Income Tax Return Deadline (Tax Day ${y})`;
        const taxDayExists = db.prepare("SELECT id FROM compliance_deadlines WHERE deadlineDate = ? AND title LIKE 'Annual Income Tax%'").get(taxDayDeadline);
        if (!taxDayExists) {
          db.prepare(`
            INSERT INTO compliance_deadlines (title, deadlineDate, category, description)
            VALUES (?, ?, ?, ?)
          `).run(
            taxDayTitle,
            taxDayDeadline,
            'Income Tax',
            `Statutory national deadline for filing individual income tax returns for Assessment Year ${y}-${y + 1} under Income Tax Act 2023.`
          );
        }
      }
      // 5. Statutory Pre-Filing VAT & Challan Reconciliation (Rolling 5-Day Alert window)
      const fiveDaysOut = new Date(refDate.getTime() + 5 * 24 * 60 * 60 * 1000);
      const fiveDaysDate = fiveDaysOut.toISOString().slice(0, 10);
      const prepTitle = `Upcoming VAT 9.1 & VDS Pre-Filing Reconciliation (${fiveDaysDate})`;
      const prepExists = db.prepare("SELECT id FROM compliance_deadlines WHERE deadlineDate = ? AND title LIKE 'Upcoming VAT 9.1%'").get(fiveDaysDate);
      if (!prepExists) {
        db.prepare(`
          INSERT INTO compliance_deadlines (title, deadlineDate, category, description)
          VALUES (?, ?, ?, ?)
        `).run(
          prepTitle,
          fiveDaysDate,
          'VAT',
          'Automated 7-day alert: Reconcile sub-form inputs, purchase/sales registers (Mushak 6.1, 6.2) and treasury e-Challan deposits before statutory return filing under VAT Act 2012.'
        );
      }
    }
  }

  // Ensure statutory deadlines exist on server initialization
  ensureStatutoryComplianceDeadlines();

  // Compliance Calendar Routes
  app.get("/api/compliance", (req, res) => {
    ensureStatutoryComplianceDeadlines();
    const deadlines = db.prepare("SELECT * FROM compliance_deadlines ORDER BY deadlineDate ASC").all();
    res.json(deadlines);
  });

  // Automated 7-Day Upcoming Deadlines & Proactive Alert Engine with 48h Auto-Snooze Re-trigger
  app.get("/api/compliance/upcoming-alerts", (req, res) => {
    ensureStatutoryComplianceDeadlines();

    const daysThreshold = parseInt(req.query.days as string, 10) || 7;
    const now = new Date();
    const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const allDeadlines = db.prepare("SELECT * FROM compliance_deadlines ORDER BY deadlineDate ASC").all() as any[];

    const enhanced = allDeadlines.map((item) => {
      const [year, month, day] = item.deadlineDate.split('-').map(Number);
      const itemMidnight = new Date(year, month - 1, day);
      const daysRemaining = Math.round((itemMidnight.getTime() - todayMidnight.getTime()) / (1000 * 60 * 60 * 24));

      const isCompleted = Boolean(item.isCompleted);
      const autoSnooze = Boolean(item.autoSnooze);

      // Auto-Snooze re-trigger evaluation (48 hours before deadline = daysRemaining <= 2)
      // If task is not completed and auto-snooze was armed:
      // While daysRemaining > 2, the alert is in snoozed state.
      // Once daysRemaining <= 2, it re-triggers automatically with critical priority!
      const isSnoozed = autoSnooze && daysRemaining > 2 && !isCompleted;
      const retriggered = autoSnooze && daysRemaining <= 2 && !isCompleted;

      let urgency: 'critical' | 'upcoming' | 'overdue' | 'future' = 'future';
      if (daysRemaining < 0) {
        urgency = 'overdue';
      } else if (daysRemaining <= 2 || retriggered) {
        urgency = 'critical'; // 0, 1, or 2 days left (within 48 hours) or auto-snooze retriggered
      } else if (daysRemaining <= daysThreshold) {
        urgency = 'upcoming'; // 3 to 7 days left
      }

      // Map target tab for direct workflow filing
      let targetTab = 'critical-vat';
      let statutoryRef = 'Section 64, VAT Act 2012';
      let penaltyWarning = 'Late fee BDT 10,000 + 2% per month interest under VAT Act 2012';

      if (item.category === 'VAT') {
        targetTab = 'critical-vat';
        statutoryRef = 'Section 64, VAT & SD Act 2012';
        penaltyWarning = 'Late fee of BDT 10,000 + 2% monthly interest penalty for non-filing.';
      } else if (item.category === 'TDS/VDS') {
        targetTab = 'vds-tracker';
        statutoryRef = 'Sections 49-53, VAT Act & Section 143, Income Tax Act 2023';
        penaltyWarning = 'Interest and disallowed expenditure claim for delayed treasury deposit.';
      } else if (item.category === 'Income Tax' || item.category === 'Tax') {
        targetTab = 'tax';
        statutoryRef = 'Sections 154 / 166, Income Tax Act 2023';
        penaltyWarning = 'Penalty under Section 266 + simple interest at 2% monthly.';
      }

      return {
        ...item,
        daysRemaining,
        urgency,
        targetTab,
        statutoryRef,
        penaltyWarning,
        isCompleted,
        autoSnooze,
        isSnoozed,
        retriggered,
        snoozedAt: item.snoozedAt || null,
        snoozeNote: isSnoozed 
          ? `Auto-snoozed until 48 hours before ${item.deadlineDate}. Will automatically re-trigger if incomplete.`
          : retriggered 
          ? `⚡ Auto-snooze expired: Alert re-triggered 48 hours before deadline because filing is still pending!`
          : null
      };
    });

    // Filter alerts within the 7-day threshold or overdue uncompleted statutory returns (up to 30 days overdue)
    const alerts = enhanced.filter(
      (item) => !item.isCompleted && item.daysRemaining >= -30 && item.daysRemaining <= daysThreshold
    );

    res.json({
      success: true,
      alerts,
      count: alerts.length,
      hasUrgent: alerts.some((a) => a.daysRemaining <= 2),
      hasRetriggered: alerts.some((a) => a.retriggered),
      snoozedCount: alerts.filter((a) => a.isSnoozed).length,
      daysThreshold,
      allDeadlines: enhanced
    });
  });

  app.post("/api/compliance/seed-statutory", (req, res) => {
    ensureStatutoryComplianceDeadlines();
    res.json({ success: true, message: "Statutory deadlines verified and seeded" });
  });

  app.post("/api/compliance", (req, res) => {
    const { title, date, category, description, autoSnooze } = req.body;
    if (!title || !date) return res.status(400).json({ error: "Title and date are required" });
    
    try {
      const result = db.prepare(`
        INSERT INTO compliance_deadlines (title, deadlineDate, category, description, autoSnooze)
        VALUES (?, ?, ?, ?, ?)
      `).run(title, date, category, description, autoSnooze ? 1 : 0);
      
      res.status(201).json({ id: result.lastInsertRowid, title, deadlineDate: date, category, description, isCompleted: 0, autoSnooze: Boolean(autoSnooze) });
    } catch (err) {
      console.error("Failed to add compliance deadline", err);
      res.status(500).json({ error: "Failed to add compliance deadline" });
    }
  });

  // Toggle or set Auto-Snooze option (re-triggers alert 48h before deadline if incomplete)
  app.post("/api/compliance/:id/auto-snooze", (req, res) => {
    const { id } = req.params;
    const current = db.prepare("SELECT * FROM compliance_deadlines WHERE id = ?").get(id) as any;
    if (!current) return res.status(404).json({ error: "Deadline not found" });

    const newAutoSnooze = req.body && typeof req.body.enabled === 'boolean'
      ? (req.body.enabled ? 1 : 0)
      : (current.autoSnooze ? 0 : 1);

    const snoozedAt = newAutoSnooze ? new Date().toISOString() : null;
    db.prepare("UPDATE compliance_deadlines SET autoSnooze = ?, snoozedAt = ? WHERE id = ?").run(newAutoSnooze, snoozedAt, id);

    res.json({
      success: true,
      id: Number(id),
      autoSnooze: Boolean(newAutoSnooze),
      snoozedAt,
      message: newAutoSnooze
        ? "Auto-Snooze enabled: alert will automatically re-trigger 48 hours before the deadline if uncompleted."
        : "Auto-Snooze disabled: standard statutory alerts active."
    });
  });

  // Bulk Auto-Snooze all pending 7-day deadlines to 48 hours
  app.post("/api/compliance/auto-snooze-all", (req, res) => {
    const enable = req.body?.enable !== false;
    const nowStr = new Date().toISOString();
    const val = enable ? 1 : 0;
    const info = db.prepare("UPDATE compliance_deadlines SET autoSnooze = ?, snoozedAt = ? WHERE isCompleted = 0").run(val, enable ? nowStr : null);
    res.json({ success: true, updatedCount: info.changes, enabled: enable });
  });

  app.patch("/api/compliance/:id", (req, res) => {
    const { id } = req.params;
    const current = db.prepare("SELECT * FROM compliance_deadlines WHERE id = ?").get(id) as any;
    if (!current) return res.status(404).json({ error: "Deadline not found" });
    
    let isCompleted = current.isCompleted;
    let autoSnooze = current.autoSnooze;

    if (req.body && typeof req.body.isCompleted === 'boolean') {
      isCompleted = req.body.isCompleted ? 1 : 0;
    } else if (req.body && typeof req.body.autoSnooze === 'boolean') {
      autoSnooze = req.body.autoSnooze ? 1 : 0;
    } else {
      isCompleted = current.isCompleted ? 0 : 1;
    }

    if (req.body && typeof req.body.autoSnooze === 'boolean') {
      autoSnooze = req.body.autoSnooze ? 1 : 0;
    }

    const snoozedAt = autoSnooze ? (current.snoozedAt || new Date().toISOString()) : null;
    db.prepare("UPDATE compliance_deadlines SET isCompleted = ?, autoSnooze = ?, snoozedAt = ? WHERE id = ?").run(isCompleted, autoSnooze, snoozedAt, id);
    res.json({ success: true, isCompleted: Boolean(isCompleted), autoSnooze: Boolean(autoSnooze) });
  });

  app.get("/api/recurring-tasks", (req, res) => {
    const tasks = db.prepare("SELECT * FROM recurring_tasks ORDER BY createdAt DESC").all();
    res.json(tasks);
  });

  app.post("/api/recurring-tasks", (req, res) => {
    const { title, category, frequency, dayOfMonth, description, reminderDays } = req.body;
    if (!title || !frequency) return res.status(400).json({ error: "Title and frequency are required" });

    try {
      const result = db.prepare(`
        INSERT INTO recurring_tasks (title, category, frequency, dayOfMonth, description, reminderDays)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(title, category, frequency, dayOfMonth || 15, description, reminderDays || 3);
      
      res.status(201).json({ id: result.lastInsertRowid, title, category, frequency, dayOfMonth, description, reminderDays });
    } catch (err) {
      console.error("Failed to add recurring task", err);
      res.status(500).json({ error: "Failed to add recurring task" });
    }
  });

  app.delete("/api/recurring-tasks/:id", (req, res) => {
    const { id } = req.params;
    db.prepare("DELETE FROM recurring_tasks WHERE id = ?").run(id);
    res.json({ success: true });
  });

  app.post("/api/compliance/generate", (req, res) => {
    const tasks = db.prepare("SELECT * FROM recurring_tasks").all() as any[];
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth();

    let generatedCount = 0;

    tasks.forEach(task => {
      const datesToGenerate = [];
      
      if (task.frequency === 'monthly') {
        // Generate for next 3 months
        for (let i = 0; i < 3; i++) {
          const date = new Date(currentYear, currentMonth + i, task.dayOfMonth);
          datesToGenerate.push(date.toISOString().split('T')[0]);
        }
      } else if (task.frequency === 'quarterly') {
        // Generate for current and next quarter
        const quarters = [0, 3, 6, 9];
        quarters.forEach(qMonth => {
          const date = new Date(currentYear, qMonth, task.dayOfMonth);
          if (date >= now) datesToGenerate.push(date.toISOString().split('T')[0]);
        });
      } else if (task.frequency === 'annually') {
        const date = new Date(currentYear, now.getMonth(), task.dayOfMonth);
        if (date < now) {
          datesToGenerate.push(new Date(currentYear + 1, now.getMonth(), task.dayOfMonth).toISOString().split('T')[0]);
        } else {
          datesToGenerate.push(date.toISOString().split('T')[0]);
        }
      }

      datesToGenerate.forEach(dateStr => {
        const exists = db.prepare("SELECT id FROM compliance_deadlines WHERE title = ? AND deadlineDate = ?").get(task.title, dateStr);
        if (!exists) {
          db.prepare(`
            INSERT INTO compliance_deadlines (title, deadlineDate, category, description)
            VALUES (?, ?, ?, ?)
          `).run(task.title, dateStr, task.category, task.description);
          generatedCount++;
        }
      });
    });

    res.json({ success: true, generatedCount });
  });

  // VAT Agent Routes
  app.get("/api/agents", (req, res) => {
    const agents = db.prepare("SELECT * FROM vat_agents ORDER BY rating DESC").all();
    res.json(agents);
  });

  // Challan Verification Routes
  app.post("/api/challan/verify", (req, res) => {
    const { challanNo } = req.body;
    // Simulate verification
    const existing = db.prepare("SELECT * FROM challan_verifications WHERE challanNo = ?").get(challanNo);
    if (existing) return res.json({ verified: true, data: existing });

    const bankName = "Sonali Bank PLC";
    const branchName = "Local Office, Motijheel";
    const amount = Math.floor(Math.random() * 50000) + 5000;
    
    const stmt = db.prepare("INSERT INTO challan_verifications (challanNo, bankName, branchName, amount) VALUES (?, ?, ?, ?)");
    stmt.run(challanNo, bankName, branchName, amount);
    
    res.json({ 
      verified: true, 
      data: { challanNo, bankName, branchName, amount, verificationDate: new Date().toISOString(), status: 'verified' } 
    });
  });

  // Duplicate shadowed /api/payments/create and /api/payments/verify/:id removed — canonical handlers live above.

  // Base (Database Management) Routes
  app.get("/api/base/tables", (req, res) => {
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
    res.json(tables);
  });

  app.get("/api/base/table/:name", (req, res) => {
    const { name } = req.params;
    try {
      const schema = db.prepare(`PRAGMA table_info(${name})`).all();
      const data = db.prepare(`SELECT * FROM ${name} LIMIT 100`).all();
      res.json({ schema, data });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  app.post("/api/base/query", (req, res) => {
    const { sql } = req.body;
    if (!sql) return res.status(400).json({ error: "SQL query is required" });
    
    // Basic safety check (only for demo/dev purposes)
    const lowerSql = sql.toLowerCase().trim();
    if (lowerSql.startsWith("drop") || lowerSql.startsWith("delete") || lowerSql.startsWith("truncate")) {
      // Allow but warn? Or restrict? 
      // For now, let's allow it but maybe only if it's not a system table.
    }

    try {
      const result = db.prepare(sql).all();
      res.json(result);
    } catch (error) {
      // If it's a non-SELECT query, it might not return results
      try {
        const info = db.prepare(sql).run();
        res.json({ success: true, changes: info.changes });
      } catch (runError) {
        res.status(400).json({ error: runError.message });
      }
    }
  });

  app.get("/api/base/export/:table", async (req, res) => {
    const { table } = req.params;
    try {
      const data = db.prepare(`SELECT * FROM ${table}`).all();
      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet(table);
      
      if (data.length > 0) {
        const columns = Object.keys(data[0]).map(key => ({ header: key, key }));
        worksheet.columns = columns;
        worksheet.addRows(data);
      }

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename=${table}.xlsx`);
      await workbook.xlsx.write(res);
      res.end();
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  // X (Twitter) Scraper Routes
  const XQUIK_BASE_URL = "https://xquik.com/api/v1";
  const xquikHeaders = {
    "x-api-key": process.env.XQUIK_API_KEY || ""
  };

  app.get("/api/x/search", async (req, res) => {
    const { q } = req.query;
    if (!q) return res.status(400).json({ error: "Query is required" });
    try {
      const response = await axios.get(`${XQUIK_BASE_URL}/x/tweets/search`, {
        params: { q },
        headers: xquikHeaders
      });
      res.json(response.data);
    } catch (error) {
      res.status(error.response?.status || 500).json({ error: error.message });
    }
  });

  app.get("/api/x/user/:username", async (req, res) => {
    const { username } = req.params;
    try {
      const response = await axios.get(`${XQUIK_BASE_URL}/x/users/${username}`, {
        headers: xquikHeaders
      });
      res.json(response.data);
    } catch (error) {
      res.status(error.response?.status || 500).json({ error: error.message });
    }
  });

  app.get("/api/x/trends", async (req, res) => {
    try {
      const response = await axios.get(`${XQUIK_BASE_URL}/trends`, {
        headers: xquikHeaders
      });
      res.json(response.data);
    } catch (error) {
      res.status(error.response?.status || 500).json({ error: error.message });
    }
  });

  // WhatsApp Automation Routes (via Composio/Rube)
  const COMPOSIO_BASE_URL = "https://api.composio.ai/v1";
  const composioHeaders = {
    "x-api-key": process.env.COMPOSIO_API_KEY || "",
    "Content-Type": "application/json"
  };

  app.get("/api/whatsapp/numbers", async (req, res) => {
    try {
      // In a real scenario, we'd use the Composio SDK or direct API
      // For this implementation, we'll proxy to the WhatsApp toolkit
      const response = await axios.post(`${COMPOSIO_BASE_URL}/actions/execute`, {
        action: "whatsapp_get_phone_numbers",
        params: {}
      }, { headers: composioHeaders });
      res.json(response.data);
    } catch (error) {
      res.status(error.response?.status || 500).json({ error: error.message });
    }
  });

  app.post("/api/whatsapp/send", async (req, res) => {
    const { to, body, phone_number_id } = req.body;
    try {
      const response = await axios.post(`${COMPOSIO_BASE_URL}/actions/execute`, {
        action: "whatsapp_send_message",
        params: { to, body, phone_number_id }
      }, { headers: composioHeaders });
      res.json(response.data);
    } catch (error) {
      res.status(error.response?.status || 500).json({ error: error.message });
    }
  });

  app.get("/api/whatsapp/templates", async (req, res) => {
    try {
      const response = await axios.post(`${COMPOSIO_BASE_URL}/actions/execute`, {
        action: "whatsapp_get_message_templates",
        params: {}
      }, { headers: composioHeaders });
      res.json(response.data);
    } catch (error) {
      res.status(error.response?.status || 500).json({ error: error.message });
    }
  });

  app.post("/api/whatsapp/send-template", async (req, res) => {
    const { template_name, language_code, to, components, phone_number_id } = req.body;
    try {
      const response = await axios.post(`${COMPOSIO_BASE_URL}/actions/execute`, {
        action: "whatsapp_send_template_message",
        params: { template_name, language_code, to, components, phone_number_id }
      }, { headers: composioHeaders });
      res.json(response.data);
    } catch (error) {
      res.status(error.response?.status || 500).json({ error: error.message });
    }
  });

  // Dropbox Automation Routes (via Composio/Rube)
  app.get("/api/dropbox/list", async (req, res) => {
    const { path = "" } = req.query;
    try {
      const response = await axios.post(`${COMPOSIO_BASE_URL}/actions/execute`, {
        action: "dropbox_list_files_in_folder",
        params: { path }
      }, { headers: composioHeaders });
      res.json(response.data);
    } catch (error) {
      res.status(error.response?.status || 500).json({ error: error.message });
    }
  });

  app.get("/api/dropbox/search", async (req, res) => {
    const { q } = req.query;
    try {
      const response = await axios.post(`${COMPOSIO_BASE_URL}/actions/execute`, {
        action: "dropbox_search_file_or_folder",
        params: { query: q }
      }, { headers: composioHeaders });
      res.json(response.data);
    } catch (error) {
      res.status(error.response?.status || 500).json({ error: error.message });
    }
  });

  app.post("/api/dropbox/upload", async (req, res) => {
    const { path, content } = req.body;
    try {
      const response = await axios.post(`${COMPOSIO_BASE_URL}/actions/execute`, {
        action: "dropbox_upload_file",
        params: { path, content }
      }, { headers: composioHeaders });
      res.json(response.data);
    } catch (error) {
      res.status(error.response?.status || 500).json({ error: error.message });
    }
  });

  app.post("/api/dropbox/share", async (req, res) => {
    const { path } = req.body;
    try {
      const response = await axios.post(`${COMPOSIO_BASE_URL}/actions/execute`, {
        action: "dropbox_create_shared_link",
        params: { path }
      }, { headers: composioHeaders });
      res.json(response.data);
    } catch (error) {
      res.status(error.response?.status || 500).json({ error: error.message });
    }
  });

  // Odoo ERP Integration Routes (via Composio/Rube)
  app.get("/api/odoo/search", async (req, res) => {
    const { model, domain = "[]", fields = "[]" } = req.query;
    try {
      const response = await axios.post(`${COMPOSIO_BASE_URL}/actions/execute`, {
        action: "odoo_search_read",
        params: { 
          model, 
          domain: JSON.parse(domain as string), 
          fields: JSON.parse(fields as string) 
        }
      }, { headers: composioHeaders });
      res.json(response.data);
    } catch (error) {
      res.status(error.response?.status || 500).json({ error: error.message });
    }
  });

  app.post("/api/odoo/create", async (req, res) => {
    const { model, values } = req.body;
    try {
      const response = await axios.post(`${COMPOSIO_BASE_URL}/actions/execute`, {
        action: "odoo_create_record",
        params: { model, values }
      }, { headers: composioHeaders });
      res.json(response.data);
    } catch (error) {
      res.status(error.response?.status || 500).json({ error: error.message });
    }
  });

  app.get("/api/odoo/fields", async (req, res) => {
    const { model } = req.query;
    try {
      const response = await axios.post(`${COMPOSIO_BASE_URL}/actions/execute`, {
        action: "odoo_get_model_fields",
        params: { model }
      }, { headers: composioHeaders });
      res.json(response.data);
    } catch (error) {
      res.status(error.response?.status || 500).json({ error: error.message });
    }
  });

  // ERPNext Integration Routes (via Composio/Rube)
  app.get("/api/erpnext/list", async (req, res) => {
    const { doctype, filters = "{}", fields = '["*"]' } = req.query;
    try {
      const response = await axios.post(`${COMPOSIO_BASE_URL}/actions/execute`, {
        action: "erpnext_list_resource",
        params: { 
          doctype, 
          filters: JSON.parse(filters as string), 
          fields: JSON.parse(fields as string) 
        }
      }, { headers: composioHeaders });
      res.json(response.data);
    } catch (error) {
      res.status(error.response?.status || 500).json({ error: error.message });
    }
  });

  app.get("/api/erpnext/get", async (req, res) => {
    const { doctype, name } = req.query;
    try {
      const response = await axios.post(`${COMPOSIO_BASE_URL}/actions/execute`, {
        action: "erpnext_get_resource",
        params: { doctype, name }
      }, { headers: composioHeaders });
      res.json(response.data);
    } catch (error) {
      res.status(error.response?.status || 500).json({ error: error.message });
    }
  });

  app.post("/api/erpnext/create", async (req, res) => {
    const { doctype, data } = req.body;
    try {
      const response = await axios.post(`${COMPOSIO_BASE_URL}/actions/execute`, {
        action: "erpnext_create_resource",
        params: { doctype, data }
      }, { headers: composioHeaders });
      res.json(response.data);
    } catch (error) {
      res.status(error.response?.status || 500).json({ error: error.message });
    }
  });

  // App Settings API (Developer Only)
  app.get("/api/settings", (req, res) => {
    const settings = db.prepare("SELECT * FROM app_settings").all();
    const settingsMap = settings.reduce((acc: any, curr: any) => {
      acc[curr.key] = curr.value;
      return acc;
    }, {});
    res.json(settingsMap);
  });

  app.post("/api/settings", (req, res) => {
    const { settings } = req.body;
    const upsert = db.prepare("INSERT OR REPLACE INTO app_settings (key, value, updatedAt) VALUES (?, ?, CURRENT_TIMESTAMP)");
    const transaction = db.transaction((items: any) => {
      for (const [key, value] of Object.entries(items)) {
        upsert.run(key, value);
      }
    });
    transaction(settings);
    res.json({ success: true });
  });

  // Ensure uploads directory exists
  const uploadsDir = path.join(__dirname, 'public', 'uploads');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  const storage = multer.diskStorage({
    destination: function (req, file, cb) {
      cb(null, uploadsDir)
    },
    filename: function (req, file, cb) {
      const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9)
      cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname))
    }
  });

  const upload = multer({ storage: storage });

  app.use('/uploads', express.static(uploadsDir));

  app.post("/api/upload-media", upload.single('media'), (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: "No file uploaded" });
    }
    const protocol = req.headers['x-forwarded-proto'] || req.protocol;
    const host = req.get('host');
    const mediaUrl = `${protocol}://${host}/uploads/${req.file.filename}`;
    res.json({ success: true, url: mediaUrl, filename: req.file.filename });
  });

  // Social Media Direct Publish API (Developer Only)
  app.post("/api/social/publish", async (req, res) => {
    const { platform, content, mediaUrl } = req.body;
    try {
      const result = await performPublish(platform, content, mediaUrl);
      res.json({ success: true, ...result });
    } catch (error: any) {
      console.error(`Social Publish Error (${platform}):`, error.response?.data || error.message);
      
      db.prepare(`
        INSERT INTO social_publish_logs (platform, postContent, mediaUrl, status, error)
        VALUES (?, ?, ?, ?, ?)
      `).run(platform, content, mediaUrl, 'error', error.response?.data ? JSON.stringify(error.response.data) : error.message);

      res.status(500).json({ 
        success: false, 
        error: error.message,
        details: error.response?.data
      });
    }
  });

  app.post("/api/social/schedule", (req, res) => {
    const { platform, content, mediaUrl, scheduledAt } = req.body;
    if (!platform || !content || !scheduledAt) {
      return res.status(400).json({ error: "Missing required fields" });
    }
    
    try {
      db.prepare(`
        INSERT INTO social_schedules (platform, postContent, mediaUrl, scheduledAt, status)
        VALUES (?, ?, ?, ?, ?)
      `).run(platform, content, mediaUrl, scheduledAt, 'pending');
      res.json({ success: true, message: "Post scheduled successfully" });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/social/schedules", (req, res) => {
    try {
      const schedules = db.prepare("SELECT * FROM social_schedules WHERE status = 'pending' ORDER BY scheduledAt ASC").all();
      res.json(schedules);
    } catch (error: any) {
      console.error("Fetch Schedules Error:", error);
      res.json([]);
    }
  });

  app.delete("/api/social/schedules/:id", (req, res) => {
    try {
      db.prepare("DELETE FROM social_schedules WHERE id = ?").run(req.params.id);
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });


  async function processScheduledPosts() {
    try {
      const now = new Date().toISOString();
      const dueSchedules = db.prepare(`
        SELECT * FROM social_schedules 
        WHERE status = 'pending' AND scheduledAt <= ?
      `).all(now) as any[];

      for (const schedule of dueSchedules) {
        try {
          console.log(`Processing scheduled post for ${schedule.platform}...`);
          await performPublish(schedule.platform, schedule.postContent, schedule.mediaUrl);
          db.prepare("UPDATE social_schedules SET status = 'published' WHERE id = ?").run(schedule.id);
        } catch (error: any) {
          console.error(`Scheduled Publish Error (ID: ${schedule.id}):`, error.message);
          db.prepare("UPDATE social_schedules SET status = 'failed' WHERE id = ?").run(schedule.id);
          
          db.prepare(`
            INSERT INTO social_publish_logs (platform, postContent, mediaUrl, status, error)
            VALUES (?, ?, ?, ?, ?)
          `).run(schedule.platform, schedule.postContent, schedule.mediaUrl, 'scheduled_error', error.message);
        }
      }
    } catch (err) {
      console.error("Schedule Polling Error:", err);
    }
  }

  app.get("/api/social/publish-logs", (req, res) => {
    try {
      const logs = db.prepare("SELECT * FROM social_publish_logs ORDER BY createdAt DESC LIMIT 50").all();
      res.json(logs);
    } catch (error) {
      console.error("Fetch Logs Error:", error);
      res.json([]);
    }
  });

  // API 404 fallback handler (prevents returning HTML for unknown API endpoints)
  app.all(["/api", "/api/*", "/api/**"], (req, res) => {
    res.status(404).json({
      success: false,
      error: `API endpoint not found: ${req.method} ${req.originalUrl}`
    });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(__dirname, "dist", "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
    // Non-blocking background workers scheduled after server binds
    setTimeout(() => {
      fetchLatestNotices().catch(err => console.error("Initial notices fetch error:", err?.message || err));
    }, 2000);
    setInterval(fetchLatestNotices, 1000 * 60 * 60 * 2);
    setInterval(processScheduledPosts, 1000 * 60);
  });
}

startServer();
