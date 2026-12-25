import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  History,
  Image as ImageIcon,
  Loader2,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Scale,
  ShieldCheck,
  Sparkles,
  Upload,
  X
} from 'lucide-react';
import {
  TAX_YEAR_CONFIGS,
  computeSalaryTaxForRule,
  type MinimumTaxZone,
  type SalaryStatementComponents,
  type TaxYearConfig,
  type TaxpayerCategory
} from '../config/taxYearSlabs';

interface SalaryStatementTaxAnalyzerProps {
  language?: 'bn' | 'en';
  onSaved?: () => void;
}

interface ExtractedMeta {
  taxpayerName: string;
  tin: string;
  employerName: string;
  designation: string;
  detectedIncomeYear: string;
  suggestedAssessmentYear: string;
  periodDescription: string;
  isMonthlyOnly: boolean;
  sourceFileName: string;
  sourceFileType: string;
  grossTotalOnDocument: number;
  lineItems: { label: string; amount: number; category: string }[];
  warnings: string[];
}

interface RuleVersionMeta {
  year: string;
  sroRef: string;
  effectiveDate: string;
  updatedBy: string;
  updatedAt: string;
}

const EMPTY_COMPONENTS: SalaryStatementComponents = {
  basicSalary: 0,
  houseRentAllowance: 0,
  medicalAllowance: 0,
  conveyanceAllowance: 0,
  festivalBonus: 0,
  performanceBonus: 0,
  overtime: 0,
  otherAllowances: 0,
  employerPfContribution: 0,
  employeePfContribution: 0,
  tdsDeducted: 0,
  eligibleInvestment: 0,
  otherTaxableIncome: 0
};

const EXAMPLE_COMPONENTS: SalaryStatementComponents = {
  basicSalary: 720000,
  houseRentAllowance: 360000,
  medicalAllowance: 72000,
  conveyanceAllowance: 48000,
  festivalBonus: 120000,
  performanceBonus: 60000,
  overtime: 0,
  otherAllowances: 24000,
  employerPfContribution: 72000,
  employeePfContribution: 72000,
  tdsDeducted: 42000,
  eligibleInvestment: 150000,
  otherTaxableIncome: 0
};

function fmtBdt(amount: number): string {
  const rounded = Math.round(Number.isFinite(amount) ? amount : 0);
  return `৳${rounded.toLocaleString('en-US')}`;
}

