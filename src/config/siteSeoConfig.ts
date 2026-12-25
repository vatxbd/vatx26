import type { WorkspaceId } from './navigationRegistry';

/**
 * Single swappable contact & LocalBusiness configuration for VATX.BD.
 * RECOMMENDATION: Replace `email` below with a domain mailbox (e.g. 'info@vatx.bd')
 * once configured — currently flagged as Gmail ('vatx.bd@gmail.com') from existing site data.
 */
export const SITE_CONTACT = {
  brandName: 'VATX.BD',
  url: 'https://vatx.bd',
  /** Consistent international phone format used everywhere on the site and JSON-LD */
  phoneInternational: '+880-1578-367800',
  phoneTelHref: 'tel:+8801578367800',
  whatsappHref: 'https://wa.me/8801578367800',
  /** Single template variable — swap to 'info@vatx.bd' when domain email is live */
  email: 'vatx.bd@gmail.com',
  recommendedDomainEmail: 'info@vatx.bd',
  founderName: 'S M Sihabul Islam',
  address: {
    streetAddress: '114, Alkaran, GPO, Kotowali',
    addressLocality: 'Chittagong',
    postalCode: '4000',
    addressCountry: 'BD'
  },
  areaServed: ['Chittagong', 'Bangladesh'],
  serviceType: [
    'Income Tax Return Filing (Bangladesh)',
    'VAT Registration (BIN)',
    'Mushak 9.1 Monthly VAT Return',
    'TDS & VDS Challan Auto-Entry and Verification',
    'Bangladesh Tax & VAT Advisory'
  ],
  ogImage: 'https://vatx.bd/icon-512.png',
  lastReviewed: '2026-11-24'
} as const;

/**
 * Editorial & Professional Trust Placeholders.
 * Owner must replace bracketed placeholders with real verified credentials before publishing.
 */
export const AUTHOR_TRUST_PLACEHOLDERS = {
  adviserName: '[ADVISER NAME]',
  credentials: '[CREDENTIALS]',
  registrationNumber: '[REGISTRATION NUMBER]',
  lastReviewed: '2026-11-24'
} as const;

export interface ServiceQuickAnswerConfig {
  anchorId: string;
  titleEn: string;
  titleBn: string;
  descriptionEn: string;
  descriptionBn: string;
  questionEn: string;
  answerEn: string;
  questionBn: string;
  answerBn: string;
  staticSummaryEn?: string;
  staticSummaryBn?: string;
}

