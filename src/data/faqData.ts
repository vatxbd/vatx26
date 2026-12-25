import { SITE_CONTACT } from '../config/siteSeoConfig';
import type { WorkspaceId } from '../config/navigationRegistry';

export type FaqTopic =
  | 'general'
  | 'vat'
  | 'income-tax'
  | 'deadlines'
  | 'tds-scripts'
  | 'ocr'
  | 'contact';

export interface FaqItem {
  /** Stable deep-link anchor slug (e.g. #faq-income-tax-deadline-2026-27) */
  id: string;
  /** Group key pairing English and Bengali versions of the same question */
  pairKey: string;
  topic: FaqTopic;
  lang: 'en' | 'bn';
  question: string;
  /** Direct 1-2 sentence opening answer */
  directAnswer: string;
  /** Supporting explanation + inline legal basis */
  supportingDetail: string;
  /** Visible statutory citations (also appended in plain text for exact JSON-LD parity) */
  citations: string[];
  /** ISO date string (YYYY-MM-DD) shown visibly and included as dateModified in JSON-LD */
  lastReviewed: string;
  /** Optional target workspace/calculator anchor (no duplicated calculator logic in FAQ) */
  calculatorTargetTab?: WorkspaceId;
  calculatorAnchor?: string;
  calculatorLinkLabel?: string;
  /** Flag machine-reviewed/legacy Bengali or unverified figures for human review before publishing */
  needsHumanReview?: boolean;
  reviewNote?: string;
}

/**
 * Single Source of Truth for ALL VATX.BD FAQs (derived directly from existing schema.org FAQ data).
 * Both the visible native <details>/<summary> accordion AND the FAQPage JSON-LD render from this array
 * via `getFaqPlainAnswerText(item)` so visible copy and structured data ALWAYS match verbatim.
 */
