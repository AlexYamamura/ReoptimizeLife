// Cardsemble — Financial Freedom Calculator (website)
// Client-only calculator. No backend call; inputs persist in localStorage.

(function () {
  // ---- Field descriptors ----
  const FIELDS = [
    { key: 'w2Income', label: 'Monthly income (W2, post-tax)', max: null, suffix: '$', default: 0 },
    { key: 'extraIncome', label: 'Monthly extra income (post-tax)', max: null, suffix: '$', default: 0 },
    { key: 'incomeInflationAdjusted', label: 'Adjust income for inflation', type: 'checkbox', default: false },
    { key: 'contributionMonthlyBrokerage', label: 'Monthly contribution → Brokerage', max: null, suffix: '$', default: 0 },
    { key: 'contributionMonthlyTraditional', label: 'Monthly contribution → Traditional', max: null, suffix: '$', default: 0 },
    { key: 'contributionMonthlyRoth', label: 'Monthly contribution → Roth', max: null, suffix: '$', default: 0 },
    { key: 'brokerageAmount', label: 'Brokerage amount', max: null, suffix: '$', default: 100000 },
    { key: 'brokerageGrowthPct', label: 'Brokerage growth %', max: 100, suffix: '%', default: 6 },
    { key: 'traditionalAmount', label: 'Traditional 401(k)/Individual amount', max: null, suffix: '$', default: 100000 },
    { key: 'traditionalGrowthPct', label: 'Traditional growth %', max: 100, suffix: '%', default: 6 },
    { key: 'rothAmount', label: 'Roth / Roth IRA amount', max: null, suffix: '$', default: 0 },
    { key: 'rothGrowthPct', label: 'Roth growth %', max: 100, suffix: '%', default: 6 },
    { key: 'rent', label: 'Rent / Mortgage', max: null, suffix: '$', default: 2000 },
    { key: 'groceries', label: 'Groceries', max: null, suffix: '$', default: 500 },
    { key: 'otherBills', label: 'Other bills (electricity / water / heating)', max: null, suffix: '$', default: 500 },
    { key: 'otherEssential', label: 'Other essential living expense', max: null, suffix: '$', default: 500 },
    { key: 'dining', label: 'Dining', max: null, suffix: '$', default: 0 },
    { key: 'travel', label: 'Travel', max: null, suffix: '$', default: 0 },
    { key: 'otherLifestyle', label: 'Other lifestyle', max: null, suffix: '$', default: 0 },
    { key: 'withdrawalRatePct', label: 'Withdrawal rate %', max: 100, suffix: '%', default: 4 },
    { key: 'filingStatus', label: 'Tax filing status', type: 'select', default: 'single' },
    { key: 'state', label: 'State', type: 'select', default: 'CA' },
    { key: 'currentAge', label: 'Current age', max: null, suffix: '', default: 30 },
    { key: 'retirementAge', label: 'Retirement age', min: 18, max: 75, suffix: '', default: 65 },
    { key: 'applyEarlyWithdrawalPenalties', label: 'Apply early-withdrawal penalties (10% before age 59.5)', type: 'checkbox', default: false },
    { key: 'inflationPct', label: 'Inflation %', max: 100, suffix: '%', default: 3 },
    { key: 'ssMonthlyBenefit', label: 'Social Security / Pension Monthly benefit', max: null, suffix: '$', default: 0 },
    { key: 'ssClaimAge', label: 'Social Security claiming age', min: 62, max: 70, suffix: '', default: 67 },
    { key: 'pensionMonthly', label: 'Monthly extra income', max: null, suffix: '$', default: 0 },
    { key: 'retirementMonthlyIncome', label: 'Other retirement monthly income', max: null, suffix: '$', default: 0 },
    { key: 'rmdAge', label: 'RMD age', min: 70, max: 100, suffix: '', default: 73 },
  ];

  const STORAGE_KEY = 'financial_freedom.inputs.v3';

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
  const FED_STANDARD_DEDUCTION_2026 = { single: 16100, mfj: 32200 };

  // ---- Approximate state income tax rates (flat, for estimation only) ----
  // Sourced from shared js/us-states.js (window.STATE_TAX_RATES).
  // States with no income tax are 0. These are rough averages, not precise brackets.


  // ---- Early-withdrawal penalty constants ----
  const EARLY_WITHDRAWAL_AGE = 59.5;
  const EARLY_WITHDRAWAL_PENALTY_RATE = 0.10;

  // ---- DOM refs ----
  const $ = (id) => document.getElementById(id);
  const form = $('ff-form');
  const calcBtn = $('ff-calc-btn');
  const resetBtn = $('ff-reset-btn');
  const errorsBox = $('ff-errors');
  const errorList = $('ff-error-list');
  const resultsBox = $('ff-results');
  const essentialTotalValue = $('ff-essential-total-value');
  const lifestyleTotalValue = $('ff-lifestyle-total-value');

  const verdictText = $('ff-verdict-text');
  const verdictBox = $('ff-verdict');

  // State
  let zoomGroup = null;
  let lastResult = null;
  let lastInputs = null;
  let zoomStartAge = null;
  let zoomEndAge = null;
  let hiddenAccounts = new Set();
  let chartScale = 1;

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
    try { const el = form && form.elements && form.elements.namedItem ? form.elements.namedItem(key) : null; if (el) el.classList.toggle('ff-invalid', invalid); } catch (_) {}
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
      if (field.max != null && v > field.max) return null;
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
    } catch (_) {}
  };

  const syncInputFromSlider = (key, sliderValue) => {
    try {
      const el = form && form.elements && form.elements.namedItem ? form.elements.namedItem(key) : null;
      if (!el) return;
      const field = fieldForKey(key);
      el.value = String(sliderValue);
      formatInputValue(el);
      setInputInvalid(key, false);
      renderTotals();
    } catch (_) {}
  };

  // ---- Calculation ----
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
    if (parsed['retirementAge'] < parsed['currentAge']) errors['retirementAge'] = 'Must be at least your current age';
    if (parsed['retirementAge'] < 18 || parsed['retirementAge'] > 75) errors['retirementAge'] = 'Must be between 18 and 75';
    if (parsed['ssClaimAge'] < 62 || parsed['ssClaimAge'] > 70) errors['ssClaimAge'] = 'Must be between 62 and 70';
    if (parsed['rmdAge'] < 70 || parsed['rmdAge'] > 100) errors['rmdAge'] = 'Must be between 70 and 100';
    if (Object.keys(errors).length > 0) return { ok: false, errors };

    const i = parsed;
    const timeline = computeTimeline(i);

    // ---- "Now" figures (current age) ----
    // W2 and extra income are post-tax — no further tax applied.
    // Use effective federal rate on ordinary income for after-tax estimates.
    const stdNow = FED_STANDARD_DEDUCTION_2026[i.filingStatus] || FED_STANDARD_DEDUCTION_2026.mfj;
    const ordinaryIncomeNow = i.w2Income * 12.0 + i.extraIncome * 12.0; // W2/extra are post-tax but still count as ordinary income for bracket purposes
    const taxNow = computeFederalTax(Math.max(0, ordinaryIncomeNow - stdNow), i.filingStatus);
    const effectiveRateNow = ordinaryIncomeNow > 0 ? taxNow / ordinaryIncomeNow : 0;
    const afterTaxRateNow = 1.0 - effectiveRateNow;

    const monthlyW2 = i.w2Income;                          // post-tax, no further tax
    const monthlyExtra = i.extraIncome;                    // post-tax
    const monthlyContributionBrokerage = i.contributionMonthlyBrokerage;
    const monthlyContributionTraditional = i.contributionMonthlyTraditional;
    const monthlyContributionRoth = i.contributionMonthlyRoth;
    const monthlyContributionTotal = monthlyContributionBrokerage + monthlyContributionTraditional + monthlyContributionRoth;
    // Only post-tax contributions reduce spendable income. Traditional 401(k)/Individual
    // contributions are pretax W2, so they do not reduce monthly available income.
    const monthlySpendableContribution = monthlyContributionBrokerage + monthlyContributionRoth;
    const monthlyEssential = i.rent + i.groceries + i.otherBills + i.otherEssential;
    const monthlyLifestyle = i.dining + i.travel + i.otherLifestyle;
    const monthlyExpenses = monthlyEssential + monthlyLifestyle;
    const monthlyIncome = monthlyW2 + monthlyExtra - monthlySpendableContribution;
    const monthlyAvailableNow = monthlyIncome;
    const monthlySurplusNow = monthlyAvailableNow - monthlyExpenses;
    const yearsToRetirement = Math.max(0, i.retirementAge - i.currentAge);

    // Brokerage sustainable monthly is now informational only (not added to available income)
    const brokerageMonthlyWithdrawal = (i.brokerageAmount * (i.withdrawalRatePct / 100.0) / 12.0) * afterTaxRateNow;

    // ---- Retirement snapshot: find first row at/after retirement age ----
    const retireRow = timeline.find((row) => row.age >= i.retirementAge) || timeline[timeline.length - 1];
    const brokerageFV = retireRow.brokerage;
    const traditionalFV = retireRow.traditional;
    const rothFV = retireRow.roth;
    const totalRetirementFV = retireRow.total;

    // Sustainable retirement income: withdrawal-rate estimate on after-tax asset base + SS + pension
    // Effective federal rate computed on total retirement ordinary income
    const assetGrossMonthly =
      (i.withdrawalRatePct / 100.0) *
      (brokerageFV + traditionalFV + rothFV) /
      12.0;
    const ssGrossMonthly = i.ssClaimAge <= i.retirementAge ? i.ssMonthlyBenefit : 0;
    const pensionGrossMonthly = i.pensionMonthly;
    const totalRetirementOrdinaryMonthly = assetGrossMonthly + ssGrossMonthly + pensionGrossMonthly;
    const totalRetirementOrdinaryAnnual = totalRetirementOrdinaryMonthly * 12.0;
    const effRateRetire = computeEffectiveTaxRate(totalRetirementOrdinaryAnnual, i.filingStatus);
    const afterTaxRateRetire = 1.0 - effRateRetire;

    const assetSustainableNetMonthly =
      (i.withdrawalRatePct / 100.0) *
      (brokerageFV * afterTaxRateRetire + traditionalFV * afterTaxRateRetire + rothFV) /
      12.0;
    const ssNetMonthly =
      i.ssClaimAge <= i.retirementAge ? (i.ssMonthlyBenefit * afterTaxRateRetire) : 0;
    const pensionNetMonthly = i.pensionMonthly * afterTaxRateRetire;
    const retirementMonthlyIncome = assetSustainableNetMonthly + ssNetMonthly + pensionNetMonthly;

    // Projected monthly expenses at retirement (inflation-adjusted)
    const yearsToRetire = Math.max(0, i.retirementAge - i.currentAge);
    const inflation = i.inflationPct / 100.0;
    const retirementExpenses = monthlyExpenses * Math.pow(1.0 + inflation, yearsToRetire);

    const retirementMonthlyShortfall = retirementMonthlyIncome - retirementExpenses;
    const isFinanciallyFree = retirementMonthlyIncome >= retirementExpenses;

    // Money lasts: months until the retirement sustainability turning point —
    // when projected withdrawals cover expenses at retirement age. Based on the
    // retirement snapshot (`isFinanciallyFree`), not current cash flow, so a
    // current surplus no longer masks a retirement shortfall. `null` means the
    // turning point is never reached (not "indefinite").
    let monthsMoneyLasts = null;
    if (isFinanciallyFree) {
      monthsMoneyLasts = yearsToRetirement * 12;
      if (!Number.isFinite(monthsMoneyLasts)) monthsMoneyLasts = 0;
    }

    return { ok: true, inputs: i, result: {
      monthlyW2, monthlyExtra, monthlyContributionBrokerage, monthlyContributionTraditional, monthlyContributionRoth, monthlyContributionTotal,
      monthlyEssential, monthlyLifestyle, monthlyExpenses,
      brokerageMonthlyWithdrawal, monthlyAvailableNow, monthlySurplusNow,
      yearsToRetirement,
      brokerageFV, traditionalFV, rothFV, totalRetirementFV,
      retirementExpenses,
      retirementMonthlyIncome, retirementMonthlyShortfall,
      isFinanciallyFree, yearsToDepletion: null, monthsMoneyLasts,
      timeline,
    } };
  };

  // ---- Federal tax computation (2026 brackets, IRS Rev. Proc. 2025-32) ----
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

  const computeEffectiveTaxRate = (ordinaryIncome, filingStatus) => {
    const std = FED_STANDARD_DEDUCTION_2026[filingStatus] || FED_STANDARD_DEDUCTION_2026.mfj;
    const taxable = Math.max(0, ordinaryIncome - std);
    const tax = computeFederalTax(taxable, filingStatus);
    return ordinaryIncome > 0 ? tax / ordinaryIncome : 0;
  };

  // ---- State income tax (flat rate on taxable income, estimation only) ----
  const computeStateTax = (ordinaryIncome, filingStatus, state) => {
    const rate = window.STATE_TAX_RATES[state] || 0;
    const std = FED_STANDARD_DEDUCTION_2026[filingStatus] || FED_STANDARD_DEDUCTION_2026.mfj;
    const taxable = Math.max(0, ordinaryIncome - std);
    return taxable * rate;
  };

  // ---- Timeline computation ----
  const computeTimeline = (i) => {
    const startAge = Math.round(i.currentAge);
    const endAge = 100;
    const retireAge = Math.round(i.retirementAge);
    const rmdAge = Math.round(i.rmdAge);
    const ssClaimAge = Math.round(i.ssClaimAge);
    const infl = i.inflationPct / 100.0;
    const incomeInflationAdjusted = i.incomeInflationAdjusted === true;
    const bg = i.brokerageGrowthPct / 100.0;
    const tg = i.traditionalGrowthPct / 100.0;
    const rg = i.rothGrowthPct / 100.0;
    const baseAnnualW2 = i.w2Income * 12.0;
    const baseAnnualExtra = i.extraIncome * 12.0;
    const baseAnnualExpenses = (i.rent + i.groceries + i.otherBills + i.otherEssential + i.dining + i.travel + i.otherLifestyle) * 12.0;
    const contributionAnnualBrokerage = i.contributionMonthlyBrokerage * 12.0;
    const contributionAnnualTraditional = i.contributionMonthlyTraditional * 12.0;
    const contributionAnnualRoth = i.contributionMonthlyRoth * 12.0;
    const totalContributionAnnual = contributionAnnualBrokerage + contributionAnnualTraditional + contributionAnnualRoth;
    const ssAnnual = i.ssMonthlyBenefit * 12.0;
    const pensionAnnual = i.pensionMonthly * 12.0;
    const retirementAnnual = i.retirementMonthlyIncome * 12.0;
    const RMD_DIVISOR = 25;
    const applyEarlyPenalty = i.applyEarlyWithdrawalPenalties === true;

    // Income for a given number of years elapsed since current age.
    // Flat by default; when "adjust income for inflation" is on it compounds like expenses.
    const annualIncome = (yearsElapsed) => {
      const factor = incomeInflationAdjusted ? Math.pow(1.0 + infl, yearsElapsed) : 1.0;
      return (baseAnnualW2 + baseAnnualExtra) * factor;
    };
    // Contribution cap ratio for a given year (contributions are flat dollars).
    const contributionScale = (yearsElapsed) => {
      if (totalContributionAnnual <= 0) return 0;
      return Math.min(1.0, annualIncome(yearsElapsed) / totalContributionAnnual);
    };

    let b = i.brokerageAmount;
    let t = i.traditionalAmount;
    let rPrincipal = i.rothAmount;
    let rEarnings = 0;
    let r = rPrincipal + rEarnings;
    const timeline = [];
    let depletedAge = null;

    // Draw an after-tax deficit from the accounts. Primary draw is pro-rata,
    // balance-weighted across Brokerage + Roth (Roth is tax-free, so it is not
    // grossed up); Traditional is only a fallback/remainder when Brokerage + Roth
    // cannot cover the shortfall. Uses progressive 2026 federal brackets:
    // Brokerage and Traditional withdrawals are taxable (grossed up so after-tax
    // proceeds cover the shortfall); Roth is tax-free.
    const drawDeficit = (balB, balT, balRPrincipal, balREarnings, deficit, baseOrdinaryIncome, filingStatus, state, age, rmdAge, rmdAmount, applyEarlyPenalty) => {
      let b = balB, t = balT, rp = balRPrincipal, re = balREarnings;
      const r = rp + re;
      let remaining = deficit;
      let drawTax = 0;          // federal + state tax caused by withdrawals
      let withdrawalsGross = 0;
      let drawPenalty = 0;      // 10% early-withdrawal penalty (Traditional + Roth earnings only)

      const isEarly = applyEarlyPenalty === true && age < EARLY_WITHDRAWAL_AGE;

      if (b <= 0 && t <= 0 && r <= 0) {
        return { b: 0, t: 0, rPrincipal: 0, rEarnings: 0, drawTax: 0, withdrawalsGross: 0, drawPenalty: 0, unresolvedShortfall: deficit, depleted: true };
      }

      const std = FED_STANDARD_DEDUCTION_2026[filingStatus] || FED_STANDARD_DEDUCTION_2026.mfj;
      const taxBase = computeFederalTax(Math.max(0, baseOrdinaryIncome - std), filingStatus);
      const stateTaxBase = computeStateTax(baseOrdinaryIncome, filingStatus, state);
      const preRmdT = t + rmdAmount; // Traditional balance before this year's RMD was taken

      // Penalty applies to the gross taxable/non-qualified distribution:
      // 10% on Traditional withdrawals + 10% on Roth earnings withdrawals (before age 59.5).
      // Roth principal (contributions) is penalty-free at any age.
      const penaltyOn = (tradAmount, rothEarningsAmount) => {
        if (!isEarly) return 0;
        return EARLY_WITHDRAWAL_PENALTY_RATE * (tradAmount + rothEarningsAmount);
      };

      // Helper: incremental federal + state tax on a given amount of taxable withdrawal.
      // Roth withdrawals are tax-free, so only Brokerage + Traditional slices are taxable.
      const incrementalTaxOn = (taxableAdd) => {
        const fedWith = computeFederalTax(Math.max(0, baseOrdinaryIncome + taxableAdd - std), filingStatus);
        const stateWith = computeStateTax(baseOrdinaryIncome + taxableAdd, filingStatus, state);
        const fedInc = Math.max(0, fedWith - taxBase);
        const stateInc = Math.max(0, stateWith - stateTaxBase);
        return fedInc + stateInc;
      };

      if (age < rmdAge) {
        // Before RMD: pro-rata, balance-weighted across ALL THREE buckets
        // (Brokerage + Traditional + Roth principal + Roth earnings).
        // Roth principal withdrawals are penalty-free; Roth earnings withdrawals before 59.5
        // incur the 10% penalty. Traditional withdrawals before 59.5 incur the 10% penalty.
        // Solve for the fraction f of the combined balance whose after-tax, after-penalty
        // net proceeds cover the deficit.
        if ((b + t + r) > 0 && remaining > 0) {
          const netAt = (f) => {
            const fromB = b * f;
            const fromT = t * f;
            const fromR = r * f;
            const fromRp = Math.min(fromR, rp);
            const fromRe = Math.max(0, fromR - fromRp);
            const taxableGross = fromB + fromT;
            const incTax = incrementalTaxOn(taxableGross);
            const pen = penaltyOn(fromT, fromRe);
            return fromB + fromT + fromR - incTax - pen;
          };
          let lo = 0, hi = 1;
          for (let iter = 0; iter < 60; iter++) {
            const mid = (lo + hi) / 2;
            if (netAt(mid) < remaining) lo = mid; else hi = mid;
          }
          const f = hi;
          const fromB = b * f;
          const fromT = t * f;
          const fromR = r * f;
          const fromRp = Math.min(fromR, rp);
          const fromRe = Math.max(0, fromR - fromRp);
          const taxableGross = fromB + fromT;
          const taxOnDraw = incrementalTaxOn(taxableGross);
          const pen = penaltyOn(fromT, fromRe);
          b -= fromB;
          t -= fromT;
          rp -= fromRp;
          re -= fromRe;

          withdrawalsGross += fromB + fromT + fromR;
          drawTax += taxOnDraw;
          drawPenalty += pen;
          remaining = Math.max(0, remaining - (fromB + fromT + fromR - taxOnDraw - pen));
        }
      } else {
        // At/after RMD: RMD was already taken from Traditional (t is post-RMD).
        // Compare RMD to Traditional's pro-rata share of the total account need.
        // Note: age >= rmdAge >= 70 > 59.5, so isEarly is always false here and no
        // early-withdrawal penalty applies in the RMD branch.
        const totalNeed = rmdAmount + remaining;
        const totalBalPreRmd = b + preRmdT + r;
        if (totalBalPreRmd > 0 && remaining > 0) {
          const fairShareT = totalNeed * preRmdT / totalBalPreRmd;
          if (rmdAmount < fairShareT) {
            // RMD is less than Traditional's fair share: top up Traditional, then
            // draw pro-rata from B, remaining T, and R for the rest of the deficit.
            const fromT = Math.min(fairShareT - rmdAmount, t);
            t -= fromT;
            withdrawalsGross += fromT;
            if (remaining > 0) {
              const netAt = (f) => {
                const fromB = b * f;
                const fromT2 = t * f;
                const fromR = r * f;
                const fromRp = Math.min(fromR, rp);
                const fromRe = Math.max(0, fromR - fromRp);
                const taxableGross = fromB + fromT2 + fromT;
                const incTax = incrementalTaxOn(taxableGross);
                const pen = penaltyOn(fromT2 + fromT, fromRe);
                return fromT + (fromB + fromT2 + fromR) - incTax - pen;
              };
              let lo = 0, hi = 1;
              for (let iter = 0; iter < 60; iter++) {
                const mid = (lo + hi) / 2;
                if (netAt(mid) < remaining) lo = mid; else hi = mid;
              }
              const f = hi;
              const fromB = b * f;
              const fromT2 = t * f;
              const fromR = r * f;
              const fromRp = Math.min(fromR, rp);
              const fromRe = Math.max(0, fromR - fromRp);
              const taxableGross = fromB + fromT2 + fromT;
              const taxOnDraw = incrementalTaxOn(taxableGross);
              const pen = penaltyOn(fromT2 + fromT, fromRe);
              b -= fromB;
              t -= fromT2;
              rp -= fromRp;
              re -= fromRe;
              withdrawalsGross += fromB + fromT2 + fromR;
              drawTax += taxOnDraw;
              drawPenalty += pen;
              const netFromAll = fromT + fromB + fromT2 + fromR - taxOnDraw - pen;
              remaining = Math.max(0, remaining - netFromAll);
            }
          } else {
            // RMD >= Traditional's fair share: Traditional has done its part.
            // Draw the remaining deficit from Brokerage + Roth only, pro-rata.
            // If Brokerage + Roth are exhausted but Traditional remains, draw from Traditional.
            if (remaining > 0) {
              if ((b + r) > 0) {
                const netAt = (f) => {
                  const fromB = b * f;
                  const fromR = r * f;
                  const fromRp = Math.min(fromR, rp);
                  const fromRe = Math.max(0, fromR - fromRp);
                  const taxableGross = fromB;
                  const incTax = incrementalTaxOn(taxableGross);
                  const pen = penaltyOn(0, fromRe);
                  return (fromB + fromR) - incTax - pen;
                };
                let lo = 0, hi = 1;
                for (let iter = 0; iter < 60; iter++) {
                  const mid = (lo + hi) / 2;
                  if (netAt(mid) < remaining) lo = mid; else hi = mid;
                }
                const f = hi;
                const fromB = b * f;
                const fromR = r * f;
                const fromRp = Math.min(fromR, rp);
                const fromRe = Math.max(0, fromR - fromRp);
                const taxableGross = fromB;
                const taxOnDraw = incrementalTaxOn(taxableGross);
                const pen = penaltyOn(0, fromRe);
                b -= fromB;
                rp -= fromRp;
                re -= fromRe;
                withdrawalsGross += fromB + fromR;
                drawTax += taxOnDraw;
                drawPenalty += pen;
                remaining = Math.max(0, remaining - (fromB + fromR - taxOnDraw - pen));
              }
              // If Brokerage + Roth couldn't cover the full deficit and Traditional
              // still has money, draw from Traditional for the rest.
              if (remaining > 0 && t > 0) {
                const netAt = (f) => {
                  const fromT = t * f;
                  const incTax = incrementalTaxOn(fromT);
                  const pen = penaltyOn(fromT, 0);
                  return fromT - incTax - pen;
                };
                let lo = 0, hi = 1;
                for (let iter = 0; iter < 60; iter++) {
                  const mid = (lo + hi) / 2;
                  if (netAt(mid) < remaining) lo = mid; else hi = mid;
                }
                const f = hi;
                const fromT = t * f;
                const taxOnDraw = incrementalTaxOn(fromT);
                const pen = penaltyOn(fromT, 0);
                t -= fromT;
                withdrawalsGross += fromT;
                drawTax += taxOnDraw;
                drawPenalty += pen;
                remaining = Math.max(0, remaining - (fromT - taxOnDraw - pen));
              }
            }
          }
        }
      }

      if (b < 1e-9) b = 0;
      if (t < 1e-9) t = 0;
      if (rp < 1e-9) rp = 0;
      if (re < 1e-9) re = 0;
      // Depleted only when ALL accounts are exhausted, not when a single year's
      // draw falls short of the deficit. Draw what's available, record the
      // shortfall, and continue to the next year.
      const depleted = (b + t + rp + re) <= 0;
      return { b, t, rPrincipal: rp, rEarnings: re, drawTax, withdrawalsGross, drawPenalty, unresolvedShortfall: Math.max(0, remaining), depleted };
    };

    // Row 0: snapshot at current age (no growth, contribution, or RMD yet; years elapsed = 0)
    const years0 = 0;
    const std0 = FED_STANDARD_DEDUCTION_2026[i.filingStatus] || FED_STANDARD_DEDUCTION_2026.mfj;
    // W2 income stops once you've reached retirement age
    const income0 = startAge < retireAge ? annualIncome(years0) : 0;
    const scale0 = contributionScale(years0);
    const effB0 = contributionAnnualBrokerage * scale0;
    const effR0 = contributionAnnualRoth * scale0;
    // Only post-tax contributions reduce spendable income; Traditional is pretax W2.
    const spendableContributionAnnual0 = effB0 + effR0;
    const earned0 = Math.max(0, income0 - spendableContributionAnnual0);
    const totalOrdinary0 = earned0 + ssAnnual + pensionAnnual + retirementAnnual;
    const federalTax0 = computeFederalTax(Math.max(0, totalOrdinary0 - std0), i.filingStatus);
    const stateTax0 = computeStateTax(totalOrdinary0, i.filingStatus, i.state);
    const tax0 = federalTax0 + stateTax0;
    const effectiveRate0 = totalOrdinary0 > 0 ? tax0 / totalOrdinary0 : 0;
    const ssNet0 = startAge >= ssClaimAge ? ssAnnual * (1.0 - effectiveRate0) : 0;
    const pensionNet0 = startAge >= retireAge ? pensionAnnual * (1.0 - effectiveRate0) : 0;
    const retirementNet0 = startAge >= retireAge ? retirementAnnual * (1.0 - effectiveRate0) : 0;
    const availableIncome0 = earned0 + ssNet0 + pensionNet0 + retirementNet0;
    timeline.push({
      age: startAge, brokerage: b, traditional: t, roth: r, total: b + t + r,
      availableIncome: availableIncome0, expenses: baseAnnualExpenses,
      rmd: 0, tax: tax0, withdrawalsGross: 0, drawPenalty: 0, unresolvedShortfall: 0, depletedAge: null,
    });

    for (let age = startAge + 1; age <= endAge; age++) {
      const isWorking = age < retireAge;
      const yearsElapsed = age - startAge;

      // 1. Growth
      b = Math.max(0, b * (1.0 + bg));
      t = Math.max(0, t * (1.0 + tg));
      // Roth growth accrues to earnings (principal stays intact).
      const rothGrowth = Math.max(0, r * rg);
      rEarnings += rothGrowth;
      r = rPrincipal + rEarnings;

      // 2. Contributions (while working, each to its own account, total capped at that year's income)
      let effBrokerage = 0, effTraditional = 0, effRoth = 0, spendableContribution = 0;
      if (isWorking) {
        const scale = contributionScale(yearsElapsed);
        effBrokerage = contributionAnnualBrokerage * scale;
        effTraditional = contributionAnnualTraditional * scale;
        effRoth = contributionAnnualRoth * scale;
        // Only post-tax contributions reduce spendable income; Traditional is pretax W2.
        spendableContribution = effBrokerage + effRoth;
        b += effBrokerage;
        t += effTraditional;
        // Roth contributions add to principal (penalty-free basis).
        rPrincipal += effRoth;
        r = rPrincipal + rEarnings;
      }

      // 3. RMD (mandatory, taken first, taxed as ordinary income)
      let rmd = 0;
      if (age >= rmdAge && t > 0) {
        rmd = Math.min(t / RMD_DIVISOR, t);
        t -= rmd;
      }

      // 4. Recurring spendable income (after progressive federal + state tax)
      let earned = 0;
      if (isWorking) {
        earned = Math.max(0, annualIncome(yearsElapsed) - spendableContribution);
      }
      const ssGross = age >= ssClaimAge ? ssAnnual : 0;
      const pensionGross = age >= retireAge ? pensionAnnual : 0;
      const retirementGross = age >= retireAge ? retirementAnnual : 0;
      const totalOrdinaryGross = earned + ssGross + pensionGross + retirementGross + rmd;
      const std = FED_STANDARD_DEDUCTION_2026[i.filingStatus] || FED_STANDARD_DEDUCTION_2026.mfj;
      const federalTax = computeFederalTax(Math.max(0, totalOrdinaryGross - std), i.filingStatus);
      const stateTax = computeStateTax(totalOrdinaryGross, i.filingStatus, i.state);
      const totalTax = federalTax + stateTax;
      const effectiveRate = totalOrdinaryGross > 0 ? totalTax / totalOrdinaryGross : 0;
      const ssNet = ssGross * (1.0 - effectiveRate);
      const pensionNet = pensionGross * (1.0 - effectiveRate);
      const retirementNet = retirementGross * (1.0 - effectiveRate);
      const rmdNet = rmd * (1.0 - effectiveRate);
      const availableIncomeAnnual = earned + ssNet + pensionNet + retirementNet + rmdNet;

      // 5. Expenses with inflation
      const expensesAnnual = baseAnnualExpenses * Math.pow(1.0 + infl, yearsElapsed);

      // 6. Surplus / deficit
      let unresolvedShortfall = 0;
      let drawTax = 0;
      let withdrawalsGross = 0;
      let drawPenalty = 0;
      const net = availableIncomeAnnual - expensesAnnual;

      let depleted = false;
      if (net >= 0) {
        // Surplus: reinvest post-tax into brokerage
        b += net;
      } else {
        // Deficit: draw from buckets per rules above.
        const drawn = drawDeficit(b, t, rPrincipal, rEarnings, -net, totalOrdinaryGross, i.filingStatus, i.state, age, rmdAge, rmd, applyEarlyPenalty);
        b = drawn.b;
        t = drawn.t;
        rPrincipal = drawn.rPrincipal;
        rEarnings = drawn.rEarnings;
        r = rPrincipal + rEarnings;
        drawTax = drawn.drawTax;
        withdrawalsGross = drawn.withdrawalsGross;
        drawPenalty = drawn.drawPenalty;
        unresolvedShortfall = drawn.unresolvedShortfall;
        depleted = drawn.depleted;
      }

      timeline.push({
        age, brokerage: b, traditional: t, roth: r, total: b + t + r,
        availableIncome: availableIncomeAnnual, expenses: expensesAnnual,
        rmd, tax: totalTax + drawTax, withdrawalsGross, drawPenalty, unresolvedShortfall,
        depletedAge: depleted ? age : null,
      });
      if (depleted || b + t + r === 0) { depletedAge = age; break; }
    }

    // Annotate depletion age on all rows after depletion
    if (depletedAge != null) {
      for (const row of timeline) {
        if (row.age >= depletedAge) row.depletedAge = depletedAge;
      }
    }

    return timeline;
  };

  // ---- Table row rendering ----
  const renderTableRows = (tbodyId, rows) => {
    const tbody = $(tbodyId);
    if (!tbody) return;
    tbody.innerHTML = rows.map((row) => {
      const isBold = row.bold ? ' class="ff-row-bold"' : '';
      const valClass = row.highlight ? ' ff-row-highlight' : '';
      const signClass = (row.kind === 'money' && typeof row.value === 'number')
        ? (row.value >= 0 ? ' ff-val-positive' : ' ff-val-negative') : '';
      const cell = row.kind === 'text' ? String(row.value) : money(row.value);
      return `
        <tr${isBold}>
          <td>${row.label}</td>
          <td class="ff-numeric${valClass}${signClass}">${cell}</td>
        </tr>
      `;
    }).join('');
  };

  // ---- Rendering ----
  const renderResult = (result, inputs) => {
    try {
      if (resultsBox) { resultsBox.hidden = false; resultsBox.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    } catch (_) {}
    try {
      const monthlyRows = [
        { label: 'W2 monthly income (post-tax)', value: result.monthlyW2, kind: 'money' },
        { label: 'Extra monthly income (post-tax)', value: result.monthlyExtra, kind: 'money' },
        { label: 'Monthly contribution → Brokerage', value: result.monthlyContributionBrokerage, kind: 'money' },
        { label: 'Monthly contribution → Traditional', value: result.monthlyContributionTraditional, kind: 'money' },
        { label: 'Monthly contribution → Roth', value: result.monthlyContributionRoth, kind: 'money' },
        { label: 'Brokerage sustainable monthly (withdrawal rate, after tax)', value: result.brokerageMonthlyWithdrawal, kind: 'money' },
        { label: 'Total monthly income available now', value: result.monthlyAvailableNow, kind: 'money', bold: true },
        { label: 'Total monthly expenses', value: result.monthlyExpenses, kind: 'money' },
        { label: 'Surplus / (deficit) now', value: result.monthlySurplusNow, kind: 'money', highlight: true },
      ];
      const retirementRows = [
        { label: 'Years to retirement', value: result.yearsToRetirement.toFixed(0) + ' years', kind: 'text' },
        { label: 'Projected brokerage', value: result.brokerageFV, kind: 'money' },
        { label: 'Projected Traditional', value: result.traditionalFV, kind: 'money' },
        { label: 'Projected Roth', value: result.rothFV, kind: 'money' },
        { label: 'Total projected balance', value: result.totalRetirementFV, kind: 'money', bold: true },
        { label: 'Projected monthly expenses at retirement', value: result.retirementExpenses, kind: 'money' },
        { label: 'Sustainable retirement monthly income', value: result.retirementMonthlyIncome, kind: 'money', bold: true },
        { label: 'Retirement surplus / (shortfall)', value: result.retirementMonthlyShortfall, kind: 'money', highlight: true },
      ];
      renderTableRows('ff-table-body-monthly', monthlyRows);
      renderTableRows('ff-table-body-retirement', retirementRows);
      const free = result.isFinanciallyFree;
      if (verdictBox) verdictBox.style.background = free ? 'rgba(26, 126, 77, 0.12)' : 'rgba(176, 0, 32, 0.12)';
      if (verdictBox) verdictBox.style.borderColor = free ? 'var(--ff-success)' : 'var(--ff-error)';
      if (verdictText) verdictText.style.color = free ? 'var(--ff-success)' : 'var(--ff-error)';
      if (verdictText) verdictText.textContent = free ? 'You appear to have enough to sustain your current expenses in retirement.' : 'You do not appear to have enough to sustain your current expenses in retirement.';
      renderCharts(result, inputs);
    } catch (err) { console.error('renderResult failed:', err); }
  };

  const renderCharts = (result, inputs) => {
    try {
      const fullTimeline = result.timeline || computeTimeline(inputs);
      if (!fullTimeline || fullTimeline.length === 0) return;
      const container = $('ffChartTimeline');
      if (!container) return;
      const width = container.clientWidth || 700;
      const svgHeight = 340;
      const margin = { top: 35, right: 50, bottom: 55, left: 90 };
      const chartW = width - margin.left - margin.right;
      const chartH = svgHeight - margin.top - margin.bottom;
      const timeline = fullTimeline.filter(d => {
        const age = d.age;
        if (zoomStartAge != null && age < zoomStartAge) return false;
        if (zoomEndAge != null && age > zoomEndAge) return false;
        return true;
      });
      if (timeline.length === 0) return;
      const nPoints = timeline.length;
      const showBrokerage = !hiddenAccounts.has('brokerage');
      const showTraditional = !hiddenAccounts.has('traditional');
      const showRoth = !hiddenAccounts.has('roth');
      const showIncome = !hiddenAccounts.has('availableAnnualIncome');
      const showExpense = !hiddenAccounts.has('annualExpenses');
      let maxVal = 0;
      for (const d of timeline) {
        let total = 0;
        if (showBrokerage) total += d.brokerage;
        if (showTraditional) total += d.traditional;
        if (showRoth) total += d.roth;
        maxVal = Math.max(maxVal, total);
        if (showIncome) maxVal = Math.max(maxVal, d.availableIncome);
        if (showExpense) maxVal = Math.max(maxVal, d.expenses);
      }
      const yMaxVal = maxVal > 0 ? maxVal : 100000;
      const startAge = inputs.currentAge;
      const endAge = 100;
      const svgNS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(svgNS, 'svg');
      svg.setAttribute('width', width);
      svg.setAttribute('height', svgHeight);
      svg.setAttribute('viewBox', '0 0 ' + width + ' ' + svgHeight);
      svg.style.fontFamily = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      svg.style.fontSize = '11px';
      svg.style.display = 'block';
      chartSVG = svg;
      const bg = document.createElementNS(svgNS, 'rect');
      bg.setAttribute('x', margin.left);
      bg.setAttribute('y', margin.top);
      bg.setAttribute('width', chartW);
      bg.setAttribute('height', chartH);
      bg.setAttribute('fill', '#ffffff');
      bg.setAttribute('stroke', 'var(--ff-line)');
      bg.setAttribute('stroke-width', '1');
      svg.appendChild(bg);
      zoomGroup = document.createElementNS(svgNS, 'g');
      svg.appendChild(zoomGroup);
      const gridCount = 5;
      const niceStep = yMaxVal / gridCount;
      const magnitude = Math.pow(10, Math.floor(Math.log10(niceStep)));
      let step = Math.ceil(niceStep / magnitude) * magnitude;
      if (step >= 1000000) step = Math.ceil(niceStep / 500000) * 500000;
      else if (step >= 100000) step = Math.ceil(niceStep / 100000) * 100000;
      else if (step >= 10000) step = Math.ceil(niceStep / 50000) * 50000;
      else if (step >= 1000) step = Math.ceil(niceStep / 10000) * 10000;
      const yMax = step * gridCount;
      const formatYLabel = (v) => {
        if (v >= 1000000) return '$' + (v / 1000000).toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + 'M';
        return '$' + Math.round(v / 1000).toLocaleString() + 'k';
      };
      for (let i = 0; i <= gridCount; i++) {
        const y = margin.top + chartH - (i / gridCount) * chartH;
        const val = (i / gridCount) * yMax;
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
        label.textContent = formatYLabel(val);
        svg.appendChild(label);
      }
      const barPadding = chartW * 0.03;
      timeline.forEach((d, idx) => {
        const showLabel = idx === 0 || idx === timeline.length - 1 || d.age % 5 === 0 || d.age === inputs.currentAge;
        if (!showLabel) return;
        const x = margin.left + barPadding + (idx / Math.max(1, nPoints - 1)) * (chartW - barPadding * 2);
        const label = document.createElementNS(svgNS, 'text');
        label.setAttribute('x', x);
        label.setAttribute('y', margin.top + chartH + 16);
        label.setAttribute('text-anchor', 'middle');
        label.setAttribute('fill', '#5c625c');
        label.setAttribute('font-size', '10');
        label.textContent = String(d.age);
        svg.appendChild(label);
      });
      const xTitle = document.createElementNS(svgNS, 'text');
      xTitle.setAttribute('x', margin.left + chartW / 2);
      xTitle.setAttribute('y', margin.top + chartH + 34);
      xTitle.setAttribute('text-anchor', 'middle');
      xTitle.setAttribute('fill', '#292d29');
      xTitle.setAttribute('font-size', '12');
      xTitle.setAttribute('font-weight', '600');
      xTitle.textContent = 'Age';
      svg.appendChild(xTitle);
      const yTitle = document.createElementNS(svgNS, 'text');
      yTitle.setAttribute('x', margin.left - 50);
      yTitle.setAttribute('y', margin.top + chartH / 2);
      yTitle.setAttribute('text-anchor', 'middle');
      yTitle.setAttribute('transform', 'rotate(-90, ' + (margin.left - 50) + ', ' + (margin.top + chartH / 2) + ')');
      yTitle.setAttribute('fill', '#292d29');
      yTitle.setAttribute('font-size', '12');
      yTitle.setAttribute('font-weight', '600');
      yTitle.textContent = 'Amount ($)';
      svg.appendChild(yTitle);
      const title = document.createElementNS(svgNS, 'text');
      title.setAttribute('x', margin.left + chartW / 2);
      title.setAttribute('y', margin.top - 8);
      title.setAttribute('text-anchor', 'middle');
      title.setAttribute('fill', '#292d29');
      title.setAttribute('font-size', '13');
      title.setAttribute('font-weight', '600');
      title.textContent = 'Account balances & annual income vs expenses by age';
      svg.appendChild(title);
      const cBrokerage = 'rgba(20, 106, 138, 0.85)';
      const cTraditional = 'rgba(107, 142, 35, 0.85)';
      const cRoth = 'rgba(194, 65, 93, 0.85)';
      const cIncome = 'rgba(36, 74, 58, 1)';
      const cExpense = 'rgba(176, 0, 32, 1)';
      const barW = Math.min(chartW / nPoints * 0.85, 40);
      for (let idx = 0; idx < nPoints; idx++) {
        const d = timeline[idx];
        const x = margin.left + barPadding + (idx / Math.max(1, nPoints - 1)) * (chartW - barPadding * 2);
        const barX = x - barW / 2;
        let stackY = margin.top + chartH;
        const barGroup = document.createElementNS(svgNS, 'g');
        barGroup.setAttribute('data-age', d.age);
        const stackValues = [ { val: d.brokerage, color: cBrokerage, show: showBrokerage }, { val: d.traditional, color: cTraditional, show: showTraditional }, { val: d.roth, color: cRoth, show: showRoth } ];
        for (let s = 0; s < stackValues.length; s++) {
          const val = stackValues[s].val;
          if (val <= 0 || !stackValues[s].show) continue;
          const barH = (val / yMax) * chartH;
          const rect = document.createElementNS(svgNS, 'rect');
          rect.setAttribute('x', barX);
          rect.setAttribute('y', stackY - barH);
          rect.setAttribute('width', barW);
          rect.setAttribute('height', barH);
          rect.setAttribute('fill', stackValues[s].color);
          rect.style.cursor = 'pointer';
          const title = document.createElementNS(svgNS, 'title');
          title.textContent = 'Age ' + d.age + '\nBrokerage: $' + Math.round(d.brokerage).toLocaleString() + '\nTraditional: $' + Math.round(d.traditional).toLocaleString() + '\nRoth: $' + Math.round(d.roth).toLocaleString() + '\nTotal: $' + Math.round(d.total).toLocaleString() + '\nAvailable income: $' + Math.round(d.availableIncome).toLocaleString() + '\nExpenses: $' + Math.round(d.expenses).toLocaleString() + (d.rmd > 0 ? '\nRMD: $' + Math.round(d.rmd).toLocaleString() : '') + (d.withdrawalsGross > 0 ? '\nDrawdown: $' + Math.round(d.withdrawalsGross).toLocaleString() : '') + (d.drawPenalty > 0 ? '\nEarly-withdrawal penalty: $' + Math.round(d.drawPenalty).toLocaleString() : '') + (d.tax > 0 ? '\nTax: $' + Math.round(d.tax).toLocaleString() : '');
          rect.appendChild(title);
          barGroup.appendChild(rect);
          stackY -= barH;
        }
        zoomGroup.appendChild(barGroup);
      }
      const linePointsIncome = [];
      const linePointsExpense = [];
      for (let idx = 0; idx < nPoints; idx++) {
        const d = timeline[idx];
        const x = margin.left + barPadding + (idx / Math.max(1, nPoints - 1)) * (chartW - barPadding * 2);
        const yIncome = margin.top + chartH - (d.availableIncome / yMax) * chartH;
        const yExpense = margin.top + chartH - (d.expenses / yMax) * chartH;
        linePointsIncome.push(x + ',' + yIncome);
        linePointsExpense.push(x + ',' + yExpense);
      }
      const incomeLine = document.createElementNS(svgNS, 'polyline');
      incomeLine.setAttribute('points', linePointsIncome.join(' '));
      incomeLine.setAttribute('fill', 'none');
      incomeLine.setAttribute('stroke', cIncome);
      incomeLine.setAttribute('stroke-width', '2');
      const expenseLine = document.createElementNS(svgNS, 'polyline');
      expenseLine.setAttribute('points', linePointsExpense.join(' '));
      expenseLine.setAttribute('fill', 'none');
      expenseLine.setAttribute('stroke', cExpense);
      expenseLine.setAttribute('stroke-width', '2');
      expenseLine.setAttribute('stroke-dasharray', '6,4');
      if (showIncome) {
        zoomGroup.appendChild(incomeLine);
        for (let idx = 0; idx < nPoints; idx++) {
          const d = timeline[idx];
          const x = margin.left + barPadding + (idx / Math.max(1, nPoints - 1)) * (chartW - barPadding * 2);
          const yIncome = margin.top + chartH - (d.availableIncome / yMax) * chartH;
          const dot = document.createElementNS(svgNS, 'circle');
          dot.setAttribute('cx', x);
          dot.setAttribute('cy', yIncome);
          dot.setAttribute('r', '4');
          dot.setAttribute('fill', cIncome);
          dot.setAttribute('opacity', '0.6');
          const t = document.createElementNS(svgNS, 'title');
          t.textContent = 'Age ' + d.age + '\nAvailable annual income: $' + Math.round(d.availableIncome).toLocaleString();
          dot.appendChild(t);
          zoomGroup.appendChild(dot);
        }
      }
      if (showExpense) {
        zoomGroup.appendChild(expenseLine);
        for (let idx = 0; idx < nPoints; idx++) {
          const d = timeline[idx];
          const x = margin.left + barPadding + (idx / Math.max(1, nPoints - 1)) * (chartW - barPadding * 2);
          const dot2 = document.createElementNS(svgNS, 'circle');
          dot2.setAttribute('cx', x);
          dot2.setAttribute('cy', margin.top + chartH - (d.expenses / yMax) * chartH);
          dot2.setAttribute('r', '4');
          dot2.setAttribute('fill', cExpense);
          dot2.setAttribute('opacity', '0.6');
          const t2 = document.createElementNS(svgNS, 'title');
          t2.textContent = 'Age ' + d.age + '\nAnnual expenses: $' + Math.round(d.expenses).toLocaleString();
          dot2.appendChild(t2);
          zoomGroup.appendChild(dot2);
        }
      }
      container.innerHTML = '';
      container.appendChild(svg);
      const legendDiv = document.createElement('div');
      legendDiv.style.cssText = 'display:flex; flex-wrap:wrap; gap:14px; margin-top:10px; font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; font-size:11px;';
      const legendItems = [
        { label: 'Brokerage', color: cBrokerage, key: 'brokerage' },
        { label: 'Traditional', color: cTraditional, key: 'traditional' },
        { label: 'Roth', color: cRoth, key: 'roth' },
        { label: 'Available annual income', color: cIncome, line: true, key: 'availableAnnualIncome' },
        { label: 'Annual expenses', color: cExpense, line: true, dash: true, key: 'annualExpenses' },
      ];
      for (const item of legendItems) {
        const itemDiv = document.createElement('div');
        itemDiv.style.cssText = 'display:flex; align-items:center; gap:6px; white-space:nowrap; cursor:pointer;';
        if (item.line) {
          const swatch = document.createElement('div');
          swatch.style.cssText = 'width:14px; height:2px; background:' + item.color + ';';
          if (item.dash) { swatch.style.borderBottom = '2px dashed ' + item.color; swatch.style.backgroundImage = 'none'; }
          itemDiv.appendChild(swatch);
        } else {
          const swatch = document.createElement('div');
          swatch.style.cssText = 'width:14px; height:14px; border:1px solid ' + item.color + '; background:' + item.color + ';';
          itemDiv.appendChild(swatch);
        }
        const text = document.createElement('span');
        text.textContent = item.label;
        text.style.color = hiddenAccounts.has(item.key) ? '#999999' : '#292d29';
        itemDiv.appendChild(text);
        itemDiv.title = 'Click to toggle ' + item.label;
        itemDiv.addEventListener('click', () => {
          if (hiddenAccounts.has(item.key)) hiddenAccounts.delete(item.key);
          else hiddenAccounts.add(item.key);
          text.style.color = hiddenAccounts.has(item.key) ? '#999999' : '#292d29';
          renderCharts(lastResult, lastInputs);
        });
        legendDiv.appendChild(itemDiv);
      }
      container.appendChild(legendDiv);
    } catch (err) {
      console.error('renderCharts failed:', err);
      showChartFallback('Chart failed to render. Refresh the page to retry.');
    }
  };

  const showChartFallback = (msg) => {
    try { const container = $('ffChartTimeline'); if (container) container.innerHTML = '<p style="color:var(--ff-ink-soft);text-align:center;padding:2rem;font-family:Inter,sans-serif;">' + msg + ' <a href="#" onclick="location.reload()" style="color:var(--ff-primary);text-decoration:underline;">Refresh page</a></p>'; } catch (_) {}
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

  const renderTotals = () => {
    try {
      const essential = parseInput(getInput('rent'), fieldForKey('rent')) + parseInput(getInput('groceries'), fieldForKey('groceries')) + parseInput(getInput('otherBills'), fieldForKey('otherBills')) + parseInput(getInput('otherEssential'), fieldForKey('otherEssential'));
      const lifestyle = parseInput(getInput('dining'), fieldForKey('dining')) + parseInput(getInput('travel'), fieldForKey('travel')) + parseInput(getInput('otherLifestyle'), fieldForKey('otherLifestyle'));
      if (essentialTotalValue) essentialTotalValue.textContent = money(essential);
      if (lifestyleTotalValue) lifestyleTotalValue.textContent = money(lifestyle);
    } catch (_) {}
  };

  const loadSaved = () => { try { const raw = localStorage.getItem(STORAGE_KEY); if (!raw) return null; return JSON.parse(raw); } catch (_) { return null; } };
  const saveInputs = (inputs) => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(inputs)); } catch (_) {} };
  const hasMeaningfulSaved = (saved) => FIELDS.some((f) => {
    if (f.type === 'select') return false;
    const v = saved[f.key];
    return v != null && String(v).replace(/,/g, '').trim() !== '' && Number(v) !== 0;
  });
  const hydrate = () => { try { const saved = loadSaved() || {}; const useDefaults = !hasMeaningfulSaved(saved); for (const f of FIELDS) { const el = form && form.elements && form.elements.namedItem ? form.elements.namedItem(f.key) : null; if (el) { if (el.type === 'checkbox') { el.checked = useDefaults ? !!f.default : (saved[f.key] != null ? saved[f.key] : f.default); } else if (f.type === 'select') { el.value = useDefaults ? String(f.default) : String(saved[f.key] != null ? saved[f.key] : f.default);       } else { el.value = useDefaults ? String(f.default) : String(saved[f.key] != null ? saved[f.key] : f.default); formatInputValue(el); syncSliderFromInput(f.key); } } } for (const f of FIELDS) { const s = getSlider(f.key); if (s) { const pct = s.max > s.min ? ((s.value - s.min) / (s.max - s.min) * 100) + '%' : '0%'; s.style.setProperty('--fill', pct); } } renderTotals(); } catch (_) {} };

  const allRaw = () => { const raw = {}; for (const f of FIELDS) raw[f.key] = getInput(f.key); return raw; };

  const doCalculate = () => {
    try {
      clearErrors();
      const out = calculate(allRaw());
      if (!out.ok) { renderErrors(out.errors); return; }
      saveInputs(out.inputs);
      lastResult = out.result;
      lastInputs = out.inputs;
      renderResult(out.result, out.inputs);
    } catch (err) { console.error('doCalculate failed:', err); try { errorsBox.hidden = false; errorList.innerHTML = '<li>Calculation failed: ' + (err && err.message ? err.message : String(err)) + '</li>'; if (resultsBox) resultsBox.hidden = true; } catch (_) {} }
  };

  const doReset = () => {
    try {
      for (const f of FIELDS) { const el = form && form.elements && form.elements.namedItem ? form.elements.namedItem(f.key) : null; if (el) { if (el.type === 'checkbox') el.checked = !!f.default; else if (f.type === 'select') el.value = String(f.default); else { el.value = String(f.default); formatInputValue(el); syncSliderFromInput(f.key); } } } for (const f of FIELDS) { const s = getSlider(f.key); if (s) { const pct = s.max > s.min ? ((s.value - s.min) / (s.max - s.min) * 100) + '%' : '0%'; s.style.setProperty('--fill', pct); } }
      clearErrors();
      if (resultsBox) resultsBox.hidden = true;
      renderTotals();
      try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
    } catch (_) {}
  };

  // ---- Event wiring ----
  try {
    form.addEventListener('focusin', (e) => { try { const el = e.target; if (el && el.matches && el.matches('input[type="text"][inputmode="numeric"]')) el.select(); } catch (_) {} });
    form.addEventListener('input', (e) => { try {
      if (e.target && e.target.matches && e.target.matches('input[type="range"][data-slider-for]')) {
        const pct = e.target.max > e.target.min
          ? ((e.target.value - e.target.min) / (e.target.max - e.target.min) * 100) + '%'
          : '0%';
        e.target.style.setProperty('--fill', pct);
        syncInputFromSlider(e.target.dataset.sliderFor, e.target.value);
      } else if (e.target && e.target.matches && e.target.matches('input[name]')) {
        formatInputValue(e.target);
        syncSliderFromInput(e.target.name);
        renderTotals();
      }
    } catch (_) {} });
    if (calcBtn) calcBtn.addEventListener('click', doCalculate);
    if (resetBtn) resetBtn.addEventListener('click', doReset);

    const chartContainer = $('ffChartTimeline');
    if (chartContainer) {
      // Mouse wheel zoom — data-space zoom around mouse position (axes stay fixed)
      chartContainer.addEventListener('wheel', (e) => {
        e.preventDefault();
        if (!lastResult || !lastInputs) return;
        const rect = chartContainer.getBoundingClientRect();
        const relPos = (e.clientX - rect.left) / rect.width;
        const currentRange = (zoomEndAge || lastInputs.retirementAge) - (zoomStartAge || lastInputs.currentAge);
        const newRange = Math.max(5, currentRange * (e.deltaY > 0 ? 1.3 : 0.77));
        const centerAge = (zoomStartAge || lastInputs.currentAge) + relPos * ((zoomEndAge || lastInputs.retirementAge) - (zoomStartAge || lastInputs.currentAge));
        let newStart = Math.max(lastInputs.currentAge, centerAge - newRange * relPos);
        let newEnd = Math.min(100, centerAge + newRange * (1 - relPos));
        newStart = Math.floor(newStart);
        newEnd = Math.ceil(newEnd);
        if (newEnd - newStart < 5) { if (newStart === lastInputs.currentAge) newEnd = Math.min(100, newStart + 5); else newStart = Math.max(lastInputs.currentAge, newEnd - 5); }
        zoomStartAge = newStart; zoomEndAge = newEnd;
        renderCharts(lastResult, lastInputs);
      }, { passive: false });

      // Drag to pan — data-space drag around mouse position (axes stay fixed)
      chartContainer.addEventListener('mousedown', (e) => {
        e.preventDefault();
        if (!lastResult || !lastInputs) return;
        isDragging = true;
        dragStartX = e.clientX;
        dragStartY = e.clientY;
        dragStartZoomStartAge = zoomStartAge || lastInputs.currentAge;
        dragStartZoomEndAge = zoomEndAge || lastInputs.retirementAge;
        chartContainer.style.cursor = 'grabbing';
      }, { passive: false });

      window.addEventListener('mousemove', (e) => {
        if (!isDragging || !lastResult || !lastInputs) return;
        const rect = chartContainer.getBoundingClientRect();
        const relPos = (e.clientX - rect.left) / rect.width;
        const currentRange = (zoomEndAge || lastInputs.retirementAge) - (zoomStartAge || lastInputs.currentAge);
        const rangeWidth = currentRange;
        const dxFraction = (e.clientX - dragStartX) / rect.width;
        const ageShift = dxFraction * rangeWidth;
        const newStart = Math.max(lastInputs.currentAge, dragStartZoomStartAge - ageShift);
        let newEnd = Math.min(100, dragStartZoomEndAge - ageShift);
        if (newEnd - newStart < 5) {
          if (newStart === lastInputs.currentAge) newEnd = Math.min(100, newStart + 5);
          else newStart = Math.max(lastInputs.currentAge, newEnd - 5);
        }
        zoomStartAge = newStart; zoomEndAge = newEnd;
        renderCharts(lastResult, lastInputs);
      }, { passive: false });

      window.addEventListener('mouseup', () => {
        isDragging = false;
        if (chartContainer) chartContainer.style.cursor = 'default';
      });
    }
  } catch (_) {}

  // Initialize
  try {
    // Populate state dropdown with all 50 states + DC from shared data.
    const stateSel = form && form.elements && form.elements.namedItem ? form.elements.namedItem('state') : null;
    if (stateSel && window.US_STATES) {
      const savedValue = stateSel.value;
      stateSel.innerHTML = '';
      for (const st of window.US_STATES) {
        const o = document.createElement('option');
        o.value = st.code;
        o.textContent = st.name + ' (' + st.code + ')';
        stateSel.appendChild(o);
      }
      if (window.US_STATES.some((st) => st.code === savedValue)) stateSel.value = savedValue;
      else stateSel.value = window.US_STATES[0].code;
    }
    hydrate();
  } catch (_) {}
})();
