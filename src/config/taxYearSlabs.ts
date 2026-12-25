export type AssessmentYear = string;

export type TaxpayerCategory =
  | 'general'
  | 'female_senior'
  | 'disabled_third'
  | 'freedom_fighter';

export type MinimumTaxZone = 'dhaka_ctg' | 'other_city' | 'outside_city';

export interface TaxSlabBracket {
  labelBn: string;
  labelEn: string;
  limit: number | null;
  rate: number;
}

export interface SalaryExemptionRule {
  mode: 'one_third_cap' | 'legacy_allowances';
  /** Used when mode === 'one_third_cap' (ITA 2023 s.32) */
  fraction?: number;
  capAmount?: number;
  /** Used when mode === 'legacy_allowances' (ITO 1984 Rules 33A-33E) */
  houseRentBasicFraction?: number;
  houseRentCap?: number;
  medicalBasicFraction?: number;
  medicalCap?: number;
  conveyanceCap?: number;
  labelBn: string;
  labelEn: string;
}

export interface InvestmentRebateRule {
  mode: 'ita2023' | 'ito1984_flat' | 'ito1984_tiered';
  /** ITA 2023: min(taxable * taxableIncomeRate, investment * investmentRate, maxRebateCap) */
  taxableIncomeRate?: number;
  investmentRate?: number;
  maxRebateCap?: number;
  /** ITO 1984: eligible = min(actual, taxable * eligibleIncomeFraction, maxEligibleCap) */
  eligibleIncomeFraction?: number;
  maxEligibleCap?: number;
  flatRebateRate?: number;
  tieredThreshold?: number;
  tieredLowRate?: number;
  tieredHighRate?: number;
  labelBn: string;
  labelEn: string;
}

export interface TaxYearConfig {
  year: AssessmentYear;
  incomeYear: string;
  labelBn: string;
  labelEn: string;
  incomeYearBn: string;
  incomeYearEn: string;
  actRefBn: string;
  actRefEn: string;
  legalActType: 'ITA_2023' | 'ITO_1984';
  summaryBn: string;
  summaryEn: string;
  rateSummary: string;
  sroRef?: string;
  effectiveDate?: string;
  sourceUrl?: string;
  lastUpdated: string;
  verificationStatus: 'verified' | 'verify_with_gazette' | 'custom_override';
  isCustom?: boolean;
  thresholds: Record<TaxpayerCategory, { amount: number; labelBn: string; labelEn: string }>;
  /** Progressive slabs applied strictly ABOVE the taxpayer's tax-free threshold */
  bracketsAboveThreshold: TaxSlabBracket[];
  minimumTax: Record<MinimumTaxZone, { amount: number; labelBn: string; labelEn: string }>;
  salaryExemption: SalaryExemptionRule;
  investmentRebate: InvestmentRebateRule;
  newFilerMinTaxAmount?: number;
  newFilerMinTaxNoteBn?: string;
  newFilerMinTaxNoteEn?: string;
  guideHighlightsBn: string[];
  guideHighlightsEn: string[];
}

export const BUILTIN_ASSESSMENT_YEARS: string[] = [
  '2026-27',
  '2025-26',
  '2024-25',
  '2023-24',
  '2022-23',
  '2021-22'
];

export const ASSESSMENT_YEARS: AssessmentYear[] = BUILTIN_ASSESSMENT_YEARS;

