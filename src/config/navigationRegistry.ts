export type WorkspaceId =
  // Core 15 Workspaces
  | 'dashboard'
  | 'vat-studio'
  | 'tax-studio'
  | 'withholding-hub'
  | 'invoice'
  | 'ocr-studio'
  | 'batch-invoice-ocr'
  | 'nbr-script-markup'
  | 'ai-hub'
  | 'compliance-center'
  | 'reports-history'
  | 'agents-hub'
  | 'erp-hub'
  | 'billing-hub'
  // Support & Overview
  | 'mvp-hub'
  | 'blog'
  | 'help'
  | 'tools'
  // Labs & Integrations (10 isolated non-core modules)
  | 'crypto-tax'
  | 'blockchain-verify'
  | 'tokenized-cert'
  | 'base'
  | 'x-scraper'
  | 'social'
  | 'whatsapp'
  | 'dropbox'
  | 'donation'
  | 'manifest'
  // Hidden Developer Panel
  | 'developer';

export type NavIconKey =
  | 'dashboard'
  | 'vat'
  | 'tax'
  | 'withholding'
  | 'invoice'
  | 'ocr'
  | 'batch'
  | 'script'
  | 'ai'
  | 'compliance'
  | 'reports'
  | 'agents'
  | 'erp'
  | 'billing'
  | 'mvp'
  | 'blog'
  | 'help'
  | 'crypto'
  | 'blockchain'
  | 'tokens'
  | 'base'
  | 'x'
  | 'social'
  | 'whatsapp'
  | 'dropbox'
  | 'donation'
  | 'manifest';

export interface NavItemConfig {
  id: WorkspaceId;
  icon: NavIconKey;
  labelEn: string;
  labelBn: string;
  defaultSubTab?: string;
}

export interface NavGroupConfig {
  key: 'taxScript' | 'vatMushak' | 'aiCompliance' | 'operations';
  titleEn: string;
  titleBn: string;
  items: NavItemConfig[];
}

/**
 * Single Source of Truth for Desktop Sidebar, Mobile Drawer, Breadcrumbs & Command Palette.
 * Eliminates all 3x duplicate links (Subscription, Account, MVP) and Desktop/Mobile drift.
 */
