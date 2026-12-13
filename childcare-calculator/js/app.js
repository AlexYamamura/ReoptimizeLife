// Reoptimize Life — Childcare & Working Parent Calculator (website)
// Client-only calculator. No backend call; inputs persist in localStorage.
// Mirrors the Financial Freedom Calculator and Roth Conversion Ladder input/tax conventions.

(function () {
  // ---- 2026 Federal Tax Brackets (IRS Rev. Proc. 2025-32) ----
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
    hoh: [
      { rate: 0.10, min: 0, max: 18600 },
      { rate: 0.12, min: 18600, max: 60200 },
      { rate: 0.22, min: 60200, max: 108700 },
      { rate: 0.24, min: 108700, max: 183050 },
      { rate: 0.32, min: 183050, max: 232325 },
      { rate: 0.35, min: 232325, max: 591950 },
      { rate: 0.37, min: 591950, max: Infinity },
    ],
  };
  const FED_STANDARD_DEDUCTION_2026 = { single: 16100, mfj: 32200, hoh: 24100 };

  // ---- Approximate state income tax rates (flat, for estimation only) ----
  const STATE_TAX_RATES = {
    AL: 0.05, AK: 0.00, AZ: 0.025, AR: 0.047, CA: 0.093, CO: 0.044, CT: 0.06, DE: 0.055,
    FL: 0.00, GA: 0.054, HI: 0.08, ID: 0.058, IL: 0.0495, IN: 0.03, IA: 0.055, KS: 0.052,
    KY: 0.05, LA: 0.0425, ME: 0.0715, MD: 0.0575, MA: 0.05, MI: 0.0425, MN: 0.068, MS: 0.04,
    MO: 0.048, MT: 0.067, NE: 0.0584, NV: 0.00, NH: 0.00, NJ: 0.0637, NM: 0.047, NY: 0.0645,
    NC: 0.045, ND: 0.025, OH: 0.0375, OK: 0.045, OR: 0.0875, PA: 0.0307, RI: 0.0475, SC: 0.06,
    SD: 0.00, TN: 0.00, TX: 0.00, UT: 0.0465, VT: 0.075, VA: 0.054, WA: 0.00, WV: 0.05,
    WI: 0.053, WY: 0.00, DC: 0.085,
  };

  // ---- FICA / payroll tax constants (2026) ----
  const FICA_SS_RATE = 0.062;
  const FICA_SS_WAGE_BASE = 184500;      // per earner
  const FICA_MEDICARE_RATE = 0.0145;
  const FICA_ADDITIONAL_MEDICARE_RATE = 0.009;
  const FICA_ADDITIONAL_MEDICARE_THRESHOLD = { single: 200000, mfj: 250000, hoh: 200000 };

  // ---- 401(k) / retirement caps (2026) ----
  const K401K_ELECTIVE_DEFERRAL_LIMIT = 24500;

  // ---- Child and Dependent Care Credit (CDCTC — IRC §21) ----
  // Standard 20%–35% schedule (pre-OBBBA baseline; conservative).
  const CDCTC_MAX_RATE = 0.35;
  const CDCTC_MIN_RATE = 0.20;
  const CDCTC_RATE_FLOOR_AGI = 43000;    // AGI above which rate hits 20% floor
  const CDCTC_EXPENSE_CAP_1_CHILD = 3000;
  const CDCTC_EXPENSE_CAP_2_PLUS_CHILDREN = 6000;

  // ---- Child Tax Credit (CTC — IRC §24) ----
  const CTC_PER_CHILD = 2200;
  const CTC_REFUNDABLE_PER_CHILD = 1700;
  const CTC_REFUNDABLE_EARNED_INCOME_THRESHOLD = 2500;
  const CTC_REFUNDABLE_RATE = 0.15;
  const CTC_PHASEOUT_THRESHOLD = { single: 200000, mfj: 400000, hoh: 200000 };

  const STORAGE_KEY = 'childcare_calculator.inputs.v1';

  // ---- Field descriptors ----
  const FIELDS = [
    // 1. Household income & taxes
    { key: 'parentASalary', label: 'Parent A annual salary', suffix: '$', default: 110000, min: 0, max: null },
    { key: 'parentABonus', label: 'Parent A annual bonus', suffix: '$', default: 5000, min: 0, max: null },
    { key: 'parentBSalary', label: 'Parent B annual salary', suffix: '$', default: 85000, min: 0, max: null },
    { key: 'parentBBonus', label: 'Parent B annual bonus', suffix: '$', default: 3000, min: 0, max: null },
    { key: 'filingStatus', label: 'Tax filing status', type: 'select', default: 'mfj' },
    { key: 'state', label: 'State', type: 'select', default: 'CA' },
    { key: 'adjustingParent', label: 'Parent stepping back / going part-time', type: 'select', default: 'parentB' },

    // 2. Employment expenses & retirement
    { key: 'commutingMonthlyA', label: 'Parent A monthly commuting cost', suffix: '$', default: 200, min: 0, max: null },
    { key: 'commutingMonthlyB', label: 'Parent B monthly commuting cost', suffix: '$', default: 200, min: 0, max: null },
    { key: 'workExpensesMonthlyA', label: 'Parent A monthly other work expenses', suffix: '$', default: 150, min: 0, max: null },
    { key: 'workExpensesMonthlyB', label: 'Parent B monthly other work expenses', suffix: '$', default: 150, min: 0, max: null },
    { key: 'healthcareDiffMonthly', label: 'Monthly health insurance increase (if single-income)', suffix: '$', default: 0, min: 0, max: null },
    { key: 'retirementPctA', label: 'Parent A 401(k) contribution %', suffix: '%', decimal: true, default: 6, min: 0, max: 100 },
    { key: 'employerMatchPctA', label: 'Parent A employer match %', suffix: '%', decimal: true, default: 4, min: 0, max: 100 },
    { key: 'retirementPctB', label: 'Parent B 401(k) contribution %', suffix: '%', decimal: true, default: 6, min: 0, max: 100 },
    { key: 'employerMatchPctB', label: 'Parent B employer match %', suffix: '%', decimal: true, default: 4, min: 0, max: 100 },

    // 3. Childcare
    { key: 'numChildren', label: 'Number of children requiring care', suffix: '', type: 'number', default: 1, min: 1, max: 10 },
    { key: 'daycareMonthlyPerChild', label: 'Monthly daycare cost per child', suffix: '$', default: 1800, min: 0, max: null },
    { key: 'nannyMonthlyTotal', label: 'Monthly nanny cost (total household)', suffix: '$', default: 3800, min: 0, max: null },
    { key: 'altChildcareMonthlyTotal', label: 'Monthly alternative care cost (total)', suffix: '$', default: 1000, min: 0, max: null },
    { key: 'otherChildcareMonthly', label: 'Other monthly childcare expenses', suffix: '$', default: 150, min: 0, max: null },
    { key: 'childcareInflationPct', label: 'Expected annual childcare cost increase %', suffix: '%', decimal: true, default: 4, min: 0, max: 50 },

    // 4. Long-term & scenario assumptions
    { key: 'partTimePct', label: 'Part-time work schedule %', suffix: '%', decimal: true, default: 50, min: 10, max: 95 },
    { key: 'partTimeChildcareFactorPct', label: 'Part-time childcare cost (% of full-time)', suffix: '%', decimal: true, default: 60, min: 0, max: 100 },
    { key: 'childcareYears', label: 'Expected duration of childcare (yr)', suffix: 'yr', type: 'number', default: 5, min: 1, max: 18 },
    { key: 'projectionYears', label: 'Long-term wealth projection horizon (yr)', suffix: 'yr', type: 'number', default: 15, min: 1, max: 40 },
    { key: 'salaryGrowthPct', label: 'Expected annual salary growth %', suffix: '%', decimal: true, default: 3.5, min: 0, max: 30 },
    { key: 'careerPenaltyPct', label: 'Re-entry wage reduction after time away %', suffix: '%', decimal: true, default: 10, min: 0, max: 50 },
    { key: 'investmentReturnPct', label: 'Expected annual investment return %', suffix: '%', decimal: true, default: 7, min: 0, max: 20 },
    { key: 'householdBaseExpensesMonthly', label: 'Other monthly household living expenses (non-childcare)', suffix: '$', default: 4500, min: 0, max: null },
  ];

  // ---- DOM refs ----
  const $ = (id) => document.getElementById(id);
  const form = $('#cc-form');
  const calcBtn = $('#cc-calc-btn');
  const resetBtn = $('#cc-reset-btn');
  const errorsBox = $('#cc-errors');
  const errorList = $('#cc-error-list');
  const resultsBox = $('#cc-results');

  const RES = {
    netContributionDaycare: $('#cc-res-netContributionDaycare'),
    breakevenAnnual: $('#cc-res-breakevenAnnual'),
    breakevenMonthly: $('#cc-res-breakevenMonthly'),
    minIncome: $('#cc-res-minIncome'),
    lostEarnings: $('#cc-res-lostEarnings'),
    retirementDiff: $('#cc-res-retirementDiff'),
    projectedWealth: $('#cc-res-projectedWealth'),
    scenarioTableBody: $('#cc-scenario-table-body'),
  };
  const verdictText = $('#cc-verdict-text');
  const verdictBox = $('#cc-verdict');

  // State
  let lastResult = null;
  let lastInputs = null;

  // ---- Helpers ----
  const money = (v) => {
    try { return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(v); } catch (_) { return '$' + String(Math.round(v)); }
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
    try { const el = form && form.elements && form.elements.namedItem ? form.elements.namedItem(key) : null; if (el) el.classList.toggle('cc-invalid', invalid); } catch (_) {}
  };

  const parseInput = (text, field) => {
    try {
      const trimmed = (text || '').trim();
      if (trimmed === '') return field.default;
      if (typeof field.default === 'boolean') return trimmed === 'true';
      if (field.type === 'select') return trimmed;
      if (field.decimal === true) {
        const v = parseFloat(trimmed.replace(/,/g, ''));
        if (!Number.isFinite(v) || v < 0) return null;
        if (field.min != null && v < field.min) return null;
        if (field.max != null && v > field.max) return null;
        return v;
      }
      const v = parseFloat(trimmed.replace(/,/g, ''));
      if (!Number.isFinite(v) || v < 0) return null;
      if (field.min != null && v < field.min) return null;
      if (field.max != null && v > field.max) return null;
      return v;
    } catch (_) { return field.default; }
  };

  const formatInputValue = (el) => {
    try {
      if (!el) return;
      if (el.type === 'number') return;
      const isDecimal = el.dataset && el.dataset.decimal === 'true';
      const raw = el.value.replace(/,/g, '');
      if (raw === '') return;
      const num = parseFloat(raw);
      if (!Number.isFinite(num) || num < 0) return;
      if (isDecimal) {
        el.value = num.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
      } else {
        el.value = num.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
      }
    } catch (_) {}
  };

  // ---- Federal tax computation (2026 brackets) ----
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

  // ---- State income tax (flat rate on taxable income, estimation only) ----
  const computeStateTax = (ordinaryIncome, filingStatus, state) => {
    const rate = STATE_TAX_RATES[state] || 0;
    const std = FED_STANDARD_DEDUCTION_2026[filingStatus] || FED_STANDARD_DEDUCTION_2026.mfj;
    const taxable = Math.max(0, ordinaryIncome - std);
    return taxable * rate;
  };

  // ---- FICA payroll tax per earner ----
  const computeFica = (grossWages, filingStatus) => {
    const ssTax = Math.min(grossWages, FICA_SS_WAGE_BASE) * FICA_SS_RATE;
    const medicareTax = grossWages * FICA_MEDICARE_RATE;
    const additionalMedicareThreshold = FICA_ADDITIONAL_MEDICARE_THRESHOLD[filingStatus] || FICA_ADDITIONAL_MEDICARE_THRESHOLD.mfj;
    const additionalMedicareTax = Math.max(0, grossWages - additionalMedicareThreshold) * FICA_ADDITIONAL_MEDICARE_RATE;
    return ssTax + medicareTax + additionalMedicareTax;
  };

  // ---- Child and Dependent Care Credit (CDCTC — IRC §21) ----
  const computeChildDependentCareCredit = (qualifyingExpenses, numChildren, agi, filingStatus) => {
    if (qualifyingExpenses <= 0 || numChildren < 1) return 0;
    const cap = numChildren >= 2 ? CDCTC_EXPENSE_CAP_2_PLUS_CHILDREN : CDCTC_EXPENSE_CAP_1_CHILD;
    const cappedExpenses = Math.min(qualifyingExpenses, cap);
    if (cappedExpenses <= 0) return 0;

    // Credit rate: 35% at AGI <= $15,000, phased down 1 percentage point per $2,000 above $15,000,
    // floored at 20% for AGI > $43,000.
    let rate = CDCTC_MAX_RATE;
    const excessAgI = Math.max(0, agi - 15000);
    const reductionSteps = Math.ceil(excessAgI / 2000);
    rate = Math.max(CDCTC_MIN_RATE, CDCTC_MAX_RATE - reductionSteps * 0.01);

    const credit = cappedExpenses * rate;
    return credit;
  };

  // ---- Child Tax Credit (CTC — IRC §24) ----
  const computeChildTaxCredit = (numChildren, agi, filingStatus, totalEarnedIncome) => {
    if (numChildren < 1) return { nonrefundable: 0, refundable: 0, total: 0 };
    const maxCTC = numChildren * CTC_PER_CHILD;
    const threshold = CTC_PHASEOUT_THRESHOLD[filingStatus] || CTC_PHASEOUT_THRESHOLD.mfj;
    let reduction = 0;
    if (agi > threshold) {
      const excess = agi - threshold;
      reduction = 50 * Math.ceil(excess / 1000);
    }
    let nonrefundable = Math.max(0, maxCTC - reduction);

    // Refundable Additional Child Tax Credit (ACTC)
    const refundableCapPerChild = CTC_REFUNDABLE_PER_CHILD;
    let refundableBase = Math.max(0, totalEarnedIncome - CTC_REFUNDABLE_EARNED_INCOME_THRESHOLD) * CTC_REFUNDABLE_RATE;
    refundableBase = Math.min(refundableBase, numChildren * refundableCapPerChild);
    const refundable = Math.min(refundableBase, Math.max(0, maxCTC - reduction - nonrefundable) + Math.max(0, reduction)); // bounded by remaining credit
    // Simpler: refundable is up to ACTC cap, but limited by earned income formula
    const refundableCapped = Math.min(refundableBase, numChildren * refundableCapPerChild);
    // Non-refundable is what remains after applying to tax; refundable is separate
    return { nonrefundable: Math.max(0, nonrefundable), refundable: refundableCapped, total: Math.max(0, nonrefundable) + refundableCapped };
  };

  // ---- Scenario computation ----
  const computeScenario = (i, scenarioType) => {
    // Determine which parent is "primary" (always works) and which is "adjusting"
    const isParentBAdjusting = i.adjustingParent === 'parentB';
    const primaryKey = isParentBAdjusting ? 'parentA' : 'parentB';
    const adjustingKey = isParentBAdjusting ? 'parentB' : 'parentA';

    const primarySalary = i[primaryKey + 'Salary'];
    const primaryBonus = i[primaryKey + 'Bonus'];
    const adjustingSalary = i[adjustingKey + 'Salary'];
    const adjustingBonus = i[adjustingKey + 'Bonus'];

    const primaryCommuting = i['commutingMonthly' + primaryKey.slice(-1)];
    const adjustingCommuting = i['commutingMonthly' + adjustingKey.slice(-1)];
    const primaryWorkExp = i['workExpensesMonthly' + primaryKey.slice(-1)];
    const adjustingWorkExp = i['workExpensesMonthly' + adjustingKey.slice(-1)];
    const primaryRetPct = i['retirementPct' + primaryKey.slice(-1)];
    const adjustingRetPct = i['retirementPct' + adjustingKey.slice(-1)];
    const primaryMatchPct = i['employerMatchPct' + primaryKey.slice(-1)];
    const adjustingMatchPct = i['employerMatchPct' + adjustingKey.slice(-1)];

    // Work fractions
    let w1 = 1.0; // primary always works full-time
    let w2 = 0.0; // adjusting parent work fraction

    let childcareMonthly = 0;
    let childcareBasis = ''; // description
    let healthcareDiffMonthly = 0;

    if (scenarioType === 'both_daycare') {
      w2 = 1.0;
      childcareMonthly = i.numChildren * i.daycareMonthlyPerChild + i.otherChildcareMonthly;
      childcareBasis = numChildrenText(i.numChildren) + ' × daycare';
      healthcareDiffMonthly = 0;
    } else if (scenarioType === 'both_nanny') {
      w2 = 1.0;
      childcareMonthly = i.nannyMonthlyTotal + i.otherChildcareMonthly;
      childcareBasis = 'nanny (household total)';
      healthcareDiffMonthly = 0;
    } else if (scenarioType === 'one_stays_home') {
      w2 = 0.0;
      childcareMonthly = 0;
      childcareBasis = 'parent-provided care';
      healthcareDiffMonthly = i.healthcareDiffMonthly;
    } else if (scenarioType === 'one_part_time') {
      w2 = i.partTimePct / 100.0;
      const ptFactor = i.partTimeChildcareFactorPct / 100.0;
      childcareMonthly = (i.numChildren * i.daycareMonthlyPerChild + i.otherChildcareMonthly) * ptFactor;
      childcareBasis = 'part-time daycare (' + Math.round(i.partTimeChildcareFactorPct) + '% of full-time)';
      healthcareDiffMonthly = i.healthcareDiffMonthly;
    } else if (scenarioType === 'alternative_care') {
      w2 = 1.0;
      childcareMonthly = i.altChildcareMonthlyTotal + i.otherChildcareMonthly;
      childcareBasis = 'alternative care (household total)';
      healthcareDiffMonthly = 0;
    }

    const annualChildcare = childcareMonthly * 12.0;

    // Work expenses (monthly × 12, only for working parents)
    const primaryWorkExpAnnual = (primaryCommuting + primaryWorkExp) * 12.0;
    const adjustingWorkExpAnnual = w2 > 0 ? (adjustingCommuting + adjustingWorkExp) * 12.0 : 0;
    const workExpensesAnnual = primaryWorkExpAnnual + adjustingWorkExpAnnual;
    const healthcareDiffAnnual = healthcareDiffMonthly * 12.0;

    // Gross earned income
    const grossPrimary = (primarySalary + primaryBonus) * w1;
    const grossAdjusting = (adjustingSalary + adjustingBonus) * w2;
    const grossTotal = grossPrimary + grossAdjusting;

    // Pre-tax retirement contributions (capped at IRS limit)
    const empRetPrimary = Math.min(grossPrimary * (primaryRetPct / 100.0), K401K_ELECTIVE_DEFERRAL_LIMIT);
    const empRetAdjusting = w2 > 0 ? Math.min(grossAdjusting * (adjustingRetPct / 100.0), K401K_ELECTIVE_DEFERRAL_LIMIT) : 0;
    const empRetTotal = empRetPrimary + empRetAdjusting;

    // Employer matching contributions (added to savings, not reducing take-home)
    const matchPrimary = grossPrimary * (primaryMatchPct / 100.0);
    const matchAdjusting = w2 > 0 ? grossAdjusting * (adjustingMatchPct / 100.0) : 0;
    const matchTotal = matchPrimary + matchAdjusting;
    const retirementTotal = empRetTotal + matchTotal;

    // AGI and taxable income
    const agi = Math.max(0, grossTotal - empRetTotal);
    const std = FED_STANDARD_DEDUCTION_2026[i.filingStatus] || FED_STANDARD_DEDUCTION_2026.mfj;
    const taxableFed = Math.max(0, agi - std);

    const fedTaxGross = computeFederalTax(taxableFed, i.filingStatus);
    const stateTax = computeStateTax(agi, i.filingStatus, i.state);
    const ficaTotal = computeFica(grossPrimary, i.filingStatus) + computeFica(grossAdjusting, i.filingStatus);

    // Tax credits
    const cdctc = computeChildDependentCareCredit(annualChildcare, i.numChildren, agi, i.filingStatus);
    const ctc = computeChildTaxCredit(i.numChildren, agi, i.filingStatus, grossTotal);

    // Apply non-refundable credits against federal tax first
    const fedTaxAfterCredits = Math.max(0, fedTaxGross - cdctc - ctc.nonrefundable);
    const totalFederalTax = fedTaxAfterCredits; // non-refundable portion reduces tax
    const refundableCredit = ctc.refundable; // received regardless of tax liability

    const totalTax = totalFederalTax + stateTax + ficaTotal;

    // After-tax income
    const afterTaxIncome = grossTotal - empRetTotal - totalTax;

    // Net household cash flow (after childcare, work expenses, healthcare difference)
    const netCashFlow = afterTaxIncome - annualChildcare - workExpensesAnnual - healthcareDiffAnnual;

    // Savings potential (net cash flow minus base living expenses)
    const baseExpensesAnnual = i.householdBaseExpensesMonthly * 12.0;
    const savingsPotential = netCashFlow - baseExpensesAnnual;

    // Effective tax rate
    const effectiveTaxRate = grossTotal > 0 ? totalTax / grossTotal : 0;

    // Take-home pay (after-tax income minus childcare and work costs)
    const takeHomePay = netCashFlow;

    return {
      scenarioType,
      w1, w2,
      childcareMonthly, annualChildcare, childcareBasis,
      workExpensesAnnual, healthcareDiffAnnual,
      grossPrimary, grossAdjusting, grossTotal,
      empRetPrimary, empRetAdjusting, empRetTotal,
      matchPrimary, matchAdjusting, matchTotal, retirementTotal,
      agi, taxableFed, std,
      fedTaxGross, cdctc, ctcNonrefundable: ctc.nonrefundable, ctcRefundable: ctc.refundable, ctcTotal: ctc.total,
      stateTax, ficaTotal, totalTax, effectiveTaxRate,
      afterTaxIncome, netCashFlow, takeHomePay,
      baseExpensesAnnual, savingsPotential,
    };
  };

  const numChildrenText = (n) => n === 1 ? '1 child' : n + ' children';

  // ---- Break-even analysis (bisection on childcare cost) ----
  const solveBreakEvenChildcare = (i, scenarioType) => {
    // Find annual childcare cost C where NetCashFlow_dual(C) == NetCashFlow_stayHome
    const stayHome = computeScenario(i, 'one_stays_home');

    const netCashFlowAtChildcare = (annualChildcare) => {
      // Temporarily override childcare-related inputs
      const origNumChildren = i.numChildren;
      const origDaycare = i.daycareMonthlyPerChild;
      const origNanny = i.nannyMonthlyTotal;
      const origAlt = i.altChildcareMonthlyTotal;
      const origOther = i.otherChildcareMonthly;

      if (scenarioType === 'both_daycare') {
        // Solve for monthly per-child daycare cost
        i.daycareMonthlyPerChild = annualChildcare / (12.0 * origNumChildren) - origOther / origNumChildren;
        i.daycareMonthlyPerChild = Math.max(0, i.daycareMonthlyPerChild);
      } else if (scenarioType === 'both_nanny') {
        i.nannyMonthlyTotal = annualChildcare / 12.0 - origOther;
        i.nannyMonthlyTotal = Math.max(0, i.nannyMonthlyTotal);
      } else if (scenarioType === 'alternative_care') {
        i.altChildcareMonthlyTotal = annualChildcare / 12.0 - origOther;
        i.altChildcareMonthlyTotal = Math.max(0, i.altChildcareMonthlyTotal);
      }

      const dual = computeScenario(i, scenarioType);

      // Restore
      i.numChildren = origNumChildren;
      i.daycareMonthlyPerChild = origDaycare;
      i.nannyMonthlyTotal = origNanny;
      i.altChildcareMonthlyTotal = origAlt;
      i.otherChildcareMonthly = origOther;

      return dual.netCashFlow;
    };

    const target = stayHome.netCashFlow;
    const f = (c) => netCashFlowAtChildcare(c) - target;

    // Check if even at $0 childcare, dual is worse than stay-home
    const f0 = f(0);
    if (f0 < -0.01) {
      return { annual: 0, monthly: 0, perChild: 0, alreadyNegative: true };
    }

    // Bisection
    let lo = 0, hi = 500000; // upper bound $500k annual childcare
    for (let iter = 0; iter < 60; iter++) {
      const mid = (lo + hi) / 2;
      if (f(mid) < 0) hi = mid; else lo = mid;
    }
    const annualBE = (lo + hi) / 2;
    return {
      annual: Math.max(0, annualBE),
      monthly: Math.max(0, annualBE / 12.0),
      perChild: Math.max(0, annualBE / 12.0 / i.numChildren),
      alreadyNegative: false,
    };
  };

  const solveMinIncomeForBreakEven = (i, scenarioType) => {
    // Given current childcare cost, find minimum gross salary for adjusting parent
    // such that dual scenario breaks even vs stay-home
    const stayHome = computeScenario(i, 'one_stays_home');

    const origSalary = i[adjustingKeyField(i) + 'Salary'];

    const netCashFlowAtSalary = (salary) => {
      i[adjustingKeyField(i) + 'Salary'] = salary;
      const dual = computeScenario(i, scenarioType);
      i[adjustingKeyField(i) + 'Salary'] = origSalary;
      return dual.netCashFlow;
    };

    const target = stayHome.netCashFlow;
    const f = (s) => netCashFlowAtSalary(s) - target;

    const f0 = f(0);
    if (f0 < -0.01) {
      return { minSalary: 0, alreadyNegative: true };
    }

    let lo = 0, hi = 500000;
    for (let iter = 0; iter < 60; iter++) {
      const mid = (lo + hi) / 2;
      if (f(mid) < 0) lo = mid; else hi = mid;
    }
    return { minSalary: Math.max(0, (lo + hi) / 2), alreadyNegative: false };
  };

  const adjustingKeyField = (i) => (i.adjustingParent === 'parentB' ? 'parentB' : 'parentA');

  // ---- Long-term wealth projection ----
  const computeLongTermProjection = (i) => {
    const childcareYears = i.childcareYears;
    const projectionYears = i.projectionYears;
    const salaryGrowth = i.salaryGrowthPct / 100.0;
    const childcareInflation = i.childcareInflationPct / 100.0;
    const generalInflation = 0.03; // CPI for base/work expenses
    const investmentReturn = i.investmentReturnPct / 100.0;
    const careerPenalty = i.careerPenaltyPct / 100.0;
    const partTimePct = i.partTimePct / 100.0;

    const isParentBAdjusting = i.adjustingParent === 'parentB';
    const primaryKey = isParentBAdjusting ? 'parentA' : 'parentB';
    const adjustingKey = isParentBAdjusting ? 'parentB' : 'parentA';

    const primarySalary0 = i[primaryKey + 'Salary'] + i[primaryKey + 'Bonus'];
    const adjustingSalary0 = i[adjustingKey + 'Salary'] + i[adjustingKey + 'Bonus'];

    // Scenarios to project: both_daycare (baseline), one_stays_home
    const scenarios = ['both_daycare', 'one_stays_home', 'one_part_time'];
    const results = {};

    for (const st of scenarios) {
      let retBal = 0;
      let taxableBal = 0;
      let cumulativeLostEarnings = 0;
      let cumulativeRetirementDiff = 0;
      const baselineRetContribution = computeScenario(i, 'both_daycare').retirementTotal;

      // Pre-compute scenario parameters for year 1
      const sc0 = computeScenario(i, st);

      let w2 = sc0.w2;

      for (let t = 1; t <= projectionYears; t++) {
        const yearsElapsed = t - 1;
        const growthFactor = Math.pow(1.0 + salaryGrowth, yearsElapsed);

        // Primary parent income (always full-time)
        const grossPrimary = primarySalary0 * growthFactor;

        // Adjusting parent income
        let grossAdjusting = 0;
        if (t <= childcareYears) {
          // During childcare years
          grossAdjusting = adjustingSalary0 * growthFactor * w2;
        } else {
          // Post-childcare: adjusting parent returns to full-time (except stay-home scenario)
          if (st === 'one_stays_home') {
            // Missed D years of compounding + re-entry penalty
            const missedGrowth = Math.pow(1.0 + salaryGrowth, childcareYears);
            const reentryBase = adjustingSalary0 * missedGrowth * (1.0 - careerPenalty);
            const postYears = t - childcareYears;
            grossAdjusting = reentryBase * Math.pow(1.0 + salaryGrowth, postYears - 1);
            if (postYears < 1) grossAdjusting = 0;
          } else if (st === 'one_part_time') {
            // Part-time during childcare, then full-time after
            if (t === childcareYears + 1) {
              // First year back full-time, no extra penalty beyond part-time history
              grossAdjusting = adjustingSalary0 * growthFactor;
            } else {
              grossAdjusting = adjustingSalary0 * growthFactor;
            }
          } else {
            // both_daycare, both_nanny, alternative_care: full-time throughout
            grossAdjusting = adjustingSalary0 * growthFactor;
          }
        }

        const grossTotal = grossPrimary + grossAdjusting;

        // Childcare costs (only during childcare years)
        let annualChildcare = 0;
        if (t <= childcareYears) {
          const sc = computeScenario(i, st);
          annualChildcare = sc.annualChildcare * Math.pow(1.0 + childcareInflation, yearsElapsed);
        }

        // Work expenses (grow with general inflation)
        const workExpYear1 = sc0.workExpensesAnnual;
        const annualWorkExp = workExpYear1 * Math.pow(1.0 + generalInflation, yearsElapsed);

        // Healthcare difference (grow with general inflation)
        const healthDiffYear1 = sc0.healthcareDiffAnnual;
        const annualHealthDiff = healthDiffYear1 * Math.pow(1.0 + generalInflation, yearsElapsed);

        // Retirement contributions
        const empRetPrimary = Math.min(grossPrimary * (i['retirementPct' + primaryKey.slice(-1)] / 100.0), K401K_ELECTIVE_DEFERRAL_LIMIT);
        const empRetAdjusting = grossAdjusting > 0 ? Math.min(grossAdjusting * (i['retirementPct' + adjustingKey.slice(-1)] / 100.0), K401K_ELECTIVE_DEFERRAL_LIMIT) : 0;
        const empRetTotal = empRetPrimary + empRetAdjusting;
        const matchPrimary = grossPrimary * (i['employerMatchPct' + primaryKey.slice(-1)] / 100.0);
        const matchAdjusting = grossAdjusting > 0 ? grossAdjusting * (i['employerMatchPct' + adjustingKey.slice(-1)] / 100.0) : 0;
        const retirementTotal = empRetTotal + matchPrimary + matchAdjusting;

        // Taxes
        const agi = Math.max(0, grossTotal - empRetTotal);
        const std = FED_STANDARD_DEDUCTION_2026[i.filingStatus] || FED_STANDARD_DEDUCTION_2026.mfj;
        const taxableFed = Math.max(0, agi - std);
        const fedTax = computeFederalTax(taxableFed, i.filingStatus);
        const stateTax = computeStateTax(agi, i.filingStatus, i.state);
        const fica = computeFica(grossPrimary, i.filingStatus) + computeFica(grossAdjusting, i.filingStatus);
        const cdctc = computeChildDependentCareCredit(annualChildcare, i.numChildren, agi, i.filingStatus);
        const ctc = computeChildTaxCredit(i.numChildren, agi, i.filingStatus, grossTotal);
        const fedTaxNet = Math.max(0, fedTax - cdctc - ctc.nonrefundable);
        const totalTax = fedTaxNet + stateTax + fica;
        const refundableCredit = ctc.refundable;

        // After-tax income
        const afterTaxIncome = grossTotal - empRetTotal - totalTax + refundableCredit;

        // Net cash flow
        const baseExpenses = i.householdBaseExpensesMonthly * 12.0 * Math.pow(1.0 + generalInflation, yearsElapsed);
        const netCashFlow = afterTaxIncome - annualChildcare - annualWorkExp - annualHealthDiff;
        const savingsPotential = netCashFlow - baseExpenses;

        // Accumulate wealth (investment return on balances, then add contributions)
        retBal = retBal * (1.0 + investmentReturn) + retirementTotal;
        taxableBal = taxableBal * (1.0 + investmentReturn) + Math.max(0, savingsPotential);
        // Allow taxable balance to go negative (modeling debt/deficit)
        if (savingsPotential < 0) {
          taxableBal = taxableBal * (1.0 + investmentReturn) + savingsPotential;
        }

        // Lost earnings vs full-time dual-income baseline
        const baselineGrossAdjusting = adjustingSalary0 * growthFactor; // full-time
        cumulativeLostEarnings += Math.max(0, baselineGrossAdjusting - grossAdjusting);

        // Retirement contribution difference vs baseline (both_daycare)
        cumulativeRetirementDiff += retirementTotal - baselineRetContribution;
      }

      results[st] = {
        retBal,
        taxableBal,
        totalWealth: retBal + taxableBal,
        cumulativeLostEarnings,
        cumulativeRetirementDiff,
      };
    }

    return results;
  };

  // ---- Calculation entry point ----
  const calculate = (raw) => {
    const errors = {};
    const parsed = {};
    for (const f of FIELDS) {
      const v = parseInput(raw[f.key] || '', f);
      if (v === null && (raw[f.key] || '').trim() !== '') {
        if (f.min != null && f.max != null) errors[f.key] = `Must be between ${f.min} and ${f.max}`;
        else if (f.max != null) errors[f.key] = `Must be between 0 and ${f.max}`;
        else errors[f.key] = 'Enter a number';
        continue;
      }
      parsed[f.key] = v;
    }

    // Cross-field validation
    if (parsed['numChildren'] < 1) errors['numChildren'] = 'Must be at least 1';
    if (Object.keys(errors).length > 0) return { ok: false, errors };

    const i = parsed;

    // Compute all 5 scenarios
    const scenarios = {
      both_daycare: computeScenario(i, 'both_daycare'),
      both_nanny: computeScenario(i, 'both_nanny'),
      one_stays_home: computeScenario(i, 'one_stays_home'),
      one_part_time: computeScenario(i, 'one_part_time'),
      alternative_care: computeScenario(i, 'alternative_care'),
    };

    // Second parent net contribution vs stay-home (daycare scenario)
    const stayHome = scenarios.one_stays_home;
    const netContributionDaycare = scenarios.both_daycare.netCashFlow - stayHome.netCashFlow;
    const netContributionNanny = scenarios.both_nanny.netCashFlow - stayHome.netCashFlow;
    const netContributionPartTime = scenarios.one_part_time.netCashFlow - stayHome.netCashFlow;
    const netContributionAlternative = scenarios.alternative_care.netCashFlow - stayHome.netCashFlow;

    // Break-even childcare cost (for the primary daycare scenario)
    const be = solveBreakEvenChildcare(i, 'both_daycare');

    // Minimum income to make employment worthwhile
    const minInc = solveMinIncomeForBreakEven(i, 'both_daycare');

    // Long-term projection
    const lt = computeLongTermProjection(i);

    // Determine the adjusting parent's full-time earnings baseline for lost earnings
    const adjKey = adjustingKeyField(i);
    const adjFullTimeEarnings = i[adjKey + 'Salary'] + i[adjKey + 'Bonus'];

    // Lost earnings = difference between both_daycare and one_stays_home cumulative lost earnings
    const lostEarnings = lt.one_stays_home.cumulativeLostEarnings - lt.both_daycare.cumulativeLostEarnings;
    // Retirement difference
    const retirementDiff = lt.one_stays_home.cumulativeRetirementDiff - lt.both_daycare.cumulativeRetirementDiff;
    // Projected wealth at horizon for both_daycare (baseline)
    const projectedWealth = lt.both_daycare.totalWealth;

    // Build scenario summary for rendering
    const scenarioSummary = [
      { key: 'both_daycare', label: 'Both Work — Daycare', scenarios: scenarios.both_daycare },
      { key: 'both_nanny', label: 'Both Work — Nanny', scenarios: scenarios.both_nanny },
      { key: 'one_stays_home', label: 'One Parent Stays Home', scenarios: scenarios.one_stays_home },
      { key: 'one_part_time', label: 'One Parent Part-Time', scenarios: scenarios.one_part_time },
      { key: 'alternative_care', label: 'Alternative Childcare', scenarios: scenarios.alternative_care },
    ];

    return {
      ok: true,
      inputs: i,
      result: {
        scenarios,
        scenarioSummary,
        netContributionDaycare,
        netContributionNanny,
        netContributionPartTime,
        netContributionAlternative,
        breakEven: be,
        minIncome: minInc,
        longTerm: lt,
        lostEarnings,
        retirementDiff,
        projectedWealth,
        adjFullTimeEarnings,
      },
    };
  };

  // ---- Rendering ----
  const renderResult = (result, inputs) => {
    try {
      if (resultsBox) { resultsBox.hidden = false; resultsBox.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    } catch (_) {}

    // Executive summary
    const netContribEl = RES.netContributionDaycare;
    if (netContribEl) netContribEl.textContent = money(result.netContributionDaycare);
    if (netContribEl) netContribEl.style.color = result.netContributionDaycare >= 0 ? 'var(--cc-success)' : 'var(--cc-error)';

    const be = result.breakEven;
    const beAnnualEl = RES.breakevenAnnual;
    const beMonthlyEl = RES.breakevenMonthly;
    if (beAnnualEl) {
      beAnnualEl.textContent = be.alreadyNegative ? '$0 (already net-negative)' : money(be.annual);
      beAnnualEl.style.color = be.alreadyNegative ? 'var(--cc-error)' : 'var(--cc-ink)';
    }
    if (beMonthlyEl) {
      beMonthlyEl.textContent = be.alreadyNegative ? '$0/mo (already net-negative)' : money(be.monthly) + '/mo';
      beMonthlyEl.style.color = be.alreadyNegative ? 'var(--cc-error)' : 'var(--cc-ink)';
    }

    const minIncEl = RES.minIncome;
    if (minIncEl) {
      minIncEl.textContent = result.minIncome.alreadyNegative
        ? 'N/A (already net-negative at $0 childcare)'
        : money(result.minIncome.minSalary);
      minIncEl.style.color = result.minIncome.alreadyNegative ? 'var(--cc-error)' : 'var(--cc-ink)';
    }

    // Verdict
    let verdictMsg = '';
    if (result.netContributionDaycare > 0) {
      verdictMsg = 'Working with daycare adds ' + money(result.netContributionDaycare) + ' to annual household cash flow vs. one parent staying home.';
    } else if (result.netContributionDaycare < 0) {
      verdictMsg = 'Staying home is ' + money(-result.netContributionDaycare) + '/year better for household cash flow than working with daycare.';
    } else {
      verdictMsg = 'Working with daycare breaks even vs. one parent staying home on Year 1 cash flow.';
    }
    if (be.alreadyNegative) {
      verdictMsg += ' Even at $0 childcare, employment is net-negative after work expenses, taxes, and lost retirement contributions.';
    } else if (be.annual > 0) {
      verdictMsg += ' Break-even childcare cost: ' + money(be.annual) + '/year (' + money(be.monthly) + '/month).';
    }
    if (verdictText) verdictText.textContent = verdictMsg;
    if (verdictBox) {
      verdictBox.style.background = result.netContributionDaycare >= 0 ? 'rgba(26, 126, 77, 0.10)' : 'rgba(176, 0, 32, 0.10)';
      verdictBox.style.borderColor = result.netContributionDaycare >= 0 ? 'var(--cc-success)' : 'var(--cc-error)';
      if (verdictText) verdictText.style.color = result.netContributionDaycare >= 0 ? 'var(--cc-success)' : 'var(--cc-error)';
    }

    // Scenario table
    const tbody = RES.scenarioTableBody;
    if (tbody) {
      tbody.innerHTML = result.scenarioSummary.map((s) => {
        const sc = s.scenarios;
        const netColor = sc.netCashFlow >= 0 ? 'var(--cc-ink)' : 'var(--cc-error)';
        const isBaseline = s.key === 'one_stays_home';
        const secondContrib = isBaseline ? '—' : money(sc.netCashFlow - stayHome.netCashFlow);
        const secondContribColor = isBaseline ? 'var(--cc-ink-soft)' : ((sc.netCashFlow - stayHome.netCashFlow) >= 0 ? 'var(--cc-success)' : 'var(--cc-error)');
        return `
          <tr>
            <td style="text-align:left;"><strong>${s.label}</strong><br><span style="font-size:0.82rem;color:var(--cc-ink-soft);">${sc.childcareBasis}</span></td>
            <td class="cc-numeric">${money(sc.grossTotal)}</td>
            <td class="cc-numeric">${money(sc.retirementTotal)}</td>
            <td class="cc-numeric">${money(sc.totalTax)}</td>
            <td class="cc-numeric">${money(sc.cdctc + sc.ctcTotal)}</td>
            <td class="cc-numeric">${money(sc.annualChildcare)}</td>
            <td class="cc-numeric">${money(sc.workExpensesAnnual + sc.healthcareDiffAnnual)}</td>
            <td class="cc-numeric cc-stat-highlight-cell" style="color:${netColor};">${money(sc.takeHomePay)}</td>
          </tr>
        `;
      }).join('');
    }

    // Long-term stats
    if (RES.lostEarnings) RES.lostEarnings.textContent = money(result.lostEarnings);
    if (RES.retirementDiff) RES.retirementDiff.textContent = money(result.retirementDiff);
    if (RES.projectedWealth) RES.projectedWealth.textContent = money(result.projectedWealth);

    // Charts
    renderTakeHomeChart(result.scenarioSummary);
    renderWealthChart(result.longTerm, inputs);

    lastResult = result;
    lastInputs = inputs;
  };

  // ---- SVG bar chart: net take-home by scenario ----
  const renderTakeHomeChart = (scenarioSummary) => {
    const container = $('#ccChartTakeHome');
    if (!container) return;
    const width = container.clientWidth || 700;
    const svgHeight = 260;
    const margin = { top: 30, right: 30, bottom: 40, left: 80 };
    const chartW = width - margin.left - margin.right;
    const chartH = svgHeight - margin.top - margin.bottom;

    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('width', width);
    svg.setAttribute('height', svgHeight);
    svg.setAttribute('viewBox', '0 0 ' + width + ' ' + svgHeight);
    svg.style.fontFamily = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    svg.style.fontSize = '11px';
    svg.style.display = 'block';

    const bg = document.createElementNS(svgNS, 'rect');
    bg.setAttribute('x', margin.left);
    bg.setAttribute('y', margin.top);
    bg.setAttribute('width', chartW);
    bg.setAttribute('height', chartH);
    bg.setAttribute('fill', '#ffffff');
    bg.setAttribute('stroke', 'var(--cc-line)');
    bg.setAttribute('stroke-width', '1');
    svg.appendChild(bg);

    // Values
    const values = scenarioSummary.map(s => s.scenarios.takeHomePay);
    const maxVal = Math.max(...values, 0);
    const minVal = Math.min(...values, 0);
    const yMax = maxVal > 0 ? maxVal * 1.1 : 100000;
    const yMin = minVal < 0 ? minVal * 1.1 : -10000;

    // Zero line position
    const zeroY = margin.top + chartH - ((0 - yMin) / (yMax - yMin)) * chartH;

    // Grid lines
    const gridCount = 4;
    for (let i = 0; i <= gridCount; i++) {
      const val = yMin + (i / gridCount) * (yMax - yMin);
      const y = margin.top + chartH - ((val - yMin) / (yMax - yMin)) * chartH;
      const line = document.createElementNS(svgNS, 'line');
      line.setAttribute('x1', margin.left);
      line.setAttribute('y1', y);
      line.setAttribute('x2', margin.left + chartW);
      line.setAttribute('y2', y);
      line.setAttribute('stroke', '#e4dcd0');
      line.setAttribute('stroke-width', '1');
      svg.appendChild(line);
      const label = document.createElementNS(svgNS, 'text');
      label.setAttribute('x', margin.left - 8);
      label.setAttribute('y', y + 4);
      label.setAttribute('text-anchor', 'end');
      label.setAttribute('fill', '#5c625c');
      label.setAttribute('font-size', '10');
      label.textContent = '$' + Math.round(val / 1000) + 'k';
      svg.appendChild(label);
    }

    // Zero line
    const zeroLine = document.createElementNS(svgNS, 'line');
    zeroLine.setAttribute('x1', margin.left);
    zeroLine.setAttribute('y1', zeroY);
    zeroLine.setAttribute('x2', margin.left + chartW);
    zeroLine.setAttribute('y2', zeroY);
    zeroLine.setAttribute('stroke', '#292d29');
    zeroLine.setAttribute('stroke-width', '1');
    zeroLine.setAttribute('stroke-dasharray', '4,2');
    svg.appendChild(zeroLine);

    // Bars
    const barW = Math.min(chartW / scenarioSummary.length * 0.6, 70);
    scenarioSummary.forEach((s, idx) => {
      const val = s.scenarios.takeHomePay;
      const x = margin.left + chartW * 0.08 + (idx / Math.max(1, scenarioSummary.length - 1)) * (chartW - barW * 2 - chartW * 0.16);
      const barX = x;
      let barY, barH;
      const color = val >= 0 ? 'var(--cc-primary)' : 'var(--cc-error)';
      if (val >= 0) {
        barY = zeroY - (val / yMax) * chartH;
        barH = (val / yMax) * chartH;
      } else {
        barY = zeroY;
        barH = (Math.abs(val) / Math.abs(yMin)) * chartH;
      }
      const rect = document.createElementNS(svgNS, 'rect');
      rect.setAttribute('x', barX);
      rect.setAttribute('y', barY);
      rect.setAttribute('width', barW);
      rect.setAttribute('height', barH);
      rect.setAttribute('fill', color);
      rect.setAttribute('opacity', '0.85');
      const title = document.createElementNS(svgNS, 'title');
      title.textContent = s.label + '\nNet household take-home: $' + Math.round(val).toLocaleString() + '\nChildcare: $' + Math.round(s.scenarios.annualChildcare).toLocaleString() + '\nWork & health costs: $' + Math.round(s.scenarios.workExpensesAnnual + s.scenarios.healthcareDiffAnnual).toLocaleString();
      rect.appendChild(title);
      svg.appendChild(rect);

      // X-axis labels
      const xLabel = document.createElementNS(svgNS, 'text');
      xLabel.setAttribute('x', barX + barW / 2);
      xLabel.setAttribute('y', margin.top + chartH + 18);
      xLabel.setAttribute('text-anchor', 'middle');
      xLabel.setAttribute('fill', '#5c625c');
      xLabel.setAttribute('font-size', '10');
      xLabel.textContent = s.label.replace('Both Work — ', 'Both Work\n— ').replace('One Parent ', 'One Parent\n');
      svg.appendChild(xLabel);

      // Value label
      const vLabel = document.createElementNS(svgNS, 'text');
      vLabel.setAttribute('x', barX + barW / 2);
      vLabel.setAttribute('y', val >= 0 ? barY - 6 : barY + barH + 14);
      vLabel.setAttribute('text-anchor', 'middle');
      vLabel.setAttribute('fill', color);
      vLabel.setAttribute('font-size', '10');
      vLabel.setAttribute('font-weight', '600');
      vLabel.textContent = money(val);
      svg.appendChild(vLabel);
    });

    container.innerHTML = '';
    container.appendChild(svg);
  };

  // ---- SVG line chart: long-term wealth projection ----
  const renderWealthChart = (longTerm, inputs) => {
    const container = $('#ccChartWealth');
    if (!container) return;
    const width = container.clientWidth || 700;
    const svgHeight = 260;
    const margin = { top: 25, right: 30, bottom: 40, left: 70 };
    const chartW = width - margin.left - margin.right;
    const chartH = svgHeight - margin.top - margin.bottom;

    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('width', width);
    svg.setAttribute('height', svgHeight);
    svg.setAttribute('viewBox', '0 0 ' + width + ' ' + svgHeight);
    svg.style.fontFamily = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    svg.style.fontSize = '11px';
    svg.style.display = 'block';

    const bg = document.createElementNS(svgNS, 'rect');
    bg.setAttribute('x', margin.left);
    bg.setAttribute('y', margin.top);
    bg.setAttribute('width', chartW);
    bg.setAttribute('height', chartH);
    bg.setAttribute('fill', '#ffffff');
    bg.setAttribute('stroke', 'var(--cc-line)');
    bg.setAttribute('stroke-width', '1');
    svg.appendChild(bg);

    // Data points for both_daycare and one_stays_home across the horizon
    // We only have final values from the projection; to draw a line we need year-by-year.
    // Re-run projection storing yearly totals.
    const projectionYears = inputs.projectionYears;
    const childcareYears = inputs.childcareYears;
    const salaryGrowth = inputs.salaryGrowthPct / 100.0;
    const investmentReturn = inputs.investmentReturnPct / 100.0;
    const generalInflation = 0.03;
    const careerPenalty = inputs.careerPenaltyPct / 100.0;
    const partTimePct = inputs.partTimePct / 100.0;

    const isParentBAdjusting = inputs.adjustingParent === 'parentB';
    const primaryKey = isParentBAdjusting ? 'parentA' : 'parentB';
    const adjustingKey = isParentBAdjusting ? 'parentB' : 'parentA';

    const primarySalary0 = inputs[primaryKey + 'Salary'] + inputs[primaryKey + 'Bonus'];
    const adjustingSalary0 = inputs[adjustingKey + 'Salary'] + inputs[adjustingKey + 'Bonus'];

    // K401k fields helper
    const getRetPct = (k) => inputs['retirementPct' + k.slice(-1)];
    const getMatchPct = (k) => inputs['employerMatchPct' + k.slice(-1)];

    const series = {
      'both_daycare': { color: 'var(--cc-primary)', label: 'Both Work — Daycare', points: [] },
      'one_stays_home': { color: 'var(--cc-error)', label: 'One Parent Stays Home', points: [] },
      'one_part_time': { color: '#b4942f', label: 'One Parent Part-Time', points: [] },
    };

    for (const [st, ser] of Object.entries(series)) {
      let retBal = 0, taxableBal = 0;
      for (let t = 1; t <= projectionYears; t++) {
        const yearsElapsed = t - 1;
        const growthFactor = Math.pow(1.0 + salaryGrowth, yearsElapsed);
        const grossPrimary = primarySalary0 * growthFactor;

        let grossAdjusting = 0, w2 = 0;
        if (t <= childcareYears) {
          if (st === 'one_stays_home') { w2 = 0; grossAdjusting = 0; }
          else if (st === 'one_part_time') { w2 = partTimePct; grossAdjusting = adjustingSalary0 * growthFactor * w2; }
          else { w2 = 1.0; grossAdjusting = adjustingSalary0 * growthFactor; }
        } else {
          if (st === 'one_stays_home') {
            const missedGrowth = Math.pow(1.0 + salaryGrowth, childcareYears);
            const reentryBase = adjustingSalary0 * missedGrowth * (1.0 - careerPenalty);
            const postYears = t - childcareYears;
            grossAdjusting = postYears >= 1 ? reentryBase * Math.pow(1.0 + salaryGrowth, postYears - 1) : 0;
            w2 = 1.0;
          } else if (st === 'one_part_time') {
            grossAdjusting = adjustingSalary0 * growthFactor;
            w2 = 1.0;
          } else {
            grossAdjusting = adjustingSalary0 * growthFactor;
            w2 = 1.0;
          }
        }

        const grossTotal = grossPrimary + grossAdjusting;
        const empRetPrimary = Math.min(grossPrimary * (getRetPct(primaryKey) / 100.0), K401K_ELECTIVE_DEFERRAL_LIMIT);
        const empRetAdjusting = grossAdjusting > 0 ? Math.min(grossAdjusting * (getRetPct(adjustingKey) / 100.0), K401K_ELECTIVE_DEFERRAL_LIMIT) : 0;
        const matchPrimary = grossPrimary * (getMatchPct(primaryKey) / 100.0);
        const matchAdjusting = grossAdjusting > 0 ? grossAdjusting * (getMatchPct(adjustingKey) / 100.0) : 0;
        const retirementTotal = empRetPrimary + empRetAdjusting + matchPrimary + matchAdjusting;

        let annualChildcare = 0;
        if (t <= childcareYears) {
          const sc = computeScenario(inputs, st);
          annualChildcare = sc.annualChildcare * Math.pow(1.0 + inputs.childcareInflationPct / 100.0, yearsElapsed);
        }
        const workExpYear1 = computeScenario(inputs, st).workExpensesAnnual;
        const annualWorkExp = workExpYear1 * Math.pow(1.0 + generalInflation, yearsElapsed);
        const healthDiffYear1 = computeScenario(inputs, st).healthcareDiffAnnual;
        const annualHealthDiff = healthDiffYear1 * Math.pow(1.0 + generalInflation, yearsElapsed);

        const agi = Math.max(0, grossTotal - empRetPrimary - empRetAdjusting);
        const std = FED_STANDARD_DEDUCTION_2026[inputs.filingStatus] || FED_STANDARD_DEDUCTION_2026.mfj;
        const taxableFed = Math.max(0, agi - std);
        const fedTax = computeFederalTax(taxableFed, inputs.filingStatus);
        const stateTax = computeStateTax(agi, inputs.filingStatus, inputs.state);
        const fica = computeFica(grossPrimary, inputs.filingStatus) + computeFica(grossAdjusting, inputs.filingStatus);
        const cdctc = computeChildDependentCareCredit(annualChildcare, inputs.numChildren, agi, inputs.filingStatus);
        const ctc = computeChildTaxCredit(inputs.numChildren, agi, inputs.filingStatus, grossTotal);
        const fedTaxNet = Math.max(0, fedTax - cdctc - ctc.nonrefundable);
        const totalTax = fedTaxNet + stateTax + fica;
        const refundableCredit = ctc.refundable;
        const afterTaxIncome = grossTotal - empRetPrimary - empRetAdjusting - totalTax + refundableCredit;

        const baseExpenses = inputs.householdBaseExpensesMonthly * 12.0 * Math.pow(1.0 + generalInflation, yearsElapsed);
        const netCashFlow = afterTaxIncome - annualChildcare - annualWorkExp - annualHealthDiff;
        const savingsPotential = netCashFlow - baseExpenses;

        retBal = retBal * (1.0 + investmentReturn) + retirementTotal;
        taxableBal = taxableBal * (1.0 + investmentReturn) + Math.max(0, savingsPotential);
        if (savingsPotential < 0) {
          taxableBal = taxableBal * (1.0 + investmentReturn) + savingsPotential;
        }

        ser.points.push({ age: t, wealth: retBal + taxableBal });
      }
    }

    // Find max wealth across all series
    let maxWealth = 0;
    for (const ser of Object.values(series)) {
      for (const p of ser.points) maxWealth = Math.max(maxWealth, p.wealth);
    }
    const yMax = maxWealth > 0 ? maxWealth * 1.05 : 100000;

    // Grid lines
    const gridCount = 4;
    for (let i = 0; i <= gridCount; i++) {
      const val = (i / gridCount) * yMax;
      const y = margin.top + chartH - (val / yMax) * chartH;
      const line = document.createElementNS(svgNS, 'line');
      line.setAttribute('x1', margin.left);
      line.setAttribute('y1', y);
      line.setAttribute('x2', margin.left + chartW);
      line.setAttribute('y2', y);
      line.setAttribute('stroke', '#e4dcd0');
      line.setAttribute('stroke-width', '1');
      svg.appendChild(line);
      const label = document.createElementNS(svgNS, 'text');
      label.setAttribute('x', margin.left - 8);
      label.setAttribute('y', y + 4);
      label.setAttribute('text-anchor', 'end');
      label.setAttribute('fill', '#5c625c');
      label.setAttribute('font-size', '10');
      label.textContent = '$' + Math.round(val / 1000) + 'k';
      svg.appendChild(label);
    }

    // X-axis labels
    for (let t = 1; t <= projectionYears; t += Math.max(1, Math.floor(projectionYears / 5))) {
      const x = margin.left + ((t - 1) / (projectionYears - 1)) * chartW;
      const label = document.createElementNS(svgNS, 'text');
      label.setAttribute('x', x);
      label.setAttribute('y', margin.top + chartH + 18);
      label.setAttribute('text-anchor', 'middle');
      label.setAttribute('fill', '#5c625c');
      label.setAttribute('font-size', '10');
      label.textContent = 'Yr ' + t;
      svg.appendChild(label);
    }

    // Draw lines
    for (const [st, ser] of Object.entries(series)) {
      if (ser.points.length < 2) continue;
      const points = ser.points.map(p => {
        const x = margin.left + ((p.age - 1) / (projectionYears - 1)) * chartW;
        const y = margin.top + chartH - (p.wealth / yMax) * chartH;
        return x + ',' + y;
      }).join(' ');
      const polyline = document.createElementNS(svgNS, 'polyline');
      polyline.setAttribute('points', points);
      polyline.setAttribute('fill', 'none');
      polyline.setAttribute('stroke', ser.color);
      polyline.setAttribute('stroke-width', '2');
      svg.appendChild(polyline);

      // Endpoint dot and label
      const last = ser.points[ser.points.length - 1];
      const lx = margin.left + ((last.age - 1) / (projectionYears - 1)) * chartW;
      const ly = margin.top + chartH - (last.wealth / yMax) * chartH;
      const dot = document.createElementNS(svgNS, 'circle');
      dot.setAttribute('cx', lx);
      dot.setAttribute('cy', ly);
      dot.setAttribute('r', '4');
      dot.setAttribute('fill', ser.color);
      svg.appendChild(dot);

      const endLabel = document.createElementNS(svgNS, 'text');
      endLabel.setAttribute('x', lx + 8);
      endLabel.setAttribute('y', ly - 4);
      endLabel.setAttribute('fill', ser.color);
      endLabel.setAttribute('font-size', '10');
      endLabel.setAttribute('font-weight', '600');
      endLabel.textContent = money(Math.round(last.wealth));
      svg.appendChild(endLabel);
    }

    container.innerHTML = '';
    container.appendChild(svg);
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
        if (el.type === 'select') {
          el.value = saved[f.key] != null ? String(saved[f.key]) : String(f.default);
        } else if (f.type === 'number') {
          el.value = saved[f.key] != null ? String(saved[f.key]) : String(f.default);
        } else {
          el.value = saved[f.key] != null ? String(saved[f.key]) : String(f.default);
          formatInputValue(el);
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
        else if (f.type === 'number') el.value = String(f.default);
        else { el.value = String(f.default); formatInputValue(el); }
      }
      clearErrors();
      if (resultsBox) resultsBox.hidden = true;
      try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
    } catch (_) {}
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
    try { errorsBox.hidden = true; errorList.innerHTML = ''; for (const f of FIELDS) setInputInvalid(f.key, false); } catch (_) {}
  };

  // ---- Event wiring ----
  try {
    form.addEventListener('focusin', (e) => {
      try { const el = e.target; if (el && el.matches && el.matches('input[type="text"][inputmode="numeric"]')) el.select(); } catch (_) {}
    });
    form.addEventListener('input', (e) => {
      try { if (e.target && e.target.matches && e.target.matches('input[name]')) { formatInputValue(e.target); } } catch (_) {}
    });
    if (calcBtn) calcBtn.addEventListener('click', doCalculate);
    if (resetBtn) resetBtn.addEventListener('click', doReset);
    hydrate();
  } catch (_) {}
})();