export const TAX_YEAR_CONFIGS: Record<string, TaxYearConfig> = {
  '2026-27': {
    year: '2026-27',
    incomeYear: '2025-26',
    labelBn: 'করবর্ষ ২০২৬-২৭',
    labelEn: 'AY 2026-27',
    incomeYearBn: 'আয়বর্ষ ২০২৫-২৬',
    incomeYearEn: 'IY 2025-26',
    actRefBn: 'অর্থ আইন/অধ্যাদেশ ২০২৬ · সংশোধিত আয়কর আইন ২০২৩',
    actRefEn: 'Finance Act 2026 · Revised Income Tax Act 2023',
    legalActType: 'ITA_2023',
    summaryBn: 'সাধারণ করমুক্ত সীমা ৳৪,০০,০০০; ৫% ধাপ বাতিল করে ৬টি ধাপে (০%–৩০%) কর হিসাব, বেতন অব্যাহতি ১/৩ বা ৳৫,০০,০০০ এবং ন্যূনতম কর ৳৫,০০০।',
    summaryEn: 'General threshold raised to ৳4,00,000; 5% bracket removed (6 tiers: 0%–30%), salary exemption lower of 1/3 or ৳5,00,000, and standardized ৳5,000 minimum tax.',
    rateSummary: '0% → 10% → 15% → 20% → 25% → 30%',
    sroRef: 'Finance Act 2026 / ITA 2023 [VERIFY against final NBR gazette]',
    effectiveDate: '2026-07-01',
    sourceUrl: 'https://nbr.gov.bd/',
    lastUpdated: '2026-12-25',
    verificationStatus: 'verify_with_gazette',
    thresholds: {
      general: { amount: 400000, labelBn: 'সাধারণ করদাতা (পুরুষ)', labelEn: 'General Taxpayer' },
      female_senior: { amount: 450000, labelBn: 'নারী / ৬৫+ বয়স্ক নাগরিক', labelEn: 'Female / Senior (65+)' },
      disabled_third: { amount: 525000, labelBn: 'প্রতিবন্ধী / তৃতীয় লিঙ্গ', labelEn: 'Disabled / Third Gender' },
      freedom_fighter: {
        amount: 550000,
        labelBn: 'যুদ্ধাহত মুক্তিযোদ্ধা / জুলাই যোদ্ধা',
        labelEn: 'War-Wounded Freedom / July Fighter'
      }
    },
    bracketsAboveThreshold: [
      { labelBn: '২য় ধাপ (পরবর্তী ৳৩,০০,০০০)', labelEn: '2nd Slab (Next ৳3,00,000)', limit: 300000, rate: 0.10 },
      { labelBn: '৩য় ধাপ (পরবর্তী ৳৪,০০,০০০)', labelEn: '3rd Slab (Next ৳4,00,000)', limit: 400000, rate: 0.15 },
      { labelBn: '৪র্থ ধাপ (পরবর্তী ৳৫,০০,০০০)', labelEn: '4th Slab (Next ৳5,00,000)', limit: 500000, rate: 0.20 },
      { labelBn: '৫ম ধাপ (পরবর্তী ৳২০,০০,০০০)', labelEn: '5th Slab (Next ৳20,00,000)', limit: 2000000, rate: 0.25 },
      { labelBn: '৬ষ্ঠ ধাপ (অবশিষ্ট সকল আয়)', labelEn: '6th Slab (Remaining Income)', limit: null, rate: 0.30 }
    ],
    minimumTax: {
      dhaka_ctg: { amount: 5000, labelBn: 'ঢাকা ও চট্টগ্রাম সিটি কর্পোরেশন (৳৫,০০০)', labelEn: 'Dhaka & Chattogram City Corp (৳5,000)' },
      other_city: { amount: 5000, labelBn: 'অন্যান্য সিটি কর্পোরেশন (৳৫,০০০)', labelEn: 'Other City Corporations (৳5,000)' },
      outside_city: { amount: 5000, labelBn: 'সিটি কর্পোরেশনের বাইরে / জেলা (৳৫,০০০)', labelEn: 'Outside City Corporation (৳5,000)' }
    },
    salaryExemption: {
      mode: 'one_third_cap',
      fraction: 1 / 3,
      capAmount: 500000,
      labelBn: 'মোট বেতনের ১/৩ অংশ অথবা সর্বোচ্চ ৳৫,০০,০০০ (যেটি কম)',
      labelEn: 'Lower of 1/3rd of gross salary or ৳5,00,000'
    },
    investmentRebate: {
      mode: 'ita2023',
      taxableIncomeRate: 0.03,
      investmentRate: 0.15,
      maxRebateCap: 1000000,
      labelBn: 'সর্বনিম্ন: করযোগ্য আয়ের ৩%, অনুমোদিত বিনিয়োগের ১৫%, অথবা ৳১০,০০,০০০ [গেজেট যাচাইযোগ্য]',
      labelEn: 'Lowest of: 3% of taxable income, 15% of eligible investment, or ৳10,00,000 [verify with gazette]'
    },
    newFilerMinTaxAmount: 1000,
    newFilerMinTaxNoteBn: 'নতুন করদাতার (প্রথম রিটার্ন) ক্ষেত্রে ন্যূনতম কর ৳১,০০০ প্রযোজ্য হতে পারে।',
    newFilerMinTaxNoteEn: 'First-time new taxpayers may qualify for a reduced ৳1,000 minimum tax floor.',
    guideHighlightsBn: [
      'আয়কর আইন ২০২৩ (ধারা ৩২) অনুযায়ী মোট বার্ষিক বেতনের ১/৩ অংশ বা ৳৫,০০,০০০ (যেটি কম) করমুক্ত বাদ দিয়ে করযোগ্য বেতন নির্ণয় করুন।',
      'সাধারণ করদাতার প্রথম ৳৪,০০,০০০ করমুক্ত; এরপর ১০%, ১৫%, ২০%, ২৫% এবং সর্বোচ্চ ৩০% হারে প্রগতিশীল কর হিসাব হবে (৫% ধাপ বাতিল)।',
      'বিনিয়োগ কর রেয়াত (ধারা ৭৮) বাদ দেওয়ার পর করযোগ্য আয় করমুক্ত সীমার বেশি হলে সারাদেশে ন্যূনতম কর ৳৫,০০০ (নতুন করদাতা ৳১,০০০ হতে পারে)।',
      'চূড়ান্ত রিটার্ন দাখিলের পূর্বে অর্থ আইন ২০২৬ ও সর্বশেষ এনবিআর প্রজ্ঞাপনের সাথে রেয়াত হার (১০% বনাম ১৫%) মিলিয়ে নিন।'
    ],
    guideHighlightsEn: [
      'Deduct the lower of 1/3rd of gross annual salary or ৳5,00,000 under revised ITA 2023 employment rules to obtain taxable salary.',
      'First ৳4,00,000 is tax-free for general individuals, followed by 10%, 15%, 20%, 25%, and 30% slabs (5% bracket removed).',
      'After deducting Section 78 investment rebate, a standardized ৳5,000 minimum tax applies if taxable income exceeds the threshold (৳1,000 for eligible first-time filers).',
      'Confirm any final gazetted SRO adjustment to investment rebate rate (e.g., 10% vs 15%) before filing.'
    ]
  },
  '2025-26': {
    year: '2025-26',
    incomeYear: '2024-25',
    labelBn: 'করবর্ষ ২০২৫-২৬',
    labelEn: 'AY 2025-26',
    incomeYearBn: 'আয়বর্ষ ২০২৪-২৫',
    incomeYearEn: 'IY 2024-25',
    actRefBn: 'অর্থ আইন ২০২৪ / অর্থ অধ্যাদেশ ২০২৫ · আয়কর আইন ২০২৩',
    actRefEn: 'Finance Act 2024 / Ordinance 2025 · ITA 2023',
    legalActType: 'ITA_2023',
    summaryBn: 'সাধারণ করমুক্ত সীমা ৳৩,৫০,০০০; ৫% ধাপসহ ৭টি প্রগতিশীল ধাপ (০%–৩০%), বেতন অব্যাহতি ১/৩ বা ৳৪,৫০,০০০ এবং এলাকাভিত্তিক ন্যূনতম কর।',
    summaryEn: 'General threshold ৳3,50,000; 7 progressive tiers including 5% entry slab up to 30%, salary exemption lower of 1/3 or ৳4,50,000, zone-based minimum tax.',
    rateSummary: '0% → 5% → 10% → 15% → 20% → 25% → 30%',
    sroRef: 'Finance Act 2024 / Income Tax Act 2023',
    effectiveDate: '2025-07-01',
    sourceUrl: 'https://nbr.gov.bd/',
    lastUpdated: '2026-12-25',
    verificationStatus: 'verified',
    thresholds: {
      general: { amount: 350000, labelBn: 'সাধারণ করদাতা (পুরুষ)', labelEn: 'General Taxpayer' },
      female_senior: { amount: 400000, labelBn: 'নারী / ৬৫+ বয়স্ক নাগরিক', labelEn: 'Female / Senior (65+)' },
      disabled_third: { amount: 475000, labelBn: 'প্রতিবন্ধী / তৃতীয় লিঙ্গ', labelEn: 'Disabled / Third Gender' },
      freedom_fighter: { amount: 500000, labelBn: 'যুদ্ধাহত মুক্তিযোদ্ধা', labelEn: 'Gazetted Freedom Fighter' }
    },
    bracketsAboveThreshold: [
      { labelBn: '২য় ধাপ (পরবর্তী ৳১,০০,০০০)', labelEn: '2nd Slab (Next ৳1,00,000)', limit: 100000, rate: 0.05 },
      { labelBn: '৩য় ধাপ (পরবর্তী ৳৪,০০,০০০)', labelEn: '3rd Slab (Next ৳4,00,000)', limit: 400000, rate: 0.10 },
      { labelBn: '৪র্থ ধাপ (পরবর্তী ৳৫,০০,০০০)', labelEn: '4th Slab (Next ৳5,00,000)', limit: 500000, rate: 0.15 },
      { labelBn: '৫ম ধাপ (পরবর্তী ৳৫,০০,০০০)', labelEn: '5th Slab (Next ৳5,00,000)', limit: 500000, rate: 0.20 },
      { labelBn: '৬ষ্ঠ ধাপ (পরবর্তী ৳২০,০০,০০০)', labelEn: '6th Slab (Next ৳20,00,000)', limit: 2000000, rate: 0.25 },
      { labelBn: '৭ম ধাপ (অবশিষ্ট সকল আয়)', labelEn: '7th Slab (Remaining Income)', limit: null, rate: 0.30 }
    ],
    minimumTax: {
      dhaka_ctg: { amount: 5000, labelBn: 'ঢাকা ও চট্টগ্রাম সিটি কর্পোরেশন (৳৫,০০০)', labelEn: 'Dhaka & Chattogram City Corp (৳5,000)' },
      other_city: { amount: 4000, labelBn: 'অন্যান্য সিটি কর্পোরেশন (৳৪,০০০)', labelEn: 'Other City Corporations (৳4,000)' },
      outside_city: { amount: 3000, labelBn: 'সিটি কর্পোরেশনের বাইরে / জেলা (৳৩,০০০)', labelEn: 'Outside City Corporation (৳3,000)' }
    },
    salaryExemption: {
      mode: 'one_third_cap',
      fraction: 1 / 3,
      capAmount: 450000,
      labelBn: 'মোট বেতনের ১/৩ অংশ অথবা সর্বোচ্চ ৳৪,৫০,০০০ (যেটি কম)',
      labelEn: 'Lower of 1/3rd of gross salary or ৳4,50,000'
    },
    investmentRebate: {
      mode: 'ita2023',
      taxableIncomeRate: 0.03,
      investmentRate: 0.15,
      maxRebateCap: 1000000,
      labelBn: 'সর্বনিম্ন: করযোগ্য আয়ের ৩%, অনুমোদিত বিনিয়োগের ১৫%, অথবা ৳১০,০০,০০০',
      labelEn: 'Lowest of: 3% of taxable income, 15% of eligible investment, or ৳10,00,000'
    },
    guideHighlightsBn: [
      'আয়কর আইন ২০২৩ (ধারা ৩২) অনুযায়ী মোট বার্ষিক বেতনের ১/৩ অংশ অথবা ৳৪,৫০,০০০ (যেটি কম) বাদ যাবে।',
      'সাধারণ করদাতার প্রথম ৳৩,৫০,০০০ করমুক্ত; এরপর ৳১ লাখে ৫%, ৳৪ লাখে ১০%, ৳৫ লাখে ১৫%, ৳৫ লাখে ২০%, ৳২০ লাখে ২৫% এবং অবশিষ্টাংশে ৩০%।',
      'বিনিয়োগ রেয়াত (ধারা ৭৮): করযোগ্য আয়ের ৩%, প্রকৃত অনুমোদিত বিনিয়োগের ১৫%, বা ৳১০,০০,০০০ — যেটি সবচেয়ে কম।',
      'এলাকাভিত্তিক ন্যূনতম কর: ঢাকা/চট্টগ্রাম সিটি ৳৫,০০০, অন্যান্য সিটি ৳৪,০০০, এবং বাইরে ৳৩,০০০।'
    ],
    guideHighlightsEn: [
      'Employment income exemption under ITA 2023 s.32 equals the lower of 1/3rd of gross salary or ৳4,50,000.',
      'First ৳3,50,000 is nil; progressive slabs rise through 5% (৳1L), 10% (৳4L), 15% (৳5L), 20% (৳5L), 25% (৳20L), and 30% (balance).',
      'Investment rebate u/s 78 is the lowest of 3% of taxable income, 15% of eligible investment, or ৳10,00,000.',
      'Minimum tax is zone-based: ৳5,000 (Dhaka/Ctg City), ৳4,000 (other cities), ৳3,000 (outside city corp).'
    ]
  },
  '2024-25': {
    year: '2024-25',
    incomeYear: '2023-24',
    labelBn: 'করবর্ষ ২০২৪-২৫',
    labelEn: 'AY 2024-25',
    incomeYearBn: 'আয়বর্ষ ২০২৩-২৪',
    incomeYearEn: 'IY 2023-24',
    actRefBn: 'অর্থ আইন ২০২৩ · আয়কর আইন ২০২৩',
    actRefEn: 'Finance Act 2023 · Income Tax Act 2023',
    legalActType: 'ITA_2023',
    summaryBn: 'সাধারণ করমুক্ত সীমা ৳৩,৫০,০০০; ৬টি ধাপ ও সর্বোচ্চ করহার ২৫% এবং বেতন অব্যাহতি ১/৩ বা ৳৪,৫০,০০০।',
    summaryEn: 'General threshold ৳3,50,000; 6 progressive tiers capped at 25% top rate with 1/3 or ৳4,50,000 salary exemption.',
    rateSummary: '0% → 5% → 10% → 15% → 20% → 25%',
    sroRef: 'Finance Act 2023 / Income Tax Act 2023',
    effectiveDate: '2024-07-01',
    sourceUrl: 'https://nbr.gov.bd/',
    lastUpdated: '2026-12-25',
    verificationStatus: 'verified',
    thresholds: {
      general: { amount: 350000, labelBn: 'সাধারণ করদাতা (পুরুষ)', labelEn: 'General Taxpayer' },
      female_senior: { amount: 400000, labelBn: 'নারী / ৬৫+ বয়স্ক নাগরিক', labelEn: 'Female / Senior (65+)' },
      disabled_third: { amount: 475000, labelBn: 'প্রতিবন্ধী / তৃতীয় লিঙ্গ', labelEn: 'Disabled / Third Gender' },
      freedom_fighter: { amount: 500000, labelBn: 'যুদ্ধাহত মুক্তিযোদ্ধা', labelEn: 'Gazetted Freedom Fighter' }
    },
    bracketsAboveThreshold: [
      { labelBn: '২য় ধাপ (পরবর্তী ৳১,০০,০০০)', labelEn: '2nd Slab (Next ৳1,00,000)', limit: 100000, rate: 0.05 },
      { labelBn: '৩য় ধাপ (পরবর্তী ৳৩,০০,০০০)', labelEn: '3rd Slab (Next ৳3,00,000)', limit: 300000, rate: 0.10 },
      { labelBn: '৪র্থ ধাপ (পরবর্তী ৳৪,০০,০০০)', labelEn: '4th Slab (Next ৳4,00,000)', limit: 400000, rate: 0.15 },
      { labelBn: '৫ম ধাপ (পরবর্তী ৳৫,০০,০০০)', labelEn: '5th Slab (Next ৳5,00,000)', limit: 500000, rate: 0.20 },
      { labelBn: '৬ষ্ঠ ধাপ (অবশিষ্ট সকল আয়)', labelEn: '6th Slab (Remaining Income)', limit: null, rate: 0.25 }
    ],
    minimumTax: {
      dhaka_ctg: { amount: 5000, labelBn: 'ঢাকা ও চট্টগ্রাম সিটি কর্পোরেশন (৳৫,০০০)', labelEn: 'Dhaka & Chattogram City Corp (৳5,000)' },
      other_city: { amount: 4000, labelBn: 'অন্যান্য সিটি কর্পোরেশন (৳৪,০০০)', labelEn: 'Other City Corporations (৳4,000)' },
      outside_city: { amount: 3000, labelBn: 'সিটি কর্পোরেশনের বাইরে / জেলা (৳৩,০০০)', labelEn: 'Outside City Corporation (৳3,000)' }
    },
    salaryExemption: {
      mode: 'one_third_cap',
      fraction: 1 / 3,
      capAmount: 450000,
      labelBn: 'মোট বেতনের ১/৩ অংশ অথবা সর্বোচ্চ ৳৪,৫০,০০০ (যেটি কম)',
      labelEn: 'Lower of 1/3rd of gross salary or ৳4,50,000'
    },
    investmentRebate: {
      mode: 'ita2023',
      taxableIncomeRate: 0.03,
      investmentRate: 0.15,
      maxRebateCap: 1000000,
      labelBn: 'সর্বনিম্ন: করযোগ্য আয়ের ৩%, অনুমোদিত বিনিয়োগের ১৫%, অথবা ৳১০,০০,০০০',
      labelEn: 'Lowest of: 3% of taxable income, 15% of eligible investment, or ৳10,00,000'
    },
    guideHighlightsBn: [
      'নতুন আয়কর আইন ২০২৩ কার্যকর হওয়ার পর প্রথম পূর্ণ অর্থবছর — ভাতা আলাদা না দেখে মোট বেতনের ১/৩ বা ৳৪,৫০,০০০ একীভূত অব্যাহতি।',
      'সর্বোচ্চ করহার ২৫% ছিল (৩০% ধাপ তখনো চালু হয়নি)।',
      'বিনিয়োগ রেয়াত: করযোগ্য আয়ের ৩%, বিনিয়োগের ১৫%, বা সর্বোচ্চ ৳১০,০০,০০০।'
    ],
    guideHighlightsEn: [
      'First full year under Income Tax Act 2023 — consolidated salary exemption (lower of 1/3rd gross or ৳4,50,000).',
      'Top progressive marginal rate capped at 25% (no 30% bracket yet).',
      'Section 78 rebate formula: lowest of 3% taxable income, 15% eligible investment, or ৳10,00,000.'
    ]
  },
  '2023-24': {
    year: '2023-24',
    incomeYear: '2022-23',
    labelBn: 'করবর্ষ ২০২৩-২৪',
    labelEn: 'AY 2023-24',
    incomeYearBn: 'আয়বর্ষ ২০২২-২৩',
    incomeYearEn: 'IY 2022-23',
    actRefBn: 'অর্থ আইন ২০২৩ · আয়কর আইন ২০২৩ (প্রবর্তন বর্ষ)',
    actRefEn: 'Finance Act 2023 · Income Tax Act 2023 (Transition Year)',
    legalActType: 'ITA_2023',
    summaryBn: 'আয়কর আইন ২০২৩-এর প্রবর্তন বর্ষ: করমুক্ত সীমা ৳৩,৫০,০০০, সর্বোচ্চ করহার ২৫% এবং বেতন ভাতার একীভূত ১/৩ বা ৳৪,৫০,০০০ অব্যাহতি।',
    summaryEn: 'Transition year to Income Tax Act 2023: ৳3,50,000 general threshold, 25% top rate, unified 1/3 or ৳4,50,000 salary exemption.',
    rateSummary: '0% → 5% → 10% → 15% → 20% → 25%',
    sroRef: 'Finance Act 2023 (ITA 2023 Effective June 2023)',
    effectiveDate: '2023-07-01',
    sourceUrl: 'https://nbr.gov.bd/',
    lastUpdated: '2026-12-25',
    verificationStatus: 'verified',
    thresholds: {
      general: { amount: 350000, labelBn: 'সাধারণ করদাতা (পুরুষ)', labelEn: 'General Taxpayer' },
      female_senior: { amount: 400000, labelBn: 'নারী / ৬৫+ বয়স্ক নাগরিক', labelEn: 'Female / Senior (65+)' },
      disabled_third: { amount: 475000, labelBn: 'প্রতিবন্ধী / তৃতীয় লিঙ্গ', labelEn: 'Disabled / Third Gender' },
      freedom_fighter: { amount: 500000, labelBn: 'যুদ্ধাহত মুক্তিযোদ্ধা', labelEn: 'Gazetted Freedom Fighter' }
    },
    bracketsAboveThreshold: [
      { labelBn: '২য় ধাপ (পরবর্তী ৳১,০০,০০০)', labelEn: '2nd Slab (Next ৳1,00,000)', limit: 100000, rate: 0.05 },
      { labelBn: '৩য় ধাপ (পরবর্তী ৳৩,০০,০০০)', labelEn: '3rd Slab (Next ৳3,00,000)', limit: 300000, rate: 0.10 },
      { labelBn: '৪র্থ ধাপ (পরবর্তী ৳৪,০০,০০০)', labelEn: '4th Slab (Next ৳4,00,000)', limit: 400000, rate: 0.15 },
      { labelBn: '৫ম ধাপ (পরবর্তী ৳৫,০০,০০০)', labelEn: '5th Slab (Next ৳5,00,000)', limit: 500000, rate: 0.20 },
      { labelBn: '৬ষ্ঠ ধাপ (অবশিষ্ট সকল আয়)', labelEn: '6th Slab (Remaining Income)', limit: null, rate: 0.25 }
    ],
    minimumTax: {
      dhaka_ctg: { amount: 5000, labelBn: 'ঢাকা ও চট্টগ্রাম সিটি কর্পোরেশন (৳৫,০০০)', labelEn: 'Dhaka & Chattogram City Corp (৳5,000)' },
      other_city: { amount: 4000, labelBn: 'অন্যান্য সিটি কর্পোরেশন (৳৪,০০০)', labelEn: 'Other City Corporations (৳4,000)' },
      outside_city: { amount: 3000, labelBn: 'সিটি কর্পোরেশনের বাইরে / জেলা (৳৩,০০০)', labelEn: 'Outside City Corporation (৳3,000)' }
    },
    salaryExemption: {
      mode: 'one_third_cap',
      fraction: 1 / 3,
      capAmount: 450000,
      labelBn: 'মোট বেতনের ১/৩ অংশ অথবা সর্বোচ্চ ৳৪,৫০,০০০ (যেটি কম)',
      labelEn: 'Lower of 1/3rd of gross salary or ৳4,50,000'
    },
    investmentRebate: {
      mode: 'ita2023',
      taxableIncomeRate: 0.03,
      investmentRate: 0.15,
      maxRebateCap: 1000000,
      labelBn: 'সর্বনিম্ন: করযোগ্য আয়ের ৩%, অনুমোদিত বিনিয়োগের ১৫%, অথবা ৳১০,০০,০০০',
      labelEn: 'Lowest of: 3% of taxable income, 15% of eligible investment, or ৳10,00,000'
    },
    guideHighlightsBn: [
      'পুরাতন বাড়িভাড়া (৳৩ লাখ), চিকিৎসা (৳১.২০ লাখ) ও যাতায়াত (৳৩০ হাজার) আলাদা ছাড় বাতিল করে মোট বেতনের ১/৩ বা ৳৪.৫০ লাখ একীভূত ছাড় চালু হয়।',
      'সাধারণ করমুক্ত আয়সীমা ৳৩,০০,০০০ থেকে বাড়িয়ে ৳৩,৫০,০০০ করা হয়।',
      'বিনিয়োগ রেয়াতের নতুন ৩-মুখী সর্বনিম্ন সূত্র (৩% করযোগ্য আয় / ১৫% বিনিয়োগ / ৳১০ লাখ) চালু হয়।'
    ],
    guideHighlightsEn: [
      'Replaced separate house-rent/medical/conveyance limits with the unified lower of 1/3rd of salary or ৳4,50,000.',
      'General tax-free threshold increased from ৳3,00,000 to ৳3,50,000.',
      'Introduced the 3-way minimum rebate rule (3% taxable income / 15% investment / ৳10L).'
    ]
  },
  '2022-23': {
    year: '2022-23',
    incomeYear: '2021-22',
    labelBn: 'করবর্ষ ২০২২-২৩ (পুরাতন আইন)',
    labelEn: 'AY 2022-23 (ITO 1984)',
    incomeYearBn: 'আয়বর্ষ ২০২১-২২',
    incomeYearEn: 'IY 2021-22',
    actRefBn: 'অর্থ আইন ২০২২ · আয়কর অধ্যাদেশ ১৯৮৪',
    actRefEn: 'Finance Act 2022 · Income Tax Ordinance 1984',
    legalActType: 'ITO_1984',
    summaryBn: 'সাবেক আয়কর অধ্যাদেশ ১৯৮৪: করমুক্ত সীমা ৳৩,০০,০০০; বাড়িভাড়া, চিকিৎসা ও যাতায়াত আলাদা ছাড় এবং ২০% যোগ্য বিনিয়োগের ১৫% রেয়াত।',
    summaryEn: 'Legacy ITO 1984: ৳3,00,000 threshold, itemized house rent/medical/conveyance exemptions, and flat 15% rebate on up to 20% eligible investment.',
    rateSummary: '0% → 5% → 10% → 15% → 20% → 25%',
    sroRef: 'Finance Act 2022 / ITO 1984 s.44(2) & Rules 33A–33E',
    effectiveDate: '2022-07-01',
    sourceUrl: 'https://nbr.gov.bd/',
    lastUpdated: '2026-12-25',
    verificationStatus: 'verified',
    thresholds: {
      general: { amount: 300000, labelBn: 'সাধারণ করদাতা (পুরুষ)', labelEn: 'General Taxpayer' },
      female_senior: { amount: 350000, labelBn: 'নারী / ৬৫+ বয়স্ক নাগরিক', labelEn: 'Female / Senior (65+)' },
      disabled_third: { amount: 450000, labelBn: 'প্রতিবন্ধী / তৃতীয় লিঙ্গ', labelEn: 'Disabled / Third Gender' },
      freedom_fighter: { amount: 475000, labelBn: 'যুদ্ধাহত মুক্তিযোদ্ধা', labelEn: 'Gazetted Freedom Fighter' }
    },
    bracketsAboveThreshold: [
      { labelBn: '২য় ধাপ (পরবর্তী ৳১,০০,০০০)', labelEn: '2nd Slab (Next ৳1,00,000)', limit: 100000, rate: 0.05 },
      { labelBn: '৩য় ধাপ (পরবর্তী ৳৩,০০,০০০)', labelEn: '3rd Slab (Next ৳3,00,000)', limit: 300000, rate: 0.10 },
      { labelBn: '৪র্থ ধাপ (পরবর্তী ৳৪,০০,০০০)', labelEn: '4th Slab (Next ৳4,00,000)', limit: 400000, rate: 0.15 },
      { labelBn: '৫ম ধাপ (পরবর্তী ৳৫,০০,০০০)', labelEn: '5th Slab (Next ৳5,00,000)', limit: 500000, rate: 0.20 },
      { labelBn: '৬ষ্ঠ ধাপ (অবশিষ্ট সকল আয়)', labelEn: '6th Slab (Remaining Income)', limit: null, rate: 0.25 }
    ],
    minimumTax: {
      dhaka_ctg: { amount: 5000, labelBn: 'ঢাকা ও চট্টগ্রাম সিটি কর্পোরেশন (৳৫,০০০)', labelEn: 'Dhaka & Chattogram City Corp (৳5,000)' },
      other_city: { amount: 4000, labelBn: 'অন্যান্য সিটি কর্পোরেশন (৳৪,০০০)', labelEn: 'Other City Corporations (৳4,000)' },
      outside_city: { amount: 3000, labelBn: 'সিটি কর্পোরেশনের বাইরে / জেলা (৳৩,০০০)', labelEn: 'Outside City Corporation (৳3,000)' }
    },
    salaryExemption: {
      mode: 'legacy_allowances',
      houseRentBasicFraction: 0.5,
      houseRentCap: 300000,
      medicalBasicFraction: 0.1,
      medicalCap: 120000,
      conveyanceCap: 30000,
      labelBn: 'বাড়িভাড়া: মূল বেতনের ৫০% বা ৳৩,০০,০০০ · চিকিৎসা: ১০% বা ৳১,২০,০০০ · যাতায়াত: ৳৩০,০০০',
      labelEn: 'House Rent: lower of 50% basic or ৳3,00,000 · Medical: 10% or ৳1,20,000 · Conveyance: ৳30,000'
    },
    investmentRebate: {
      mode: 'ito1984_flat',
      eligibleIncomeFraction: 0.20,
      maxEligibleCap: 15000000,
      flatRebateRate: 0.15,
      labelBn: 'যোগ্য বিনিয়োগ = সর্বনিম্ন (প্রকৃত, করযোগ্য আয়ের ২০%, ৳১.৫ কোটি); রেয়াত = যোগ্য বিনিয়োগের ১৫%',
      labelEn: 'Eligible = min(actual, 20% taxable, ৳1.5 Cr); Rebate = flat 15% of eligible amount'
    },
    guideHighlightsBn: [
      'আলাদা আলাদা ভাতা ছাড়: বাড়িভাড়া (মূল বেতনের ৫০% বা ৳৩ লাখ), চিকিৎসা (মূল বেতনের ১০% বা ৳১.২০ লাখ), এবং যাতায়াত ভাতা (৳৩০,০০০)।',
      'সাধারণ করমুক্ত আয়সীমা ৳৩,০০,০০০; সর্বোচ্চ প্রান্তিক হার ২৫%।',
      'অর্থ আইন ২০২২ অনুযায়ী বিনিয়োগ রেয়াতের যোগ্য সীমা ২৫% থেকে কমিয়ে ২০% করা হয় এবং সবার জন্য একক ১৫% রেয়াত হার চালু হয় (দেরিতে রিটার্নে ৭.৫%)।'
    ],
    guideHighlightsEn: [
      'Itemized exemptions: House Rent (min 50% basic or ৳3L), Medical (min 10% basic or ৳1.2L), Conveyance (max ৳30k).',
      'General threshold ৳3,00,000; top progressive slab 25%.',
      'Finance Act 2022 reduced eligible investment ceiling from 25% to 20% of taxable income and applied a flat 15% rebate rate (7.5% if filed late).'
    ]
  },
  '2021-22': {
    year: '2021-22',
    incomeYear: '2020-21',
    labelBn: 'করবর্ষ ২০২১-২২ (পুরাতন আইন)',
    labelEn: 'AY 2021-22 (ITO 1984)',
    incomeYearBn: 'আয়বর্ষ ২০২০-২১',
    incomeYearEn: 'IY 2020-21',
    actRefBn: 'অর্থ আইন ২০২১ · আয়কর অধ্যাদেশ ১৯৮৪',
    actRefEn: 'Finance Act 2021 · Income Tax Ordinance 1984',
    legalActType: 'ITO_1984',
    summaryBn: 'সাবেক আয়কর অধ্যাদেশ ১৯৮৪: করমুক্ত সীমা ৳৩,০০,০০০; আলাদা ভাতা ছাড় এবং ২৫% বিনিয়োগ সীমার ওপর ১৫%/১০% ধাপভিত্তিক রেয়াত।',
    summaryEn: 'Legacy ITO 1984: ৳3,00,000 threshold, itemized allowance exemptions, 25% investment limit with tiered 15% (≤৳15L) / 10% (>৳15L) rebate.',
    rateSummary: '0% → 5% → 10% → 15% → 20% → 25%',
    sroRef: 'Finance Act 2021 / ITO 1984 s.44(2)',
    effectiveDate: '2021-07-01',
    sourceUrl: 'https://nbr.gov.bd/',
    lastUpdated: '2026-12-25',
    verificationStatus: 'verified',
    thresholds: {
      general: { amount: 300000, labelBn: 'সাধারণ করদাতা (পুরুষ)', labelEn: 'General Taxpayer' },
      female_senior: { amount: 350000, labelBn: 'নারী / ৬৫+ বয়স্ক নাগরিক', labelEn: 'Female / Senior (65+)' },
      disabled_third: { amount: 450000, labelBn: 'প্রতিবন্ধী / তৃতীয় লিঙ্গ', labelEn: 'Disabled / Third Gender' },
      freedom_fighter: { amount: 475000, labelBn: 'যুদ্ধাহত মুক্তিযোদ্ধা', labelEn: 'Gazetted Freedom Fighter' }
    },
    bracketsAboveThreshold: [
      { labelBn: '২য় ধাপ (পরবর্তী ৳১,০০,০০০)', labelEn: '2nd Slab (Next ৳1,00,000)', limit: 100000, rate: 0.05 },
      { labelBn: '৩য় ধাপ (পরবর্তী ৳৩,০০,০০০)', labelEn: '3rd Slab (Next ৳3,00,000)', limit: 300000, rate: 0.10 },
      { labelBn: '৪র্থ ধাপ (পরবর্তী ৳৪,০০,০০০)', labelEn: '4th Slab (Next ৳4,00,000)', limit: 400000, rate: 0.15 },
      { labelBn: '৫ম ধাপ (পরবর্তী ৳৫,০০,০০০)', labelEn: '5th Slab (Next ৳5,00,000)', limit: 500000, rate: 0.20 },
      { labelBn: '৬ষ্ঠ ধাপ (অবশিষ্ট সকল আয়)', labelEn: '6th Slab (Remaining Income)', limit: null, rate: 0.25 }
    ],
    minimumTax: {
      dhaka_ctg: { amount: 5000, labelBn: 'ঢাকা ও চট্টগ্রাম সিটি কর্পোরেশন (৳৫,০০০)', labelEn: 'Dhaka & Chattogram City Corp (৳5,000)' },
      other_city: { amount: 4000, labelBn: 'অন্যান্য সিটি কর্পোরেশন (৳৪,০০০)', labelEn: 'Other City Corporations (৳4,000)' },
      outside_city: { amount: 3000, labelBn: 'সিটি কর্পোরেশনের বাইরে / জেলা (৳৩,০০০)', labelEn: 'Outside City Corporation (৳3,000)' }
    },
    salaryExemption: {
      mode: 'legacy_allowances',
      houseRentBasicFraction: 0.5,
      houseRentCap: 300000,
      medicalBasicFraction: 0.1,
      medicalCap: 120000,
      conveyanceCap: 30000,
      labelBn: 'বাড়িভাড়া: মূল বেতনের ৫০% বা ৳৩,০০,০০০ · চিকিৎসা: ১০% বা ৳১,২০,০০০ · যাতায়াত: ৳৩০,০০০',
      labelEn: 'House Rent: lower of 50% basic or ৳3,00,000 · Medical: 10% or ৳1,20,000 · Conveyance: ৳30,000'
    },
    investmentRebate: {
      mode: 'ito1984_tiered',
      eligibleIncomeFraction: 0.25,
      maxEligibleCap: 15000000,
      tieredThreshold: 1500000,
      tieredLowRate: 0.15,
      tieredHighRate: 0.10,
      labelBn: 'যোগ্য সীমা: করযোগ্য আয়ের ২৫% (সর্বোচ্চ ৳১.৫ কোটি); রেয়াত: আয় ≤ ৳১৫ লাখে ১৫%, > ৳১৫ লাখে ১০%',
      labelEn: 'Eligible limit: 25% of taxable (max ৳1.5 Cr); Rebate: 15% if income ≤ ৳15L, 10% if > ৳15L'
    },
    guideHighlightsBn: [
      'পুরাতন অধ্যাদেশ ১৯৮৪ অনুযায়ী বাড়িভাড়া (৳৩ লাখ), চিকিৎসা (৳১.২০ লাখ) ও যাতায়াত (৳৩০ হাজার) আলাদা ছাড়।',
      'সাধারণ করমুক্ত আয়সীমা ৳৩,০০,০০০; সর্বোচ্চ করহার ২৫%।',
      'বিনিয়োগ রেয়াত: করযোগ্য আয়ের ২৫% পর্যন্ত যোগ্য; মোট আয় ৳১৫ লাখ পর্যন্ত ১৫%, এর উপরে হলে ১০% হারে রেয়াত।'
    ],
    guideHighlightsEn: [
      'Separate allowance exemptions under ITO 1984 (House Rent ৳3L, Medical ৳1.2L, Conveyance ৳30k).',
      'General tax-free threshold ৳3,00,000; top slab 25%.',
      'Rebate eligible up to 25% of taxable income at 15% (income ≤ ৳15L) or 10% (income > ৳15L).'
    ]
  }
};