export const CORE_NAV_GROUPS: NavGroupConfig[] = [
  {
    key: 'taxScript',
    titleEn: '01. TDS Entry & Income Tax',
    titleBn: '১. টিডিএস এন্ট্রি ও আয়কর',
    items: [
      {
        id: 'nbr-script-markup',
        icon: 'script',
        labelEn: 'Easy TDS Challan & Amount Entry',
        labelBn: 'সহজে টিডিএস চালান ও পরিমাণ এন্ট্রি'
      },
      {
        id: 'tools',
        icon: 'vat',
        labelEn: 'Customs Duty Calculator',
        labelBn: 'কাস্টমস ডিউটি ক্যালকুলেটর'
      },
      {
        id: 'tax-studio',
        icon: 'tax',
        labelEn: 'Income Tax Studio',
        labelBn: 'আয়কর ক্যালকুলেটর স্টুডিও',
        defaultSubTab: 'individual'
      },
      {
        id: 'ocr-studio',
        icon: 'ocr',
        labelEn: 'OCR & Document Studio',
        labelBn: 'ওসিআর ও ডকুমেন্ট স্টুডিও',
        defaultSubTab: 'chandra-ocr'
      },
      {
        id: 'batch-invoice-ocr',
        icon: 'batch',
        labelEn: 'Batch Invoice OCR',
        labelBn: 'ব্যাচ ইনভয়েস ওসিআর'
      }
    ]
  },
  {
    key: 'vatMushak',
    titleEn: '02. VAT & Mushak',
    titleBn: '২. ভ্যাট ও মূসক',
    items: [
      {
        id: 'vat-studio',
        icon: 'vat',
        labelEn: 'VAT & Mushak Studio',
        labelBn: 'ভ্যাট ও মূসক স্টুডিও',
        defaultSubTab: 'mushak91'
      },
      {
        id: 'withholding-hub',
        icon: 'withholding',
        labelEn: 'VDS, TDS & TRMS Hub',
        labelBn: 'ভিডিএস, টিডিএস ও টিআরএমএস',
        defaultSubTab: 'vds'
      },
      {
        id: 'invoice',
        icon: 'invoice',
        labelEn: 'Invoice Generator',
        labelBn: 'ইনভয়েস ও মূসক ৬.৩'
      },
      {
        id: 'dashboard',
        icon: 'dashboard',
        labelEn: 'Executive Dashboard',
        labelBn: 'এক্সিকিউটিভ ড্যাশবোর্ড'
      }
    ]
  },
  {
    key: 'aiCompliance',
    titleEn: '03. AI & Compliance',
    titleBn: '৩. এআই ও কমপ্লায়েন্স',
    items: [
      {
        id: 'ai-hub',
        icon: 'ai',
        labelEn: 'AI Advisory & Tariff Hub',
        labelBn: 'এআই পরামর্শ ও ট্যারিফ হাব',
        defaultSubTab: 'assistant'
      },
      {
        id: 'compliance-center',
        icon: 'compliance',
        labelEn: 'Compliance & NBR Notices',
        labelBn: 'ডেডলাইন ও এনবিআর নোটিশ',
        defaultSubTab: 'alerts'
      },
      {
        id: 'reports-history',
        icon: 'reports',
        labelEn: 'Reports & Filing History',
        labelBn: 'রিপোর্ট ও ফাইলিং হিস্ট্রি',
        defaultSubTab: 'reports'
      }
    ]
  },
  {
    key: 'operations',
    titleEn: '04. ERP, Agents & Billing',
    titleBn: '৪. ইআরপি, এজেন্ট ও বিলিং',
    items: [
      {
        id: 'agents-hub',
        icon: 'agents',
        labelEn: 'Verified VAT & Tax Agents',
        labelBn: 'ভেরিফায়েড ভ্যাট ও ট্যাক্স এজেন্ট',
        defaultSubTab: 'vat-agents'
      },
      {
        id: 'erp-hub',
        icon: 'erp',
        labelEn: 'Enterprise ERP Hub',
        labelBn: 'এন্টারপ্রাইজ ইআরপি হাব',
        defaultSubTab: 'odoo-live'
      },
      {
        id: 'billing-hub',
        icon: 'billing',
        labelEn: 'Subscription & Payments',
        labelBn: 'সাবস্ক্রিপশন ও পেমেন্ট',
        defaultSubTab: 'plans'
      }
    ]
  }
];

/**
 * Accurately counted non-core / experimental integrations isolated cleanly from Core NBR workflows.
 */
export const LABS_NAV_ITEMS: NavItemConfig[] = [
  { id: 'crypto-tax', icon: 'crypto', labelEn: 'Crypto Tax Advisory', labelBn: 'ক্রিপ্টো ট্যাক্স' },
  { id: 'blockchain-verify', icon: 'blockchain', labelEn: 'Blockchain Verification', labelBn: 'ব্লকচেইন ভেরিফিকেশন' },
  { id: 'tokenized-cert', icon: 'tokens', labelEn: 'Tokenized Certificates', labelBn: 'টোকেনাইজড সার্টিফিকেট' },
  { id: 'base', icon: 'base', labelEn: 'Base Database Explorer', labelBn: 'বেস ডাটাবেজ ম্যানেজার' },
  { id: 'dropbox', icon: 'dropbox', labelEn: 'Dropbox Cloud Sync', labelBn: 'ড্রপবক্স ক্লাউড' },
  { id: 'social', icon: 'social', labelEn: 'Social Automation', labelBn: 'সোশ্যাল ইন্টিগ্রেশন' },
  { id: 'whatsapp', icon: 'whatsapp', labelEn: 'WhatsApp Automation', labelBn: 'হোয়াটসঅ্যাপ অটোমেশন' },
  { id: 'x-scraper', icon: 'x', labelEn: 'X Intelligence', labelBn: 'এক্স ইন্টেলিজেন্স' },
  { id: 'donation', icon: 'donation', labelEn: 'Donation Centre', labelBn: 'ডোনেশন সেন্টার' },
  { id: 'manifest', icon: 'manifest', labelEn: 'Customs Manifest', labelBn: 'কাস্টমস ম্যানিফেস্ট' }
];