export const FAQ_ITEMS: FaqItem[] = [
  // 1. What is vatx.bd?
  {
    id: 'faq-what-is-vatx-bd-en',
    pairKey: 'what-is-vatx-bd',
    topic: 'general',
    lang: 'en',
    question: 'What is vatx.bd?',
    directAnswer:
      'vatx.bd is a Bangladesh VAT and tax platform based in Chittagong that brings income tax return tools, VAT registration guidance, Mushak 9.1 utilities, document OCR, challan verification, and NBR filing automation into one place.',
    supportingDetail:
      'Users across Bangladesh can access free interactive calculators and browser scripts at https://vatx.bd/ alongside advisory guidance for compliance under Bangladesh tax and VAT laws.',
    citations: ['Income Tax Act, 2023', 'VAT & Supplementary Duty Act, 2012'],
    lastReviewed: '2026-11-24',
    calculatorTargetTab: 'dashboard',
    calculatorAnchor: '#dashboard-overview',
    calculatorLinkLabel: 'Open Dashboard Overview'
  },
  {
    id: 'faq-what-is-vatx-bd-bn',
    pairKey: 'what-is-vatx-bd',
    topic: 'general',
    lang: 'bn',
    question: 'vatx.bd কী?',
    directAnswer:
      'vatx.bd হলো চট্টগ্রামভিত্তিক বাংলাদেশের একটি ভ্যাট ও আয়কর প্ল্যাটফর্ম, যেখানে আয়কর রিটার্ন ও ভ্যাট নিবন্ধন সহায়তা, মূসক ৯.১ টুল, ডকুমেন্ট OCR, চালান যাচাই এবং এনবিআর ফাইলিং অটোমেশন এক জায়গায় পাওয়া যায়।',
    supportingDetail:
      'বাংলাদেশের ব্যক্তি ও প্রাতিষ্ঠানিক করদাতারা https://vatx.bd/ থেকে বিনামূল্যে আয়কর ও ভ্যাট ক্যালকুলেটর, টিডিএস অটো-এন্ট্রি স্ক্রিপ্ট এবং আইনভিত্তিক তথ্য ব্যবহার করতে পারেন।',
    citations: ['আয়কর আইন, ২০২৩', 'মূল্য সংযোজন কর ও সম্পূরক শুল্ক আইন, ২০১২'],
    lastReviewed: '2026-11-24',
    calculatorTargetTab: 'dashboard',
    calculatorAnchor: '#dashboard-overview',
    calculatorLinkLabel: 'ড্যাশবোর্ড ওভারভিউ দেখুন'
  },

  // 2. What VAT tools does vatx.bd offer?
  {
    id: 'faq-vat-tools-en',
    pairKey: 'vat-tools',
    topic: 'vat',
    lang: 'en',
    question: 'What VAT tools does vatx.bd offer?',
    directAnswer:
      'vatx.bd offers a Bangladesh VAT Calculator (standard 15% and truncated rates), Mushak 9.1 monthly VAT return tools, an HS Code Finder, a Customs Tariff Calculator, and Batch Invoice OCR for Mushak 6.3 documents.',
    supportingDetail:
      'Businesses can also verify BIN status and treasury e-challans, track vendor VDS (Mushak 6.6), and organize monthly input-output VAT records in one consolidated VAT & Mushak Studio.',
    citations: ['VAT & Supplementary Duty Act, 2012 (Sections 15, 46, 64)'],
    lastReviewed: '2026-11-24',
    calculatorTargetTab: 'vat-studio',
    calculatorAnchor: '#vat-calculator',
    calculatorLinkLabel: 'Open VAT & Mushak Calculator'
  },
  {
    id: 'faq-vat-tools-bn',
    pairKey: 'vat-tools',
    topic: 'vat',
    lang: 'bn',
    question: 'vatx.bd-তে কী কী ভ্যাট টুল আছে?',
    directAnswer:
      'vatx.bd-তে ১৫% আদর্শ ও হ্রাসকৃত হারের ভ্যাট ক্যালকুলেটর, মাসিক মূসক ৯.১ রিটার্ন টুল, এইচএস কোড ফাইন্ডার, কাস্টমস ট্যারিফ ক্যালকুলেটর এবং মূসক ৬.৩ ও ইনভয়েসের জন্য ব্যাচ ইনভয়েস OCR রয়েছে।',
    supportingDetail:
      'পাশাপাশি ভ্যাট ও মূসক স্টুডিও থেকে বিআইএন ও ট্রেজারি ই-চালান যাচাই এবং ভেন্ডর ভিডিএস (মূসক ৬.৬) হিসাব সংরক্ষণ করা যায়।',
    citations: ['মূল্য সংযোজন কর ও সম্পূরক শুল্ক আইন, ২০১২ (ধারা ১৫, ৪৬, ৬৪)'],
    lastReviewed: '2026-11-24',
    calculatorTargetTab: 'vat-studio',
    calculatorAnchor: '#vat-calculator',
    calculatorLinkLabel: 'ভ্যাট ও মূসক ক্যালকুলেটর খুলুন'
  },

  // 3. What is the NBR Script from Markup / Easy TDS Challan Entry feature?
  {
    id: 'faq-nbr-script-markup-en',
    pairKey: 'nbr-script-markup',
    topic: 'tds-scripts',
    lang: 'en',
    question: 'What is the Easy TDS Challan & Amount Entry (NBR Script from Markup) feature?',
    directAnswer:
      'It converts a Markdown table, OCR text, or uploaded salary tax certificate (PDF, DOCX, XLSX, or image) into the 7-column NBR Private Salary Ledger format and generates a browser script to auto-fill ledger.etaxnbr.gov.bd.',
    supportingDetail:
      'This eliminates repetitive manual typing for 12-month source-tax challans. Always verify every extracted challan number, deposit date, and tax amount against your original documents before running a generated script, as OCR can make mistakes.',
    citations: ['Income Tax Act, 2023 (TDS Withholding & Credit Verification u/s 86–140)', 'NBR e-Tax Portal (ledger.etaxnbr.gov.bd)'],
    lastReviewed: '2026-11-24',
    calculatorTargetTab: 'nbr-script-markup',
    calculatorAnchor: '#tds-challan-entry',
    calculatorLinkLabel: 'Open Easy TDS Challan Entry Tool'
  },
  {
    id: 'faq-nbr-script-markup-bn',
    pairKey: 'nbr-script-markup',
    topic: 'tds-scripts',
    lang: 'bn',
    question: 'সহজে টিডিএস চালান ও পরিমাণ এন্ট্রি (NBR স্ক্রিপ্ট) ফিচারটি কী?',
    directAnswer:
      'এটি মার্কডাউন টেবিল, OCR টেক্সট বা আপলোড করা স্যালারি ট্যাক্স সার্টিফিকেট (PDF, DOCX, XLSX বা ছবি) থেকে NBR প্রাইভেট স্যালারি ৭-কলাম লেজার তৈরি করে এবং ledger.etaxnbr.gov.bd পোর্টালে অটো-ফিল করার ব্রাউজার স্ক্রিপ্ট বানিয়ে দেয়।',
    supportingDetail:
      'এর ফলে ১২ মাসের উৎসে করের চালান হাতে টাইপ করার ঝামেলা কমে। তবে OCR-এ ভুল হতে পারে বলে স্ক্রিপ্ট চালানোর আগে চালান নম্বর, তারিখ ও টাকার অংক মূল কাগজের সঙ্গে মিলিয়ে নিন।',
    citations: ['আয়কর আইন, ২০২৩ (উৎসে কর ধারা ৮৬–১৪০)', 'এনবিআর ই-ট্যাক্স পোর্টাল (ledger.etaxnbr.gov.bd)'],
    lastReviewed: '2026-11-24',
    calculatorTargetTab: 'nbr-script-markup',
    calculatorAnchor: '#tds-challan-entry',
    calculatorLinkLabel: 'টিডিএস চালান এন্ট্রি টুল খুলুন'
  },

  // 4. Income tax return filing deadline for 2026-27
  {
    id: 'faq-income-tax-deadline-2026-27-en',
    pairKey: 'income-tax-deadline-2026-27',
    topic: 'deadlines',
    lang: 'en',
    question: 'What is the income tax return filing deadline for 2026-27?',
    directAnswer:
      'For the 2026-27 assessment year, filing by 31 December 2026 carries no additional tax; from 1 January 2027 a 2% additional tax applies (minimum Tk 3,000), rising to 5% (minimum Tk 5,000) from 1 April 2027.',
    supportingDetail:
      'The general tax-free income limit is Tk 400,000, and e-Return filing is mandatory for most individuals via the NBR portal at etaxnbr.gov.bd. This is general filing information only, not formal tax advice.',
    citations: ['Finance Act 2026 [VERIFY: official gazette & NBR e-Return notification]', 'Income Tax Act, 2023'],
    lastReviewed: '2026-11-24',
    calculatorTargetTab: 'tax-studio',
    calculatorAnchor: '#income-tax-calculator',
    calculatorLinkLabel: 'Calculate AY 2026-27 Income Tax',
    needsHumanReview: true,
    reviewNote: 'Verify exact AY 2026-27 deadline extension dates & surcharge rates against Finance Act 2026 and latest NBR SRO.'
  },
  {
    id: 'faq-income-tax-deadline-2026-27-bn',
    pairKey: 'income-tax-deadline-2026-27',
    topic: 'deadlines',
    lang: 'bn',
    question: '২০২৬-২৭ করবর্ষে আয়কর রিটার্ন দাখিলের শেষ তারিখ কবে?',
    directAnswer:
      '২০২৬-২৭ করবর্ষে ৩১ ডিসেম্বর ২০২৬-এর মধ্যে রিটার্ন দিলে কোনো অতিরিক্ত কর লাগবে না; ১ জানুয়ারি ২০২৭ থেকে প্রদেয় করের ২% (সর্বনিম্ন ৩,০০০ টাকা) এবং ১ এপ্রিল ২০২৭ থেকে ৫% (সর্বনিম্ন ৫,০০০ টাকা) অতিরিক্ত কর প্রযোজ্য।',
    supportingDetail:
      'সাধারণ করমুক্ত আয়সীমা ৪,০০,০০০ টাকা এবং অধিকাংশ ব্যক্তির জন্য NBR পোর্টাল etaxnbr.gov.bd-তে ই-রিটার্ন দাখিল বাধ্যতামূলক। এটি সাধারণ তথ্য মাত্র, আনুষ্ঠানিক কর পরামর্শ নয়।',
    citations: ['অর্থ আইন ২০২৬ [VERIFY: গেজেট ও এনবিআর ই-রিটার্ন প্রজ্ঞাপন]', 'আয়কর আইন, ২০২৩'],
    lastReviewed: '2026-11-24',
    calculatorTargetTab: 'tax-studio',
    calculatorAnchor: '#income-tax-calculator',
    calculatorLinkLabel: '২০২৬-২৭ আয়কর হিসাব করুন',
    needsHumanReview: true,
    reviewNote: 'অর্থ আইন ২০২৬ ও সর্বশেষ এনবিআর এসআরও অনুযায়ী তারিখ ও জরিমানার হার যাচাই করুন।'
  },

  // 5. Can I verify a tax challan on vatx.bd?
  {
    id: 'faq-verify-tax-challan-en',
    pairKey: 'verify-tax-challan',
    topic: 'income-tax',
    lang: 'en',
    question: 'Can I verify a tax challan on vatx.bd?',
    directAnswer:
      'Yes, vatx.bd includes a Challan & BIN Checker tool for checking automated treasury e-challan details alongside TDS and VDS trackers.',
    supportingDetail:
      'You can also use the Compliance Calendar to track monthly deposit dates and return deadlines so treasury payments match your Mushak 9.1 and Income Tax returns.',
    citations: ['Income Tax Act, 2023 (A-Challan / Tax Credit Verification)', 'VAT & Supplementary Duty Act, 2012'],
    lastReviewed: '2026-11-24',
    calculatorTargetTab: 'vat-studio',
    calculatorAnchor: '#vat-calculator',
    calculatorLinkLabel: 'Open Challan & BIN Checker'
  },
  {
    id: 'faq-verify-tax-challan-bn',
    pairKey: 'verify-tax-challan',
    topic: 'income-tax',
    lang: 'bn',
    question: 'vatx.bd-তে কি কর চালান যাচাই করা যায়?',
    directAnswer:
      'হ্যাঁ, vatx.bd-তে ই-চালান ও বিআইএন যাচাইয়ের টুল রয়েছে, পাশাপাশি টিডিএস ও ভিডিএস ট্র্যাকার ব্যবহার করা যায়।',
    supportingDetail:
      'এছাড়া কমপ্লায়েন্স ক্যালেন্ডার ব্যবহার করে মাসিক কর জমা ও রিটার্ন দাখিলের সময়সীমা মনে রাখা যায় যাতে চালানের তথ্য মূসক ৯.১ ও আয়কর রিটার্নের সাথে সঠিকভাবে মিলে যায়।',
    citations: ['আয়কর আইন, ২০২৩ (এ-চালান ও কর ক্রেডিট যাচাই)', 'মূসক ও সম্পূরক শুল্ক আইন, ২০১২'],
    lastReviewed: '2026-11-24',
    calculatorTargetTab: 'vat-studio',
    calculatorAnchor: '#vat-calculator',
    calculatorLinkLabel: 'চালান ও বিআইএন চেকার খুলুন'
  },

  // 6. What OCR and document tools are available?
  {
    id: 'faq-ocr-document-tools-en',
    pairKey: 'ocr-document-tools',
    topic: 'ocr',
    lang: 'en',
    question: 'What OCR and document tools are available?',
    directAnswer:
      'vatx.bd provides Chandra Structured OCR, Free Bengali OCR, Batch Invoice OCR, a PDF Document Scanner, and a Document Centre for tax and VAT paperwork.',
    supportingDetail:
      'Uploading invoices, Mushak 6.3 forms, salary certificates, or TDS certificates extracts challan numbers, dates, and tax amounts into editable tables you can verify before exporting to NBR scripts.',
    citations: ['VAT & Supplementary Duty Act, 2012 (Form Mushak 6.3, 6.6)', 'Income Tax Act, 2023 (Salary & TDS Certificates)'],
    lastReviewed: '2026-11-24',
    calculatorTargetTab: 'ocr-studio',
    calculatorAnchor: '#ocr-studio',
    calculatorLinkLabel: 'Open OCR & Document Studio'
  },
  {
    id: 'faq-ocr-document-tools-bn',
    pairKey: 'ocr-document-tools',
    topic: 'ocr',
    lang: 'bn',
    question: 'কী কী OCR ও ডকুমেন্ট টুল পাওয়া যায়?',
    directAnswer:
      'vatx.bd-তে চন্দ্রা স্ট্রাকচার্ড OCR, ফ্রি বাংলা OCR, ব্যাচ ইনভয়েস OCR, পিডিএফ স্ক্যানার এবং ডকুমেন্ট সেন্টার রয়েছে।',
    supportingDetail:
      'ইনভয়েস, মূসক ৬.৩ ফরম, স্যালারি সার্টিফিকেট বা টিডিএস সার্টিফিকেট আপলোড করলে চালান নম্বর, তারিখ ও করের অংক সম্পাদনাযোগ্য টেবিলে চলে আসে, যা যাচাই করে সরাসরি এনবিআর স্ক্রিপ্টে পাঠানো যায়।',
    citations: ['মূসক ও সম্পূরক শুল্ক আইন, ২০১২ (মূসক ৬.৩ ও ৬.৬)', 'আয়কর আইন, ২০২৩ (স্যালারি ও টিডিএস সার্টিফিকেট)'],
    lastReviewed: '2026-11-24',
    calculatorTargetTab: 'ocr-studio',
    calculatorAnchor: '#ocr-studio',
    calculatorLinkLabel: 'ওসিআর ও ডকুমেন্ট স্টুডিও খুলুন'
  },

  // 7. Is vatx.bd available in Bangla?
  {
    id: 'faq-bangla-interface-en',
    pairKey: 'bangla-interface',
    topic: 'general',
    lang: 'en',
    question: 'Is vatx.bd available in Bangla?',
    directAnswer:
      'Yes, vatx.bd is fully bilingual and defaults to Bangla (বাংলা) with a one-click toggle to English in the top navigation bar.',
    supportingDetail:
      'Core tools including the AY 2026-27 Income Tax Calculator, VAT & Mushak Studio, and step-by-step NBR TDS Challan Auto-Entry guides are written in clear Bangla and English.',
    citations: ['VATX.BD Bilingual Interface'],
    lastReviewed: '2026-11-24'
  },
  {
    id: 'faq-bangla-interface-bn',
    pairKey: 'bangla-interface',
    topic: 'general',
    lang: 'bn',
    question: 'vatx.bd কি বাংলায় ব্যবহার করা যায়?',
    directAnswer:
      'হ্যাঁ, vatx.bd সম্পূর্ণ দ্বিভাষিক এবং ডিফল্টভাবে বাংলায় চালু হয়; উপরের বাটন থেকে ১-ক্লিকে ইংরেজিতেও পরিবর্তন করা যায়।',
    supportingDetail:
      '২০২৬-২৭ আয়কর ক্যালকুলেটর, ভ্যাট ও মূসক স্টুডিও এবং ধাপে ধাপে এনবিআর টিডিএস চালান এন্ট্রি নির্দেশনাসহ মূল সকল টুলই বাংলায় রয়েছে।',
    citations: ['VATX.BD দ্বিভাষিক ইন্টারফেস'],
    lastReviewed: '2026-11-24'
  },

  // 8. How can I contact vatx.bd?
  {
    id: 'faq-contact-vatx-bd-en',
    pairKey: 'contact-vatx-bd',
    topic: 'contact',
    lang: 'en',
    question: 'How can I contact vatx.bd?',
    directAnswer: `You can reach vatx.bd at ${SITE_CONTACT.address.streetAddress}, ${SITE_CONTACT.address.addressLocality} ${SITE_CONTACT.address.postalCode}, by phone at ${SITE_CONTACT.phoneInternational}, or by email at ${SITE_CONTACT.email}.`,
    supportingDetail:
      'For tax return filing support, VAT registration (BIN), or Mushak 9.1 advisory in Chittagong and across Bangladesh, visit https://vatx.bd/ or message via WhatsApp.',
    citations: ['VATX.BD Chittagong Office Contact'],
    lastReviewed: '2026-11-24',
    needsHumanReview: true,
    reviewNote: `Email currently uses Gmail (${SITE_CONTACT.email}); consider migrating to ${SITE_CONTACT.recommendedDomainEmail}.`
  },
  {
    id: 'faq-contact-vatx-bd-bn',
    pairKey: 'contact-vatx-bd',
    topic: 'contact',
    lang: 'bn',
    question: 'vatx.bd-এর সঙ্গে যোগাযোগ করব কীভাবে?',
    directAnswer: `ঠিকানা: ১১৪, আলকরন, জিপিও, কোতোয়ালি, চট্টগ্রাম, ৪০০০; ফোন: ${SITE_CONTACT.phoneInternational}; ইমেইল: ${SITE_CONTACT.email}।`,
    supportingDetail:
      'চট্টগ্রামসহ সারা বাংলাদেশে আয়কর রিটার্ন, ভ্যাট নিবন্ধন (বিআইএন) বা মূসক ৯.১ সংক্রান্ত সেবার জন্য https://vatx.bd/ দেখুন অথবা হোয়াটসঅ্যাপে যোগাযোগ করুন।',
    citations: ['VATX.BD চট্টগ্রাম অফিস যোগাযোগ'],
    lastReviewed: '2026-11-24',
    needsHumanReview: true,
    reviewNote: `বর্তমানে Gmail (${SITE_CONTACT.email}) ব্যবহৃত হচ্ছে; ডোমেইন ইমেইল (${SITE_CONTACT.recommendedDomainEmail}) ব্যবহারের পরামর্শ দেওয়া হলো।`
  },
  {
    id: 'faq-salary-statement-upload-tax-en',
    pairKey: 'salary-statement-upload-tax',
    topic: 'income-tax',
    lang: 'en',
    question: 'Can I upload a Word, PDF, or image salary statement to calculate Bangladesh income tax automatically?',
    directAnswer:
      'Yes. In the Salary Statement Tax submenu on VATX.BD, uploading a .docx, .doc, .pdf, or image (.png/.jpg/.webp) salary statement extracts basic pay, allowances, bonuses, provident fund, and TDS to calculate total tax immediately.',
    supportingDetail:
      'You can review and edit every extracted amount, switch between Assessment Years 2021-22 through 2026-27 (comparing ITO 1984 vs Income Tax Act 2023 rules), view a year-specific calculation guide, and apply new Finance Act or NBR SRO updates without waiting for a code change.',
    citations: ['Income Tax Act 2023 s.32 & s.78', 'Income Tax Ordinance 1984 (for AY 2021-22 to 2022-23)', 'Finance Acts 2021–2026'],
    calculatorAnchor: '#salary-statement-tax-analyzer',
    lastReviewed: '2026-12-25'
  },
  {
    id: 'faq-salary-statement-upload-tax-bn',
    pairKey: 'salary-statement-upload-tax',
    topic: 'income-tax',
    lang: 'bn',
    question: 'Word, PDF বা ছবির স্যালারি স্টেটমেন্ট আপলোড করে কি সরাসরি বাংলাদেশের আয়কর নির্ণয় করা যায়?',
    directAnswer:
      'হ্যাঁ, VATX.BD-এর স্যালারি স্টেটমেন্ট কর সাবমেনুতে Word (.docx/.doc), PDF অথবা ছবি (.png/.jpg/.webp) আপলোড করলে মূল বেতন, ভাতা, বোনাস, পিএফ ও টিডিএস স্বয়ংক্রিয়ভাবে পড়ে মোট কর হিসাব করে দেয়।',
    supportingDetail:
      'আপনি প্রতিটি অংক যাচাই ও সম্পাদনা করতে পারবেন, করবর্ষ ২০২১-২২ থেকে ২০২৬-২৭ পর্যন্ত সাবেক ও বর্তমান আইনের (আয়কর অধ্যাদেশ ১৯৮৪ বনাম আয়কর আইন ২০২৩) সাথে তুলনা করতে পারবেন এবং নতুন অর্থ আইন বা এনবিআর প্রজ্ঞাপন (SRO) প্রকাশের সাথে সাথেই হিসাবের নিয়ম আপডেট করতে পারবেন।',
    citations: ['আয়কর আইন ২০২৩ ধারা ৩২ ও ৭৮', 'আয়কর অধ্যাদেশ ১৯৮৪ (করবর্ষ ২০২১-২২ ও ২০২২-২৩)', 'অর্থ আইন ২০২১–২০২৬'],
    calculatorAnchor: '#salary-statement-tax-analyzer',
    lastReviewed: '2026-12-25'
  }
];