export interface SalaryStatementComponents {
  basicSalary: number;
  houseRentAllowance: number;
  medicalAllowance: number;
  conveyanceAllowance: number;
  festivalBonus: number;
  performanceBonus: number;
  overtime: number;
  otherAllowances: number;
  employerPfContribution: number;
  employeePfContribution: number;
  tdsDeducted: number;
  eligibleInvestment: number;
  otherTaxableIncome?: number;
}

export interface ComputedSlabRow {
  labelBn: string;
  labelEn: string;
  rangeText: string;
  slice: number;
  rate: number;
  tax: number;
}

export interface SalaryTaxComputationResult {
  year: string;
  grossSalary: number;
  exemptionBreakdown: {
    totalExemption: number;
    houseRentExempt: number;
    medicalExempt: number;
    conveyanceExempt: number;
    unifiedRuleApplied: boolean;
    formulaTextBn: string;
    formulaTextEn: string;
  };
  taxableSalary: number;
  otherTaxableIncome: number;
  totalTaxableIncome: number;
  zeroThreshold: number;
  slabBreakdown: ComputedSlabRow[];
  grossTax: number;
  investmentRebate: {
    amount: number;
    eligibleInvestment: number;
    rateUsed: number;
    capReasonBn: string;
    capReasonEn: string;
  };
  taxAfterRebate: number;
  minimumTaxFloor: number;
  minimumTaxApplied: boolean;
  netTaxLiability: number;
  tdsDeducted: number;
  balancePayable: number;
  effectiveRate: number;
  monthlyReserve: number;
}

