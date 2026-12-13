// Reoptimize Life — Car Ownership & Transportation Cost Calculator (website)
// Client-only calculator. No backend call; inputs persist in localStorage.

(function () {
  // ---- Storage key ----
  const STORAGE_KEY = 'car_ownership_calculator.inputs.v1';

  // ---- Field descriptors ----
  const FIELDS = [
    { key: 'purchasePrice', label: 'New vehicle purchase price', suffix: '$', default: 40000 },
    { key: 'usedPurchasePrice', label: 'Used vehicle purchase price', suffix: '$', default: 22000 },
    { key: 'downPayment', label: 'Down payment', suffix: '$', default: 6000 },
    { key: 'loanInterestRate', label: 'Loan interest rate', suffix: '%', default: 6.5, max: 50 },
    { key: 'loanTermYears', label: 'Loan term', suffix: 'yr', type: 'number', default: 5, min: 1, max: 10 },
    { key: 'expectedResaleValue', label: 'Expected resale value (current value if keeping existing)', suffix: '$', default: 15000 },
    { key: 'annualMileage', label: 'Annual mileage', suffix: 'mi', default: 12000, min: 0 },
    { key: 'expectedDepreciationPct', label: 'Expected depreciation', suffix: '% / yr', default: 15, max: 80 },
    { key: 'leaseMonthlyPayment', label: 'Monthly lease payment', suffix: '$', default: 450 },
    { key: 'leaseTermYears', label: 'Lease term', suffix: 'yr', type: 'number', default: 3, min: 1, max: 5 },
    { key: 'leaseDownPayment', label: 'Lease drive-off / down payment', suffix: '$', default: 3000 },
    { key: 'insuranceAnnual', label: 'Insurance', suffix: '$ / yr', default: 1800 },
    { key: 'fuelAnnual', label: 'Fuel or electricity', suffix: '$ / yr', default: 1800 },
    { key: 'maintenanceAnnual', label: 'Maintenance', suffix: '$ / yr', default: 600 },
    { key: 'repairsAnnual', label: 'Repairs', suffix: '$ / yr', default: 400 },
    { key: 'registrationAnnual', label: 'Registration', suffix: '$ / yr', default: 250 },
    { key: 'taxesAnnual', label: 'Taxes', suffix: '$ / yr', default: 300 },
    { key: 'parkingAnnual', label: 'Parking', suffix: '$ / yr', default: 0 },
    { key: 'tollsAnnual', label: 'Tolls', suffix: '$ / yr', default: 0 },
    { key: 'publicTransitMonthly', label: 'Public transit', suffix: '$ / mo', default: 100 },
    { key: 'rideshareMonthly', label: 'Rideshare', suffix: '$ / mo', default: 150 },
    { key: 'rentalsMonthly', label: 'Vehicle rentals', suffix: '$ / mo', default: 100 },
    { key: 'otherAltMonthly', label: 'Other transportation', suffix: '$ / mo', default: 0 },
    { key: 'investmentReturnPct', label: 'Expected investment return', suffix: '% / yr', default: 7, max: 50 },
    { key: 'includeOpportunityCost', label: 'Include opportunity cost of capital in total cost comparison', type: 'checkbox', default: true },
  ];

  const HORIZONS = [3, 5, 10];
  const MAX_BREAK_EVEN_YEARS = 30;
  const EXISTING_MAINT_UPLIFT = 0.5; // 50% uplift on maintenance+repairs for aging vehicle
  const USED_DEPR_FACTOR = 0.75;     // used cars depreciate slower than new
  const EXISTING_DEPR_FACTOR = 0.60; // existing vehicles depreciate slower still

  // ---- DOM refs ----
  const $ = (sel) => document.querySelector(sel);
  const form = $('#car-form');
  const calcBtn = $('#car-calc-btn');
  const resetBtn = $('#car-reset-btn');
  const errorsBox = $('#car-errors');
  const errorList = $('#car-error-list');
  const resultsBox = $('#car-results');

  const RES = {
    annualOperating: $('#car-res-annualOperating'),
    altAnnual: $('#car-res-altAnnual'),
    monthlyPaymentNew: $('#car-res-monthlyPaymentNew'),
    monthlyPaymentUsed: $('#car-res-monthlyPaymentUsed'),
    best5YrScenario: $('#car-res-best5YrScenario'),
    breakEvenSummary: $('#car-res-breakEvenSummary'),
    verdictText: $('#car-verdict-text'),
    verdictBox: $('#car-verdict'),
    comparisonTableBody: $('#carComparisonTableBody'),
    breakdownTableBody: $('#carBreakdownTableBody'),
    chartContainer: $('#carComparisonChart'),
  };

  const operatingTotalValue = $('#car-operating-total-value');
  const altTotalValue = $('#car-alt-total-value');

  // ---- Helpers ----
  const money = (v) => {
    try { return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(v); } catch (_) { return '$' + String(Math.round(v)); }
  };

  const moneyDecimal = (v) => {
    try { return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v); } catch (_) { return '$' + v.toFixed(2); }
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
    try {
      const el = form && form.elements && form.elements.namedItem ? form.elements.namedItem(key) : null;
      if (el) el.classList.toggle('car-invalid', invalid);
    } catch (_) {}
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

  const updateLiveTotals = () => {
    try {
      const operating = (
        parseInput(getInput('insuranceAnnual'), fieldForKey('insuranceAnnual')) +
        parseInput(getInput('fuelAnnual'), fieldForKey('fuelAnnual')) +
        parseInput(getInput('maintenanceAnnual'), fieldForKey('maintenanceAnnual')) +
        parseInput(getInput('repairsAnnual'), fieldForKey('repairsAnnual')) +
        parseInput(getInput('registrationAnnual'), fieldForKey('registrationAnnual')) +
        parseInput(getInput('taxesAnnual'), fieldForKey('taxesAnnual')) +
        parseInput(getInput('parkingAnnual'), fieldForKey('parkingAnnual')) +
        parseInput(getInput('tollsAnnual'), fieldForKey('tollsAnnual'))
      );
      const alt = (
        parseInput(getInput('publicTransitMonthly'), fieldForKey('publicTransitMonthly')) +
        parseInput(getInput('rideshareMonthly'), fieldForKey('rideshareMonthly')) +
        parseInput(getInput('rentalsMonthly'), fieldForKey('rentalsMonthly')) +
        parseInput(getInput('otherAltMonthly'), fieldForKey('otherAltMonthly'))
      );
      if (operatingTotalValue) operatingTotalValue.textContent = money(operating) + ' / yr' + '  (~' + money(operating / 12) + ' / mo)';
      if (altTotalValue) altTotalValue.textContent = money(alt) + ' / mo' + '  (~' + money(alt * 12) + ' / yr)';
    } catch (_) {}
  };

  // ---- Pure calculation functions ----

  // Month-by-month loan amortization. Returns per-year snapshots up to maxYears.
  const computeAmortization = (loanAmount, annualRatePct, termYears, maxYears) => {
    const r = annualRatePct / 100.0 / 12.0;
    const totalMonths = termYears * 12;
    let pmt;
    if (loanAmount <= 0) {
      pmt = 0;
    } else if (r === 0) {
      pmt = loanAmount / totalMonths;
    } else {
      pmt = loanAmount * r / (1.0 - Math.pow(1.0 + r, -totalMonths));
    }

    let balance = loanAmount;
    let cumInterest = 0;
    let cumPayments = 0;
    const yearly = []; // index = year (1-based), value = snapshot at end of that year

    for (let m = 1; m <= totalMonths; m++) {
      const interest = balance * r;
      const principalPart = Math.min(balance, pmt - interest);
      balance -= principalPart;
      cumInterest += interest;
      cumPayments += pmt;

      if (m % 12 === 0) {
        const year = m / 12;
        yearly[year] = {
          remainingBalance: balance,
          interestPaidYear: interest, // interest paid in this specific year (need per-year tracking)
          cumulativeInterest: cumInterest,
          paymentsMade: cumPayments,
        };
      }
    }

    // Compute per-year interest by differencing cumulative
    const perYear = [];
    let prevCumInterest = 0;
    let prevCumPayments = 0;
    for (let y = 1; y <= maxYears; y++) {
      const snap = yearly[y];
      let remainingBalance, interestPaidYear, cumulativeInterest, paymentsMade;
      if (snap) {
        remainingBalance = snap.remainingBalance;
        interestPaidYear = snap.cumulativeInterest - prevCumInterest;
        cumulativeInterest = snap.cumulativeInterest;
        paymentsMade = snap.paymentsMade;
        prevCumInterest = snap.cumulativeInterest;
        prevCumPayments = snap.paymentsMade;
      } else {
        // Loan paid off before this year
        remainingBalance = 0;
        interestPaidYear = 0;
        cumulativeInterest = prevCumInterest;
        paymentsMade = prevCumPayments;
      }
      perYear.push({ year: y, remainingBalance, interestPaidYear, cumulativeInterest, paymentsMade });
    }

    return { monthlyPayment: pmt, perYear };
  };

  // Geometric depreciation: value after N years = initial * (1 - rate)^N
  const computeDepreciation = (initialValue, annualDeprPct, years) => {
    const rate = annualDeprPct / 100.0;
    const resaleValue = Math.max(0, initialValue * Math.pow(1.0 - rate, years));
    const depreciation = Math.max(0, initialValue - resaleValue);
    return { resaleValue, depreciation, rate };
  };

  // Opportunity cost: month-by-month simulation of investing capital not spent on vehicle.
  // upfrontCapital: lump sum saved at month 0 (down payment, lease drive-off, or resale value of existing)
  // monthlyVehicleCashOutFn(monthIndex): total monthly cash outflow for the vehicle scenario at that month (1-based)
  // altMonthly: monthly alternative transportation cost
  // investReturnPct: annual expected return %
  // years: horizon
  const computeOpportunityCost = (upfrontCapital, monthlyVehicleCashOutFn, altMonthly, investReturnPct, years) => {
    const r = (investReturnPct / 100.0) / 12.0;
    const totalMonths = years * 12;
    let portfolio = upfrontCapital;
    let cumulativeFreed = 0; // sum of monthlyFreed (cash flow difference)
    for (let m = 1; m <= totalMonths; m++) {
      const vehicleOut = monthlyVehicleCashOutFn(m);
      const monthlyFreed = vehicleOut - altMonthly;
      cumulativeFreed += monthlyFreed;
      portfolio = portfolio * (1.0 + r) + monthlyFreed;
    }
    const totalContributed = upfrontCapital + cumulativeFreed;
    const investmentGrowth = portfolio - totalContributed;
    return { portfolio, totalContributed, investmentGrowth, upfrontCapital, cumulativeFreed };
  };

  // Break-even: find the first year (1 decimal) where cumulative vehicle cost <= cumulative alternative cost.
  // vehicleAnnualCostFn(year): total vehicle cost at end of that year (cash or economic basis)
  // altAnnual: alternative annual cost
  // maxYears: upper bound to search
  const computeBreakEvenYears = (vehicleAnnualCostFn, altAnnual, maxYears) => {
    // Search monthly for precision
    const totalMonths = maxYears * 12;
    for (let m = 1; m <= totalMonths; m++) {
      const t = m / 12.0;
      const vehicleCost = vehicleAnnualCostFn(t);
      const altCost = altAnnual * t;
      if (vehicleCost <= altCost) {
        return t;
      }
    }
    return null; // never within maxYears
  };

  // ---- Scenario computations ----

  const computeBuyScenario = (label, price, downPayment, ratePct, termYears, deprPct, operatingAnnual, annualMileage, altMonthly, investReturnPct, includeOppCost) => {
    const loanAmount = Math.max(0, price - downPayment);
    const amort = computeAmortization(loanAmount, ratePct, termYears, Math.max(MAX_BREAK_EVEN_YEARS, 10));
    const monthlyPayment = amort.monthlyPayment;

    const horizons = HORIZONS.map((N) => {
      const snap = amort.perYear[N - 1] || amort.perYear[amort.perYear.length - 1];
      const remainingBalance = snap.remainingBalance;
      const interestPaid = snap.cumulativeInterest;
      const paymentsMade = snap.paymentsMade;

      const depr = computeDepreciation(price, deprPct, N);
      const resaleValue = depr.resaleValue;
      const depreciation = depr.depreciation;

      // Net sale proceeds: resale minus remaining loan balance (can be negative if underwater)
      const netSaleProceeds = resaleValue - remainingBalance;

      // Total net cash cost: down payment + payments + operating - resale proceeds
      const totalNetCashCost = downPayment + paymentsMade + operatingAnnual * N - netSaleProceeds;

      // Economic cost: depreciation + interest + operating costs
      const economicCost = depreciation + interestPaid + operatingAnnual * N;

      const annualCost = totalNetCashCost / N;
      const monthlyCost = annualCost / 12;
      const costPerMile = annualMileage > 0 ? totalNetCashCost / (annualMileage * N) : null;

      // Opportunity cost
      let opportunityCost = 0;
      let oppPortfolio = 0;
      if (includeOppCost) {
        // Monthly vehicle cash outflow: loan payment (while active) + operating / 12
        const loanMonths = termYears * 12;
        const monthlyVehicleCashOutFn = (m) => {
          const pmtPart = m <= loanMonths ? monthlyPayment : 0;
          return pmtPart + operatingAnnual / 12.0;
        };
        const opp = computeOpportunityCost(downPayment, monthlyVehicleCashOutFn, altMonthly, investReturnPct, N);
        opportunityCost = opp.portfolio;
        oppPortfolio = opp.portfolio;
      }

      return {
        years: N,
        totalNetCashCost,
        economicCost,
        annualCost,
        monthlyCost,
        costPerMile,
        depreciation,
        interestPaid,
        operatingCosts: operatingAnnual * N,
        netSaleProceeds,
        paymentsMade,
        downPayment,
        remainingBalance,
        resaleValue,
        opportunityCost,
        oppPortfolio,
      };
    });

    // Yearly curve for break-even (economic cost basis)
    const yearlyCurve = [];
    for (let y = 1; y <= MAX_BREAK_EVEN_YEARS; y++) {
      const snap = amort.perYear[y - 1] || amort.perYear[amort.perYear.length - 1];
      const remainingBalance = snap.remainingBalance;
      const interestPaid = snap.cumulativeInterest;
      const paymentsMade = snap.paymentsMade;
      const depr = computeDepreciation(price, deprPct, y);
      const resaleValue = depr.resaleValue;
      const depreciation = depr.depreciation;
      const netSaleProceeds = resaleValue - remainingBalance;
      const totalNetCashCost = downPayment + paymentsMade + operatingAnnual * y - netSaleProceeds;
      const economicCost = depreciation + interestPaid + operatingAnnual * y;
      yearlyCurve.push({ year: y, totalNetCashCost, economicCost });
    }

    return { label, monthlyPayment, loanAmount, horizons, yearlyCurve };
  };

  const computeLeaseScenario = (label, leaseMonthly, leaseTermYears, leaseDown, operatingAnnual, maintenanceAnnual, repairsAnnual, annualMileage, altMonthly, investReturnPct, includeOppCost) => {
    // Lease operating costs exclude maintenance & repairs (typically warranty-covered)
    const leaseOperatingAnnual = operatingAnnual - maintenanceAnnual - repairsAnnual;

    const horizons = HORIZONS.map((N) => {
      const leasePeriods = Math.ceil(N / leaseTermYears);
      const leasePaymentsTotal = leaseDown * leasePeriods + leaseMonthly * 12 * N;
      const totalCost = leasePaymentsTotal + leaseOperatingAnnual * N;
      const annualCost = totalCost / N;
      const monthlyCost = annualCost / 12;
      const costPerMile = annualMileage > 0 ? totalCost / (annualMileage * N) : null;

      let opportunityCost = 0;
      if (includeOppCost) {
        const monthlyVehicleCashOutFn = (m) => {
          // Lease payment every month; drive-off fee at start of each lease period
          const driveOffThisMonth = (m - 1) % (leaseTermYears * 12) === 0 ? leaseDown : 0;
          return leaseMonthly + leaseOperatingAnnual / 12.0 + driveOffThisMonth;
        };
        const opp = computeOpportunityCost(leaseDown, monthlyVehicleCashOutFn, altMonthly, investReturnPct, N);
        opportunityCost = opp.portfolio;
      }

      return {
        years: N,
        totalNetCashCost: totalCost,
        economicCost: totalCost, // no depreciation or interest for lessee
        annualCost,
        monthlyCost,
        costPerMile,
        depreciation: 0,
        interestPaid: 0,
        operatingCosts: leaseOperatingAnnual * N,
        netSaleProceeds: 0,
        paymentsMade: leasePaymentsTotal,
        downPayment: leaseDown,
        remainingBalance: 0,
        resaleValue: 0,
        opportunityCost,
        oppPortfolio: opportunityCost,
      };
    });

    const yearlyCurve = [];
    for (let y = 1; y <= MAX_BREAK_EVEN_YEARS; y++) {
      const leasePeriods = Math.ceil(y / leaseTermYears);
      const leasePaymentsTotal = leaseDown * leasePeriods + leaseMonthly * 12 * y;
      const totalCost = leasePaymentsTotal + leaseOperatingAnnual * y;
      yearlyCurve.push({ year: y, totalNetCashCost: totalCost, economicCost: totalCost });
    }

    return { label, monthlyPayment: leaseMonthly, loanAmount: 0, horizons, yearlyCurve };
  };

  const computeExistingScenario = (label, currentValue, deprPct, operatingAnnual, maintenanceAnnual, repairsAnnual, annualMileage, altMonthly, investReturnPct, includeOppCost) => {
    const existingDeprPct = deprPct * EXISTING_DEPR_FACTOR;
    const existingOperatingAnnual = operatingAnnual + EXISTING_MAINT_UPLIFT * (maintenanceAnnual + repairsAnnual);

    const horizons = HORIZONS.map((N) => {
      const depr = computeDepreciation(currentValue, existingDeprPct, N);
      const resaleValue = depr.resaleValue;
      const depreciation = depr.depreciation;

      const totalNetCashCost = existingOperatingAnnual * N; // no down payment, no loan
      const economicCost = depreciation + existingOperatingAnnual * N;
      const annualCost = totalNetCashCost / N;
      const monthlyCost = annualCost / 12;
      const costPerMile = annualMileage > 0 ? totalNetCashCost / (annualMileage * N) : null;

      let opportunityCost = 0;
      if (includeOppCost) {
        // If you sold the existing vehicle, you'd have currentValue to invest
        // Monthly cost is operating / 12
        const monthlyVehicleCashOutFn = (m) => existingOperatingAnnual / 12.0;
        const opp = computeOpportunityCost(currentValue, monthlyVehicleCashOutFn, altMonthly, investReturnPct, N);
        opportunityCost = opp.portfolio;
      }

      return {
        years: N,
        totalNetCashCost,
        economicCost,
        annualCost,
        monthlyCost,
        costPerMile,
        depreciation,
        interestPaid: 0,
        operatingCosts: existingOperatingAnnual * N,
        netSaleProceeds: resaleValue,
        paymentsMade: 0,
        downPayment: 0,
        remainingBalance: 0,
        resaleValue,
        opportunityCost,
        oppPortfolio: opportunityCost,
      };
    });

    const yearlyCurve = [];
    for (let y = 1; y <= MAX_BREAK_EVEN_YEARS; y++) {
      const depr = computeDepreciation(currentValue, existingDeprPct, y);
      const resaleValue = depr.resaleValue;
      const depreciation = depr.depreciation;
      const totalNetCashCost = existingOperatingAnnual * y;
      const economicCost = depreciation + existingOperatingAnnual * y;
      yearlyCurve.push({ year: y, totalNetCashCost, economicCost });
    }

    return { label, monthlyPayment: 0, loanAmount: 0, horizons, yearlyCurve };
  };

  const computeAlternativeScenario = (label, altMonthly, annualMileage, investReturnPct, includeOppCost) => {
    const altAnnual = altMonthly * 12;
    const horizons = HORIZONS.map((N) => {
      const totalCost = altAnnual * N;
      const annualCost = totalCost / N;
      const monthlyCost = altMonthly;
      const costPerMile = annualMileage > 0 ? totalCost / (annualMileage * N) : null;

      let opportunityCost = 0;
      if (includeOppCost) {
        // No capital tied up in vehicle; monthly freed = vehicle cost would be 0 minus altMonthly (negative)
        // Actually for alternative scenario itself, opportunity cost is just the alt cost invested vs nothing
        // We treat opportunity cost as 0 for the baseline alternative (it's the reference point)
        opportunityCost = 0;
      }

      return {
        years: N,
        totalNetCashCost: totalCost,
        economicCost: totalCost,
        annualCost,
        monthlyCost,
        costPerMile,
        depreciation: 0,
        interestPaid: 0,
        operatingCosts: 0,
        netSaleProceeds: 0,
        paymentsMade: totalCost,
        downPayment: 0,
        remainingBalance: 0,
        resaleValue: 0,
        opportunityCost: 0,
        oppPortfolio: 0,
      };
    });

    const yearlyCurve = [];
    for (let y = 1; y <= MAX_BREAK_EVEN_YEARS; y++) {
      yearlyCurve.push({ year: y, totalNetCashCost: altAnnual * y, economicCost: altAnnual * y });
    }

    return { label, monthlyPayment: altMonthly, loanAmount: 0, horizons, yearlyCurve, altAnnual };
  };

  // ---- Main calculation ----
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
    const pp = parsed['purchasePrice'] || 0;
    const dp = parsed['downPayment'] || 0;
    if (dp > pp && pp > 0) {
      errors['downPayment'] = 'Down payment cannot exceed purchase price';
    }
    if (Object.keys(errors).length > 0) return { ok: false, errors };

    const i = parsed;

    const operatingAnnual = (
      i.insuranceAnnual + i.fuelAnnual + i.maintenanceAnnual + i.repairsAnnual +
      i.registrationAnnual + i.taxesAnnual + i.parkingAnnual + i.tollsAnnual
    );
    const altMonthly = i.publicTransitMonthly + i.rideshareMonthly + i.rentalsMonthly + i.otherAltMonthly;
    const altAnnual = altMonthly * 12;

    const includeOppCost = i.includeOpportunityCost === true;

    const buyNew = computeBuyScenario(
      'Buy New', i.purchasePrice, i.downPayment, i.loanInterestRate, i.loanTermYears,
      i.expectedDepreciationPct, operatingAnnual, i.annualMileage, altMonthly, i.investmentReturnPct, includeOppCost
    );
    const buyUsed = computeBuyScenario(
      'Buy Used', i.usedPurchasePrice, Math.min(i.downPayment, i.usedPurchasePrice), i.loanInterestRate, i.loanTermYears,
      i.expectedDepreciationPct * USED_DEPR_FACTOR, operatingAnnual, i.annualMileage, altMonthly, i.investmentReturnPct, includeOppCost
    );
    const lease = computeLeaseScenario(
      'Lease', i.leaseMonthlyPayment, i.leaseTermYears, i.leaseDownPayment,
      operatingAnnual, i.maintenanceAnnual, i.repairsAnnual,
      i.annualMileage, altMonthly, i.investmentReturnPct, includeOppCost
    );
    const existing = computeExistingScenario(
      'Keep Existing', i.expectedResaleValue, i.expectedDepreciationPct,
      operatingAnnual, i.maintenanceAnnual, i.repairsAnnual,
      i.annualMileage, altMonthly, i.investmentReturnPct, includeOppCost
    );
    const alternative = computeAlternativeScenario(
      'Public Transit / Rideshare', altMonthly, i.annualMileage, i.investmentReturnPct, includeOppCost
    );

    const scenarios = [buyNew, buyUsed, lease, existing, alternative];

    // Find best 5-year scenario by economic cost
    const fiveYr = scenarios.map((s) => s.horizons[1]); // index 1 = 5 years
    const bestIdx = fiveYr.reduce((best, cur, idx) => (cur.economicCost < fiveYr[best].economicCost ? idx : best), 0);
    const bestScenario = scenarios[bestIdx].label;

    // Break-even: compare each vehicle scenario's yearly curve against alternative
    const altCurve = alternative.yearlyCurve;
    const breakEvenResults = scenarios.slice(0, 4).map((s) => {
      const vehicleFn = (t) => {
        // Interpolate yearly curve
        const y = Math.floor(t);
        const frac = t - y;
        if (y >= MAX_BREAK_EVEN_YEARS) return s.yearlyCurve[MAX_BREAK_EVEN_YEARS - 1].economicCost;
        const y1 = s.yearlyCurve[Math.max(0, y - 1)];
        const y2 = s.yearlyCurve[Math.min(MAX_BREAK_EVEN_YEARS - 1, y)];
        if (!y1 || !y2) return y1 ? y1.economicCost : 0;
        return y1.economicCost + (y2.economicCost - y1.economicCost) * frac;
      };
      const altFn = (t) => {
        const y = Math.floor(t);
        const frac = t - y;
        if (y >= MAX_BREAK_EVEN_YEARS) return altCurve[MAX_BREAK_EVEN_YEARS - 1].economicCost;
        const y1 = altCurve[Math.max(0, y - 1)];
        const y2 = altCurve[Math.min(MAX_BREAK_EVEN_YEARS - 1, y)];
        if (!y1 || !y2) return y1 ? y1.economicCost : 0;
        return y1.economicCost + (y2.economicCost - y1.economicCost) * frac;
      };

      // Vehicle breaks even vs alternative when vehicle cumulative cost <= alternative cumulative cost
      const beYears = computeBreakEvenYears(
        (t) => vehicleFn(t) - altFn(t), // difference: vehicle - alt; we want when diff <= 0
        0, // altAnnual already subtracted in vehicleFn
        MAX_BREAK_EVEN_YEARS
      );
      return { scenario: s.label, breakEvenYears: beYears };
    });

    // Overall break-even summary: best vehicle scenario vs alternative
    const bestBe = breakEvenResults.reduce((best, cur) => {
      if (cur.breakEvenYears === null) return best;
      if (best === null || cur.breakEvenYears < best.breakEvenYears) return cur;
      return best;
    }, null);

    // Verdict text
    let verdictText = '';
    if (bestBe && bestBe.breakEvenYears != null) {
      if (bestBe.breakEvenYears <= 1) {
        verdictText = 'The alternative is cheaper from the start. Consider not owning.';
      } else {
        verdictText = bestBe.scenario + ' breaks even vs. the alternative in about ' + bestBe.breakEvenYears.toFixed(1) + ' years. Before that, the alternative is cheaper; after that, owning wins.';
      }
    } else {
      verdictText = 'The alternative remains cheaper than owning for up to 30 years under these assumptions.';
    }

    // Net worth difference at 5 years (alternative vs best vehicle scenario)
    const fiveYrBest = fiveYr[bestIdx];
    const fiveYrAlt = alternative.horizons[1];
    const netWorthDiff = fiveYrAlt.totalNetCashCost - fiveYrBest.totalNetCashCost; // positive means alt is more expensive (owning saves money)

    return { ok: true, inputs: i, result: {
      scenarios,
      buyNew, buyUsed, lease, existing, alternative,
      operatingAnnual,
      altMonthly,
      altAnnual,
      bestScenario,
      best5YrEconomicCost: fiveYrBest.economicCost,
      best5YrNetCashCost: fiveYrBest.totalNetCashCost,
      breakEvenResults,
      bestBreakEven: bestBe,
      netWorthDiff5Yr: netWorthDiff,
      includeOppCost,
    } };
  };

  // ---- Rendering ----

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

  const fmtYears = (y) => {
    if (y === null) return 'Never (>30 yr)';
    if (y <= 1) return 'Year 1 (alt cheaper)';
    return y.toFixed(1) + ' yrs';
  };

  const fmtBreakEven = (be) => {
    if (!be || be.breakEvenYears === null) return '—';
    return fmtYears(be.breakEvenYears);
  };

  // Note: the comparison table shows all 5 scenarios side by side at each horizon.
  // We render it for the 5-year horizon by default, but could be made dynamic.
  const renderComparisonTable = (result) => {
    const container = RES.comparisonTableBody;
    if (!container) return;
    // Use 5-year horizon (index 1) for the comparison table
    const horizonIdx = 1;
    const rows = result.scenarios.map((s) => {
      const h = s.horizons[horizonIdx];
      const be = result.breakEvenResults.find((b) => b.scenario === s.label);
      return `
        <tr>
          <td>${s.label}</td>
          <td class="car-numeric">${money(h.monthlyCost)}</td>
          <td class="car-numeric">${money(h.annualCost)}</td>
          <td class="car-numeric">${money(s.horizons[0].totalNetCashCost)}</td>
          <td class="car-numeric${s.label === result.bestScenario ? ' car-highlight-col' : ''}">${money(h.totalNetCashCost)}</td>
          <td class="car-numeric">${money(s.horizons[2].totalNetCashCost)}</td>
          <td class="car-numeric">${h.costPerMile != null ? moneyDecimal(h.costPerMile) + '/mi' : '—'}</td>
          <td class="car-numeric">${money(h.oppPortfolio)}</td>
          <td class="car-numeric">${fmtBreakEven(be)}</td>
        </tr>
      `;
    }).join('');
    container.innerHTML = rows;
  };

  const renderBreakdownTable = (result, horizonYears) => {
    const container = RES.breakdownTableBody;
    if (!container) return;
    const horizonIdx = HORIZONS.indexOf(horizonYears);
    if (horizonIdx < 0) return;

    const rows = [
      { label: 'Down payment / drive-off', key: 'downPayment', fmt: money },
      { label: 'Loan / lease payments', key: 'paymentsMade', fmt: money },
      { label: 'Operating costs (insurance, fuel, maintenance, etc.)', key: 'operatingCosts', fmt: money },
      { label: 'Net sale / resale proceeds', key: 'netSaleProceeds', fmt: money },
      { label: 'Net cash cost (out of pocket)', key: 'totalNetCashCost', fmt: money, bold: true },
      { label: 'Depreciation (value consumed)', key: 'depreciation', fmt: money },
      { label: 'Financing interest', key: 'interestPaid', fmt: money },
      { label: 'Economic cost (cash + depreciation)', key: 'economicCost', fmt: money, bold: true },
      { label: 'Opportunity cost (invested capital FV)', key: 'oppPortfolio', fmt: money },
    ];

    const scenarioLabels = ['Buy New', 'Buy Used', 'Lease', 'Keep Existing', 'Alternative'];
    const scenarioMap = { 'Buy New': result.buyNew, 'Buy Used': result.buyUsed, 'Lease': result.lease, 'Keep Existing': result.existing, 'Alternative': result.alternative };

    const html = rows.map((row) => {
      const cells = scenarioLabels.map((lbl) => {
        const s = scenarioMap[lbl];
        const h = s.horizons[horizonIdx];
        let val = h[row.key];
        let cls = 'car-numeric';
        if (row.bold) cls += ' car-highlight';
        if (lbl === result.bestScenario) cls += ' car-highlight-col';
        // Show proceeds as negative (money back)
        const display = row.key === 'netSaleProceeds' ? (val !== 0 ? (val > 0 ? '−' + money(val) : '+' + money(Math.abs(val)) + ' owed') : money(0)) : row.fmt(val);
        return `<td class="${cls}">${display}</td>`;
      }).join('');
      return `<tr><td style="font-weight:500;">${row.label}</td>${cells}</tr>`;
    }).join('');
    container.innerHTML = html;
  };

  const renderChart = (result) => {
    const container = RES.chartContainer;
    if (!container) return;
    container.innerHTML = '';

    const width = container.clientWidth || 700;
    const height = 300;
    const margin = { top: 30, right: 80, bottom: 50, left: 90 };
    const chartW = width - margin.left - margin.right;
    const chartH = height - margin.top - margin.bottom;

    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('width', width);
    svg.setAttribute('height', height);
    svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    svg.style.fontFamily = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    svg.style.fontSize = '11px';
    svg.style.display = 'block';

    // Use 5-year economic cost components
    const hIdx = 1; // 5 years
    const scenarios = [
      { label: 'Buy New', s: result.buyNew, color: 'rgba(23, 43, 58, 0.85)' },
      { label: 'Buy Used', s: result.buyUsed, color: 'rgba(62, 124, 120, 0.85)' },
      { label: 'Lease', s: result.lease, color: 'rgba(176, 0, 32, 0.85)' },
      { label: 'Keep Existing', s: result.existing, color: 'rgba(107, 142, 35, 0.85)' },
      { label: 'Alternative', s: result.alternative, color: 'rgba(194, 65, 93, 0.85)' },
    ];

    // Components: depreciation, interest, operating, opportunity cost
    const compLabels = ['Depreciation', 'Financing interest', 'Operating costs', 'Opportunity cost'];
    const compColors = [
      'rgba(23, 43, 58, 0.9)',
      'rgba(176, 0, 32, 0.7)',
      'rgba(62, 124, 120, 0.7)',
      'rgba(107, 142, 35, 0.5)',
    ];

    // Build stacked data per scenario
    const stacks = scenarios.map((sc) => {
      const h = sc.s.horizons[hIdx];
      return {
        label: sc.label,
        color: sc.color,
        total: h.economicCost,
        parts: [
          h.depreciation,
          h.interestPaid,
          h.operatingCosts,
          h.oppPortfolio,
        ],
      };
    });

    const maxVal = Math.max(...stacks.map((s) => s.total), 1);
    const yMaxVal = maxVal > 0 ? maxVal : 100000;

    // Background
    const bg = document.createElementNS(svgNS, 'rect');
    bg.setAttribute('x', margin.left);
    bg.setAttribute('y', margin.top);
    bg.setAttribute('width', chartW);
    bg.setAttribute('height', chartH);
    bg.setAttribute('fill', '#ffffff');
    bg.setAttribute('stroke', '#e4dcd0');
    bg.setAttribute('stroke-width', '1');
    svg.appendChild(bg);

    // Grid lines
    const gridCount = 5;
    for (let i = 0; i <= gridCount; i++) {
      const y = margin.top + chartH - (i / gridCount) * chartH;
      const val = (i / gridCount) * yMaxVal;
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
      label.textContent = '$' + Math.round(val / 1000).toLocaleString() + 'k';
      svg.appendChild(label);
    }

    // Bars (grouped, not stacked — each scenario is one bar showing total)
    const barW = chartW / scenarios.length * 0.6;
    const groupW = chartW / scenarios.length;

    stacks.forEach((stack, si) => {
      const x = margin.left + si * groupW + (groupW - barW) / 2;
      const barH = (stack.total / yMaxVal) * chartH;
      const y = margin.top + chartH - barH;

      const rect = document.createElementNS(svgNS, 'rect');
      rect.setAttribute('x', x);
      rect.setAttribute('y', y);
      rect.setAttribute('width', barW);
      rect.setAttribute('height', barH);
      rect.setAttribute('fill', stack.color);
      rect.style.cursor = 'pointer';
      const title = document.createElementNS(svgNS, 'title');
      title.textContent = stack.label + '\nTotal 5-yr economic cost: $' + Math.round(stack.total).toLocaleString() +
        '\nDepreciation: $' + Math.round(stack.parts[0]).toLocaleString() +
        '\nInterest: $' + Math.round(stack.parts[1]).toLocaleString() +
        '\nOperating: $' + Math.round(stack.parts[2]).toLocaleString() +
        '\nOpportunity cost: $' + Math.round(stack.parts[3]).toLocaleString();
      rect.appendChild(title);
      svg.appendChild(rect);

      // Value label on top
      const valLabel = document.createElementNS(svgNS, 'text');
      valLabel.setAttribute('x', x + barW / 2);
      valLabel.setAttribute('y', y - 6);
      valLabel.setAttribute('text-anchor', 'middle');
      valLabel.setAttribute('fill', '#292d29');
      valLabel.setAttribute('font-size', '10');
      valLabel.setAttribute('font-weight', '600');
      valLabel.textContent = '$' + Math.round(stack.total / 1000) + 'k';
      svg.appendChild(valLabel);

      // Scenario label below
      const lbl = document.createElementNS(svgNS, 'text');
      lbl.setAttribute('x', x + barW / 2);
      lbl.setAttribute('y', margin.top + chartH + 20);
      lbl.setAttribute('text-anchor', 'middle');
      lbl.setAttribute('fill', '#5c625c');
      lbl.setAttribute('font-size', '10');
      lbl.textContent = stack.label;
      svg.appendChild(lbl);
    });

    // Axis titles
    const xTitle = document.createElementNS(svgNS, 'text');
    xTitle.setAttribute('x', margin.left + chartW / 2);
    xTitle.setAttribute('y', margin.top + chartH + 40);
    xTitle.setAttribute('text-anchor', 'middle');
    xTitle.setAttribute('fill', '#292d29');
    xTitle.setAttribute('font-size', '12');
    xTitle.setAttribute('font-weight', '600');
    xTitle.textContent = 'Scenario';
    svg.appendChild(xTitle);

    const yTitle = document.createElementNS(svgNS, 'text');
    yTitle.setAttribute('x', margin.left - 60);
    yTitle.setAttribute('y', margin.top + chartH / 2);
    yTitle.setAttribute('text-anchor', 'middle');
    yTitle.setAttribute('transform', 'rotate(-90, ' + (margin.left - 60) + ', ' + (margin.top + chartH / 2) + ')');
    yTitle.setAttribute('fill', '#292d29');
    yTitle.setAttribute('font-size', '12');
    yTitle.setAttribute('font-weight', '600');
    yTitle.textContent = '5-Year Economic Cost ($)';
    svg.appendChild(yTitle);

    const chartTitle = document.createElementNS(svgNS, 'text');
    chartTitle.setAttribute('x', margin.left + chartW / 2);
    chartTitle.setAttribute('y', margin.top - 10);
    chartTitle.setAttribute('text-anchor', 'middle');
    chartTitle.setAttribute('fill', '#292d29');
    chartTitle.setAttribute('font-size', '13');
    chartTitle.setAttribute('font-weight', '600');
    chartTitle.textContent = '5-Year Total Economic Cost by Scenario';
    svg.appendChild(chartTitle);

    container.appendChild(svg);
  };

  const renderResult = (result, inputs) => {
    try {
      if (resultsBox) { resultsBox.hidden = false; resultsBox.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    } catch (_) {}

    try {
      if (RES.annualOperating) RES.annualOperating.textContent = money(result.operatingAnnual);
      if (RES.altAnnual) RES.altAnnual.textContent = money(result.altAnnual);
      if (RES.monthlyPaymentNew) RES.monthlyPaymentNew.textContent = money(result.buyNew.monthlyPayment);
      if (RES.monthlyPaymentUsed) RES.monthlyPaymentUsed.textContent = money(result.buyUsed.monthlyPayment);
      if (RES.best5YrScenario) RES.best5YrScenario.textContent = result.bestScenario;
      if (RES.breakEvenSummary) RES.breakEvenSummary.textContent = fmtBreakEven(result.bestBreakEven);

      if (RES.verdictText) RES.verdictText.textContent = buildVerdictText(result);
      if (RES.verdictBox) {
        const free = result.netWorthDiff5Yr >= 0;
        RES.verdictBox.style.background = free ? 'rgba(26, 126, 77, 0.12)' : 'rgba(176, 0, 32, 0.12)';
        RES.verdictBox.style.borderColor = free ? 'var(--car-success)' : 'var(--car-error)';
      }
      if (RES.verdictText) {
        RES.verdictText.style.color = result.netWorthDiff5Yr >= 0 ? 'var(--car-success)' : 'var(--car-error)';
      }

      renderComparisonTable(result);
      renderBreakdownTable(result, 5);
      renderChart(result);
    } catch (err) { console.error('renderResult failed:', err); }
  };

  const buildVerdictText = (result) => {
    if (result.bestBreakEven && result.bestBreakEven.breakEvenYears != null) {
      const be = result.bestBreakEven.breakEvenYears;
      if (be <= 1) {
        return 'The alternative is cheaper from the start. Consider not owning a vehicle.';
      }
      return result.bestBreakEven.scenario + ' breaks even vs. the alternative in about ' + be.toFixed(1) + ' years. Before that, the alternative costs less; after that, owning wins.';
    }
    return 'The alternative remains cheaper than owning for up to 30 years under these assumptions.';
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
        if (el.type === 'checkbox') {
          el.checked = useDefault ? !!f.default : (saved[f.key] === true || saved[f.key] === 'true');
        } else if (f.type === 'number') {
          el.value = useDefault ? String(f.default) : String(saved[f.key]);
        } else if (f.type === 'select') {
          el.value = useDefault ? String(f.default) : String(saved[f.key]);
        } else {
          el.value = useDefault ? String(f.default) : String(saved[f.key]);
          formatInputValue(el);
        }
      }
      updateLiveTotals();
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
        if (el.type === 'checkbox') el.checked = !!f.default;
        else if (f.type === 'number') el.value = String(f.default);
        else { el.value = String(f.default); formatInputValue(el); }
      }
      clearErrors();
      if (resultsBox) resultsBox.hidden = true;
      updateLiveTotals();
      try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
    } catch (_) {}
  };

  // ---- Event wiring ----
  try {
    form.addEventListener('focusin', (e) => {
      try { const el = e.target; if (el && el.matches && el.matches('input[type="text"][inputmode="numeric"]')) el.select(); } catch (_) {}
    });
    form.addEventListener('input', (e) => {
      try { if (e.target && e.target.matches && e.target.matches('input[name]')) { formatInputValue(e.target); updateLiveTotals(); } } catch (_) {}
    });
    if (calcBtn) calcBtn.addEventListener('click', doCalculate);
    if (resetBtn) resetBtn.addEventListener('click', doReset);

    // Horizon tab switching in breakdown table
    try {
      document.querySelectorAll('.car-tab').forEach((tab) => {
        tab.addEventListener('click', () => {
          document.querySelectorAll('.car-tab').forEach((t) => t.classList.remove('car-tab--active'));
          tab.classList.add('car-tab--active');
          const horizon = parseInt(tab.getAttribute('data-horizon'), 10);
          // Need last result — re-render breakdown with new horizon
          // We'll re-run calculation to keep it simple; the result is in memory via closure isn't available here
          // Instead, store last result
          if (window.__lastCarResult) {
            renderBreakdownTable(window.__lastCarResult, horizon);
          }
        });
      });
    } catch (_) {}

    hydrate();
  } catch (_) {}

  // Expose last result for horizon tab switching
  window.__lastCarResult = null;

  // Wrap doCalculate to cache result for tab switching
  const origDoCalculate = doCalculate;
  /* eslint-disable no-unused-vars */
  doCalculate = () => {
    try {
      clearErrors();
      const out = calculate(allRaw());
      if (!out.ok) { renderErrors(out.errors); return; }
      saveInputs(out.inputs);
      window.__lastCarResult = out.result;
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
  /* eslint-enable no-unused-vars */
})();