/**
 * Produces the EXACT plain-text answer string used in BOTH:
 *  1. Visible <details> body
 *  2. FAQPage JSON-LD `acceptedAnswer.text`
 * Zero HTML tags, zero hidden content, 100% verbatim parity.
 */
export function getFaqPlainAnswerText(item: FaqItem): string {
  const citationPrefix = item.lang === 'bn' ? 'আইনি সূত্র: ' : 'Legal basis: ';
  const citationLine =
    item.citations.length > 0 ? ` ${citationPrefix}${item.citations.join('; ')}.` : '';
  return `${item.directAnswer} ${item.supportingDetail}${citationLine}`.replace(/\s+/g, ' ').trim();
}

export function buildFaqPageJsonLd(items: FaqItem[] = FAQ_ITEMS) {
  const latestReview = items.reduce(
    (latest, item) => (item.lastReviewed > latest ? item.lastReviewed : latest),
    '2026-11-24'
  );

  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    '@id': `${SITE_CONTACT.url}/#faq`,
    dateModified: latestReview,
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      '@id': `${SITE_CONTACT.url}/#${item.id}`,
      inLanguage: item.lang,
      name: item.question,
      dateModified: item.lastReviewed,
      acceptedAnswer: {
        '@type': 'Answer',
        inLanguage: item.lang,
        dateModified: item.lastReviewed,
        text: getFaqPlainAnswerText(item)
      }
    }))
  };
}