export default function SalaryStatementTaxAnalyzer({
  language = 'bn',
  onSaved
}: SalaryStatementTaxAnalyzerProps) {
  const isBn = language === 'bn';

  // Dynamic rule store loaded from SQLite-backed /api/tax/rules
  const [rulesMap, setRulesMap] = useState<Record<string, TaxYearConfig>>(TAX_YEAR_CONFIGS);
  const [ruleVersions, setRuleVersions] = useState<RuleVersionMeta[]>([]);
  const [rulesLoading, setRulesLoading] = useState(false);

  const availableYears = useMemo(
    () => Object.keys(rulesMap).sort((a, b) => b.localeCompare(a)),
    [rulesMap]
  );

  // Active calculation state
  const [selectedYear, setSelectedYear] = useState<string>('2026-27');
  const [category, setCategory] = useState<TaxpayerCategory>('general');
  const [zone, setZone] = useState<MinimumTaxZone>('dhaka_ctg');
  const [isFirstTimeFiler, setIsFirstTimeFiler] = useState(false);
  const [components, setComponents] = useState<SalaryStatementComponents>(EMPTY_COMPONENTS);
  const [hasLoadedData, setHasLoadedData] = useState(false);
  const [extractedMeta, setExtractedMeta] = useState<ExtractedMeta | null>(null);
  const [isSampleMode, setIsSampleMode] = useState(false);

  // Upload state
  const [isDragging, setIsDragging] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Save history state
  const [savingHistory, setSavingHistory] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  // Dynamic SRO / Finance Act Updater Modal
  const [showSroModal, setShowSroModal] = useState(false);
  const [sroRawText, setSroRawText] = useState('');
  const [sroParsing, setSroParsing] = useState(false);
  const [sroError, setSroError] = useState<string | null>(null);
  const [sroSuccess, setSroSuccess] = useState<string | null>(null);
  const [draftYear, setDraftYear] = useState('2027-28');
  const [draftIncomeYear, setDraftIncomeYear] = useState('2026-27');
  const [draftSroRef, setDraftSroRef] = useState('');
  const [draftEffectiveDate, setDraftEffectiveDate] = useState('2027-07-01');
  const [draftGeneralThreshold, setDraftGeneralThreshold] = useState(400000);
  const [draftFemaleThreshold, setDraftFemaleThreshold] = useState(450000);
  const [draftDisabledThreshold, setDraftDisabledThreshold] = useState(525000);
  const [draftFfThreshold, setDraftFfThreshold] = useState(550000);
  const [draftSalaryCap, setDraftSalaryCap] = useState(500000);
  const [draftRebateRate, setDraftRebateRate] = useState(10);
  const [draftRebateCap, setDraftRebateCap] = useState(750000);
  const [draftMinDhaka, setDraftMinDhaka] = useState(5000);
  const [draftMinOther, setDraftMinOther] = useState(5000);
  const [draftMinOutside, setDraftMinOutside] = useState(5000);
  const [draftBracketsJson, setDraftBracketsJson] = useState(
    JSON.stringify(
      [
        { labelBn: '২য় ধাপ (পরবর্তী ৳৩,০০,০০০)', labelEn: '2nd Slab (Next ৳3,00,000)', limit: 300000, rate: 0.1 },
        { labelBn: '৩য় ধাপ (পরবর্তী ৳৪,০০,০০০)', labelEn: '3rd Slab (Next ৳4,00,000)', limit: 400000, rate: 0.15 },
        { labelBn: '৪র্থ ধাপ (পরবর্তী ৳৫,০০,০০০)', labelEn: '4th Slab (Next ৳5,00,000)', limit: 500000, rate: 0.2 },
        { labelBn: '৫ম ধাপ (পরবর্তী ৳২০,০০,০০০)', labelEn: '5th Slab (Next ৳20,00,000)', limit: 2000000, rate: 0.25 },
        { labelBn: '৬ষ্ঠ ধাপ (অবশিষ্ট সকল আয়)', labelEn: '6th Slab (Remaining Income)', limit: null, rate: 0.3 }
      ],
      null,
      2
    )
  );
  const [draftSummaryBn, setDraftSummaryBn] = useState('');
  const [draftNotes, setDraftNotes] = useState<string[]>([]);
  const [savingRule, setSavingRule] = useState(false);

  const loadRules = useCallback(async () => {
    setRulesLoading(true);
    try {
      const res = await fetch('/api/tax/rules');
      if (!res.ok) return;
      const data = await res.json();
      if (data?.rules && typeof data.rules === 'object') {
        setRulesMap(data.rules);
        setRuleVersions(Array.isArray(data.versions) ? data.versions : []);
        setSelectedYear((prev) => (data.rules[prev] ? prev : Object.keys(data.rules).sort((a, b) => b.localeCompare(a))[0] || '2026-27'));
      }
    } catch {
      // Keep built-in fallback rules silently if offline
    } finally {
      setRulesLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRules();
  }, [loadRules]);

  const activeRule = rulesMap[selectedYear] || rulesMap['2026-27'] || TAX_YEAR_CONFIGS['2026-27'];

  const activeComputation = useMemo(
    () =>
      computeSalaryTaxForRule(components, activeRule, {
        category,
        zone,
        isFirstTimeFiler
      }),
    [components, activeRule, category, zone, isFirstTimeFiler]
  );

  const historicalComparisons = useMemo(
    () =>
      availableYears.map((yr) => {
        const rule = rulesMap[yr];
        const res = computeSalaryTaxForRule(components, rule, {
          category,
          zone,
          isFirstTimeFiler
        });
        return { rule, res };
      }),
    [availableYears, rulesMap, components, category, zone, isFirstTimeFiler]
  );

  const handleFieldChange = (field: keyof SalaryStatementComponents, rawValue: string) => {
    const parsed = Math.max(0, Number(rawValue) || 0);
    setComponents((prev) => ({ ...prev, [field]: parsed }));
    setHasLoadedData(true);
  };

  const applyMonthlyToAnnual = () => {
    setComponents((prev) => ({
      basicSalary: prev.basicSalary * 12,
      houseRentAllowance: prev.houseRentAllowance * 12,
      medicalAllowance: prev.medicalAllowance * 12,
      conveyanceAllowance: prev.conveyanceAllowance * 12,
      festivalBonus: prev.festivalBonus,
      performanceBonus: prev.performanceBonus,
      overtime: prev.overtime * 12,
      otherAllowances: prev.otherAllowances * 12,
      employerPfContribution: prev.employerPfContribution * 12,
      employeePfContribution: prev.employeePfContribution * 12,
      tdsDeducted: prev.tdsDeducted * 12,
      eligibleInvestment: prev.eligibleInvestment,
      otherTaxableIncome: prev.otherTaxableIncome || 0
    }));
    setExtractedMeta((prev) =>
      prev
        ? {
            ...prev,
            isMonthlyOnly: false,
            warnings: [
              ...prev.warnings,
              isBn
                ? 'মাসিক বেতন-ভাতা ও টিডিএস × ১২ গুণ করে বার্ষিক হিসেবে রূপান্তর করা হয়েছে (বোনাস ও বিনিয়োগ অপরিবর্তিত)।'
                : 'Monthly figures multiplied by 12 to annualize (bonuses & investments kept unchanged).'
            ]
          }
        : null
    );
  };

  const handleFileUpload = async (file: File) => {
    setUploadError(null);
    setUploadSuccess(null);
    setSaveMessage(null);

    const extOk = /\.(pdf|jpe?g|png|webp|docx|doc)$/i.test(file.name);
    if (!extOk) {
      setUploadError(
        isBn
          ? 'শুধুমাত্র Word (.docx/.doc), PDF (.pdf) অথবা ছবি (.png/.jpg/.webp) ফাইল আপলোড করুন।'
          : 'Please upload only Word (.docx/.doc), PDF (.pdf), or image (.png/.jpg/.webp) files.'
      );
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setUploadError(
        isBn
          ? 'ফাইলের আকার সর্বোচ্চ ১০ মেগাবাইট (10 MB) হতে হবে।'
          : 'File size must not exceed 10 MB.'
      );
      return;
    }

    setAnalyzing(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/tax/salary-statement/analyze', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (!res.ok || !data?.ok || !data?.extracted) {
        throw new Error(
          data?.error ||
            (isBn
              ? 'স্যালারি স্টেটমেন্ট বিশ্লেষণ করা যায়নি।'
              : 'Could not analyze salary statement.')
        );
      }

      const ext = data.extracted;
      setComponents({
        basicSalary: Number(ext.basicSalary) || 0,
        houseRentAllowance: Number(ext.houseRentAllowance) || 0,
        medicalAllowance: Number(ext.medicalAllowance) || 0,
        conveyanceAllowance: Number(ext.conveyanceAllowance) || 0,
        festivalBonus: Number(ext.festivalBonus) || 0,
        performanceBonus: Number(ext.performanceBonus) || 0,
        overtime: Number(ext.overtime) || 0,
        otherAllowances: Number(ext.otherAllowances) || 0,
        employerPfContribution: Number(ext.employerPfContribution) || 0,
        employeePfContribution: Number(ext.employeePfContribution) || 0,
        tdsDeducted: Number(ext.tdsDeducted) || 0,
        eligibleInvestment: Number(ext.eligibleInvestment) || 0,
        otherTaxableIncome: 0
      });
      setExtractedMeta({
        taxpayerName: ext.taxpayerName || '',
        tin: ext.tin || '',
        employerName: ext.employerName || '',
        designation: ext.designation || '',
        detectedIncomeYear: ext.detectedIncomeYear || '',
        suggestedAssessmentYear: ext.suggestedAssessmentYear || '',
        periodDescription: ext.periodDescription || '',
        isMonthlyOnly: Boolean(ext.isMonthlyOnly),
        sourceFileName: ext.sourceFileName || file.name,
        sourceFileType: ext.sourceFileType || 'file',
        grossTotalOnDocument: Number(ext.grossTotalOnDocument) || 0,
        lineItems: Array.isArray(ext.lineItems) ? ext.lineItems : [],
        warnings: Array.isArray(ext.warnings) ? ext.warnings : []
      });
      setIsSampleMode(false);
      setHasLoadedData(true);

      if (ext.suggestedAssessmentYear && rulesMap[ext.suggestedAssessmentYear]) {
        setSelectedYear(ext.suggestedAssessmentYear);
      }

      setUploadSuccess(
        isBn
          ? `"${file.name}" থেকে বেতন ও টিডিএস তথ্য সফলভাবে তোলা হয়েছে। অনুগ্রহ করে নিচের অংকগুলো যাচাই করে নিন।`
          : `Successfully extracted salary & TDS data from "${file.name}". Please verify each figure below.`
      );
    } catch (err: any) {
      setUploadError(
        err?.message ||
          (isBn
            ? 'ফাইল আপলোড বা বিশ্লেষণে ত্রুটি হয়েছে।'
            : 'Error uploading or analyzing the file.')
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const loadSampleStatement = () => {
    setComponents(EXAMPLE_COMPONENTS);
    setExtractedMeta({
      taxpayerName: isBn ? 'নমুনা করদাতা (পরীক্ষার জন্য)' : 'Sample Taxpayer (Demo)',
      tin: '123456789012',
      employerName: isBn ? 'ডেমো টেক বাংলাদেশ লিমিটেড' : 'Demo Tech Bangladesh Ltd.',
      designation: isBn ? 'সিনিয়র অফিসার' : 'Senior Officer',
      detectedIncomeYear: '2025-26',
      suggestedAssessmentYear: '2026-27',
      periodDescription: isBn ? 'জুলাই ২০২৫ – জুন ২০২৬ (নমুনা)' : 'July 2025 – June 2026 (Demo)',
      isMonthlyOnly: false,
      sourceFileName: 'sample-salary-statement.docx',
      sourceFileType: 'demo',
      grossTotalOnDocument: 1476000,
      lineItems: [],
      warnings: [
        isBn
          ? 'এটি শুধুমাত্র হিসাব বোঝার জন্য নমুনা ডেটা। আসল কর নির্ণয়ে আপনার নিজস্ব স্যালারি স্টেটমেন্ট আপলোড করুন।'
          : 'This is sample data for demonstration only. Upload your actual salary statement for real calculations.'
      ]
    });
    setIsSampleMode(true);
    setHasLoadedData(true);
    setUploadError(null);
    setUploadSuccess(null);
  };

  const handleSaveToHistory = async () => {
    setSavingHistory(true);
    setSaveMessage(null);
    try {
      const res = await fetch('/api/tax/income/calculate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taxYear: selectedYear,
          entityType: 'individual',
          totalIncome: activeComputation.grossSalary,
          businessExpenses: 0,
          capitalGains: 0,
          rentIncome: 0,
          interestIncome: 0,
          dividendIncome: 0,
          computedTaxableIncome: activeComputation.totalTaxableIncome,
          computedTaxLiability: activeComputation.netTaxLiability,
          computedEffectiveRate: activeComputation.effectiveRate
        })
      });
      if (!res.ok) throw new Error('Failed to save');
      setSaveMessage(
        isBn
          ? `করবর্ষ ${selectedYear}-এর হিসাব ফাইলিং হিস্ট্রিতে সংরক্ষিত হয়েছে।`
          : `Saved AY ${selectedYear} computation to filing history.`
      );
      if (onSaved) onSaved();
    } catch {
      setSaveMessage(
        isBn ? 'সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।' : 'Could not save computation. Please retry.'
      );
    } finally {
      setSavingHistory(false);
    }
  };

  const handleDownloadReport = () => {
    const lines = [
      `VATX.BD — Salary Statement Income Tax Computation Sheet`,
      `Assessment Year: ${activeRule.year} (Income Year: ${activeRule.incomeYear})`,
      `Legal Basis: ${activeRule.actRefEn}`,
      `SRO Reference: ${activeRule.sroRef || 'Built-in'}`,
      `Generated: ${new Date().toISOString().slice(0, 10)}`,
      extractedMeta?.taxpayerName ? `Taxpayer: ${extractedMeta.taxpayerName}` : '',
      extractedMeta?.tin ? `TIN: ${extractedMeta.tin}` : '',
      extractedMeta?.employerName ? `Employer: ${extractedMeta.employerName}` : '',
      `------------------------------------------------------------`,
      `Gross Annual Salary: ${fmtBdt(activeComputation.grossSalary)}`,
      `Salary Exemption (${activeComputation.exemptionBreakdown.formulaTextEn}): -${fmtBdt(activeComputation.exemptionBreakdown.totalExemption)}`,
      `Taxable Salary: ${fmtBdt(activeComputation.taxableSalary)}`,
      `Other Taxable Income: ${fmtBdt(activeComputation.otherTaxableIncome)}`,
      `Total Taxable Income: ${fmtBdt(activeComputation.totalTaxableIncome)}`,
      `------------------------------------------------------------`,
      `SLAB BREAKDOWN:`,
      ...activeComputation.slabBreakdown.map(
        (s) => `  ${s.labelEn} [${s.rangeText}] (${(s.rate * 100).toFixed(0)}%): ${fmtBdt(s.slice)} -> ${fmtBdt(s.tax)}`
      ),
      `------------------------------------------------------------`,
      `Gross Tax Liability: ${fmtBdt(activeComputation.grossTax)}`,
      `Investment Tax Rebate (${activeComputation.investmentRebate.capReasonEn}): -${fmtBdt(activeComputation.investmentRebate.amount)}`,
      `Tax After Rebate: ${fmtBdt(activeComputation.taxAfterRebate)}`,
      `Minimum Tax Floor: ${fmtBdt(activeComputation.minimumTaxFloor)} (${activeComputation.minimumTaxApplied ? 'Applied' : 'Not Triggered'})`,
      `Net Tax Liability: ${fmtBdt(activeComputation.netTaxLiability)}`,
      `Less TDS Deducted: -${fmtBdt(activeComputation.tdsDeducted)}`,
      `${activeComputation.balancePayable >= 0 ? 'Net Tax Payable' : 'Estimated Refund'}: ${fmtBdt(Math.abs(activeComputation.balancePayable))}`,
      `Monthly Tax Reserve: ${fmtBdt(activeComputation.monthlyReserve)}`,
      `Effective Tax Rate: ${activeComputation.effectiveRate}%`,
      `------------------------------------------------------------`,
      `Disclaimer: Verify final figures against the latest Finance Act & NBR gazette before filing on etaxnbr.gov.bd.`
    ].filter(Boolean);

    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vatx-salary-tax-${activeRule.year}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleParseSro = async () => {
    setSroError(null);
    setSroSuccess(null);
    setDraftNotes([]);
    setSroParsing(true);
    try {
      const res = await fetch('/api/tax/rules/parse-sro', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: sroRawText })
      });
      const data = await res.json();
      if (!res.ok || !data?.ok || !data?.draft) {
        throw new Error(data?.error || 'SRO parsing failed');
      }
      const d = data.draft;
      if (d.year) setDraftYear(String(d.year));
      if (d.incomeYear) setDraftIncomeYear(String(d.incomeYear));
      if (d.sroRef) setDraftSroRef(String(d.sroRef));
      if (d.effectiveDate) setDraftEffectiveDate(String(d.effectiveDate));
      if (Number.isFinite(Number(d.generalThreshold))) setDraftGeneralThreshold(Number(d.generalThreshold));
      if (Number.isFinite(Number(d.femaleSeniorThreshold))) setDraftFemaleThreshold(Number(d.femaleSeniorThreshold));
      if (Number.isFinite(Number(d.disabledThirdThreshold))) setDraftDisabledThreshold(Number(d.disabledThirdThreshold));
      if (Number.isFinite(Number(d.freedomFighterThreshold))) setDraftFfThreshold(Number(d.freedomFighterThreshold));
      if (Number.isFinite(Number(d.salaryExemptionCap))) setDraftSalaryCap(Number(d.salaryExemptionCap));
      if (Number.isFinite(Number(d.rebateInvestmentRate))) {
        const r = Number(d.rebateInvestmentRate);
        setDraftRebateRate(r <= 1 ? Math.round(r * 100) : r);
      }
      if (Number.isFinite(Number(d.rebateMaxCap))) setDraftRebateCap(Number(d.rebateMaxCap));
      if (Number.isFinite(Number(d.minTaxDhakaCtg))) setDraftMinDhaka(Number(d.minTaxDhakaCtg));
      if (Number.isFinite(Number(d.minTaxOtherCity))) setDraftMinOther(Number(d.minTaxOtherCity));
      if (Number.isFinite(Number(d.minTaxOutsideCity))) setDraftMinOutside(Number(d.minTaxOutsideCity));
      if (Array.isArray(d.bracketsAboveThreshold) && d.bracketsAboveThreshold.length > 0) {
        setDraftBracketsJson(JSON.stringify(d.bracketsAboveThreshold, null, 2));
      }
      if (d.summaryBn) setDraftSummaryBn(String(d.summaryBn));
      if (Array.isArray(d.missingOrUnverifiedNotes)) {
        setDraftNotes(d.missingOrUnverifiedNotes.map(String));
      }
      setSroSuccess(
        isBn
          ? 'প্রজ্ঞাপন থেকে খসড়া নিয়ম তৈরি হয়েছে! সেভ করার আগে প্রতিটি অংক সরকারি গেজেটের সাথে যাচাই করুন।'
          : 'Draft rule parsed from SRO text! Verify every value against the official gazette before saving.'
      );
    } catch (err: any) {
      setSroError(err?.message || (isBn ? 'প্রজ্ঞাপন পার্স করা যায়নি।' : 'Could not parse SRO text.'));
    } finally {
      setSroParsing(false);
    }
  };

  const handleSaveRuleUpdate = async () => {
    setSroError(null);
    setSroSuccess(null);
    let parsedBrackets: any[];
    try {
      parsedBrackets = JSON.parse(draftBracketsJson);
      if (!Array.isArray(parsedBrackets) || parsedBrackets.length < 1) {
        throw new Error('Brackets must be a non-empty JSON array.');
      }
    } catch {
      setSroError(
        isBn ? 'স্ল্যাব JSON ফরম্যাট সঠিক নয়।' : 'Invalid JSON format for slab brackets.'
      );
      return;
    }

    setSavingRule(true);
    try {
      const payload = {
        year: draftYear.trim(),
        incomeYear: draftIncomeYear.trim(),
        sroRef: draftSroRef.trim(),
        effectiveDate: draftEffectiveDate.trim(),
        summaryBn: draftSummaryBn.trim() || `আপডেটেড প্রজ্ঞাপন নিয়ম (${draftYear.trim()})`,
        thresholds: {
          general: { amount: Number(draftGeneralThreshold) },
          female_senior: { amount: Number(draftFemaleThreshold) },
          disabled_third: { amount: Number(draftDisabledThreshold) },
          freedom_fighter: { amount: Number(draftFfThreshold) }
        },
        minimumTax: {
          dhaka_ctg: { amount: Number(draftMinDhaka) },
          other_city: { amount: Number(draftMinOther) },
          outside_city: { amount: Number(draftMinOutside) }
        },
        salaryExemption: {
          mode: 'one_third_cap',
          fraction: 1 / 3,
          capAmount: Number(draftSalaryCap)
        },
        investmentRebate: {
          mode: 'ita2023',
          taxableIncomeRate: 0.03,
          investmentRate: Number(draftRebateRate) / 100,
          maxRebateCap: Number(draftRebateCap),
          labelBn: `সর্বনিম্ন: করযোগ্য আয়ের ৩%, বিনিয়োগের ${draftRebateRate}%, অথবা ৳${Number(draftRebateCap).toLocaleString('en-US')}`,
          labelEn: `Lowest of: 3% taxable income, ${draftRebateRate}% investment, or ৳${Number(draftRebateCap).toLocaleString('en-US')}`
        },
        bracketsAboveThreshold: parsedBrackets
      };

      const res = await fetch('/api/tax/rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Failed to save rule');
      }
      await loadRules();
      setSelectedYear(draftYear.trim());
      setSroSuccess(
        isBn
          ? `করবর্ষ ${draftYear.trim()}-এর নতুন আইন/প্রজ্ঞাপন সেভ হয়েছে এবং ক্যালকুলেটর তাৎক্ষণিকভাবে আপডেট হয়েছে।`
          : `Saved rule update for AY ${draftYear.trim()}. Calculations updated immediately.`
      );
    } catch (err: any) {
      setSroError(err?.message || (isBn ? 'নিয়ম সেভ করা যায়নি।' : 'Could not save tax rule.'));
    } finally {
      setSavingRule(false);
    }
  };

  const handleResetCustomRule = async (year: string) => {
    try {
      await fetch(`/api/tax/rules/${encodeURIComponent(year)}`, { method: 'DELETE' });
      await loadRules();
    } catch {
      // Ignore
    }
  };

  const componentFields: Array<{ key: keyof SalaryStatementComponents; labelBn: string; labelEn: string; hintBn: string; hintEn: string }> = [
    { key: 'basicSalary', labelBn: 'মূল বেতন (Basic Salary)', labelEn: 'Basic Salary', hintBn: 'বার্ষিক মোট', hintEn: 'Annual total' },
    { key: 'houseRentAllowance', labelBn: 'বাড়িভাড়া ভাতা (House Rent)', labelEn: 'House Rent Allowance', hintBn: 'HRA', hintEn: 'HRA' },
    { key: 'medicalAllowance', labelBn: 'চিকিৎসা ভাতা (Medical)', labelEn: 'Medical Allowance', hintBn: 'বার্ষিক', hintEn: 'Annual' },
    { key: 'conveyanceAllowance', labelBn: 'যাতায়াত ভাতা (Conveyance)', labelEn: 'Conveyance Allowance', hintBn: 'বার্ষিক', hintEn: 'Annual' },
    { key: 'festivalBonus', labelBn: 'উৎসব বোনাস (Eid/Puja)', labelEn: 'Festival Bonus', hintBn: 'সকল উৎসব', hintEn: 'All festivals' },
    { key: 'performanceBonus', labelBn: 'পারফরম্যান্স / বার্ষিক বোনাস', labelEn: 'Performance / Annual Bonus', hintBn: 'ইনসেনটিভসহ', hintEn: 'Incl. incentives' },
    { key: 'overtime', labelBn: 'ওভারটাইম (Overtime)', labelEn: 'Overtime', hintBn: 'বার্ষিক', hintEn: 'Annual' },
    { key: 'otherAllowances', labelBn: 'অন্যান্য ভাতা (LFA/মোবাইল/খাদ্য)', labelEn: 'Other Allowances', hintBn: 'করযোগ্য ভাতা', hintEn: 'Taxable cash allowances' },
    { key: 'employerPfContribution', labelBn: 'নিয়োগকর্তার পিএফ (Employer PF)', labelEn: 'Employer PF Contribution', hintBn: 'আয়ে যোগ + রেয়াতে যোগ', hintEn: 'Taxable + rebate eligible' },
    { key: 'employeePfContribution', labelBn: 'কর্মীর পিএফ (Employee PF)', labelEn: 'Employee PF Contribution', hintBn: 'শুধু রেয়াতে যোগ হবে', hintEn: 'Rebate only (not double gross)' },
    { key: 'eligibleInvestment', labelBn: 'বিনিয়োগ (DPS/সঞ্চয়পত্র/বীমা)', labelEn: 'Eligible Investments', hintBn: 'পিএফ বাদে', hintEn: 'Excl. PF' },
    { key: 'tdsDeducted', labelBn: 'উৎসে কর্তিত কর (TDS)', labelEn: 'TDS Already Deducted', hintBn: 'বেতন থেকে কর্তিত', hintEn: 'Tax credit' }
  ];

  return (
    <div id="salary-statement-tax-analyzer" className="space-y-6">
      {/* Hero / Upload Header */}
      <div className="rounded-3xl border border-emerald-500/20 bg-gradient-to-br from-emerald-500/5 via-white to-slate-50 dark:from-emerald-950/30 dark:via-slate-900 dark:to-slate-950 p-5 sm:p-7 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-5">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-full px-3 py-1 mb-2">
              <Sparkles size={13} />
              <span>
                {isBn
                  ? 'Word · PDF · ছবি থেকে সরাসরি মোট কর নির্ণয়'
                  : 'Instant Tax from Word · PDF · Image Salary Statement'}
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white">
              {isBn
                ? 'স্যালারি স্টেটমেন্ট আপলোড ও অর্থবছরভিত্তিক আয়কর নির্ণয়'
                : 'Salary Statement Upload & Year-Wise Income Tax Analyzer'}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 max-w-3xl">
              {isBn
                ? 'আপনার বেতনের বিবরণী (.docx, .doc, .pdf, .png, .jpg) আপলোড করলে স্বয়ংক্রিয়ভাবে প্রতিটি ভাতা, বোনাস, পিএফ ও টিডিএস তুলে বর্তমান অথবা সাবেক যেকোনো অর্থবছরের আইন অনুযায়ী মোট কর ও বিস্তারিত গাইড তৈরি করে।'
                : 'Upload your salary statement (.docx, .doc, .pdf, .png, .jpg) to extract allowances, bonuses, PF, and TDS automatically, compute total tax under current or historical Bangladesh tax laws, and review the full legal guide.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowSroModal(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white text-xs font-bold hover:opacity-90 transition cursor-pointer"
            >
              <RefreshCw size={14} />
              <span>{isBn ? 'নতুন আইন / SRO আপডেট' : 'Update Law / SRO'}</span>
            </button>
            <button
              type="button"
              onClick={loadSampleStatement}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-700 transition cursor-pointer"
            >
              <FileSpreadsheet size={14} />
              <span>{isBn ? 'নমুনা স্টেটমেন্ট দেখুন' : 'Try Sample'}</span>
            </button>
          </div>
        </div>

        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const f = e.dataTransfer.files?.[0];
            if (f) handleFileUpload(f);
          }}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`relative rounded-2xl border-2 border-dashed p-6 sm:p-8 text-center transition cursor-pointer ${
            isDragging
              ? 'border-emerald-500 bg-emerald-500/10'
              : 'border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900/60 hover:border-emerald-500/70'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFileUpload(f);
              e.target.value = '';
            }}
          />
          {analyzing ? (
            <div className="flex flex-col items-center gap-3 py-2">
              <Loader2 className="animate-spin text-emerald-600" size={34} />
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {isBn
                  ? 'স্যালারি স্টেটমেন্ট পড়া ও করের তথ্য বিশ্লেষণ করা হচ্ছে...'
                  : 'Reading salary statement and extracting tax components...'}
              </p>
              <p className="text-xs text-slate-500">
                {isBn ? 'Word / PDF / Image সিকিউর সার্ভার প্রসেসিং চলছে' : 'Secure server-side extraction in progress'}
              </p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2.5">
              <div className="flex items-center justify-center gap-2 text-emerald-600 dark:text-emerald-400">
                <Upload size={26} />
                <FileText size={20} className="opacity-70" />
                <ImageIcon size={20} className="opacity-70" />
              </div>
              <p className="text-sm sm:text-base font-bold text-slate-800 dark:text-slate-100">
                {isBn
                  ? 'স্যালারি স্টেটমেন্ট এখানে ড্র্যাগ করুন অথবা ক্লিক করে ফাইল নির্বাচন করুন'
                  : 'Drag & drop your salary statement here, or click to select a file'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isBn
                  ? 'সমর্থিত ফরম্যাট: Word (.docx, .doc), PDF (.pdf), ছবি (.png, .jpg, .webp) · সর্বোচ্চ ১০ এমবি'
                  : 'Supported formats: Word (.docx, .doc), PDF (.pdf), Image (.png, .jpg, .webp) · Max 10 MB'}
              </p>
            </div>
          )}
        </div>

        {/* Feedback Banners */}
        {uploadError && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 p-3.5 text-sm text-rose-800 dark:text-rose-200">
            <AlertTriangle size={18} className="shrink-0 mt-0.5" />
            <span>{uploadError}</span>
          </div>
        )}
        {uploadSuccess && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/30 p-3.5 text-sm text-emerald-800 dark:text-emerald-200">
            <CheckCircle2 size={18} className="shrink-0 mt-0.5" />
            <span>{uploadSuccess}</span>
          </div>
        )}
        {extractedMeta?.isMonthlyOnly && (
          <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 p-3.5 text-sm text-amber-900 dark:text-amber-200">
            <div className="flex items-start gap-2">
              <AlertTriangle size={18} className="shrink-0 mt-0.5" />
              <span>
                {isBn
                  ? 'আপলোডকৃত ফাইলটি এক মাসের পে-স্লিপ মনে হচ্ছে। বার্ষিক মোট কর বের করতে মাসিক অংকগুলোকে ১২ দিয়ে গুণ করবেন?'
                  : 'This appears to be a single-month payslip. Multiply monthly salary/TDS by 12 to compute annual tax?'}
              </span>
            </div>
            <button
              type="button"
              onClick={applyMonthlyToAnnual}
              className="shrink-0 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700 cursor-pointer"
            >
              {isBn ? '× ১২ বার্ষিক করুন' : 'Annualize × 12'}
            </button>
          </div>
        )}
      </div>

      {/* Assessment Year + Taxpayer Controls Bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <Scale size={18} className="text-emerald-600" />
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
              {isBn ? 'অর্থবছর / করবর্ষ ও করদাতার ধরন নির্বাচন' : 'Select Assessment Year & Taxpayer Profile'}
            </h3>
            {rulesLoading && <Loader2 size={14} className="animate-spin text-slate-400" />}
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {isBn
              ? `সক্রিয় আইন: ${activeRule.actRefBn}`
              : `Active Law: ${activeRule.actRefEn}`}
          </span>
        </div>

        {/* Year Pills */}
        <div className="flex flex-wrap gap-2 mb-4">
          {availableYears.map((yr) => {
            const rule = rulesMap[yr];
            const active = yr === selectedYear;
            return (
              <button
                key={yr}
                type="button"
                onClick={() => setSelectedYear(yr)}
                className={`px-3 py-2 rounded-xl text-xs font-bold border transition cursor-pointer flex items-center gap-1.5 ${
                  active
                    ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-500'
                }`}
              >
                <span>{isBn ? `করবর্ষ ${yr}` : `AY ${yr}`}</span>
                {rule.isCustom && (
                  <span className="rounded bg-amber-400/90 px-1 text-[10px] font-black text-slate-900">
                    SRO
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              {isBn ? 'করদাতার শ্রেণি' : 'Taxpayer Category'}
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as TaxpayerCategory)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
            >
              {(Object.keys(activeRule.thresholds) as TaxpayerCategory[]).map((k) => (
                <option key={k} value={k}>
                  {isBn ? activeRule.thresholds[k].labelBn : activeRule.thresholds[k].labelEn} ({fmtBdt(activeRule.thresholds[k].amount)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              {isBn ? 'অঞ্চল (ন্যূনতম করের জন্য)' : 'Location Zone (Minimum Tax)'}
            </label>
            <select
              value={zone}
              onChange={(e) => setZone(e.target.value as MinimumTaxZone)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white"
            >
              {(Object.keys(activeRule.minimumTax) as MinimumTaxZone[]).map((z) => (
                <option key={z} value={z}>
                  {isBn ? activeRule.minimumTax[z].labelBn : activeRule.minimumTax[z].labelEn}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end pb-1">
            <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isFirstTimeFiler}
                onChange={(e) => setIsFirstTimeFiler(e.target.checked)}
                className="h-4 w-4 accent-emerald-600 rounded"
              />
              <span>
                {isBn
                  ? 'প্রথমবার নতুন করদাতা (প্রযোজ্য হলে ন্যূনতম কর হ্রাস)'
                  : 'First-time new filer (reduced min tax if eligible)'}
              </span>
            </label>
          </div>
        </div>
      </div>

      {/* Main Split: Editable Components + Live Tax Computation Summary */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left: Editable Extracted Fields */}
        <div className="xl:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {isBn ? 'বেতন বিবরণী ও কর্তনের তথ্য (সম্পাদনাযোগ্য)' : 'Salary Statement & Deductions (Editable)'}
              </h3>
              {extractedMeta && (
                <p className="text-xs text-slate-500 mt-0.5">
                  {extractedMeta.taxpayerName && `${extractedMeta.taxpayerName} · `}
                  {extractedMeta.employerName && `${extractedMeta.employerName} · `}
                  {isBn ? 'উৎস:' : 'Source:'} {extractedMeta.sourceFileName}
                  {isSampleMode && (isBn ? ' (নমুনা)' : ' (Demo)')}
                </p>
              )}
            </div>
            {hasLoadedData && (
              <button
                type="button"
                onClick={() => {
                  setComponents(EMPTY_COMPONENTS);
                  setExtractedMeta(null);
                  setHasLoadedData(false);
                  setIsSampleMode(false);
                  setUploadSuccess(null);
                }}
                className="text-xs font-bold text-slate-500 hover:text-rose-600 inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw size={13} />
                <span>{isBn ? 'রিসেট' : 'Reset'}</span>
              </button>
            )}
          </div>

          {extractedMeta?.warnings && extractedMeta.warnings.length > 0 && (
            <div className="mb-4 rounded-xl border border-amber-400/40 bg-amber-50 dark:bg-amber-950/25 p-3 space-y-1">
              {extractedMeta.warnings.map((w, i) => (
                <p key={i} className="text-xs text-amber-900 dark:text-amber-200 flex items-start gap-1.5">
                  <AlertTriangle size={13} className="shrink-0 mt-0.5" />
                  <span>{w}</span>
                </p>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {componentFields.map((f) => (
              <div key={f.key}>
                <label className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                  <span>{isBn ? f.labelBn : f.labelEn}</span>
                  <span className="font-normal text-[11px] text-slate-400">
                    {isBn ? f.hintBn : f.hintEn}
                  </span>
                </label>
                <input
                  type="number"
                  min={0}
                  step={500}
                  value={components[f.key] || ''}
                  placeholder="0"
                  onChange={(e) => handleFieldChange(f.key, e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/80 px-3 py-2 text-sm font-semibold text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
            ))}
          </div>
        </div>

        {/* Right: Sticky Live Tax Result Card */}
        <div className="xl:col-span-5 space-y-4">
          <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-slate-900 to-emerald-950 text-white p-5 sm:p-6 shadow-md">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                {isBn ? `করবর্ষ ${activeRule.year} — চূড়ান্ত করের হিসাব` : `AY ${activeRule.year} — Total Tax Summary`}
              </span>
              <span className="text-[11px] font-bold bg-white/10 px-2.5 py-0.5 rounded-full">
                {isBn ? `কার্যকর হার ${activeComputation.effectiveRate}%` : `Effective ${activeComputation.effectiveRate}%`}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 mb-4">
              <div className="rounded-xl bg-white/10 p-3">
                <p className="text-[11px] text-slate-300">{isBn ? 'মোট বার্ষিক বেতন' : 'Gross Annual Salary'}</p>
                <p className="text-lg font-black mt-0.5">{fmtBdt(activeComputation.grossSalary)}</p>
              </div>
              <div className="rounded-xl bg-white/10 p-3">
                <p className="text-[11px] text-slate-300">{isBn ? 'আইনানুগ অব্যাহতি' : 'Law Exemption'}</p>
                <p className="text-lg font-black text-emerald-300 mt-0.5">-{fmtBdt(activeComputation.exemptionBreakdown.totalExemption)}</p>
              </div>
              <div className="rounded-xl bg-white/10 p-3">
                <p className="text-[11px] text-slate-300">{isBn ? 'মোট করযোগ্য আয়' : 'Taxable Income'}</p>
                <p className="text-lg font-black mt-0.5">{fmtBdt(activeComputation.totalTaxableIncome)}</p>
              </div>
              <div className="rounded-xl bg-white/10 p-3">
                <p className="text-[11px] text-slate-300">{isBn ? 'বিনিয়োগ কর রেয়াত' : 'Investment Rebate'}</p>
                <p className="text-lg font-black text-sky-300 mt-0.5">-{fmtBdt(activeComputation.investmentRebate.amount)}</p>
              </div>
            </div>

            <div className="rounded-xl bg-emerald-500/20 border border-emerald-400/30 p-4 mb-4">
              <div className="flex items-center justify-between text-xs text-emerald-200 mb-1">
                <span>{isBn ? 'মোট প্রদেয় আয়কর (রেয়াত ও ন্যূনতম করসহ)' : 'Net Tax Liability'}</span>
                <span>{fmtBdt(activeComputation.netTaxLiability)}</span>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-200 mb-2 pb-2 border-b border-white/15">
                <span>{isBn ? 'বাদ: উৎসে কর্তিত টিডিএস (TDS Credit)' : 'Less: TDS Already Deducted'}</span>
                <span>-{fmtBdt(activeComputation.tdsDeducted)}</span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-sm font-bold">
                  {activeComputation.balancePayable >= 0
                    ? (isBn ? 'এখন পরিশোধযোগ্য কর' : 'Net Balance Payable')
                    : (isBn ? 'সম্ভাব্য রিফান্ড / অগ্রিম' : 'Estimated Refund')}
                </span>
                <span className="text-2xl font-black text-emerald-300">
                  {fmtBdt(Math.abs(activeComputation.balancePayable))}
                </span>
              </div>
              <p className="text-[11px] text-emerald-100/80 mt-1">
                {isBn
                  ? `আনুমানিক মাসিক টিডিএস রিজার্ভ: ${fmtBdt(activeComputation.monthlyReserve)} / মাস`
                  : `Estimated monthly TDS reserve: ${fmtBdt(activeComputation.monthlyReserve)} / month`}
              </p>
            </div>

            {activeComputation.minimumTaxApplied && (
              <p className="text-[11px] text-amber-200 bg-amber-500/15 rounded-lg px-3 py-1.5 mb-3">
                {isBn
                  ? `ন্যূনতম কর সীমা ${fmtBdt(activeComputation.minimumTaxFloor)} প্রযোজ্য হয়েছে।`
                  : `Minimum tax floor of ${fmtBdt(activeComputation.minimumTaxFloor)} has been applied.`}
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleSaveToHistory}
                disabled={savingHistory}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs px-3 py-2.5 cursor-pointer disabled:opacity-60"
              >
                {savingHistory ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                <span>{isBn ? 'হিস্ট্রিতে সেভ করুন' : 'Save History'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadReport}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs px-3 py-2.5 cursor-pointer"
              >
                <Download size={14} />
                <span>{isBn ? 'রিপোর্ট' : 'Report'}</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs px-3 py-2.5 cursor-pointer"
              >
                <Printer size={14} />
                <span>{isBn ? 'প্রিন্ট' : 'Print'}</span>
              </button>
            </div>
            {saveMessage && (
              <p className="text-xs text-emerald-200 mt-2.5">{saveMessage}</p>
            )}
          </div>

          {/* Slab Breakdown Table */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm overflow-x-auto">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
              {isBn ? `ধাপভিত্তিক করের হিসাব (করবর্ষ ${activeRule.year})` : `Progressive Slab Breakdown (AY ${activeRule.year})`}
            </h4>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="text-left pb-2 pr-2">{isBn ? 'ধাপ' : 'Slab'}</th>
                  <th className="text-right pb-2 px-2">{isBn ? 'আয়' : 'Slice'}</th>
                  <th className="text-right pb-2 px-2">{isBn ? 'হার' : 'Rate'}</th>
                  <th className="text-right pb-2 pl-2">{isBn ? 'কর' : 'Tax'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {activeComputation.slabBreakdown.map((row, idx) => (
                  <tr key={idx}>
                    <td className="py-2 pr-2">
                      <p className="font-semibold text-slate-800 dark:text-slate-100">{isBn ? row.labelBn : row.labelEn}</p>
                      <p className="text-[10px] text-slate-400">{row.rangeText}</p>
                    </td>
                    <td className="py-2 px-2 text-right tabular-nums text-slate-700 dark:text-slate-300">{fmtBdt(row.slice)}</td>
                    <td className="py-2 px-2 text-right tabular-nums font-bold text-slate-700 dark:text-slate-300">{Math.round(row.rate * 100)}%</td>
                    <td className="py-2 pl-2 text-right tabular-nums font-bold text-emerald-700 dark:text-emerald-400">{fmtBdt(row.tax)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 dark:border-slate-700 font-bold">
                  <td colSpan={3} className="pt-2 text-slate-800 dark:text-white">{isBn ? 'রেয়াতপূর্ব মোট কর' : 'Gross Slab Tax'}</td>
                  <td className="pt-2 text-right tabular-nums text-slate-900 dark:text-white">{fmtBdt(activeComputation.grossTax)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>

      {/* Year-Specific Calculation Guide */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <BookOpen size={18} className="text-emerald-600" />
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {isBn
                ? `অর্থবছর অনুযায়ী কর নির্ণয়ের গাইড — ${activeRule.labelBn}`
                : `Year-Wise Tax Computation Guide — ${activeRule.labelEn}`}
            </h3>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
            <ShieldCheck size={13} className="text-emerald-600" />
            <span>{activeRule.sroRef || activeRule.actRefEn}</span>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-4 border border-slate-200/70 dark:border-slate-700/70">
            <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400 mb-1">
              {isBn ? '১. বেতন অব্যাহতি সূত্র (Salary Exemption)' : '1. Salary Exemption Formula'}
            </p>
            <p className="text-sm text-slate-700 dark:text-slate-200">
              {isBn ? activeRule.salaryExemption.labelBn : activeRule.salaryExemption.labelEn}
            </p>
            <p className="text-xs text-slate-500 mt-1.5">
              {isBn ? activeComputation.exemptionBreakdown.formulaTextBn : activeComputation.exemptionBreakdown.formulaTextEn}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-4 border border-slate-200/70 dark:border-slate-700/70">
            <p className="text-xs font-bold text-sky-700 dark:text-sky-400 mb-1">
              {isBn ? '২. বিনিয়োগ কর রেয়াত সূত্র (Investment Rebate)' : '2. Investment Tax Rebate Formula'}
            </p>
            <p className="text-sm text-slate-700 dark:text-slate-200">
              {isBn ? activeRule.investmentRebate.labelBn : activeRule.investmentRebate.labelEn}
            </p>
            <p className="text-xs text-slate-500 mt-1.5">
              {isBn ? activeComputation.investmentRebate.capReasonBn : activeComputation.investmentRebate.capReasonEn}
            </p>
          </div>
        </div>

        <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-200">
          {(isBn ? activeRule.guideHighlightsBn : activeRule.guideHighlightsEn).map((item, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <CheckCircle2 size={15} className="text-emerald-600 shrink-0 mt-1" />
              <span>{item}</span>
            </li>
          ))}
        </ul>

        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-4 pt-3 border-t border-slate-200 dark:border-slate-800">
          {isBn
            ? `সর্বশেষ হালনাগাদ: ${activeRule.lastUpdated} · নতুন অর্থ আইন বা এনবিআর প্রজ্ঞাপন (SRO) প্রকাশের সাথে সাথে উপরের "নতুন আইন / SRO আপডেট" বাটন ব্যবহার করে হিসাব তাৎক্ষণিক আপডেট করা যায়।`
            : `Last updated: ${activeRule.lastUpdated} · Update calculations immediately whenever a new Finance Act or NBR SRO is published using the "Update Law / SRO" button above.`}
        </p>
      </div>

      {/* Historical Law Comparison Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-sm overflow-x-auto">
        <div className="flex items-center gap-2 mb-3">
          <History size={18} className="text-emerald-600" />
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            {isBn
              ? 'সাবেক বছরগুলোর আইনের সাথে তুলনা (একই বেতন বিবরণী)'
              : 'Historical Tax Law Comparison (Same Salary Statement)'}
          </h3>
        </div>
        <p className="text-xs text-slate-500 mb-4">
          {isBn
            ? 'যেকোনো সারিতে ক্লিক করলে ওই অর্থবছরের সম্পূর্ণ হিসাব ও গাইড উপরে চালু হবে।'
            : 'Click any row to switch to that assessment year’s full computation and legal guide.'}
        </p>
        <table className="w-full text-xs sm:text-sm min-w-[680px]">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 text-left">
              <th className="pb-2.5 pr-3">{isBn ? 'করবর্ষ / আইন' : 'Assessment Year / Law'}</th>
              <th className="pb-2.5 px-2 text-right">{isBn ? 'করমুক্ত সীমা' : 'Threshold'}</th>
              <th className="pb-2.5 px-2 text-right">{isBn ? 'বেতন অব্যাহতি' : 'Exemption'}</th>
              <th className="pb-2.5 px-2 text-right">{isBn ? 'করযোগ্য আয়' : 'Taxable'}</th>
              <th className="pb-2.5 px-2 text-right">{isBn ? 'রেয়াত' : 'Rebate'}</th>
              <th className="pb-2.5 pl-2 text-right">{isBn ? 'মোট প্রদেয় কর' : 'Net Tax'}</th>
              <th className="pb-2.5 pl-2 text-right">{isBn ? 'অবস্থা' : 'Action'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {historicalComparisons.map(({ rule, res }) => {
              const active = rule.year === selectedYear;
              return (
                <tr
                  key={rule.year}
                  onClick={() => setSelectedYear(rule.year)}
                  className={`cursor-pointer transition ${
                    active
                      ? 'bg-emerald-50/90 dark:bg-emerald-950/35'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <td className="py-3 pr-3">
                    <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <span>{isBn ? rule.labelBn : rule.labelEn}</span>
                      {rule.isCustom && (
                        <span className="text-[10px] rounded bg-amber-400/90 px-1.5 py-0.5 font-black text-slate-900">
                          SRO
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500">{rule.rateSummary}</div>
                  </td>
                  <td className="py-3 px-2 text-right tabular-nums">{fmtBdt(res.zeroThreshold)}</td>
                  <td className="py-3 px-2 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                    -{fmtBdt(res.exemptionBreakdown.totalExemption)}
                  </td>
                  <td className="py-3 px-2 text-right tabular-nums">{fmtBdt(res.totalTaxableIncome)}</td>
                  <td className="py-3 px-2 text-right tabular-nums text-sky-700 dark:text-sky-400">
                    -{fmtBdt(res.investmentRebate.amount)}
                  </td>
                  <td className="py-3 pl-2 text-right tabular-nums font-black text-slate-900 dark:text-white">
                    {fmtBdt(res.netTaxLiability)}
                  </td>
                  <td className="py-3 pl-2 text-right">
                    {rule.isCustom ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleResetCustomRule(rule.year);
                        }}
                        className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                      >
                        {isBn ? 'ডিফল্টে ফিরুন' : 'Revert'}
                      </button>
                    ) : (
                      <span className="text-[11px] font-bold text-emerald-600">
                        {active ? (isBn ? 'সক্রিয়' : 'Active') : (isBn ? 'দেখুন' : 'View')}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Custom Rule Versions Indicator */}
      {ruleVersions.length > 0 && (
        <div className="rounded-xl border border-amber-400/30 bg-amber-50/70 dark:bg-amber-950/20 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
          <span>
            {isBn
              ? `কাস্টম / আপডেটেড প্রজ্ঞাপন সক্রিয়: ${ruleVersions.map((v) => v.year).join(', ')}`
              : `Active custom SRO rule overrides: ${ruleVersions.map((v) => v.year).join(', ')}`}
          </span>
          <button
            type="button"
            onClick={() => setShowSroModal(true)}
            className="font-bold underline cursor-pointer"
          >
            {isBn ? 'ব্যবস্থাপনা করুন' : 'Manage Updates'}
          </button>
        </div>
      )}

      {/* Modal: Dynamic New Law / NBR SRO Auto-Updater */}
      {showSroModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h3 className="text-lg font-black text-slate-900 dark:text-white">
                  {isBn
                    ? 'নতুন অর্থ আইন বা এনবিআর প্রজ্ঞাপন (SRO) আপডেট'
                    : 'Update Rules from New Finance Act / NBR SRO'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isBn
                    ? 'অফিশিয়াল প্রজ্ঞাপনের টেক্সট পেস্ট করে খসড়া তৈরি করুন — যাচাই করে সেভ করলেই সকল হিসাব স্বয়ংক্রিয়ভাবে আপডেট হয়ে যাবে।'
                    : 'Paste official NBR SRO text to draft structured parameters. Review every number before saving — saved rules update all calculations live.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSroModal(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Step 1: Paste Official SRO text */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-4 mb-5">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                {isBn
                  ? 'ধাপ ১: অর্থ আইন / এসআরও / এনবিআর সার্কুলার টেক্সট পেস্ট করুন (ঐচ্ছিক এআই পার্সার)'
                  : 'Step 1: Paste Official Finance Act / NBR SRO Text (Optional AI Parser)'}
              </label>
              <textarea
                rows={4}
                value={sroRawText}
                onChange={(e) => setSroRawText(e.target.value)}
                placeholder={
                  isBn
                    ? 'উদাহরণ: অর্থ আইন ২০২৭ অনুযায়ী সাধারণ করদাতার করমুক্ত আয়সীমা ৳৪,৫০,০০০; পরবর্তী ৳৩ লাখে ১০%...'
                    : 'e.g. Finance Act 2027 raises general tax-free threshold to Tk 4,50,000; next Tk 3L at 10%...'
                }
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 text-xs text-slate-900 dark:text-white"
              />
              <div className="flex justify-end mt-2">
                <button
                  type="button"
                  onClick={handleParseSro}
                  disabled={sroParsing || sroRawText.trim().length < 20}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
                >
                  {sroParsing ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                  <span>{isBn ? 'প্রজ্ঞাপন থেকে খসড়া তৈরি করুন' : 'Draft Rule from Text'}</span>
                </button>
              </div>
            </div>

            {sroError && (
              <div className="mb-4 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-400/30 p-3 text-xs text-rose-800 dark:text-rose-200">
                {sroError}
              </div>
            )}
            {sroSuccess && (
              <div className="mb-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-400/30 p-3 text-xs text-emerald-800 dark:text-emerald-200">
                {sroSuccess}
              </div>
            )}
            {draftNotes.length > 0 && (
              <div className="mb-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-400/40 p-3 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                <p className="font-bold">{isBn ? 'গেজেটের সাথে যাচাইযোগ্য:' : 'Verify against official gazette:'}</p>
                {draftNotes.map((n, i) => (
                  <p key={i}>• {n}</p>
                ))}
              </div>
            )}

            {/* Step 2: Review & Edit Parameters */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-4 text-xs">
              <div>
                <label className="block font-bold mb-1">{isBn ? 'করবর্ষ (YYYY-YY)' : 'Assessment Year'}</label>
                <input
                  value={draftYear}
                  onChange={(e) => setDraftYear(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">{isBn ? 'আয়বর্ষ' : 'Income Year'}</label>
                <input
                  value={draftIncomeYear}
                  onChange={(e) => setDraftIncomeYear(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">{isBn ? 'কার্যকর তারিখ' : 'Effective Date'}</label>
                <input
                  value={draftEffectiveDate}
                  onChange={(e) => setDraftEffectiveDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                />
              </div>
              <div className="col-span-2 sm:col-span-3">
                <label className="block font-bold mb-1">{isBn ? 'প্রজ্ঞাপন / SRO / আইন সূত্র' : 'SRO / Finance Act Ref'}</label>
                <input
                  value={draftSroRef}
                  onChange={(e) => setDraftSroRef(e.target.value)}
                  placeholder="S.R.O. No. ..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">{isBn ? 'সাধারণ সীমা' : 'General Threshold'}</label>
                <input
                  type="number"
                  value={draftGeneralThreshold}
                  onChange={(e) => setDraftGeneralThreshold(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">{isBn ? 'নারী / ৬৫+ সীমা' : 'Female / 65+'}</label>
                <input
                  type="number"
                  value={draftFemaleThreshold}
                  onChange={(e) => setDraftFemaleThreshold(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">{isBn ? 'বেতন অব্যাহতি সীমা' : 'Salary Exempt Cap'}</label>
                <input
                  type="number"
                  value={draftSalaryCap}
                  onChange={(e) => setDraftSalaryCap(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">{isBn ? 'রেয়াত হার (%)' : 'Rebate Rate (%)'}</label>
                <input
                  type="number"
                  value={draftRebateRate}
                  onChange={(e) => setDraftRebateRate(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">{isBn ? 'সর্বোচ্চ রেয়াত সীমা' : 'Rebate Max Cap'}</label>
                <input
                  type="number"
                  value={draftRebateCap}
                  onChange={(e) => setDraftRebateCap(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">{isBn ? 'ন্যূনতম কর (ঢাকা/চট্ট)' : 'Min Tax (Dhaka/Ctg)'}</label>
                <input
                  type="number"
                  value={draftMinDhaka}
                  onChange={(e) => setDraftMinDhaka(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5"
                />
              </div>
            </div>

            <div className="mb-4 text-xs">
              <label className="block font-bold mb-1">
                {isBn ? 'প্রগতিশীল স্ল্যাব JSON (করমুক্ত সীমার উপরে)' : 'Progressive Slabs JSON (above threshold)'}
              </label>
              <textarea
                rows={5}
                value={draftBracketsJson}
                onChange={(e) => setDraftBracketsJson(e.target.value)}
                className="w-full font-mono text-[11px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSroModal(false)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-bold cursor-pointer"
              >
                {isBn ? 'বন্ধ করুন' : 'Close'}
              </button>
              <button
                type="button"
                onClick={handleSaveRuleUpdate}
                disabled={savingRule}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-60"
              >
                {savingRule ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                <span>{isBn ? 'সেভ ও লাইভ আপডেট করুন' : 'Save & Apply Live'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