export const SUPPORT_NAV_ITEMS: NavItemConfig[] = [
  { id: 'mvp-hub', icon: 'mvp', labelEn: 'MVP Checklist Hub', labelBn: 'এমভিপি চেকলিস্ট হাব' },
  { id: 'blog', icon: 'blog', labelEn: 'Tax Guides & Blog', labelBn: 'ট্যাক্স গাইড ও ব্লগ' },
  { id: 'help', icon: 'help', labelEn: 'Help Center', labelBn: 'হেল্প সেন্টার' }
];

export const LABS_WORKSPACE_IDS = new Set<WorkspaceId>(LABS_NAV_ITEMS.map((item) => item.id));

export interface ResolvedWorkspaceRoute {
  workspace: WorkspaceId;
  subTab?: string;
}

/**
 * Backward-compatible Tab Alias Resolver:
 * Maps all 54 legacy tab identifiers cleanly onto the 15 consolidated core workspaces + Labs
 * so no internal button, Command Palette item, or deep link ever breaks.
 */
export function resolveWorkspaceRoute(rawTabId: string): ResolvedWorkspaceRoute {
  switch (rawTabId) {
    // VAT & Mushak Studio
    case 'vat-studio':
      return { workspace: 'vat-studio', subTab: 'mushak91' };
    case 'critical-vat':
      return { workspace: 'vat-studio', subTab: 'mushak91' };
    case 'vat':
      return { workspace: 'vat-studio', subTab: 'calculator' };
    case 'challan-verify':
      return { workspace: 'vat-studio', subTab: 'challan-bin' };

    // Income Tax Studio
    case 'tax-studio':
    case 'tax':
      return { workspace: 'tax-studio', subTab: 'individual' };
    case 'salary-statement-tax':
    case 'salary-statement':
      return { workspace: 'tax-studio', subTab: 'salary-statement' };
    case 'corporate-tax':
      return { workspace: 'tax-studio', subTab: 'corporate' };
    case 'final-tax':
      return { workspace: 'tax-studio', subTab: 'final' };
    case 'rebate':
      return { workspace: 'tax-studio', subTab: 'rebate' };
    case 'ctg-tax':
      return { workspace: 'tax-studio', subTab: 'ctg' };
    case 'zakat':
      return { workspace: 'tax-studio', subTab: 'zakat' };

    // Withholding Hub (VDS + TDS + TRMS)
    case 'withholding-hub':
    case 'vds-tracker':
      return { workspace: 'withholding-hub', subTab: 'vds' };
    case 'tds-tracker':
      return { workspace: 'withholding-hub', subTab: 'tds' };
    case 'trms-extractor':
      return { workspace: 'withholding-hub', subTab: 'trms' };

    // Unified OCR & Document Studio (merges 6 legacy tabs!)
    case 'ocr-studio':
    case 'ocr':
      return { workspace: 'ocr-studio', subTab: 'chandra-ocr' };
    case 'scanner':
      return { workspace: 'ocr-studio', subTab: 'pdf-scanner' };
    case 'vat-ocr':
      return { workspace: 'ocr-studio', subTab: 'form-autofill-vat' };
    case 'tax-ocr':
      return { workspace: 'ocr-studio', subTab: 'form-autofill-tax' };
    case 'ocr-automation':
      return { workspace: 'ocr-studio', subTab: 'form-autofill' };
    case 'documents':
      return { workspace: 'ocr-studio', subTab: 'documents' };

    // AI Advisory & Tariff Hub
    case 'ai-hub':
    case 'ai':
      return { workspace: 'ai-hub', subTab: 'assistant' };
    case 'tax-advisory':
      return { workspace: 'ai-hub', subTab: 'tax-law' };
    case 'hscode':
      return { workspace: 'ai-hub', subTab: 'hscode' };
    case 'tariff':
      return { workspace: 'ai-hub', subTab: 'tariff' };

    // Compliance & NBR Notices Center
    case 'compliance-center':
    case 'law-updates':
      return { workspace: 'compliance-center', subTab: 'alerts' };
    case 'compliance-calendar':
      return { workspace: 'compliance-center', subTab: 'calendar' };
    case 'notices':
      return { workspace: 'compliance-center', subTab: 'notices' };

    // Reports & Filing History
    case 'reports-history':
    case 'reports':
      return { workspace: 'reports-history', subTab: 'reports' };
    case 'history':
      return { workspace: 'reports-history', subTab: 'history' };

    // Verified Agents Hub
    case 'agents-hub':
    case 'vat-agents':
      return { workspace: 'agents-hub', subTab: 'vat-agents' };
    case 'agent-marketplace':
      return { workspace: 'agents-hub', subTab: 'marketplace' };

    // Enterprise ERP Hub (deduplicates odoo, odoo-erp, erpnext)
    case 'erp-hub':
    case 'odoo-erp':
      return { workspace: 'erp-hub', subTab: 'odoo-live' };
    case 'odoo':
      return { workspace: 'erp-hub', subTab: 'odoo-guide' };
    case 'erpnext':
      return { workspace: 'erp-hub', subTab: 'erpnext' };

    // Billing & Payments Hub (deduplicates subscription + mfs-payment)
    case 'billing-hub':
    case 'subscription':
      return { workspace: 'billing-hub', subTab: 'plans' };
    case 'mfs-payment':
      return { workspace: 'billing-hub', subTab: 'mfs' };

    // Direct Workspaces & Labs
    case 'dashboard':
    case 'batch-invoice-ocr':
    case 'nbr-script-markup':
    case 'invoice':
    case 'mvp-hub':
    case 'blog':
    case 'help':
    case 'tools':
    case 'crypto-tax':
    case 'blockchain-verify':
    case 'tokenized-cert':
    case 'base':
    case 'x-scraper':
    case 'social':
    case 'whatsapp':
    case 'dropbox':
    case 'donation':
    case 'manifest':
    case 'developer':
      return { workspace: rawTabId };

    default:
      return { workspace: 'dashboard' };
  }
}

