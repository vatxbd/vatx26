export interface StatutoryChunk {
  id: string;
  title: string;
  keywords: string[];
  citation: string;
  summary: string;
}

const STATUTORY_CHUNKS: StatutoryChunk[] = [
  {
    id: 'ita-2026-slabs',
    title: 'AY 2026-27 Individual Income Tax Slabs',
    keywords: ['tax', 'slab', 'threshold', 'income', 'আয়কর', 'স্ল্যাব', 'করমুক্ত', '2026', '2027', 'minimum'],
    citation: 'Income Tax Act 2023 (Finance Act 2026)',
    summary:
      'AY 2026-27 general tax-free threshold is BDT 4,00,000 (BDT 4,50,000 for women/65+, BDT 5,25,000 for disabled/third gender, BDT 5,50,000 for freedom fighters). Slabs above threshold: 10% (next 3L), 15% (next 4L), 20% (next 5L), 25% (next 20L), 30% (balance). Standard minimum tax is BDT 5,000.',
  },
  {
    id: 'vat-mushak-91',
    title: 'VAT Act 2012 — Mushak 9.1, 6.3 & VDS 6.6',
    keywords: ['vat', 'mushak', '9.1', '6.3', '6.6', 'vds', 'ভ্যাট', 'মূসক', 'রিটার্ন', '15%', 'deadline'],
    citation: 'VAT & Supplementary Duty Act 2012',
    summary:
      'Standard VAT is 15% (with truncated rates 5%, 7.5%, 10% where no input tax credit is allowed). Mushak 6.3 is the tax invoice, Mushak 6.6 is the VDS withholding certificate, and Mushak 9.1 monthly VAT return must be filed by the 15th of the following month.',
  },
  {
    id: 'pwd-sor-2025',
    title: 'PWD Schedule of Rates (2014–2026) & Contractor Bill',
    keywords: ['pwd', 'sor', 'contractor', 'plar', 'overhead', 'profit', 'ঠিকাদার', 'গণপূর্ত', 'sro 182'],
    citation: 'PWD SoR 2022 (2nd Rev / SRO 182-Law/2025)',
    summary:
      'PWD SoR adds 3.5% Contractor Overhead and 10% Contractor Profit on base cost (1.135x), then applies VAT adjustment: 5.5% (2014), 6% (2018, factor 1.06383, PLAR 22.703%), 7.5% (2022-24, factor 1.08108), and 10% (2025-26 SRO 182, factor 1.11111, PLAR 24.85%). Missing PSR triggers 1.5x AIT penalty.',
  },
  {
    id: 'nbr-gp-rate',
    title: 'NBR Gross Profit (GP) Rate & Sec 183 Assessment',
    keywords: ['gp', 'gross profit', 'জিপি', 'মুনাফা', '183', '163', 'audit', 'rejection', 'construction'],
    citation: 'Income Tax Act 2023 Sec 183 & Sec 163',
    summary:
      'NBR benchmark GP rates: Civil Construction 15%, Earthwork/Labor 12%, Supply 10%, Wholesale 8%, Retail/Pharmacy 15%, Manufacturing 20%, IT/Consultancy 30%. Declaring GP below benchmark without complete audited vouchers risks account rejection under Sec 183. Sec 163 applies 0.6% gross-receipt minimum tax.',
  },
  {
    id: 'customs-tti',
    title: 'Bangladesh Customs Duty & TTI Cascading Formula',
    keywords: ['customs', 'hs', 'tti', 'cd', 'sd', 'rd', 'ait', 'at', 'কাস্টমস', 'শুল্ক', 'আমদানি'],
    citation: 'Customs Act 2023 & NBR Tariff Schedule FY 2025-26',
    summary:
      'CD and RD are calculated on Assessable Value (AV). SD is applied on (AV + CD + RD). VAT and AT are applied on Customs Value (AV + CD + RD + SD). AIT is applied on AV. Total Tax Incidence (TTI) = CD + RD + SD + VAT + AIT + AT.',
  },
];

export function retrieveStatutoryContext(query: string, topK = 2): StatutoryChunk[] {
  const q = query.toLowerCase();
  const scored = STATUTORY_CHUNKS.map((chunk) => {
    let score = 0;
    for (const kw of chunk.keywords) {
      if (q.includes(kw)) score += kw.length >= 4 ? 2 : 1;
    }
    return { chunk, score };
  })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, topK).map((s) => s.chunk);
}