export const SERVICE_PAGE_SEO: Partial<Record<WorkspaceId, ServiceQuickAnswerConfig>> = {
  'nbr-script-markup': {
    anchorId: 'tds-challan-entry',
    titleEn: 'Income Tax Return, TDS Entry & VAT Registration | VATX.BD',
    titleBn: 'আয়কর রিটার্ন, টিডিএস এন্ট্রি ও ভ্যাট নিবন্ধন | VATX.BD',
    descriptionEn:
      'Income Tax Return 2026-27, VAT Registration (BIN), 1-click NBR TDS Challan Entry & Bangladesh Tax/VAT calculators — VATX.BD Chittagong.',
    descriptionBn:
      'আয়কর রিটার্ন ২০২৬-২৭ (Income Tax Return), ভ্যাট নিবন্ধন (VAT Registration), সহজে টিডিএস চালান এন্ট্রি ও মূসক ৯.১ — VATX.BD চট্টগ্রাম।',
    questionEn: 'How can I enter 12 months of salary TDS challans into the NBR e-Tax portal faster?',
    answerEn:
      'Upload your salary tax certificate (PDF, Word, Excel, or image) or paste a Markdown table to generate a verified 7-column Private Salary Ledger script for ledger.etaxnbr.gov.bd. Always verify extracted challan numbers and amounts against your source certificates before submitting.',
    questionBn: 'এনবিআর ই-ট্যাক্স পোর্টালে ১২ মাসের স্যালারি টিডিএস চালান দ্রুত এন্ট্রি করবেন কীভাবে?',
    answerBn:
      'আপনার স্যালারি ট্যাক্স সার্টিফিকেট (PDF, Word, Excel বা ছবি) আপলোড করে বা মার্কডাউন টেবিল পেস্ট করে ledger.etaxnbr.gov.bd-এর ৭-কলাম প্রাইভেট স্যালারি অটো-ফিল স্ক্রিপ্ট তৈরি করুন। সাবমিট করার আগে মূল চালানের সঙ্গে নম্বর ও টাকার অংক মিলিয়ে নিন।',
    staticSummaryEn:
      'Extracts Month, Bank Name, Challan/Transfer Type, Challan Number, Date, Total Deposit, and Employee TDS Amount into NBR Private Salary Ledger format.',
    staticSummaryBn:
      'মাস, ব্যাংকের নাম, চালানের ধরন, চালান নম্বর, তারিখ, মোট জমা এবং কর্মীর টিডিএস অংক স্বয়ংক্রিয়ভাবে এনবিআর ৭-কলাম লেজার ফরম্যাটে সাজায়।'
  },
  'tax-studio': {
    anchorId: 'income-tax-calculator',
    titleEn: 'Income Tax Calculator & Return BD 2026-27 | VATX.BD',
    titleBn: 'আয়কর ক্যালকুলেটর ও রিটার্ন ২০২৬-২৭ বাংলাদেশ | VATX.BD',
    descriptionEn:
      'Calculate Bangladesh AY 2026-27 income tax across 7 heads (salary, house rent, business, agriculture) with Section 78 rebate and progressive slabs.',
    descriptionBn:
      'আয়কর আইন ২০২৩ ও ২০২৬-২৭ করবর্ষের স্ল্যাব অনুযায়ী চাকরি, বাড়িভাড়া, ব্যবসা ও কৃষি আয়ের কর এবং ধারা ৭৮ বিনিয়োগ রেয়াত হিসাব করুন।',
    questionEn: 'How is individual income tax calculated in Bangladesh for AY 2026-27?',
    answerEn:
      'Under the Income Tax Act 2023 and Finance Act 2026 guidance [VERIFY: Finance Act 2026], general taxpayers have a Tk 400,000 tax-free threshold followed by progressive slabs from 10% to 30% after deducting allowable head-wise exemptions and Section 78 investment rebate. Most individual TIN holders must file online through etaxnbr.gov.bd.',
    questionBn: '২০২৬-২৭ করবর্ষে বাংলাদেশের ব্যক্তিগত আয়কর কীভাবে হিসাব করা হয়?',
    answerBn:
      'আয়কর আইন ২০২৩ ও অর্থ আইন ২০২৬ নির্দেশনা অনুযায়ী [VERIFY: অর্থ আইন ২০২৬], সাধারণ করদাতার করমুক্ত আয়সীমা ৪,০০,০০০ টাকা এবং পরবর্তী আয়ে ১০% থেকে ৩০% পর্যন্ত ধাপভিত্তিক কর হিসাব করে ধারা ৭৮ বিনিয়োগ রেয়াত বাদ দেওয়া হয়। অধিকাংশ ব্যক্তি করদাতার জন্য etaxnbr.gov.bd-এ ই-রিটার্ন দাখিল বাধ্যতামূলক।',
    staticSummaryEn:
      'Example AY 2026-27 calculation on Tk 12,00,000 taxable income (General): First Tk 4,00,000 at 0% (Tk 0), next Tk 3,00,000 at 10% (Tk 30,000), next Tk 4,00,000 at 15% (Tk 60,000), remaining Tk 1,00,000 at 20% (Tk 20,000) = Tk 1,10,000 gross tax before Section 78 investment rebate.',
    staticSummaryBn:
      'উদাহরণ (করবর্ষ ২০২৬-২৭, সাধারণ করদাতা, করযোগ্য আয় ৳১২,০০,০০০): প্রথম ৳৪,০০,০০০-এ ০% (৳০), পরবর্তী ৳৩,০০,০০০-এ ১০% (৳৩০,০০০), পরবর্তী ৳৪,০০,০০০-এ ১৫% (৳৬০,০০০), অবশিষ্ট ৳১,০০,০০০-এ ২০% (৳২০,০০০) = মোট ৳১,১০,০০০ (ধারা ৭৮ রেয়াত বাদ দেওয়ার পূর্বে)।'
  },
  'vat-studio': {
    anchorId: 'vat-calculator',
    titleEn: 'VAT Registration, Mushak 9.1 & VAT Calculator | VATX.BD',
    titleBn: 'ভ্যাট নিবন্ধন, মূসক ৯.১ ও ভ্যাট ক্যালকুলেটর | VATX.BD',
    descriptionEn:
      'Calculate 15% standard or truncated Bangladesh VAT, prepare monthly Mushak 9.1 returns, verify BIN & e-challans, and get VAT registration guidance.',
    descriptionBn:
      '১৫% আদর্শ বা হ্রাসকৃত ভ্যাট হিসাব, মাসিক মূসক ৯.১ রিটার্ন প্রস্তুতি, বিআইএন ও ই-চালান যাচাই এবং ভ্যাট নিবন্ধন সহায়তা এক জায়গায়।',
    questionEn: 'How do you calculate Bangladesh VAT and prepare a monthly Mushak 9.1 return?',
    answerEn:
      'Under the VAT and Supplementary Duty Act 2012, standard VAT is 15% on taxable supply value (with input tax credit eligibility where applicable), while specific sectors use truncated rates (5%, 7.5%, or 10%). Registered BIN holders summarize monthly sales, purchases, VDS, and treasury deposits in Form Mushak 9.1 by the 15th of the following month [VERIFY: VAT & SD Act 2012 s.64].',
    questionBn: 'বাংলাদেশে ভ্যাট কীভাবে হিসাব করতে হয় এবং মাসিক মূসক ৯.১ রিটার্ন কবে জমা দিতে হয়?',
    answerBn:
      'মূল্য সংযোজন কর ও সম্পূরক শুল্ক আইন, ২০১২ অনুযায়ী আদর্শ ভ্যাট হার ১৫% (প্রযোজ্য ক্ষেত্রে উপকরণ কর রেয়াতসহ) এবং নির্ধারিত খাতে হ্রাসকৃত হার (৫%, ৭.৫% বা ১০%) প্রযোজ্য। বিআইএন নিবন্ধিত প্রতিষ্ঠানকে পরবর্তী মাসের ১৫ তারিখের মধ্যে মূসক ৯.১ রিটার্ন দাখিল করতে হয় [VERIFY: মূসক আইন ২০১২ ধারা ৬৪]।',
    staticSummaryEn:
      'VAT Formula: Exclusive VAT = Base Value x Rate (e.g. Tk 1,00,000 x 15% = Tk 15,000 VAT, Total Tk 1,15,000). Inclusive VAT = Total x (Rate / (100 + Rate)) (e.g. Tk 1,15,000 x 15/115 = Tk 15,000 VAT).',
    staticSummaryBn:
      'ভ্যাট সূত্র: ভ্যাট বহির্ভূত মূল্যে ভ্যাট = মূল দাম × হার (যেমন ৳১,০০,০০০ × ১৫% = ৳১৫,০০০, মোট ৳১,১৫,০০০)। ভ্যাট অন্তর্ভুক্ত মূল্যে ভ্যাট = মোট মূল্য × (হার / (১০০ + হার)) (যেমন ৳১,১৫,০০০ × ১৫/১১৫ = ৳১৫,০০০)।'
  },
  'compliance-center': {
    anchorId: 'tax-vat-deadlines',
    titleEn: 'Bangladesh Tax & VAT Filing Deadlines 2026-27 | VATX.BD',
    titleBn: 'বাংলাদেশ আয়কর ও ভ্যাট দাখিলের শেষ তারিখ ২০২৬-২৭ | VATX.BD',
    descriptionEn:
      'Track AY 2026-27 individual income tax return deadlines, late filing surcharge schedule, monthly Mushak 9.1 due dates, and NBR notices.',
    descriptionBn:
      '২০২৬-২৭ করবর্ষের আয়কর রিটার্ন দাখিলের শেষ তারিখ, বিলম্ব জরিমানার হার, মাসিক মূসক ৯.১ সময়সীমা এবং এনবিআর নোটিশ একসাথে দেখুন।',
    questionEn: 'What is the income tax return filing deadline for AY 2026-27 in Bangladesh?',
    answerEn:
      'Filing by 31 December 2026 carries no additional tax; from 1 January 2027 a 2% additional tax applies (minimum Tk 3,000), rising to 5% (minimum Tk 5,000) from 1 April 2027 [VERIFY: Finance Act 2026 & NBR guidance]. Monthly Mushak 9.1 VAT returns remain due by the 15th of the following month.',
    questionBn: '২০২৬-২৭ করবর্ষে বাংলাদেশে আয়কর রিটার্ন দাখিলের শেষ তারিখ কবে?',
    answerBn:
      '৩১ ডিসেম্বর ২০২৬-এর মধ্যে রিটার্ন দিলে কোনো অতিরিক্ত কর লাগবে না; ১ জানুয়ারি ২০২৭ থেকে প্রদেয় করের ২% (সর্বনিম্ন ৳৩,০০০) এবং ১ এপ্রিল ২০২৭ থেকে ৫% (সর্বনিম্ন ৳৫,০০০) অতিরিক্ত কর প্রযোজ্য [VERIFY: অর্থ আইন ২০২৬ ও এনবিআর নির্দেশনা]। মাসিক মূসক ৯.১ রিটার্ন পরবর্তী মাসের ১৫ তারিখের মধ্যে জমা দিতে হয়।'
  },
  dashboard: {
    anchorId: 'dashboard-overview',
    titleEn: 'Income Tax Return & VAT Registration BD | VATX.BD',
    titleBn: 'আয়কর রিটার্ন ও ভ্যাট নিবন্ধন সেবা বাংলাদেশ | VATX.BD',
    descriptionEn:
      'Trusted Bangladesh tax & VAT platform in Chittagong: income tax calculator 2026-27, VAT registration, Mushak 9.1, TDS challan auto-entry & OCR.',
    descriptionBn:
      'চট্টগ্রামভিত্তিক বাংলাদেশের আয়কর ও ভ্যাট প্ল্যাটফর্ম: আয়কর ক্যালকুলেটর ২০২৬-২৭, ভ্যাট নিবন্ধন, মূসক ৯.১, টিডিএস চালান অটো-এন্ট্রি ও ওসিআর।',
    questionEn: 'What tax and VAT services does VATX.BD provide in Bangladesh?',
    answerEn:
      'VATX.BD provides free Bangladesh income tax and VAT calculators, Mushak 9.1 preparation tools, NBR e-Tax TDS challan auto-fill scripts, document OCR, and advisory support from Chittagong. All statutory calculators and FAQs are reviewed against current NBR rules.',
    questionBn: 'VATX.BD বাংলাদেশে কী কী আয়কর ও ভ্যাট সেবা ও টুল দিয়ে থাকে?',
    answerBn:
      'VATX.BD চট্টগ্রাম থেকে পরিচালিত বাংলাদেশের আয়কর ও ভ্যাট প্ল্যাটফর্ম, যেখানে আয়কর ও ভ্যাট ক্যালকুলেটর, মূসক ৯.১ টুল, এনবিআর টিডিএস চালান অটো-এন্ট্রি স্ক্রিপ্ট, ডকুমেন্ট ওসিআর এবং কর পরামর্শ পাওয়া যায়।'
  }
};

export function buildLocalBusinessJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': ['ProfessionalService', 'LocalBusiness'],
    '@id': `${SITE_CONTACT.url}/#business`,
    name: SITE_CONTACT.brandName,
    url: `${SITE_CONTACT.url}/`,
    image: SITE_CONTACT.ogImage,
    telephone: SITE_CONTACT.phoneInternational,
    email: SITE_CONTACT.email,
    founder: {
      '@type': 'Person',
      name: SITE_CONTACT.founderName
    },
    address: {
      '@type': 'PostalAddress',
      ...SITE_CONTACT.address
    },
    areaServed: SITE_CONTACT.areaServed.map((name) => ({
      '@type': 'AdministrativeArea',
      name
    })),
    serviceType: [...SITE_CONTACT.serviceType],
    sameAs: [
      'https://www.facebook.com/people/vatX/61566725091657/',
      'https://github.com/shihab71284'
    ]
  };
}