export function getWorkspaceMeta(
  workspace: WorkspaceId,
  language: 'en' | 'bn'
): { section: string; title: string } {
  const isBn = language === 'bn';

  for (const group of CORE_NAV_GROUPS) {
    const found = group.items.find((item) => item.id === workspace);
    if (found) {
      return {
        section: isBn ? group.titleBn : group.titleEn,
        title: isBn ? found.labelBn : found.labelEn
      };
    }
  }

  const lab = LABS_NAV_ITEMS.find((item) => item.id === workspace);
  if (lab) {
    return {
      section: isBn ? 'ল্যাবস ও ইন্টিগ্রেশন' : 'Labs & Integrations',
      title: isBn ? lab.labelBn : lab.labelEn
    };
  }

  const support = SUPPORT_NAV_ITEMS.find((item) => item.id === workspace);
  if (support) {
    return {
      section: isBn ? 'সাপোর্ট ও গাইড' : 'Support & Guides',
      title: isBn ? support.labelBn : support.labelEn
    };
  }

  if (workspace === 'tools') {
    return {
      section: isBn ? 'ওয়ার্কস্পেস' : 'Workspace',
      title: isBn ? 'সকল টুলস ডিরেক্টরি' : 'All Tools Directory'
    };
  }

  if (workspace === 'developer') {
    return {
      section: 'Developer',
      title: 'Admin Control Panel'
    };
  }

  return {
    section: isBn ? 'ভ্যাটএক্স বিডি' : 'VATX.BD',
    title: isBn ? 'এক্সিকিউটিভ ড্যাশবোর্ড' : 'Executive Dashboard'
  };
}
