import React, { useMemo, useState } from 'react';
import { Building2, TrendingUp, AlertTriangle, CheckCircle2, Printer, Copy } from 'lucide-react';

interface PwdEdition {
  id: string;
  label: string;
  fiscalYears: string;
  vatRate: number;
  vatFactor: number;
  plarExtra: number;
  ohRate: number;
  profitRate: number;
  aitRates: Record<'civil' | 'mega' | 'supply' | 'consult', number>;
}

const PWD_EDITIONS: Record<string, PwdEdition> = {
  '2025_rev2': {
    id: '2025_rev2',
    label: 'PWD SoR 2022 (2nd Rev / FY 2025-26 & 2026-27)',
    fiscalYears: 'FY 2025-26 – 2026-27 (SRO 182)',
    vatRate: 10.0,
    vatFactor: 1.11111,
    plarExtra: 24.85,
    ohRate: 3.5,
    profitRate: 10.0,
    aitRates: { civil: 5.0, mega: 7.0, supply: 5.0, consult: 10.0 },
  },
  '2023_rev1': {
    id: '2023_rev1',
    label: 'PWD SoR 2022 (1st Rev / FY 2023-24 & 2024-25)',
    fiscalYears: 'FY 2023-24 – 2024-25',
    vatRate: 7.5,
    vatFactor: 1.08108,
    plarExtra: 22.703,
    ohRate: 3.5,
    profitRate: 10.0,
    aitRates: { civil: 5.0, mega: 7.0, supply: 5.0, consult: 10.0 },
  },
  '2022_init': {
    id: '2022_init',
    label: 'PWD SoR 2022 (Initial / FY 2022-23)',
    fiscalYears: 'FY 2022-23',
    vatRate: 7.5,
    vatFactor: 1.08108,
    plarExtra: 22.703,
    ohRate: 3.5,
    profitRate: 10.0,
    aitRates: { civil: 5.0, mega: 7.0, supply: 5.0, consult: 10.0 },
  },
  '2018': {
    id: '2018',
    label: 'PWD SoR 2018 (FY 2018-19 to 2021-22)',
    fiscalYears: 'FY 2018-19 – 2021-22',
    vatRate: 6.0,
    vatFactor: 1.06383,
    plarExtra: 22.703,
    ohRate: 3.5,
    profitRate: 10.0,
    aitRates: { civil: 5.0, mega: 6.0, supply: 4.0, consult: 10.0 },
  },
  '2014': {
    id: '2014',
    label: 'PWD SoR 2014 (FY 2014-15 to 2017-18)',
    fiscalYears: 'FY 2014-15 – 2017-18',
    vatRate: 5.5,
    vatFactor: 1.0582,
    plarExtra: 20.31,
    ohRate: 3.5,
    profitRate: 10.0,
    aitRates: { civil: 4.0, mega: 5.0, supply: 3.0, consult: 7.5 },
  },
};

const GP_SECTORS: Record<string, { gp: number; labelBn: string; labelEn: string }> = {
  construction: { gp: 15, labelBn: 'সিভিল কন্সট্রাকশন (NBR GP: 15%)', labelEn: 'Civil Construction (NBR GP: 15%)' },
  earthwork: { gp: 12, labelBn: 'মাটি কাটা ও লেবার কন্ট্রাক্ট (NBR GP: 12%)', labelEn: 'Earthwork & Labor (NBR GP: 12%)' },
  supply: { gp: 10, labelBn: 'সরকারি / সাধারণ সাপ্লাই (NBR GP: 10%)', labelEn: 'Govt. / General Supply (NBR GP: 10%)' },
  wholesale: { gp: 8, labelBn: 'পাইকারি ও হার্ডওয়্যার / রড-সিমেন্ট (NBR GP: 8%)', labelEn: 'Wholesale / Hardware (NBR GP: 8%)' },
  retail: { gp: 15, labelBn: 'খুচরা ও ফার্মেসি (NBR GP: 15%)', labelEn: 'Retail / Pharmacy (NBR GP: 15%)' },
  mfg: { gp: 20, labelBn: 'ম্যানুফ্যাকচারিং ও শিল্প (NBR GP: 20%)', labelEn: 'Manufacturing (NBR GP: 20%)' },
  it: { gp: 30, labelBn: 'আইটি ও কনসালটেন্সি (NBR GP: 30%)', labelEn: 'IT & Consultancy (NBR GP: 30%)' },
  restaurant: { gp: 28, labelBn: 'রেস্টুরেন্ট ও ক্যাটারিং (NBR GP: 28%)', labelEn: 'Restaurant & Catering (NBR GP: 28%)' },
};

