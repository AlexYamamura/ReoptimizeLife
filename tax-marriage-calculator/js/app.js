// Reoptimize Life — Tax & Marriage Calculator (website)
// Client-only calculator. No backend call; inputs persist in localStorage.
// Mirrors the Financial Freedom Calculator / Roth Conversion Ladder input and tax conventions.

(function () {
  // ---- 2026 Federal Tax Brackets (IRS Rev. Proc. 2025-32) ----
  // Brackets apply to taxable income (after standard deduction).
  const FED_BRACKETS_2026 = {
    single: [
      { rate: 0.10, min: 0, max: 12400 },
      { rate: 0.12, min: 12400, max: 50400 },
      { rate: 0.22, min: 50400, max: 105700 },
      { rate: 0.24, min: 105700, max: 201775 },
      { rate: 0.32, min: 201775, max: 256225 },
      { rate: 0.35, min: 256225, max: 640600 },
      { rate: 0.37, min: 640600, max: Infinity },
    ],
    mfj: [
      { rate: 0.10, min: 0, max: 24800 },
      { rate: 0.12, min: 24800, max: 100800 },
      { rate: 0.22, min: 100800, max: 211400 },
      { rate: 0.24, min: 211400, max: 403550 },
      { rate: 0.32, min: 403550, max: 512450 },
      { rate: 0.35, min: 512450, max: 768700 },
      { rate: 0.37, min: 768700, max: Infinity },
    ],
  };
  // Married filing separately: one-half of MFJ bracket widths (matches the 2026 single-width structure).
  FED_BRACKETS_2026.mfs = FED_BRACKETS_2026.mfj.map((b) => ({
    rate: b.rate,
    min: b.min / 2,
    max: b.max === Infinity ? Infinity : b.max / 2,
  }));
  const FED_STANDARD_DEDUCTION_2026 = { single: 16100, mfj: 32200, mfs: 16100 };

  // ---- Approximate state income tax rates (flat, for estimation only) ----
  // Applied to federal-style taxable income. States with no income tax are 0.
  const STATE_TAX_RATES = {
    AL: 0.05, AK: 0.00, AZ: 0.025, AR: 0.047, CA: 0.093, CO: 0.044, CT: 0.06, DE: 0.055,
    FL: 0.00, GA: 0.054, HI: 0.08, ID: 0.058, IL: 0.0495, IN: 0.03, IA: 0.055, KS: 0.052,
    KY: 0.05, LA: 0.0425, ME: 0.0715, MD: 0.0575, MA: 0.05, MI: 0.0425, MN: 0.068, MS: 0.04,
    MO: 0.048, MT: 0.067, NE: 0.0584, NV: 0.00, NH: 0.00, NJ: 0.0637, NM: 0.047, NY: 0.0645,
    NC: 0.045, ND: 0.025, OH: 0.0375, OK: 0.045, OR: 0.0875, PA: 0.0307, RI: 0.0475, SC: 0.06,
    SD: 0.00, TN: 0.00, TX: 0.00, UT: 0.0465, VT: 0.075, VA: 0.054, WA: 0.00, WV: 0.05,
    WI: 0.053, WY: 0.00, DC: 0.085,
  };

  // ---- Payroll tax constants (approximate 2026) ----
  const SS_WAGE_BASE = 176100;       // per worker, per year
  const SS_RATE = 0.062;
  const MEDICARE_RATE = 0.0145;      // no wage cap
  const ADDL_MEDICARE_RATE = 0.009;  // 0.9% above threshold
  const ADDL_MEDICARE_THRESHOLD = { single: 200000, mfs: 125000, mfj: 250000 };

  const TAX_YEAR = 2026;
  const STORAGE_KEY = 'tax_marriage_calculator.inputs.v1';

  // ---- Field descriptors ----
  const FIELDS = [
    { key: 'personAIncome', label: 'Person A income', min: 0, suffix: '$', default: 80000 },
    { key: 'personARetirement', label: 'Person A retirement (pre-tax)', min: 0, suffix: '$', default: 6000 },
    { key: 'personAHsa', label: 'Person A HSA (pre-tax)', min: 0, suffix: '$', default: 2000 },
    { key: 'personAOtherPretax', label: 'Person A other pre-tax deductions', min: 0, suffix: '$', default: 0 },
    { key: 'personBIncome', label: 'Person B income', min: 0, suffix: '$', default: 50000 },
    { key: 'personBRetirement', label: 'Person B retirement (pre-tax)', min: 0, suffix: '$', default: 3000 },
    { key: 'personBHsa', label: 'Person B HSA (pre-tax)', min: 0, suffix: '$', default: 0 },
    { key: 'personBOtherPretax', label: 'Person B other pre-tax deductions', min: 0, suffix: '$', default: 0 },
    { key: 'state', label: 'State of residence', type: 'select', default: 'CA' },
    { key: 'focusScenario', label: 'Scenario to highlight', type: 'select', default: 'mfj' },
    { key: 'deductionType', label: 'Deduction method', type: 'select', default: 'standard' },
    { key: 'itemizedDeduction', label: 'Itemized deduction amount', min: 0, suffix: '$', default: 0 },
    { key: 'credits', label: 'Tax credits (household total)', min: 0, suffix: '$', default: 0 },
    { key: 'additionalIncome', label: 'Additional taxable income (household)', min: 0, suffix: '$', default: 0 },
  ];

  const SCENARIO_KEYS = ['singleA', 'twoSingle', 'mfj', 'mfs'];

  // ---- DOM refs ----
  const $ = (sel) => document.querySelector(sel);
  const form = $('#tmc-form');
  const calcBtn = $('#tmc-calc-btn');
  const resetBtn = $('#tmc-reset-btn');
  const errorsBox = $('#tmc-errors');
  const errorList = $('#tmc-error-list');
  const resultsBox = $('#tmc-results');

  const RES = {
    takeHomeA: $('#tmc-res-takeHomeA'),
    takeHomeB: $('#tmc-res-takeHomeB'),
    takeHomeUnmarried: $('#tmc-res-takeHomeUnmarried'),
    takeHomeMfj: $('#tmc-res-takeHomeMfj'),
    totalTax: $('#tmc-res-totalTax'),
    marriageDelta: $('#tmc-res-marriageDelta'),
    monthly: $('#tmc-res-monthly'),
    scenarioTable: $('#tmcScenarioTableBody'),
    distributionTable: $('#tmcDistributionTableBody'),
    bracketBarsSingle: $('#tmcBracketBarsSingle'),
    bracketBarsMfj: $('#tmcBracketBarsMfj'),
    bracketBarsMfs: $('#tmcBracketBarsMfs'),
    bracketInfoSingle: $('#tmcBracketInfoSingle'),
    bracketInfoMfj: $('#tmcBracketInfoMfj'),
    bracketInfoMfs: $('#tmcBracketInfoMfs'),
  };

  // State
  let lastResult = null;

  // ---- Helpers ----
  const money = (v) => {
    try { return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(v); } catch (_) { return '$' + String(Math.round(v)); }
  };

  const pct = (v) => {
    try { return new Intl.NumberFormat('en-US', { style: 'percent', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(v); } catch (_) { return String(Math.round(v * 100)) + '%'; }
  };

  const fieldForKey = (key) => FIELDS.find((f) => f.key === key);

  const getInput = (key) => {
    try {
      const el = form && form.elements && form.elements.namedItem ? form.elements.namedItem(key) : null;
      if (!el) return '';
      if (el.type === 'checkbox') return el.checked ? 'true' : 'false';
      return el.value;
    } catch (_) { return ''; }
  };

  const setInputInvalid = (key, invalid) => {
    try { const el = form && form.elements && form.elements.namedItem ? form.elements.namedItem(key) : null; if (el) el.classList.toggle('tmc-invalid', invalid); } catch (_) {}
  };

  const parseInput = (text, field) => {
    try {
      const trimmed = (text || '').trim();
      if (trimmed === '') return field.default;
      if (typeof field.default === 'boolean') return trimmed === 'true';
      if (field.type === 'select') return trimmed;
      const v = parseFloat(trimmed.replace(/,/g, ''));
      if (!Number.isFinite(v) || v < 0) return null;
      if (field.min != null && v < field.min) return null;
      return v;
    } catch (_) { return field.default; }
  };

  const formatInputValue = (el) => {
    try {
      if (!el) return;
      if (el.type === 'number') return;
      const raw = el.value.replace(/,/g, '');
      if (raw === '') return;
      const num = parseFloat(raw);
      if (!Number.isFinite(num) || num < 0) return;
      el.value = num.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
    } catch (_) {}
  };

  // ---- Slider helpers ----
  const getSlider = (key) => {
    try { return form.querySelector('input[type="range"][data-slider-for="' + key + '"]'); } catch (_) { return null; }
  };

  const syncSliderFromInput = (key) => {
    try {
      const slider = getSlider(key);
      if (!slider) return;
      const field = fieldForKey(key);
      const raw = getInput(key);
      const trimmed = (raw || '').trim();
      let v;
      if (trimmed === '') {
        v = field.default;
      } else if (typeof field.default === 'boolean') {
        return; // checkboxes don't have sliders
      } else if (field.type === 'select') {
        return; // selects don't have sliders
      } else {
        v = parseFloat(trimmed.replace(/,/g, ''));
        if (!Number.isFinite(v) || v < 0) return;
      }
      const min = parseFloat(slider.min) || 0;
      const max = parseFloat(slider.max) || 0;
      if (max > 0 && v > max) v = max;
      if (v < min) v = min;
      slider.value = String(v);
      const pct = slider.max > slider.min ? ((slider.value - slider.min) / (slider.max - slider.min) * 100) + '%' : '0%';
      slider.style.setProperty('--fill', pct);
    } catch (_) {}
  };

  const syncInputFromSlider = (key, sliderValue) => {
    try {
      const el = form && form.elements && form.elements.namedItem ? form.elements.namedItem(key) : null;
      if (!el) return;
      el.value = String(sliderValue);
      formatInputValue(el);
      setInputInvalid(key, false);
    } catch (_) {}
  };

  // ---- Tax computation primitives ----
  const computeFederalTax = (taxableIncome, filingStatus) => {
    const brackets = FED_BRACKETS_2026[filingStatus] || FED_BRACKETS_2026.mfj;
    let tax = 0;
    for (const b of brackets) {
      if (taxableIncome <= b.min) break;
      const taxableInBracket = Math.min(taxableIncome, b.max) - b.min;
      if (taxableInBracket > 0) tax += taxableInBracket * b.rate;
    }
    return tax;
  };

  const findBracket = (taxableIncome, filingStatus) => {
    const brackets = FED_BRACKETS_2026[filingStatus] || FED_BRACKETS_2026.mfj;
    for (const b of brackets) {
      if (taxableIncome > b.min && taxableIncome <= b.max) return b;
      if (taxableIncome === 0) return brackets[0];
    }
    return brackets[brackets.length - 1];
  };

  // Human-readable bracket label: "22% ($50,400–$105,700)"
  const bracketLabel = (taxableIncome, filingStatus) => {
    const b = findBracket(taxableIncome, filingStatus);
    const range = b.max === Infinity ? money(b.min) + '+' : money(b.min) + '–' + money(b.max);
    return Math.round(b.rate * 100) + '% ' + range;
  };

  const additionalMedicare = (gross, status) => {
    const threshold = ADDL_MEDICARE_THRESHOLD[status] || ADDL_MEDICARE_THRESHOLD.single;
    return ADDL_MEDICARE_RATE * Math.max(0, gross - threshold);
  };

  // One filer's income-tax side (federal + state + the payroll portions that scale per worker).
  // Credits and the MFJ Additional Medicare threshold are applied by the scenario assembler.
  const filerResult = (gross, pretax, deduction, credit, additionalShare, status, state) => {
    const agi = Math.max(0, gross + additionalShare - pretax);
    const taxable = Math.max(0, agi - deduction);
    const fedTax = computeFederalTax(taxable, status);
    const stateTax = taxable * (STATE_TAX_RATES[state] || 0);
    const ssTax = SS_RATE * Math.min(gross, SS_WAGE_BASE);
    const medicareTax = MEDICARE_RATE * gross;
    const payroll = ssTax + medicareTax + additionalMedicare(gross, status);
    const incomeTaxBase = fedTax + stateTax;
    const creditApplied = Math.min(credit, incomeTaxBase);
    const incomeTax = Math.max(0, incomeTaxBase - creditApplied);
    const totalTax = incomeTax + payroll;
    const takeHome = Math.max(0, gross - totalTax);
    return {
      status, gross, pretax, agi, taxable, deduction,
      fedTax, stateTax, ssTax, medicareTax, payroll,
      creditRequested: credit, creditApplied,
      totalTax, takeHome,
      effectiveRate: gross > 0 ? totalTax / gross : 0,
      marginalRate: findBracket(taxable, status).rate,
    };
  };

  const combineFilers = (rA, rB) => {
    const gross = rA.gross + rB.gross;
    const totalTax = rA.totalTax + rB.totalTax;
    return {
      gross,
      pretax: rA.pretax + rB.pretax,
      taxable: rA.taxable + rB.taxable,
      fedTax: rA.fedTax + rB.fedTax,
      stateTax: rA.stateTax + rB.stateTax,
      payroll: rA.payroll + rB.payroll,
      creditApplied: rA.creditApplied + rB.creditApplied,
      totalTax,
      takeHome: rA.takeHome + rB.takeHome,
      effectiveRate: gross > 0 ? totalTax / gross : 0,
      marginalRate: Math.max(rA.marginalRate, rB.marginalRate),
      filers: [rA, rB],
    };
  };

  const deductionFor = (deductionType, itemized, status) => {
    if (deductionType !== 'itemized') return FED_STANDARD_DEDUCTION_2026[status] || FED_STANDARD_DEDUCTION_2026.single;
    return itemized;
  };

  // ---- Scenario assembly ----
  const buildScenarios = (i) => {
    const state = i.state;
    const deductionType = i.deductionType;
    const itemized = i.itemizedDeduction;
    const credit = i.credits;
    const additional = i.additionalIncome;

    const gA = i.personAIncome;
    const gB = i.personBIncome;
    const totalGross = gA + gB;
    const pA = i.personARetirement + i.personAHsa + i.personAOtherPretax;
    const pB = i.personBRetirement + i.personBHsa + i.personBOtherPretax;
    const totalPretax = pA + pB;

    // Proportional allocation of household-level credits and additional income
    // across the two spouses in separate-return scenarios.
    const shareA = totalGross > 0 ? gA / totalGross : 0.5;
    const creditA = credit * shareA;
    const creditB = credit - creditA;
    const additionalA = additional * shareA;
    const additionalB = additional - additionalA;

    // Itemized deductions are split 50/50 between spouses in separate returns;
    // applied in full on a joint return.
    const deductionItemizedHalf = itemized / 2;

    // ---- Single individual: Person A files single alone (not a household total) ----
    const singleAFiler = filerResult(gA, pA, deductionFor(deductionType, itemized, 'single'), credit, additional, 'single', state);
    const singleA = {
      key: 'singleA',
      label: 'Single individual',
      shortLabel: 'Single individual',
      legal: 'always',
      availabilityNote: 'Always available — individual filer, not a household total',
      gross: singleAFiler.gross,
      pretax: singleAFiler.pretax,
      taxable: singleAFiler.taxable,
      fedTax: singleAFiler.fedTax,
      stateTax: singleAFiler.stateTax,
      payroll: singleAFiler.payroll,
      creditApplied: singleAFiler.creditApplied,
      totalTax: singleAFiler.totalTax,
      takeHome: singleAFiler.takeHome,
      effectiveRate: singleAFiler.effectiveRate,
      marginalRate: singleAFiler.marginalRate,
      deduction: singleAFiler.deduction,
      filers: [singleAFiler],
    };

    // ---- Two unmarried individuals filing separately ----
    const aSingle = filerResult(gA, pA, deductionFor(deductionType, deductionItemizedHalf, 'single'), creditA, additionalA, 'single', state);
    const bSingle = filerResult(gB, pB, deductionFor(deductionType, deductionItemizedHalf, 'single'), creditB, additionalB, 'single', state);
    const twoSingle = combineFilers(aSingle, bSingle);
    twoSingle.key = 'twoSingle';
    twoSingle.label = 'Two unmarried individuals';
    twoSingle.shortLabel = 'Two unmarried';
    twoSingle.legal = 'unmarried';
    twoSingle.availabilityNote = 'Unmarried couples only — each files as single';
    twoSingle.deduction = aSingle.deduction + bSingle.deduction;

    // ---- Married filing jointly ----
    const deductionMfj = deductionFor(deductionType, itemized, 'mfj');
    const mfjFiler = filerResult(totalGross, totalPretax, deductionMfj, credit, additional, 'mfj', state);
    // MFJ Additional Medicare applies to combined wages, not per spouse.
    const mfjPayroll = mfjFiler.ssTax + mfjFiler.medicareTax + additionalMedicare(totalGross, 'mfj');
    const mfjIncomeTaxBase = mfjFiler.fedTax + mfjFiler.stateTax;
    const mfjCreditApplied = Math.min(credit, mfjIncomeTaxBase);
    const mfjIncomeTax = Math.max(0, mfjIncomeTaxBase - mfjCreditApplied);
    const mfjTotalTax = mfjIncomeTax + mfjPayroll;
    const mfjTakeHome = Math.max(0, totalGross - mfjTotalTax);
    const mfj = {
      key: 'mfj',
      label: 'Married filing jointly',
      shortLabel: 'MFJ',
      legal: 'married',
      availabilityNote: 'Married couples only — one joint return',
      gross: totalGross,
      pretax: totalPretax,
      taxable: mfjFiler.taxable,
      fedTax: mfjFiler.fedTax,
      stateTax: mfjFiler.stateTax,
      payroll: mfjPayroll,
      creditApplied: mfjCreditApplied,
      totalTax: mfjTotalTax,
      takeHome: mfjTakeHome,
      effectiveRate: totalGross > 0 ? mfjTotalTax / totalGross : 0,
      marginalRate: mfjFiler.marginalRate,
      deduction: deductionMfj,
      filers: [{ ...mfjFiler, payroll: mfjPayroll, totalTax: mfjTotalTax, takeHome: mfjTakeHome, creditApplied: mfjCreditApplied }],
    };

    // ---- Married filing separately ----
    const aMfs = filerResult(gA, pA, deductionFor(deductionType, deductionItemizedHalf, 'mfs'), creditA, additionalA, 'mfs', state);
    const bMfs = filerResult(gB, pB, deductionFor(deductionType, deductionItemizedHalf, 'mfs'), creditB, additionalB, 'mfs', state);
    const mfs = combineFilers(aMfs, bMfs);
    mfs.key = 'mfs';
    mfs.label = 'Married filing separately';
    mfs.shortLabel = 'MFS';
    mfs.legal = 'married';
    mfs.availabilityNote = 'Married couples only — each files separately';
    mfs.deduction = aMfs.deduction + bMfs.deduction;

    return { singleA, twoSingle, mfj, mfs };
  };

  // ---- Distribution table (impact of income splits) ----
  const distributionRows = (i, scenarios) => {
    const totalGross = i.personAIncome + i.personBIncome;
    const totalPretax = (i.personARetirement + i.personAHsa + i.personAOtherPretax) + (i.personBRetirement + i.personBHsa + i.personBOtherPretax);
    const credit = i.credits;
    const additional = i.additionalIncome;
    const deductionType = i.deductionType;
    const itemized = i.itemizedDeduction;
    const state = i.state;

    const totalsForSplit = (gA, gB) => {
      const pA = totalGross > 0 ? totalPretax * (gA / totalGross) : totalPretax / 2;
      const pB = totalPretax - pA;
      const share = totalGross > 0 ? gA / totalGross : 0.5;
      const creditA = credit * share;
      const creditB = credit - creditA;
      const addA = additional * share;
      const addB = additional - addA;
      const dedHalf = itemized / 2;
      const fA = filerResult(gA, pA, deductionFor(deductionType, dedHalf, 'single'), creditA, addA, 'single', state);
      const fB = filerResult(gB, pB, deductionFor(deductionType, dedHalf, 'single'), creditB, addB, 'single', state);
      const unmarried = combineFilers(fA, fB);
      const mfjFiler = filerResult(totalGross, totalPretax, deductionFor(deductionType, itemized, 'mfj'), credit, additional, 'mfj', state);
      const mfjPayroll = mfjFiler.ssTax + mfjFiler.medicareTax + additionalMedicare(totalGross, 'mfj');
      const mfjIncomeTaxBase = mfjFiler.fedTax + mfjFiler.stateTax;
      const mfjTotalTax = Math.max(0, mfjIncomeTaxBase - Math.min(credit, mfjIncomeTaxBase)) + mfjPayroll;
      return { unmarried: unmarried.totalTax, mfj: mfjTotalTax };
    };

    const rows = [];
    for (const split of [1.0, 0.7, 0.5]) {
      const gA = totalGross * split;
      const gB = totalGross - gA;
      const t = totalsForSplit(gA, gB);
      rows.push({
        splitA: Math.round(split * 100),
        splitB: Math.round((1 - split) * 100),
        gA, gB,
        taxUnmarried: t.unmarried,
        taxMfj: t.mfj,
        savings: t.unmarried - t.mfj,
      });
    }
    return rows;
  };

  const bracketColors = {
    single: ['#dbe7f3', '#c3d6ea', '#abc4e1', '#93b3d8', '#7ba1cf', '#638fc6', '#172B3A'],
    mfj: ['#d8f3dc', '#b7e4c7', '#94d3b2', '#73c2a0', '#52b18e', '#31a07c', '#172B3A'],
    mfs: ['#fdf0d8', '#fbe3bd', '#f8d6a1', '#f5c986', '#f2bc6a', '#eeaf4e', '#b45309'],
  };

  const renderBars = (status, taxableIncome, container) => {
    const brackets = FED_BRACKETS_2026[status] || FED_BRACKETS_2026.mfj;
    const colors = bracketColors[status];

    // Per-status maxX: use the first bracket boundary above taxable income so
    // each chart fills its width with relevant brackets instead of a shared
    // scale dominated by the highest-earning status.
    let maxX = Math.max(taxableIncome * 1.1, 12400);
    for (const b of brackets) {
      if (Number.isFinite(b.max) && b.max > taxableIncome) {
        maxX = b.max;
        break;
      }
    }

    container.innerHTML = '';
    container.style.display = 'flex';
    container.style.flexDirection = 'column';
    container.style.gap = '4px';
    container.style.padding = '4px';
    container.style.height = 'auto';
    container.style.borderRadius = '6px';
    container.style.border = '1px solid var(--rl-line)';

    for (let bi = 0; bi < brackets.length; bi++) {
      const b = brackets[bi];
      const segMax = Math.min(Number.isFinite(b.max) ? b.max : maxX, maxX);
      const segWidth = segMax - b.min;
      if (segWidth <= 0) continue;

      const row = document.createElement('div');
      row.style.display = 'flex';
      row.style.alignItems = 'center';
      row.style.gap = '10px';

      // Left: percent bracket
      const pctLabel = document.createElement('div');
      pctLabel.style.whiteSpace = 'nowrap';
      pctLabel.style.fontSize = '0.68rem';
      pctLabel.style.color = '#6b7a87';
      pctLabel.style.flexShrink = '0';
      pctLabel.style.width = '56px';
      pctLabel.textContent = Math.round(b.rate * 100) + '%';
      row.appendChild(pctLabel);

      // Bar area: width proportional to bracket range on the per-status maxX scale
      const barArea = document.createElement('div');
      barArea.style.flex = '1';
      barArea.style.position = 'relative';
      barArea.style.height = '16px';

      // Room: full bracket range on per-status scale, all left-aligned
      const room = document.createElement('div');
      room.className = 'tmc-bracket-room';
      room.style.position = 'absolute';
      room.style.top = '0';
      room.style.left = '0%';
      room.style.height = '100%';
      room.style.width = (segWidth / maxX * 100) + '%';
      room.style.background = colors[bi % colors.length];
      barArea.appendChild(room);

      // Fill: portion of this bracket filled by taxable income, left-aligned
      let fillAmount = 0;
      if (taxableIncome > b.min) fillAmount = Math.min(taxableIncome, segMax) - b.min;
      const fillPct = segWidth > 0 ? (fillAmount / segWidth) * 100 : 0;
      if (fillPct > 0) {
        const fill = document.createElement('div');
        fill.className = 'tmc-bracket-fill';
        fill.style.position = 'absolute';
        fill.style.top = '0';
        fill.style.left = '0%';
        fill.style.height = '100%';
        fill.style.width = (fillPct / 100) * (segWidth / maxX * 100) + '%';
        fill.style.background = 'rgba(23, 43, 58, 0.85)';
        barArea.appendChild(fill);
      }

      // Marker at taxable income position (only within the bracket it falls in), relative to bar start
      if (taxableIncome > b.min && taxableIncome < segMax) {
        const markerPct = ((taxableIncome - b.min) / segWidth) * 100;
        const marker = document.createElement('div');
        marker.style.position = 'absolute';
        marker.style.top = '-6px';
        marker.style.left = ((markerPct / 100) * (segWidth / maxX * 100)) + '%';
        marker.style.transform = 'translateX(-50%)';
        marker.style.width = '0';
        marker.style.height = '0';
        marker.style.borderLeft = '4px solid transparent';
        marker.style.borderRight = '4px solid transparent';
        marker.style.borderBottom = '8px solid var(--rl-primary)';
        barArea.appendChild(marker);
      }

      row.appendChild(barArea);

      // Right: price range collar
      const priceLabel = document.createElement('div');
      priceLabel.style.whiteSpace = 'nowrap';
      priceLabel.style.fontSize = '0.68rem';
      priceLabel.style.color = '#6b7a87';
      priceLabel.style.flexShrink = '0';
      priceLabel.style.width = '150px';
      priceLabel.style.textAlign = 'right';
      const rangeText = b.max === Infinity ? money(b.min) + '+' : money(b.min) + '–' + money(b.max);
      priceLabel.textContent = rangeText;
      row.appendChild(priceLabel);

      container.appendChild(row);
    }
  };

  // ---- Calculation ----
  const calculate = (raw) => {
    const errors = {};
    const parsed = {};
    for (const f of FIELDS) {
      const v = parseInput(raw[f.key] || '', f);
      if (v === null && (raw[f.key] || '').trim() !== '') {
        errors[f.key] = 'Enter a number';
        continue;
      }
      parsed[f.key] = v;
    }
    if (Object.keys(errors).length > 0) return { ok: false, errors };

    const i = parsed;
    const scenarios = buildScenarios(i);
    const distribution = distributionRows(i, scenarios);

    const comparison = {
      marriageDeltaTax: scenarios.twoSingle.totalTax - scenarios.mfj.totalTax,
      marriageDeltaTakeHome: scenarios.mfj.takeHome - scenarios.twoSingle.takeHome,
    };

    return { ok: true, inputs: i, result: {
      scenarios,
      focus: scenarios[i.focusScenario] || scenarios.mfj,
      comparison,
      distribution,
    } };
  };

  // ---- Rendering ----
  const scenarioRows = (scenarios) => {
    const byKey = {};
    for (const k of SCENARIO_KEYS) byKey[k] = scenarios[k];
    const rows = [
      { label: 'Gross income', fmt: (s) => money(s.gross), color: '#16a34a' },
      { label: 'Pre-tax deductions', fmt: (s) => money(s.pretax) },
      { label: 'Deduction applied', fmt: (s) => money(s.deduction), color: '#dc2626' },
      { label: 'Taxable income', fmt: (s) => money(s.taxable) },
      { label: 'Federal income tax', fmt: (s) => money(s.fedTax) },
      { label: 'State income tax', fmt: (s) => money(s.stateTax) },
      { label: 'Payroll tax (SS + Medicare)', fmt: (s) => money(s.payroll) },
      { label: 'Tax credits applied', fmt: (s) => money(s.creditApplied) },
      { label: 'Total tax', fmt: (s) => money(s.totalTax), bold: true },
      { label: 'Take-home pay', fmt: (s) => money(s.takeHome), bold: true },
      { label: 'Effective tax rate', fmt: (s) => pct(s.effectiveRate) },
      { label: 'Marginal tax rate', fmt: (s) => pct(s.marginalRate) },
      { label: 'Legal availability', fmt: (s) => s.availabilityNote, text: true },
    ];
    const html = rows.map((row) => {
      const cells = SCENARIO_KEYS.map((k) => {
        const s = byKey[k];
        const focusClass = k === 'mfj' ? '' : ''; // focus highlighting handled via table header column
        let value = row.fmt(s);
        if (row.text) {
          return `<td style="font-size:0.82rem; color:var(--rl-ink-soft);">${value}</td>`;
        }
        const tdClass = row.bold ? 'font-weight:700;' : '';
        const tdStyle = row.color ? `color:${row.color};` : '';
        return `<td class="tmc-numeric" style="${tdClass}${tdStyle}">${value}</td>`;
      }).join('');
      return `<tr><th style="text-align:left; font-weight:600; color:var(--rl-ink-soft);">${row.label}</th>${cells}</tr>`;
    }).join('');
    return html;
  };

  const renderResult = (result, inputs) => {
    try {
      if (resultsBox) { resultsBox.hidden = false; resultsBox.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    } catch (_) {}

    const { scenarios, focus, comparison, distribution } = result;

    // Scenario comparison table
    RES.scenarioTable.innerHTML = scenarioRows(scenarios);
    // Highlight the focus column: find header cells and body cells in that column index.
    const focusIndex = SCENARIO_KEYS.indexOf(focus.key);
    try {
      const headerCells = document.querySelectorAll('#tmc-results table.tmc-table thead tr th');
      headerCells.forEach((th, idx) => {
        if (idx === 0) return;
        th.classList.toggle('tmc-col-focus', idx - 1 === focusIndex);
      });
      const bodyRows = document.querySelectorAll('#tmc-results table.tmc-table tbody tr');
      bodyRows.forEach((tr) => {
        const cells = tr.querySelectorAll('td');
        cells.forEach((td, idx) => {
          td.classList.toggle('tmc-col-focus', idx === focusIndex);
        });
      });
    } catch (_) {}

    // Household take-home stats
    const twoSingle = scenarios.twoSingle;
    const mfj = scenarios.mfj;
    try {
      RES.takeHomeA.textContent = money(twoSingle.filers[0].takeHome);
      RES.takeHomeB.textContent = money(twoSingle.filers[1].takeHome);
      RES.takeHomeUnmarried.textContent = money(twoSingle.takeHome);
      RES.takeHomeMfj.textContent = money(mfj.takeHome);
      RES.totalTax.textContent = money(focus.totalTax);

      const delta = comparison.marriageDeltaTax;
      const deltaEl = RES.marriageDelta;
      let deltaText, deltaColor;
      if (delta > 0.01) { deltaText = '+' + money(delta) + ' — marriage bonus'; deltaColor = 'var(--ff-success)'; }
      else if (delta < -0.01) { deltaText = '−' + money(Math.abs(delta)) + ' — marriage penalty'; deltaColor = 'var(--rl-error)'; }
      else { deltaText = '$0 — no marriage penalty or bonus'; deltaColor = 'var(--rl-ink-soft)'; }
      deltaEl.textContent = deltaText;
      deltaEl.style.color = deltaColor;

      RES.monthly.textContent = money(mfj.takeHome / 12.0);
    } catch (err) { console.error('stat render failed:', err); }

    // Bracket visual: per-status scale so each chart fills its width properly.
    try {
      renderBars('single', scenarios.singleA.taxable, RES.bracketBarsSingle);
      renderBars('mfj', scenarios.mfj.taxable, RES.bracketBarsMfj);
      renderBars('mfs', Math.max(scenarios.mfs.filers[0].taxable, scenarios.mfs.filers[1].taxable), RES.bracketBarsMfs);
    } catch (err) { console.error('bracket render failed:', err); }

    // Bracket info: effective income and the bracket each person falls into.
    try {
      const infoSingle = RES.bracketInfoSingle;
      const aFiler = scenarios.singleA.filers[0];
      infoSingle.innerHTML = `<div class="tmc-info-item"><span class="tmc-info-label">Person A income:</span> ${money(aFiler.gross)}</div><div class="tmc-info-item"><span class="tmc-info-label">Bracket:</span> ${bracketLabel(aFiler.taxable, aFiler.status)}</div>`;

      const infoMfj = RES.bracketInfoMfj;
      const mfjFiler = scenarios.mfj.filers[0];
      infoMfj.innerHTML = `<div class="tmc-info-item"><span class="tmc-info-label">Combined income:</span> ${money(mfjFiler.gross)}</div><div class="tmc-info-item"><span class="tmc-info-label">Joint bracket:</span> ${bracketLabel(mfjFiler.taxable, mfjFiler.status)}</div>`;

      const infoMfs = RES.bracketInfoMfs;
      const fA = scenarios.mfs.filers[0];
      const fB = scenarios.mfs.filers[1];
      infoMfs.innerHTML = `<div class="tmc-info-item"><span class="tmc-info-label">Person A:</span> ${money(fA.gross)} — ${bracketLabel(fA.taxable, fA.status)}</div><div class="tmc-info-item"><span class="tmc-info-label">Person B:</span> ${money(fB.gross)} — ${bracketLabel(fB.taxable, fB.status)}</div>`;
    } catch (err) { console.error('bracket info render failed:', err); }

    // Income distribution table
    try {
      const rows = distribution.map((d) => {
        const sign = d.savings > 0.01 ? '+' : d.savings < -0.01 ? '−' : '';
        const color = d.savings > 0.01 ? 'color:var(--ff-success);' : d.savings < -0.01 ? 'color:var(--rl-error);' : 'color:var(--rl-ink-soft);';
        return `<tr>
          <td class="tmc-numeric">${d.splitA}% / ${d.splitB}%</td>
          <td class="tmc-numeric">${money(d.gA)}</td>
          <td class="tmc-numeric">${money(d.gB)}</td>
          <td class="tmc-numeric">${money(d.taxUnmarried)}</td>
          <td class="tmc-numeric">${money(d.taxMfj)}</td>
          <td class="tmc-numeric" style="${color}">${sign}${money(Math.abs(d.savings))}</td>
        </tr>`;
      }).join('');
      RES.distributionTable.innerHTML = rows;
    } catch (err) { console.error('distribution render failed:', err); }
  };

  const renderErrors = (errors) => {
    try {
      errorsBox.hidden = false;
      errorList.innerHTML = '';
      for (const [key, msg] of Object.entries(errors)) {
        setInputInvalid(key, true);
        const li = document.createElement('li');
        const label = fieldForKey(key)?.label ?? key;
        li.textContent = label + ': ' + msg;
        errorList.appendChild(li);
      }
      if (resultsBox) resultsBox.hidden = true;
    } catch (_) {}
  };

  const clearErrors = () => {
    try {
      errorsBox.hidden = true;
      errorList.innerHTML = '';
      for (const f of FIELDS) setInputInvalid(f.key, false);
    } catch (_) {}
  };

  // ---- Persistence ----
  const loadSaved = () => { try { const raw = localStorage.getItem(STORAGE_KEY); if (!raw) return null; return JSON.parse(raw); } catch (_) { return null; } };
  const saveInputs = (inputs) => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(inputs)); } catch (_) {} };

  const hydrate = () => {
    try {
      const saved = loadSaved() || {};
      for (const f of FIELDS) {
        const el = form && form.elements && form.elements.namedItem ? form.elements.namedItem(f.key) : null;
        if (!el) continue;
        const useDefault = saved[f.key] == null || String(saved[f.key]).trim() === '';
        if (el.type === 'select') {
          el.value = useDefault ? String(f.default) : String(saved[f.key]);
        } else {
          el.value = useDefault ? String(f.default) : String(saved[f.key]);
          formatInputValue(el);
          syncSliderFromInput(f.key);
        }
      }
    } catch (_) {}
  };

  const allRaw = () => { const raw = {}; for (const f of FIELDS) raw[f.key] = getInput(f.key); return raw; };

  const doCalculate = () => {
    try {
      clearErrors();
      const out = calculate(allRaw());
      if (!out.ok) { renderErrors(out.errors); return; }
      saveInputs(out.inputs);
      lastResult = out.result;
      renderResult(out.result, out.inputs);
    } catch (err) {
      console.error('doCalculate failed:', err);
      try {
        errorsBox.hidden = false;
        errorList.innerHTML = '<li>Calculation failed: ' + (err && err.message ? err.message : String(err)) + '</li>';
        if (resultsBox) resultsBox.hidden = true;
      } catch (_) {}
    }
  };

  const doReset = () => {
    try {
      for (const f of FIELDS) {
        const el = form && form.elements && form.elements.namedItem ? form.elements.namedItem(f.key) : null;
        if (!el) continue;
        if (el.type === 'select') el.value = String(f.default);
        else { el.value = String(f.default); formatInputValue(el); syncSliderFromInput(f.key); }
      }
      clearErrors();
      if (resultsBox) resultsBox.hidden = true;
      lastResult = null;
      try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
    } catch (_) {}
  };

  // ---- Event wiring ----
  try {
    form.addEventListener('focusin', (e) => {
      try { const el = e.target; if (el && el.matches && el.matches('input[type="text"][inputmode="numeric"]')) el.select(); } catch (_) {}
    });
    form.addEventListener('input', (e) => {
      try {
        if (e.target && e.target.matches && e.target.matches('input[type="range"][data-slider-for]')) {
          const pct = e.target.max > e.target.min
            ? ((e.target.value - e.target.min) / (e.target.max - e.target.min) * 100) + '%'
            : '0%';
          e.target.style.setProperty('--fill', pct);
          syncInputFromSlider(e.target.dataset.sliderFor, e.target.value);
        } else if (e.target && e.target.matches && e.target.matches('input[name]')) {
          formatInputValue(e.target);
          syncSliderFromInput(e.target.name);
        }
      } catch (_) {}
    });
    if (calcBtn) calcBtn.addEventListener('click', doCalculate);
    if (resetBtn) resetBtn.addEventListener('click', doReset);
    hydrate();
  } catch (_) {}
})();