function safeNonNegative(n: unknown): number {
  const num = Number(n);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

export function computeSalaryTaxForRule(
  components: SalaryStatementComponents,
  rule: TaxYearConfig,
  options: {
    category?: TaxpayerCategory;
    zone?: MinimumTaxZone;
    isFirstTimeFiler?: boolean;
  } = {}
): SalaryTaxComputationResult {
  const category = options.category || 'general';
  const zone = options.zone || 'dhaka_ctg';
  const isFirstTimeFiler = Boolean(options.isFirstTimeFiler);

  const basic = safeNonNegative(components.basicSalary);
  const houseRent = safeNonNegative(components.houseRentAllowance);
  const medical = safeNonNegative(components.medicalAllowance);
  const conveyance = safeNonNegative(components.conveyanceAllowance);
  const festivalBonus = safeNonNegative(components.festivalBonus);
  const performanceBonus = safeNonNegative(components.performanceBonus);
  const overtime = safeNonNegative(components.overtime);
  const otherAllowances = safeNonNegative(components.otherAllowances);
  const employerPf = safeNonNegative(components.employerPfContribution);
  const employeePf = safeNonNegative(components.employeePfContribution);
  const tdsDeducted = safeNonNegative(components.tdsDeducted);
  const otherTaxableIncome = safeNonNegative(components.otherTaxableIncome);

  // Employee PF is already part of Basic Salary (counted in investment, not added twice to gross).
  // Employer recognized PF contribution IS taxable salary under Bangladesh law (included in gross).
  const grossSalary =
    basic +
    houseRent +
    medical +
    conveyance +
    festivalBonus +
    performanceBonus +
    overtime +
    otherAllowances +
    employerPf;

  // Total eligible investment includes employee's entered investments + both PF contributions (recognized PF)
  const actualInvestment = safeNonNegative(components.eligibleInvestment) + employeePf + employerPf;

  // 1. Law-specific salary exemption
  let totalExemption = 0;
  let houseRentExempt = 0;
  let medicalExempt = 0;
  let conveyanceExempt = 0;
  let unifiedRuleApplied = true;
  let formulaTextBn = '';
  let formulaTextEn = '';

  if (rule.salaryExemption.mode === 'legacy_allowances') {
    unifiedRuleApplied = false;
    const hrFrac = rule.salaryExemption.houseRentBasicFraction ?? 0.5;
    const hrCap = rule.salaryExemption.houseRentCap ?? 300000;
    const medFrac = rule.salaryExemption.medicalBasicFraction ?? 0.1;
    const medCap = rule.salaryExemption.medicalCap ?? 120000;
    const convCap = rule.salaryExemption.conveyanceCap ?? 30000;

    houseRentExempt = Math.min(houseRent, basic * hrFrac, hrCap);
    medicalExempt = Math.min(medical, basic * medFrac, medCap);
    conveyanceExempt = Math.min(conveyance, convCap);
    totalExemption = Math.min(grossSalary, houseRentExempt + medicalExempt + conveyanceExempt);
    formulaTextBn = `বাড়িভাড়া (৳${Math.round(houseRentExempt).toLocaleString('en-US')}) + চিকিৎসা (৳${Math.round(medicalExempt).toLocaleString('en-US')}) + যাতায়াত (৳${Math.round(conveyanceExempt).toLocaleString('en-US')})`;
    formulaTextEn = `House Rent (৳${Math.round(houseRentExempt).toLocaleString('en-US')}) + Medical (৳${Math.round(medicalExempt).toLocaleString('en-US')}) + Conveyance (৳${Math.round(conveyanceExempt).toLocaleString('en-US')})`;
  } else {
    const frac = rule.salaryExemption.fraction ?? 1 / 3;
    const cap = rule.salaryExemption.capAmount ?? 450000;
    totalExemption = Math.min(grossSalary * frac, cap);
    formulaTextBn = `সর্বনিম্ন (মোট বেতনের ১/৩ = ৳${Math.round(grossSalary * frac).toLocaleString('en-US')}, সীমা ৳${cap.toLocaleString('en-US')})`;
    formulaTextEn = `Lower of 1/3rd gross (৳${Math.round(grossSalary * frac).toLocaleString('en-US')}) or cap (৳${cap.toLocaleString('en-US')})`;
  }

  const taxableSalary = Math.max(0, grossSalary - totalExemption);
  const totalTaxableIncome = taxableSalary + otherTaxableIncome;

  // 2. Progressive slab computation
  const zeroThreshold = rule.thresholds[category]?.amount ?? rule.thresholds.general.amount;
  const slabBreakdown: ComputedSlabRow[] = [];

  const firstSlice = Math.min(totalTaxableIncome, zeroThreshold);
  slabBreakdown.push({
    labelBn: '১ম ধাপ (করমুক্ত সীমা)',
    labelEn: '1st Slab (Tax-Free Threshold)',
    rangeText: `৳0 – ৳${zeroThreshold.toLocaleString('en-US')}`,
    slice: firstSlice,
    rate: 0,
    tax: 0
  });

  let remaining = Math.max(0, totalTaxableIncome - zeroThreshold);
  let cursor = zeroThreshold;
  let grossTax = 0;

  for (const bracket of rule.bracketsAboveThreshold) {
    if (remaining <= 0) break;
    const slice = bracket.limit === null ? remaining : Math.min(remaining, bracket.limit);
    const slabTax = slice * bracket.rate;
    const upperText = bracket.limit === null ? 'Above' : `৳${(cursor + bracket.limit).toLocaleString('en-US')}`;
    slabBreakdown.push({
      labelBn: bracket.labelBn,
      labelEn: bracket.labelEn,
      rangeText: `৳${cursor.toLocaleString('en-US')} – ${upperText}`,
      slice,
      rate: bracket.rate,
      tax: slabTax
    });
    grossTax += slabTax;
    remaining -= slice;
    if (bracket.limit !== null) cursor += bracket.limit;
  }

  // 3. Law-specific investment rebate
  let rebateAmount = 0;
  let eligibleForRebate = actualInvestment;
  let rebateRateUsed = 0;
  let capReasonBn = '';
  let capReasonEn = '';

  const reb = rule.investmentRebate;
  if (totalTaxableIncome > 0 && actualInvestment > 0) {
    if (reb.mode === 'ito1984_flat') {
      const limitPct = totalTaxableIncome * (reb.eligibleIncomeFraction ?? 0.2);
      const maxCap = reb.maxEligibleCap ?? 15000000;
      eligibleForRebate = Math.min(actualInvestment, limitPct, maxCap);
      rebateRateUsed = reb.flatRebateRate ?? 0.15;
      rebateAmount = eligibleForRebate * rebateRateUsed;
      capReasonBn = `যোগ্য বিনিয়োগ ৳${Math.round(eligibleForRebate).toLocaleString('en-US')} × ${(rebateRateUsed * 100).toFixed(0)}%`;
      capReasonEn = `Eligible investment ৳${Math.round(eligibleForRebate).toLocaleString('en-US')} × ${(rebateRateUsed * 100).toFixed(0)}%`;
    } else if (reb.mode === 'ito1984_tiered') {
      const limitPct = totalTaxableIncome * (reb.eligibleIncomeFraction ?? 0.25);
      const maxCap = reb.maxEligibleCap ?? 15000000;
      eligibleForRebate = Math.min(actualInvestment, limitPct, maxCap);
      rebateRateUsed =
        totalTaxableIncome <= (reb.tieredThreshold ?? 1500000)
          ? (reb.tieredLowRate ?? 0.15)
          : (reb.tieredHighRate ?? 0.10);
      rebateAmount = eligibleForRebate * rebateRateUsed;
      capReasonBn = `যোগ্য বিনিয়োগ ৳${Math.round(eligibleForRebate).toLocaleString('en-US')} × ${(rebateRateUsed * 100).toFixed(0)}% (আয় ${totalTaxableIncome <= 1500000 ? '≤ ৳১৫ লাখ' : '> ৳১৫ লাখ'})`;
      capReasonEn = `Eligible ৳${Math.round(eligibleForRebate).toLocaleString('en-US')} × ${(rebateRateUsed * 100).toFixed(0)}% (income ${totalTaxableIncome <= 1500000 ? '≤ ৳15L' : '> ৳15L'})`;
    } else {
      const limbA = totalTaxableIncome * (reb.taxableIncomeRate ?? 0.03);
      const limbB = actualInvestment * (reb.investmentRate ?? 0.15);
      const limbC = reb.maxRebateCap ?? 1000000;
      rebateRateUsed = reb.investmentRate ?? 0.15;
      rebateAmount = Math.min(limbA, limbB, limbC);
      if (rebateAmount === limbA) {
        capReasonBn = `করযোগ্য আয়ের ${((reb.taxableIncomeRate ?? 0.03) * 100).toFixed(0)}% সীমা প্রযোজ্য`;
        capReasonEn = `Capped at ${((reb.taxableIncomeRate ?? 0.03) * 100).toFixed(0)}% of taxable income`;
      } else if (rebateAmount === limbC) {
        capReasonBn = `সর্বোচ্চ রেয়াত সীমা ৳${limbC.toLocaleString('en-US')} প্রযোজ্য`;
        capReasonEn = `Capped at statutory maximum ৳${limbC.toLocaleString('en-US')}`;
      } else {
        capReasonBn = `অনুমোদিত বিনিয়োগের ${(rebateRateUsed * 100).toFixed(0)}% প্রযোজ্য`;
        capReasonEn = `${(rebateRateUsed * 100).toFixed(0)}% of actual eligible investment`;
      }
    }
  } else {
    capReasonBn = 'কোনো বিনিয়োগ উল্লেখ করা হয়নি';
    capReasonEn = 'No eligible investment entered';
  }

  // Rebate cannot exceed gross tax
  rebateAmount = Math.min(rebateAmount, grossTax);
  const taxAfterRebate = Math.max(0, grossTax - rebateAmount);

  // 4. Minimum tax floor
  const zoneMin = rule.minimumTax[zone]?.amount ?? 5000;
  const effectiveMinTax =
    isFirstTimeFiler && rule.newFilerMinTaxAmount ? rule.newFilerMinTaxAmount : zoneMin;
  const requiresMinTax = totalTaxableIncome > zeroThreshold;
  const minimumTaxApplied = requiresMinTax && taxAfterRebate < effectiveMinTax;
  const netTaxLiability = requiresMinTax ? Math.max(taxAfterRebate, effectiveMinTax) : 0;

  const balancePayable = netTaxLiability - tdsDeducted;
  const effectiveRate =
    totalTaxableIncome > 0 ? Number(((netTaxLiability / totalTaxableIncome) * 100).toFixed(2)) : 0;
  const monthlyReserve = Math.round(netTaxLiability / 12);

  return {
    year: rule.year,
    grossSalary,
    exemptionBreakdown: {
      totalExemption,
      houseRentExempt,
      medicalExempt,
      conveyanceExempt,
      unifiedRuleApplied,
      formulaTextBn,
      formulaTextEn
    },
    taxableSalary,
    otherTaxableIncome,
    totalTaxableIncome,
    zeroThreshold,
    slabBreakdown,
    grossTax,
    investmentRebate: {
      amount: rebateAmount,
      eligibleInvestment: eligibleForRebate,
      rateUsed: rebateRateUsed,
      capReasonBn,
      capReasonEn
    },
    taxAfterRebate,
    minimumTaxFloor: requiresMinTax ? effectiveMinTax : 0,
    minimumTaxApplied,
    netTaxLiability,
    tdsDeducted,
    balancePayable,
    effectiveRate,
    monthlyReserve
  };
}