const GP_YEAR_TAX: Record<string, { threshold: number; corpCashless: number; corpNonCash: number; slabs: [number, number][] }> = {
  '2026-27': { threshold: 400000, corpCashless: 0.25, corpNonCash: 0.275, slabs: [[300000, 0.1], [400000, 0.15], [500000, 0.2], [2000000, 0.25], [Infinity, 0.3]] },
  '2025-26': { threshold: 350000, corpCashless: 0.25, corpNonCash: 0.275, slabs: [[100000, 0.05], [400000, 0.1], [500000, 0.15], [500000, 0.2], [2000000, 0.25], [Infinity, 0.3]] },
  '2024-25': { threshold: 350000, corpCashless: 0.25, corpNonCash: 0.275, slabs: [[100000, 0.05], [300000, 0.1], [400000, 0.15], [500000, 0.2], [Infinity, 0.25]] },
  '2023-24': { threshold: 350000, corpCashless: 0.275, corpNonCash: 0.3, slabs: [[100000, 0.05], [300000, 0.1], [400000, 0.15], [500000, 0.2], [Infinity, 0.25]] },
  '2022-23': { threshold: 300000, corpCashless: 0.275, corpNonCash: 0.3, slabs: [[100000, 0.05], [300000, 0.1], [400000, 0.15], [500000, 0.2], [Infinity, 0.25]] },
};

function fmt(n: number) {
  const sign = n < 0 ? '-' : '';
  return `${sign}৳${Math.round(Math.abs(n)).toLocaleString('en-IN')}`;
}

function calcSlabTax(income: number, cfg: { threshold: number; slabs: [number, number][] }) {
  if (income <= 0) return 0;
  if (income <= cfg.threshold) return 5000;
  let rem = income - cfg.threshold;
  let tax = 0;
  for (const [limit, rate] of cfg.slabs) {
    if (rem <= 0) break;
    const chunk = Math.min(rem, limit);
    tax += chunk * rate;
    rem -= chunk;
  }
  return Math.max(tax, 5000);
}

export default function PwdGpCalculator({ language = 'bn' }: { language?: 'bn' | 'en' }) {
  const isBn = language === 'bn';
  const [subMode, setSubMode] = useState<'pwd' | 'gp'>('pwd');

  // PWD states
  const [pwdYear, setPwdYear] = useState('2025_rev2');
  const [pwdCalcType, setPwdCalcType] = useState<'item' | 'plar'>('item');
  const [workType, setWorkType] = useState<'civil' | 'mega' | 'supply' | 'consult'>('civil');
  const [materialCost, setMaterialCost] = useState(650000);
  const [laborCost, setLaborCost] = useState(250000);
  const [equipCost, setEquipCost] = useState(100000);
  const [plarArea, setPlarArea] = useState(2000);
  const [plarRate, setPlarRate] = useState(2400);
  const [tenderPct, setTenderPct] = useState(-5);
  const [retentionPct, setRetentionPct] = useState(10);
  const [hasPsr, setHasPsr] = useState(true);
  const [vatMethod, setVatMethod] = useState<'factor' | 'direct'>('factor');

  // GP states
  const [gpYear, setGpYear] = useState('2026-27');
  const [gpSector, setGpSector] = useState('construction');
  const [turnover, setTurnover] = useState(25000000);
  const [cogs, setCogs] = useState(22250000);
  const [opex, setOpex] = useState(1200000);
  const [tdsPaid, setTdsPaid] = useState(500000);
  const [entityType, setEntityType] = useState<'individual' | 'company_cashless' | 'company_noncash'>('individual');
  const [customGp, setCustomGp] = useState('');

  const pwdResult = useMemo(() => {
    const ed = PWD_EDITIONS[pwdYear];
    const baseCost = pwdCalcType === 'item' ? materialCost + laborCost + equipCost : plarArea * plarRate;
    const ohAmt = baseCost * (ed.ohRate / 100);
    const profitAmt = baseCost * (ed.profitRate / 100);
    const subExclVat = baseCost + ohAmt + profitAmt;
    const sorTotal =
      pwdCalcType === 'plar'
        ? baseCost * (1 + ed.plarExtra / 100)
        : vatMethod === 'factor'
        ? subExclVat * ed.vatFactor
        : subExclVat * (1 + ed.vatRate / 100);
    const vatAdd = sorTotal - subExclVat;
    const grossBill = sorTotal * (1 + tenderPct / 100);
    const vdsDed = grossBill * (ed.vatRate / 100);
    const aitRate = ed.aitRates[workType] * (hasPsr ? 1 : 1.5);
    const aitDed = grossBill * (aitRate / 100);
    const retDed = grossBill * (retentionPct / 100);
    const netPayable = grossBill - vdsDed - aitDed - retDed;
    return { ed, baseCost, ohAmt, profitAmt, subExclVat, vatAdd, sorTotal, grossBill, vdsDed, aitRate, aitDed, retDed, netPayable };
  }, [pwdYear, pwdCalcType, workType, materialCost, laborCost, equipCost, plarArea, plarRate, tenderPct, retentionPct, hasPsr, vatMethod]);

  const gpResult = useMemo(() => {
    const sector = GP_SECTORS[gpSector];
    const parsedCustom = parseFloat(customGp);
    const benchPct = !isNaN(parsedCustom) && parsedCustom > 0 ? parsedCustom : sector.gp;
    const cfg = GP_YEAR_TAX[gpYear];
    const declGp = turnover - cogs;
    const declGpPct = turnover > 0 ? (declGp / turnover) * 100 : 0;
    const benchGp = turnover * (benchPct / 100);
    const declNp = Math.max(0, declGp - opex);
    const benchNp = Math.max(0, benchGp - opex);
    const computeTax = (np: number) => {
      if (entityType === 'individual') return calcSlabTax(np, cfg);
      return np * (entityType === 'company_cashless' ? cfg.corpCashless : cfg.corpNonCash);
    };
    const declTax = computeTax(declNp);
    const benchTax = computeTax(benchNp);
    const minTax = turnover * 0.006;
    const netPayable = benchTax - tdsPaid;
    const isRisk = declGpPct < benchPct;
    return { benchPct, declGp, declGpPct, benchGp, declNp, benchNp, declTax, benchTax, minTax, netPayable, isRisk };
  }, [gpYear, gpSector, turnover, cogs, opex, tdsPaid, entityType, customGp]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSubMode('pwd')}
          className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
            subMode === 'pwd' ? 'bg-emerald-600 text-white shadow' : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
          }`}
        >
          <Building2 size={16} />
          {isBn ? '১. বছরভিত্তিক PWD Rate ও ঠিকাদার বিল' : '1. Year-Wise PWD Rate & Contractor Bill'}
        </button>
        <button
          type="button"
          onClick={() => setSubMode('gp')}
          className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
            subMode === 'gp' ? 'bg-emerald-600 text-white shadow' : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
          }`}
        >
          <TrendingUp size={16} />
          {isBn ? '২. বছরভিত্তিক GP Rate ও NBR অ্যাসেসমেন্ট' : '2. Year-Wise GP Rate & NBR Assessment'}
        </button>
      </div>

      {subMode === 'pwd' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900 lg:col-span-6">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {isBn ? 'PWD Schedule of Rates ইনপুট (২০১৪–২০২৬)' : 'PWD Schedule of Rates Inputs (2014–2026)'}
            </h3>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                {isBn ? 'PWD সংস্করণ (বছর অনুযায়ী)' : 'PWD SoR Edition'}
              </label>
              <select value={pwdYear} onChange={(e) => setPwdYear(e.target.value)} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                {Object.values(PWD_EDITIONS).map((ed) => (
                  <option key={ed.id} value={ed.id}>{ed.label}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">{isBn ? 'হিসাবের পদ্ধতি' : 'Calculation Mode'}</label>
                <select value={pwdCalcType} onChange={(e) => setPwdCalcType(e.target.value as 'item' | 'plar')} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                  <option value="item">Item-Rate Analysis</option>
                  <option value="plar">Plinth Area Rate (PLAR)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">{isBn ? 'কাজের ধরন (AIT)' : 'Work Category (AIT)'}</label>
                <select value={workType} onChange={(e) => setWorkType(e.target.value as 'civil' | 'mega' | 'supply' | 'consult')} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                  <option value="civil">Civil Construction (Sec 89)</option>
                  <option value="mega">Mega Contract (&gt;5 Cr)</option>
                  <option value="supply">Goods Supply</option>
                  <option value="consult">Consultancy (Sec 90)</option>
                </select>
              </div>
            </div>

            {pwdCalcType === 'item' ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">{isBn ? 'মালামাল (৳)' : 'Material (৳)'}</label>
                  <input type="number" value={materialCost} onChange={(e) => setMaterialCost(Number(e.target.value) || 0)} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">{isBn ? 'শ্রমিক (৳)' : 'Labor (৳)'}</label>
                  <input type="number" value={laborCost} onChange={(e) => setLaborCost(Number(e.target.value) || 0)} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">{isBn ? 'যন্ত্রপাতি (৳)' : 'Equipment (৳)'}</label>
                  <input type="number" value={equipCost} onChange={(e) => setEquipCost(Number(e.target.value) || 0)} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">{isBn ? 'প্লিন্থ এরিয়া (Sq.ft)' : 'Plinth Area (Sq.ft)'}</label>
                  <input type="number" value={plarArea} onChange={(e) => setPlarArea(Number(e.target.value) || 0)} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">{isBn ? 'বেস PLAR রেট (৳)' : 'Base PLAR Rate (৳)'}</label>
                  <input type="number" value={plarRate} onChange={(e) => setPlarRate(Number(e.target.value) || 0)} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">{isBn ? 'টেন্ডার Above(+) / Less(-) %' : 'Tender Above/Less %'}</label>
                <input type="number" step="0.5" value={tenderPct} onChange={(e) => setTenderPct(Number(e.target.value) || 0)} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">{isBn ? 'সিকিউরিটি / রিটেনশন (%)' : 'Retention (%)'}</label>
                <input type="number" step="0.5" value={retentionPct} onChange={(e) => setRetentionPct(Number(e.target.value) || 0)} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">{isBn ? 'PSR কমপ্লায়েন্স' : 'PSR Status'}</label>
                <select value={hasPsr ? 'yes' : 'no'} onChange={(e) => setHasPsr(e.target.value === 'yes')} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                  <option value="yes">{isBn ? 'হ্যাঁ — PSR আছে (স্বাভাবিক AIT)' : 'Yes — PSR Submitted'}</option>
                  <option value="no">{isBn ? 'না — PSR নেই (১.৫x পেনাল্টি)' : 'No — 1.5x Penalty AIT'}</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">{isBn ? 'VAT সূত্র' : 'VAT Formula'}</label>
                <select value={vatMethod} onChange={(e) => setVatMethod(e.target.value as 'factor' | 'direct')} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                  <option value="factor">PWD Adjustment Factor ({pwdResult.ed.vatFactor})</option>
                  <option value="direct">Direct % ({pwdResult.ed.vatRate}%)</option>
                </select>
              </div>
            </div>
          </div>

          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900 lg:col-span-6">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{isBn ? 'লাইভ PWD বিল ও কর্তন হিসাব' : 'Live PWD Bill & Deduction Breakdown'}</h3>
              <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                VAT {pwdResult.ed.vatRate}% · AIT {pwdResult.aitRate.toFixed(1)}%
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-800 dark:bg-emerald-950/30">
                <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">{isBn ? 'চূড়ান্ত টেন্ডার বিল' : 'Tendered Gross Bill'}</div>
                <div className="mt-1 text-xl font-extrabold text-emerald-900 dark:text-white">{fmt(pwdResult.grossBill)}</div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">{isBn ? 'ঠিকাদার নিট পাবেন' : 'Net Cheque Payable'}</div>
                <div className="mt-1 text-xl font-extrabold text-slate-900 dark:text-white">{fmt(pwdResult.netPayable)}</div>
              </div>
            </div>

            <div className="divide-y divide-dashed divide-slate-200 text-sm dark:divide-slate-700">
              <div className="flex justify-between py-2"><span>{isBn ? 'মূল বেস খরচ (Base Cost)' : 'Base Cost'}</span><strong>{fmt(pwdResult.baseCost)}</strong></div>
              <div className="flex justify-between py-2"><span>{isBn ? 'ওভারহেড (3.50%) + মুনাফা (10.00%)' : 'Overhead (3.5%) + Profit (10%)'}</span><strong>{fmt(pwdResult.ohAmt + pwdResult.profitAmt)}</strong></div>
              <div className="flex justify-between py-2"><span>{isBn ? 'PWD VAT সংযোজন' : 'PWD VAT Addition'}</span><strong>{fmt(pwdResult.vatAdd)}</strong></div>
              <div className="flex justify-between py-2"><span>{isBn ? 'সরকারি PWD Schedule দর' : 'Official PWD SoR Rate'}</span><strong>{fmt(pwdResult.sorTotal)}</strong></div>
              <div className="flex justify-between py-2 text-amber-700 dark:text-amber-400"><span>{isBn ? 'বিল থেকে VDS কর্তন' : 'VDS Deduction'}</span><strong>-{fmt(pwdResult.vdsDed)}</strong></div>
              <div className="flex justify-between py-2 text-rose-700 dark:text-rose-400"><span>{isBn ? 'বিল থেকে AIT / TDS কর্তন' : 'AIT / TDS Deduction'}</span><strong>-{fmt(pwdResult.aitDed)}</strong></div>
              <div className="flex justify-between py-2 text-slate-600 dark:text-slate-400"><span>{isBn ? 'সিকিউরিটি রিটেনশন' : 'Retention Money'}</span><strong>-{fmt(pwdResult.retDed)}</strong></div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => navigator.clipboard?.writeText(`VATX.BD PWD Summary (${pwdResult.ed.label})\nGross Bill: ${fmt(pwdResult.grossBill)}\nNet Payable: ${fmt(pwdResult.netPayable)}`)}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800 dark:bg-emerald-600"
              >
                <Copy size={14} /> {isBn ? 'সারাংশ কপি করুন' : 'Copy Summary'}
              </button>
              <button type="button" onClick={() => window.print()} className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 dark:border-slate-600 dark:text-slate-200">
                <Printer size={14} /> {isBn ? 'প্রিন্ট' : 'Print'}
              </button>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
              {isBn
                ? '💡 একাধিক টেন্ডার বিল ও মূসক ৬.৬ অটো-লেজারের জন্য বাম মেনুর Subscription & Payments থেকে Pro প্ল্যান অ্যাক্টিভ করুন।'
                : '💡 Activate Pro from Subscription & Payments in the sidebar for bulk BOQ & Mushak 6.6 ledgers.'}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900 lg:col-span-6">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {isBn ? 'বছরভিত্তিক NBR GP Rate ও আয়কর তথ্য' : 'Year-Wise NBR GP Rate & Tax Inputs'}
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">{isBn ? 'করবর্ষ (Assessment Year)' : 'Assessment Year'}</label>
                <select value={gpYear} onChange={(e) => setGpYear(e.target.value)} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                  {Object.keys(GP_YEAR_TAX).map((yr) => (
                    <option key={yr} value={yr}>AY {yr}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">{isBn ? 'ব্যবসার খাত' : 'Business Sector'}</label>
                <select value={gpSector} onChange={(e) => setGpSector(e.target.value)} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                  {Object.entries(GP_SECTORS).map(([k, v]) => (
                    <option key={k} value={k}>{isBn ? v.labelBn : v.labelEn}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">{isBn ? 'মোট টার্নওভার / বিল (৳)' : 'Gross Turnover / Receipts (৳)'}</label>
                <input type="number" value={turnover} onChange={(e) => setTurnover(Number(e.target.value) || 0)} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">{isBn ? 'প্রত্যক্ষ খরচ / COGS (৳)' : 'Direct Cost / COGS (৳)'}</label>
                <input type="number" value={cogs} onChange={(e) => setCogs(Number(e.target.value) || 0)} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">{isBn ? 'পরিচালন খরচ (OpEx) (৳)' : 'Allowable OpEx (৳)'}</label>
                <input type="number" value={opex} onChange={(e) => setOpex(Number(e.target.value) || 0)} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">{isBn ? 'উৎসে কর জমা (AIT/TDS) (৳)' : 'AIT/TDS Paid (৳)'}</label>
                <input type="number" value={tdsPaid} onChange={(e) => setTdsPaid(Number(e.target.value) || 0)} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">{isBn ? 'করদাতার ধরন' : 'Entity Type'}</label>
                <select value={entityType} onChange={(e) => setEntityType(e.target.value as 'individual' | 'company_cashless' | 'company_noncash')} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                  <option value="individual">{isBn ? 'ব্যক্তি / ফার্ম (স্ল্যাব)' : 'Individual / Firm (Slabs)'}</option>
                  <option value="company_cashless">{isBn ? 'প্রাইভেট লিঃ কোং (ব্যাংক কমপ্লায়েন্ট)' : 'Pvt Ltd (Cashless Compliant)'}</option>
                  <option value="company_noncash">{isBn ? 'প্রাইভেট লিঃ কোং (+2.5%)' : 'Pvt Ltd (Non-Compliant)'}</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">{isBn ? 'কাস্টম GP % (ঐচ্ছিক)' : 'Custom GP % (Optional)'}</label>
                <input type="number" step="0.5" placeholder="Auto" value={customGp} onChange={(e) => setCustomGp(e.target.value)} className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              </div>
            </div>
          </div>

          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900 lg:col-span-6">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{isBn ? 'GP Rate ও কর অ্যাসেসমেন্ট ফলাফল' : 'GP Rate & Tax Assessment'}</h3>
              <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${gpResult.isRisk ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300' : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'}`}>
                {gpResult.isRisk ? <AlertTriangle size={12} /> : <CheckCircle2 size={12} />}
                {gpResult.isRisk ? (isBn ? 'Rejection Risk' : 'Rejection Risk') : (isBn ? 'Safe Margin' : 'Safe Margin')}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-800 dark:bg-emerald-950/30">
                <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">{isBn ? 'ঘোষিত vs NBR GP %' : 'Declared vs NBR GP %'}</div>
                <div className="mt-1 text-xl font-extrabold text-emerald-900 dark:text-white">{gpResult.declGpPct.toFixed(1)}% vs {gpResult.benchPct.toFixed(1)}%</div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">{isBn ? 'NBR বেঞ্চমার্ক কর' : 'NBR Benchmark Tax'}</div>
                <div className="mt-1 text-xl font-extrabold text-slate-900 dark:text-white">{fmt(Math.max(gpResult.benchTax, gpResult.minTax))}</div>
              </div>
            </div>

            <div className="divide-y divide-dashed divide-slate-200 text-sm dark:divide-slate-700">
              <div className="flex justify-between py-2"><span>{isBn ? 'ঘোষিত মোট মুনাফা (Declared GP)' : 'Declared GP'}</span><strong>{fmt(gpResult.declGp)}</strong></div>
              <div className="flex justify-between py-2"><span>{isBn ? 'NBR বেঞ্চমার্ক GP' : 'NBR Benchmark GP'}</span><strong>{fmt(gpResult.benchGp)}</strong></div>
              <div className="flex justify-between py-2"><span>{isBn ? 'ঘোষিত আয়ে কর vs বেঞ্চমার্ক কর' : 'Declared vs Assessed Tax'}</span><strong>{fmt(gpResult.declTax)} / {fmt(gpResult.benchTax)}</strong></div>
              <div className="flex justify-between py-2"><span>{isBn ? 'ন্যূনতম কর (Sec 163 - 0.6%)' : 'Minimum Tax (Sec 163)'}</span><strong>{fmt(gpResult.minTax)}</strong></div>
              <div className="flex justify-between py-2"><span>{isBn ? 'সমন্বয়কৃত AIT/TDS ক্রেডিট' : 'AIT/TDS Credit'}</span><strong className="text-emerald-600">-{fmt(tdsPaid)}</strong></div>
              <div className="flex justify-between py-2 font-bold text-slate-900 dark:text-white">
                <span>{isBn ? 'নিট প্রদেয় / (রিফান্ড)' : 'Net Payable / (Refund)'}</span>
                <span>{gpResult.netPayable >= 0 ? fmt(gpResult.netPayable) : `${fmt(Math.abs(gpResult.netPayable))} (Refund)`}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
