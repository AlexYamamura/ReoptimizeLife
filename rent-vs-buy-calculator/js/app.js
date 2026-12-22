// Rent vs. Buy Calculator (website)
// Client-only calculator. No backend call; inputs persist in localStorage.
// Compares total wealth from renting versus purchasing a home across 5, 10, 15, and 30 year holding periods.

(function () {
  // ---- Field descriptors ----
  // min/max: number fields use these for validation. text money fields rely on min/max too.
  // type: 'number' inputs are rendered as <input type="number"> and are not comma-formatted.
  const FIELDS = [
    { key: 'purchasePrice', label: 'Purchase price', min: 1, max: null, suffix: '$', default: 400000 },
    { key: 'downPayment', label: 'Down payment', min: 0, max: null, suffix: '$', default: 80000 },
    { key: 'mortgageRatePct', label: 'Mortgage interest rate', type: 'number', min: 0, max: 20, step: 0.1, suffix: '%', default: 6.5 },
    { key: 'loanTermYears', label: 'Loan term', type: 'number', min: 1, max: 40, step: 1, suffix: 'yr', default: 30 },
    { key: 'closingCosts', label: 'Closing costs', min: 0, max: null, suffix: '$', default: 8000 },
    { key: 'propertyTaxPct', label: 'Property taxes', type: 'number', min: 0, max: 10, step: 0.1, suffix: '% / yr', default: 1.2 },
    { key: 'homeInsuranceAnnual', label: 'Homeowners insurance', min: 0, max: null, suffix: '$ / yr', default: 1800 },
    { key: 'hoaMonthly', label: 'HOA fees', min: 0, max: null, suffix: '$ / mo', default: 0 },
    { key: 'maintenancePct', label: 'Maintenance', type: 'number', min: 0, max: 10, step: 0.1, suffix: '% of value / yr', default: 1.0 },
    { key: 'maintenanceAnnual', label: 'Maintenance $ override', min: 0, max: null, suffix: '$ / yr', default: 0 },
    { key: 'renovation', label: 'Renovation expenses', min: 0, max: null, suffix: '$', default: 0 },
    { key: 'appreciationPct', label: 'Expected home appreciation', type: 'number', min: -20, max: 20, step: 0.1, suffix: '% / yr', default: 3 },
    { key: 'sellingCostPct', label: 'Selling costs', type: 'number', min: 0, max: 15, step: 0.1, suffix: '% of sale', default: 6 },
    { key: 'monthlyRent', label: 'Monthly rent', min: 0, max: null, suffix: '$', default: 2000 },
    { key: 'rentIncreasePct', label: 'Annual rent increase', type: 'number', min: 0, max: 20, step: 0.1, suffix: '%', default: 3 },
    { key: 'rentersInsuranceAnnual', label: 'Renters insurance', min: 0, max: null, suffix: '$ / yr', default: 200 },
    { key: 'otherRentalMonthly', label: 'Other rental expenses', min: 0, max: null, suffix: '$ / mo', default: 0 },
    { key: 'investmentReturnPct', label: 'Expected annual investment return', type: 'number', min: 0, max: 30, step: 0.1, suffix: '%', default: 7 },
    { key: 'downPaymentReturnPct', label: 'Return on invested down payment', type: 'number', min: 0, max: 30, step: 0.1, suffix: '%', default: 7 },
    { key: 'monthlySavingsReturnPct', label: 'Return on monthly savings', type: 'number', min: 0, max: 30, step: 0.1, suffix: '%', default: 7 },
    { key: 'inflationPct', label: 'Inflation', type: 'number', min: 0, max: 10, step: 0.1, suffix: '% / yr', default: 3 },
  ];

  const HOLDING_PERIODS = [5, 10, 15, 30];
  const MAX_YEARS = 30;
  const STORAGE_KEY = 'rent_vs_buy.inputs.v1';

  // ---- DOM refs ----
  const $ = (id) => document.getElementById(id);
  const form = $('rva-form');
  const calcBtn = $('rva-calc-btn');
  const resetBtn = $('rva-reset-btn');
  const errorsBox = $('rva-errors');
  const errorList = $('rva-error-list');
  const resultsBox = $('rva-results');

  const RES = {
    breakEven: $('rva-res-breakeven'),
    wealthDiff30: $('rva-res-wealthDiff30'),
    winner: $('rva-res-winner'),
    breakEvenNote: $('rva-breakeven-note'),
    monthlyPayment: $('rva-res-monthlyPayment'),
    monthlyOwnCost: $('rva-res-monthlyOwnCost'),
    monthlyRentCost: $('rva-res-monthlyRentCost'),
    monthlyDiff: $('rva-res-monthlyDiff'),
    loanAmount: $('rva-res-loanAmount'),
    totalInterest: $('rva-res-totalInterest'),
  };

  const tableBody = $('rva-table-body');
  const sensBody = $('rva-sensitivity-body');
  const chartContainer = $('rvaChartTimeline');

  // State
  let lastResult = null;
  let lastInputs = null;
  let hiddenAccounts = new Set();
  let chartSVG = null;

  // ---- Helpers ----
  const money = (v) => {
    try { return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(v); } catch (_) { return '$' + String(Math.round(v)); }
  };

  const moneySigned = (v) => {
    const m = money(Math.abs(v));
    return v < 0 ? '−' + m : m;
  };

  const pct = (v, decimals) => {
    const d = decimals == null ? 1 : decimals;
    try { return new Intl.NumberFormat('en-US', { style: 'percent', minimumFractionDigits: d, maximumFractionDigits: d }).format(v / 100.0); } catch (_) { return v.toFixed(d) + '%'; }
  };

  const fieldForKey = (key) => FIELDS.find((f) => f.key === key);

  const getInput = (key) => {
    try {
      const el = form && form.elements && form.elements.namedItem ? form.elements.namedItem(key) : null;
      if (!el) return '';
      return el.value;
    } catch (_) { return ''; }
  };

  const setInputInvalid = (key, invalid) => {
    try {
      const el = form && form.elements && form.elements.namedItem ? form.elements.namedItem(key) : null;
      if (el && el.classList) el.classList.toggle('rva-invalid', invalid);
    } catch (_) {}
  };

  const parseInput = (text, field) => {
    try {
      const trimmed = (text || '').trim();
      if (trimmed === '') return field.default;
      const v = parseFloat(trimmed.replace(/,/g, ''));
      if (!Number.isFinite(v)) return null;
      const lo = field.min != null ? field.min : 0;
      const hi = field.max != null ? field.max : Infinity;
      if (v < lo || v > hi) return null;
      return v;
    } catch (_) { return null; }
  };

  const formatInputValue = (el) => {
    try {
      if (!el) return;
      if (el.type === 'number') return;
      const raw = el.value.replace(/,/g, '');
      if (raw === '') return;
      const num = parseFloat(raw);
      if (!Number.isFinite(num)) return;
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
        return;
      } else if (field.type === 'select') {
        return;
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
        else if (f.min != null && f.min < 0) errors[f.key] = `Must be at least ${f.min}`;
        else errors[f.key] = 'Enter a number';
        continue;
      }
      parsed[f.key] = v;
    }

    // Cross-field validation
    if (parsed.downPayment > parsed.purchasePrice) {
      errors.downPayment = 'Down payment cannot exceed purchase price';
    }
    if (Object.keys(errors).length > 0) return { ok: false, errors };

    const i = parsed;
    const result = simulate(i);
    return { ok: true, inputs: i, result };
  };

  // ---- Core simulation ----
  //
  // Model (opportunity cost counted once, never on both sides):
  //  - Buyer spends down payment + closing costs + renovation on the house at t=0.
  //    Buyer wealth at year Y = net sale proceeds (home value × (1 − selling costs) − remaining
  //    mortgage) + buyer-side monthly-savings portfolio.
  //  - Renter keeps the down payment + closing costs + renovation cash invested at t=0 and adds
  //    monthly savings. Renter wealth = renter investment portfolio.
  //  - Each month, whichever scenario has the LOWER housing cost invests the difference, so total
  //    monthly outflow (housing + investing) is equalized between the two scenarios.
  //
  const simulate = (i) => {
    const price = i.purchasePrice;
    const downPayment = Math.min(i.downPayment, price);
    const renovation = i.renovation || 0;
    const closingCosts = i.closingCosts || 0;
    const loan = Math.max(0, price - downPayment);

    const annualRate = i.mortgageRatePct / 100.0;
    const monthlyRate = annualRate / 12.0;
    const termMonths = Math.round(i.loanTermYears) * 12;

    // Monthly mortgage payment (amortizing fixed-rate)
    let monthlyPayment = 0;
    if (loan > 0 && monthlyRate > 0) {
      const pow = Math.pow(1.0 + monthlyRate, termMonths);
      monthlyPayment = loan * monthlyRate * pow / (pow - 1.0);
    } else if (loan > 0) {
      monthlyPayment = loan / termMonths;
    }

    const appreciation = i.appreciationPct / 100.0;
    const inflation = i.inflationPct / 100.0;
    const rentIncrease = i.rentIncreasePct / 100.0;
    const sellingCost = i.sellingCostPct / 100.0;
    const invReturn = i.investmentReturnPct / 100.0;      // closing costs + renovation lump
    const dpReturn = i.downPaymentReturnPct / 100.0;      // down payment lump (renter side)
    const savReturn = i.monthlySavingsReturnPct / 100.0;  // monthly contributions
    const monthlySavRet = savReturn / 12.0;
    const monthlyDpRet = dpReturn / 12.0;
    const monthlyCcRet = invReturn / 12.0;

    // ---- Mortgage amortization (month by month) ----
    // monthsToSim covers MAX_YEARS so every holding period has a balance snapshot.
    const monthsToSim = MAX_YEARS * 12;
    const monthlySch = []; // {payment, interest, principal, balance, cumInterest, cumPrincipal}
    let bal = loan;
    let cumInterest = 0;
    let cumPrincipal = 0;
    for (let m = 0; m < monthsToSim; m++) {
      let payment = 0, interest = 0, principal = 0;
      if (m < termMonths && bal > 0) {
        payment = monthlyPayment;
        interest = bal * monthlyRate;
        principal = Math.max(0, payment - interest);
        // final payment balloon adjustment so balance never goes negative
        if (bal - principal < 0) {
          principal = bal;
          payment = principal + interest;
        }
      }
      bal = Math.max(0, bal - principal);
      cumInterest += interest;
      cumPrincipal += principal;
      monthlySch.push({ payment, interest, principal, balance: bal, cumInterest, cumPrincipal });
    }

    const totalInterestFullTerm = loan > 0 ? monthlySch[termMonths - 1].cumInterest : 0;

    // ---- Year-by-year simulation ----
    // yearSnapshots[Y] = values at the END of ownership year Y (Y = 0..MAX_YEARS). Y=0 is at purchase.
    const snapshots = [];
    const yearlyRows = []; // one row per holding period for the table

    // Renter lump-sum components grow independently
    let renterDpLump = downPayment;      // invested at downPaymentReturn
    let renterCcLump = closingCosts + renovation; // invested at investmentReturn
    let renterMonthlyPortfolio = 0;      // monthly savings contributions
    let buyerPortfolio = 0;

    let totalOwnCost = 0;   // cumulative ongoing housing costs (buyer)
    let totalRentCost = 0;  // cumulative ongoing housing costs (renter)

    // Previous-year values for year-start cost basis
    for (let Y = 0; Y <= MAX_YEARS; Y++) {
      const yearIndex = Y; // 0-based; yearIndex 0 = first ownership year
      const homeValue = price * Math.pow(1.0 + appreciation, Y);
      const balanceY = (Y === 0) ? loan : monthlySch[Y * 12 - 1].balance;
      const equity = homeValue - balanceY;
      const netProceeds = homeValue * (1.0 - sellingCost) - balanceY;

      // Costs during ownership year Y (1-indexed). For Y == 0 there are no ongoing costs yet.
      let ownCostYear = 0;
      let rentCostYear = 0;
      let monthlyOwn = 0;
      let monthlyRent = 0;

      if (Y >= 1) {
        const yearStartValue = price * Math.pow(1.0 + appreciation, Y - 1);
        const propTax = (i.propertyTaxPct / 100.0) * yearStartValue;
        const insurance = i.homeInsuranceAnnual * Math.pow(1.0 + inflation, Y - 1);
        const hoa = i.hoaMonthly * 12.0 * Math.pow(1.0 + inflation, Y - 1);
        const maintPctBased = (i.maintenancePct / 100.0) * yearStartValue;
        const maintBase = (i.maintenanceAnnual || 0) > 0 ? i.maintenanceAnnual : maintPctBased;
        const maintenance = maintBase * Math.pow(1.0 + inflation, Y - 1);

        // Mortgage payments made during year Y (months Y*12-12 .. Y*12-1)
        let mortgageYear = 0;
        for (let m = (Y - 1) * 12; m < Y * 12; m++) mortgageYear += monthlySch[m].payment;

        ownCostYear = mortgageYear + propTax + insurance + hoa + maintenance;
        monthlyOwn = ownCostYear / 12.0;

        const rentYear = i.monthlyRent * Math.pow(1.0 + rentIncrease, Y - 1) * 12.0;
        const rentInsYear = i.rentersInsuranceAnnual * Math.pow(1.0 + inflation, Y - 1);
        const otherRentYear = i.otherRentalMonthly * 12.0 * Math.pow(1.0 + inflation, Y - 1);
        rentCostYear = rentYear + rentInsYear + otherRentYear;
        monthlyRent = rentCostYear / 12.0;

        totalOwnCost += ownCostYear;
        totalRentCost += rentCostYear;
      }

      // ---- Monthly savings: lower-cost scenario invests the difference ----
      // Apply monthly within the year using that year's average monthly costs.
      if (Y >= 1) {
        const monthsInYear = Math.min(12, monthsToSim - (Y - 1) * 12);
        for (let k = 0; k < monthsInYear; k++) {
          const m = (Y - 1) * 12 + k;
          // Grow portfolios first (monthly compounding)
          renterDpLump *= (1.0 + monthlyDpRet);
          renterCcLump *= (1.0 + monthlyCcRet);
          renterMonthlyPortfolio *= (1.0 + monthlySavRet);
          buyerPortfolio *= (1.0 + monthlySavRet);

          let bContrib = 0;
          let rContrib = 0;
          if (monthlyRent > monthlyOwn) {
            // Owning is cheaper: buyer invests the difference
            bContrib = monthlyRent - monthlyOwn;
          } else if (monthlyOwn > monthlyRent) {
            // Renting is cheaper: renter invests the difference
            rContrib = monthlyOwn - monthlyRent;
          }
          buyerPortfolio += bContrib;
          renterMonthlyPortfolio += rContrib;
        }
      }

      const renterPortfolio = renterDpLump + renterCcLump + renterMonthlyPortfolio;
      const buyerNetWorth = netProceeds + buyerPortfolio;
      const renterNetWorth = renterPortfolio;
      const wealthDiff = buyerNetWorth - renterNetWorth;

      snapshots.push({
        year: Y,
        homeValue,
        balance: balanceY,
        equity,
        netProceeds,
        ownCostYear,
        rentCostYear,
        totalOwnCost,
        totalRentCost,
        buyerPortfolio,
        renterPortfolio,
        buyerNetWorth,
        renterNetWorth,
        wealthDiff,
        monthlyOwn,
        monthlyRent,
      });
    }

    // Holding-period table rows
    const rows = HOLDING_PERIODS.map((Y) => {
      const s = snapshots.find((x) => x.year === Y) || snapshots[snapshots.length - 1];
      return {
        years: Y,
        monthlyOwn: s.monthlyOwn,
        monthlyRent: s.monthlyRent,
        totalOwnCost: s.totalOwnCost,
        totalRentCost: s.totalRentCost,
        equity: s.equity,
        netProceeds: s.netProceeds,
        renterPortfolio: s.renterPortfolio,
        buyerNetWorth: s.buyerNetWorth,
        renterNetWorth: s.renterNetWorth,
        wealthDiff: s.wealthDiff,
      };
    });

    // Break-even: first year (1..MAX_YEARS) where buyer net worth >= renter net worth
    let breakEven = null;
    for (let Y = 1; Y <= MAX_YEARS; Y++) {
      const s = snapshots[Y];
      if (s.buyerNetWorth >= s.renterNetWorth) { breakEven = Y; break; }
    }

    // Year 1 headline figures
    const y1 = snapshots[1] || snapshots[0];
    const monthlyCashFlow = y1.monthlyRent - y1.monthlyOwn; // positive = owning costs less per month

    // Winner at 30 years
    const end = snapshots[MAX_YEARS];
    let winner = '—';
    if (end.buyerNetWorth > end.renterNetWorth) winner = 'Buying';
    else if (end.renterNetWorth > end.buyerNetWorth) winner = 'Renting';
    else winner = 'Tie';

    let breakEvenNote = '';
    if (breakEven === null) breakEvenNote = 'Buying does not overtake renting within 30 years.';
    else if (breakEven === 1) breakEvenNote = 'Buying is ahead from the first year.';
    else breakEvenNote = `Buying overtakes renting in year ${breakEven}.`;

    return {
      monthlyPayment,
      monthlyOwnCost: y1.monthlyOwn,
      monthlyRentCost: y1.monthlyRent,
      monthlyCashFlow,
      loanAmount: loan,
      totalInterestFullTerm,
      snapshots,
      rows,
      breakEven,
      breakEvenNote,
      wealthDiff30: end.wealthDiff,
      winner,
      buyerNetWorth30: end.buyerNetWorth,
      renterNetWorth30: end.renterNetWorth,
    };
  };

  // ---- Sensitivity analysis ----
  const sensitivity = (i) => {
    const base = simulate(i);
    const dims = [
      { key: 'appreciationPct', label: 'Home appreciation' },
      { key: 'investmentReturnPct', label: 'Investment return' },
      { key: 'mortgageRatePct', label: 'Mortgage rate' },
      { key: 'rentIncreasePct', label: 'Rent increase' },
    ];
    const out = [];
    for (const d of dims) {
      const baseVal = i[d.key];
      const row = { label: d.label, values: [] };
      for (const delta of [-2, -1, 0, 1, 2]) {
        const trial = { ...i };
        trial[d.key] = baseVal + delta;
        // clamp to sane bounds
        if (trial[d.key] < -100) trial[d.key] = -100;
        if (trial[d.key] < 0 && d.key !== 'appreciationPct') trial[d.key] = 0;
        const r = simulate(trial);
        row.values.push(r.wealthDiff30);
      }
      out.push(row);
    }
    return out;
  };

  // ---- Rendering ----
  const renderResult = (result, inputs) => {
    try {
      if (resultsBox) { resultsBox.hidden = false; resultsBox.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    } catch (_) {}

    // Headline
    const be = result.breakEven;
    if (RES.breakEven) RES.breakEven.textContent = be === null ? 'Never (30 yr)' : (be === 1 ? 'Year 1' : 'Year ' + be);
    if (RES.breakEvenNote) RES.breakEvenNote.textContent = result.breakEvenNote;
    if (RES.wealthDiff30) RES.wealthDiff30.textContent = moneySigned(result.wealthDiff30);
    if (RES.winner) RES.winner.textContent = result.winner;
    const wdEl = RES.wealthDiff30;
    if (wdEl) wdEl.style.color = result.wealthDiff30 > 0 ? 'var(--rl-accent)' : (result.wealthDiff30 < 0 ? '#b00020' : 'var(--rl-ink-soft)');

    // Mortgage detail
    if (RES.monthlyPayment) RES.monthlyPayment.textContent = money(result.monthlyPayment);
    if (RES.monthlyOwnCost) RES.monthlyOwnCost.textContent = money(result.monthlyOwnCost);
    if (RES.monthlyRentCost) RES.monthlyRentCost.textContent = money(result.monthlyRentCost);
    const mdEl = RES.monthlyDiff;
    if (mdEl) { mdEl.textContent = moneySigned(result.monthlyCashFlow); mdEl.style.color = result.monthlyCashFlow >= 0 ? 'var(--rl-accent)' : '#b00020'; }
    if (RES.loanAmount) RES.loanAmount.textContent = money(result.loanAmount);
    if (RES.totalInterest) RES.totalInterest.textContent = money(result.totalInterestFullTerm);

    renderTable(result.rows);
    renderSensitivity(sensitivity(inputs));
    renderCharts(result, inputs);
  };

  const renderTable = (rows) => {
    if (!tableBody) return;
    tableBody.innerHTML = '';
    for (const row of rows) {
      const tr = document.createElement('tr');
      tr.className = row.wealthDiff > 0 ? 'pos' : (row.wealthDiff < 0 ? 'neg' : '');

      // Holding period (left-aligned single cell)
      const tdYears = document.createElement('td');
      tdYears.textContent = row.years + ' yr';
      tr.appendChild(tdYears);

      // Combined own-vs-rent pair cells
      tr.appendChild(pairCell(row.monthlyOwn, row.monthlyRent));
      tr.appendChild(pairCell(row.totalOwnCost, row.totalRentCost));

      // Single-value columns (own-only / rent-only / derived)
      const singleCell = (val) => {
        const td = document.createElement('td');
        td.textContent = money(val);
        return td;
      };
      tr.appendChild(singleCell(row.equity));
      tr.appendChild(singleCell(row.netProceeds));
      tr.appendChild(singleCell(row.renterPortfolio));

      tr.appendChild(pairCell(row.buyerNetWorth, row.renterNetWorth));

      // Wealth difference (signed, colored)
      const tdDiff = document.createElement('td');
      tdDiff.textContent = moneySigned(row.wealthDiff);
      if (row.wealthDiff > 0) tdDiff.className = 'pos';
      else if (row.wealthDiff < 0) tdDiff.className = 'neg';
      tr.appendChild(tdDiff);

      tableBody.appendChild(tr);
    }
  };

  const pairCell = (ownVal, rentVal) => {
    const td = document.createElement('td');
    td.style.textAlign = 'center';
    const pair = document.createElement('div');
    pair.className = 'rva-pair';
    pair.style.width = '100%';
    const own = document.createElement('span');
    own.className = 'rva-own';
    own.textContent = money(ownVal);
    const sep = document.createElement('span');
    sep.className = 'rva-sep';
    sep.textContent = '↔';
    const rent = document.createElement('span');
    rent.className = 'rva-rent';
    rent.textContent = money(rentVal);
    pair.appendChild(own);
    pair.appendChild(sep);
    pair.appendChild(rent);
    td.appendChild(pair);
    return td;
  };

  const renderSensitivity = (rows) => {
    if (!sensBody) return;
    sensBody.innerHTML = '';
    for (const row of rows) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.textContent = row.label;
      td.style.textAlign = 'left';
      td.style.fontWeight = '600';
      td.style.color = 'var(--rl-ink)';
      tr.appendChild(td);
      for (const v of row.values) {
        const cell = document.createElement('td');
        cell.textContent = moneySigned(v);
        cell.style.color = v > 0 ? 'var(--rl-accent)' : (v < 0 ? '#b00020' : 'var(--rl-ink-soft)');
        tr.appendChild(cell);
      }
      sensBody.appendChild(tr);
    }
  };

  const renderCharts = (result, inputs) => {
    try {
      const container = chartContainer;
      if (!container) return;
      const width = container.clientWidth || 700;
      const svgHeight = 320;
      const margin = { top: 30, right: 70, bottom: 50, left: 80 };
      const chartW = width - margin.left - margin.right;
      const chartH = svgHeight - margin.top - margin.bottom;
      const snapshots = result.snapshots || [];
      if (snapshots.length === 0) return;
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
      bg.setAttribute('stroke', 'var(--rl-line)');
      bg.setAttribute('stroke-width', '1');
      svg.appendChild(bg);

      // Axis max — only consider visible (non-hidden) series
      let maxVal = 0;
      for (const s of snapshots) {
        if (!hiddenAccounts.has('buyerNetWorth')) maxVal = Math.max(maxVal, s.buyerNetWorth);
        if (!hiddenAccounts.has('renterNetWorth')) maxVal = Math.max(maxVal, s.renterNetWorth);
      }
      const yMax = maxVal > 0 ? maxVal : 100000;
      const formatYLabel = (v) => {
        if (v >= 1000000) return '$' + (v / 1000000).toFixed(1) + 'M';
        return '$' + Math.round(v / 1000) + 'k';
      };
      const gridCount = 5;
      for (let i = 0; i <= gridCount; i++) {
        const y = margin.top + chartH - (i / gridCount) * chartH;
        const val = (i / gridCount) * yMax;
        const line = document.createElementNS(svgNS, 'line');
        line.setAttribute('x1', margin.left);
        line.setAttribute('y1', y);
        line.setAttribute('x2', margin.left + chartW);
        line.setAttribute('y2', y);
        line.setAttribute('stroke', '#e8ecef');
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

      // X labels at holding periods + 0
      const xForYear = (Y) => margin.left + (Y / MAX_YEARS) * chartW;
      const yearsToLabel = [0, 5, 10, 15, 20, 25, 30];
      for (const Y of yearsToLabel) {
        const x = xForYear(Y);
        const label = document.createElementNS(svgNS, 'text');
        label.setAttribute('x', x);
        label.setAttribute('y', margin.top + chartH + 18);
        label.setAttribute('text-anchor', 'middle');
        label.setAttribute('fill', '#5c625c');
        label.setAttribute('font-size', '10');
        label.textContent = Y === 0 ? 'Now' : String(Y);
        svg.appendChild(label);
        // vertical marker at holding periods (except 0)
        if (Y > 0) {
          const vline = document.createElementNS(svgNS, 'line');
          vline.setAttribute('x1', x);
          vline.setAttribute('y1', margin.top);
          vline.setAttribute('x2', x);
          vline.setAttribute('y2', margin.top + chartH);
          vline.setAttribute('stroke', '#e8ecef');
          vline.setAttribute('stroke-width', '1');
          vline.setAttribute('stroke-dasharray', '3,3');
          svg.appendChild(vline);
        }
      }
      const xTitle = document.createElementNS(svgNS, 'text');
      xTitle.setAttribute('x', margin.left + chartW / 2);
      xTitle.setAttribute('y', margin.top + chartH + 40);
      xTitle.setAttribute('text-anchor', 'middle');
      xTitle.setAttribute('fill', '#292d29');
      xTitle.setAttribute('font-size', '12');
      xTitle.setAttribute('font-weight', '600');
      xTitle.textContent = 'Holding period (years)';
      svg.appendChild(xTitle);
      const yTitle = document.createElementNS(svgNS, 'text');
      yTitle.setAttribute('x', margin.left - 55);
      yTitle.setAttribute('y', margin.top + chartH / 2);
      yTitle.setAttribute('text-anchor', 'middle');
      yTitle.setAttribute('transform', 'rotate(-90, ' + (margin.left - 55) + ', ' + (margin.top + chartH / 2) + ')');
      yTitle.setAttribute('fill', '#292d29');
      yTitle.setAttribute('font-size', '12');
      yTitle.setAttribute('font-weight', '600');
      yTitle.textContent = 'Net worth ($)';
      svg.appendChild(yTitle);
      const title = document.createElementNS(svgNS, 'text');
      title.setAttribute('x', margin.left + chartW / 2);
      title.setAttribute('y', margin.top - 8);
      title.setAttribute('text-anchor', 'middle');
      title.setAttribute('fill', '#292d29');
      title.setAttribute('font-size', '13');
      title.setAttribute('font-weight', '600');
      title.textContent = 'Total net worth over time — buying vs. renting';
      svg.appendChild(title);

      const computed = getComputedStyle(container);
      const cBuy = computed.getPropertyValue('--rva-chart-buy').trim() || '#8C3B2E';
      const cRent = computed.getPropertyValue('--rva-chart-rent').trim() || '#A0641A';

      const lineFor = (key, color) => {
        if (hiddenAccounts.has(key)) return [];
        const pts = [];
        const dots = [];
        snapshots.forEach((s, idx) => {
          const x = xForYear(s.year);
          const y = margin.top + chartH - (s[key] / yMax) * chartH;
          pts.push(x + ',' + y);
          dots.push({ x, y, s, key, color });
        });
        const polyline = document.createElementNS(svgNS, 'polyline');
        polyline.setAttribute('points', pts.join(' '));
        polyline.setAttribute('fill', 'none');
        polyline.setAttribute('stroke', color);
        polyline.setAttribute('stroke-width', '2.5');
        polyline.setAttribute('class', 'rva-line');
        polyline.setAttribute('data-series', key);
        const titleEl = document.createElementNS(svgNS, 'title');
        titleEl.textContent = key === 'buyerNetWorth' ? 'Buying net worth' : 'Renting net worth';
        polyline.appendChild(titleEl);
        svg.appendChild(polyline);
        return dots;
      };

      const buyDots = lineFor('buyerNetWorth', cBuy);
      const rentDots = lineFor('renterNetWorth', cRent);

      const allDots = buyDots.concat(rentDots);
      allDots.forEach((d) => {
        const dot = document.createElementNS(svgNS, 'circle');
        dot.setAttribute('cx', d.x);
        dot.setAttribute('cy', d.y);
        dot.setAttribute('r', '3.5');
        dot.setAttribute('fill', d.color);
        dot.setAttribute('opacity', '0');
        dot.setAttribute('class', 'rva-dot');
        dot.setAttribute('data-series', d.key);
        const t = document.createElementNS(svgNS, 'title');
        const label = d.key === 'buyerNetWorth' ? 'Buying' : 'Renting';
        const val = d.key === 'buyerNetWorth' ? d.s.buyerNetWorth : d.s.renterNetWorth;
        t.textContent = label + ' — Year ' + d.s.year + '\nNet worth: ' + money(val);
        dot.appendChild(t);
        d.dotEl = dot;
        svg.appendChild(dot);
      });

      // X axis line
      const xAxis = document.createElementNS(svgNS, 'line');
      xAxis.setAttribute('x1', margin.left);
      xAxis.setAttribute('y1', margin.top + chartH);
      xAxis.setAttribute('x2', margin.left + chartW);
      xAxis.setAttribute('y2', margin.top + chartH);
      xAxis.setAttribute('stroke', '#b9c4c8');
      xAxis.setAttribute('stroke-width', '1');
      svg.appendChild(xAxis);

      container.innerHTML = '';
      container.appendChild(svg);

      // Crosshair: vertical line tracking the hovered year
      const crosshair = document.createElementNS(svgNS, 'line');
      crosshair.setAttribute('x1', margin.left);
      crosshair.setAttribute('x2', margin.left);
      crosshair.setAttribute('y1', margin.top);
      crosshair.setAttribute('y2', margin.top + chartH);
      crosshair.setAttribute('stroke', '#b9c4c8');
      crosshair.setAttribute('stroke-width', '1');
      crosshair.setAttribute('stroke-dasharray', '4,4');
      crosshair.setAttribute('visibility', 'hidden');
      svg.appendChild(crosshair);

      // Tooltip: HTML overlay showing series, year, and net worth at the pointer
      const tooltip = document.createElement('div');
      tooltip.style.cssText =
        'position:absolute; pointer-events:none; visibility:hidden; z-index:10;' +
        'padding:6px 10px; border-radius:8px; background:var(--rva-surface);' +
        'border:1px solid var(--rva-line); color:var(--rva-ink); font-size:12px;' +
        'font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;' +
        'box-shadow:0 4px 12px -4px rgba(58,38,32,0.12); white-space:nowrap;';
      container.appendChild(tooltip);

      const panel = container.parentElement;
      const svgPt = svg.createSVGPoint();
      let hoverDot = null;

      const hideHover = () => {
        crosshair.setAttribute('visibility', 'hidden');
        tooltip.style.visibility = 'hidden';
        if (hoverDot) {
          hoverDot.dotEl.setAttribute('r', '3.5');
          hoverDot.dotEl.setAttribute('opacity', '0');
          hoverDot = null;
        }
      };

      const onMouseMove = (evt) => {
        svgPt.x = evt.clientX;
        svgPt.y = evt.clientY;
        const p = svgPt.matrixTransform(svg.getScreenCTM().inverse());

        // Pointer must be inside the plot area.
        if (
          p.x < margin.left ||
          p.x > margin.left + chartW ||
          p.y < margin.top ||
          p.y > margin.top + chartH
        ) {
          hideHover();
          return;
        }

        const year = Math.min(MAX_YEARS, Math.max(0, Math.round(((p.x - margin.left) / chartW) * MAX_YEARS)));
        const cx = xForYear(year);
        crosshair.setAttribute('x1', cx);
        crosshair.setAttribute('x2', cx);
        crosshair.setAttribute('visibility', 'visible');

        const THRESH = 40;
        const cands = [buyDots[year], rentDots[year]].filter(d => d && !hiddenAccounts.has(d.key));
        let nearest = null;
        let best = THRESH * THRESH;
        for (const c of cands) {
          const dx = c.x - p.x;
          const dy = c.y - p.y;
          const dist = dx * dx + dy * dy;
          if (dist < best) { best = dist; nearest = c; }
        }

        if (!nearest) { hideHover(); return; }

        if (hoverDot && hoverDot !== nearest) {
          hoverDot.dotEl.setAttribute('r', '3.5');
          hoverDot.dotEl.setAttribute('opacity', '0');
        }
        nearest.dotEl.setAttribute('r', '6');
        nearest.dotEl.setAttribute('opacity', '1');
        hoverDot = nearest;

        const label = nearest.key === 'buyerNetWorth' ? 'Buying' : 'Renting';
        const val = nearest.key === 'buyerNetWorth' ? nearest.s.buyerNetWorth : nearest.s.renterNetWorth;
        const swatch = '<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:' + nearest.color + ';margin-right:6px;vertical-align:-1px;"></span>';
        tooltip.innerHTML = swatch + label + ' — Year ' + nearest.s.year + '<br>' + money(val);

        const pr = panel.getBoundingClientRect();
        const tW = tooltip.offsetWidth || 160;
        const tH = tooltip.offsetHeight || 40;
        let tLeft = Math.min(Math.max(p.x - pr.left + 14, 8), pr.width - tW - 8);
        let tTop = Math.min(Math.max(p.y - pr.top - tH - 8, 8), pr.height - tH - 8);
        tooltip.style.left = tLeft + 'px';
        tooltip.style.top = tTop + 'px';
        tooltip.style.visibility = 'visible';
      };

      svg.addEventListener('mousemove', onMouseMove);
      svg.addEventListener('mouseleave', hideHover);

      const legendDiv = document.createElement('div');
      legendDiv.style.cssText = 'display:flex; flex-wrap:wrap; gap:14px; margin-top:10px; font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; font-size:11px; justify-content:center;';
      const legendItems = [
        { label: 'Buying — net worth', color: cBuy, key: 'buyerNetWorth' },
        { label: 'Renting — net worth', color: cRent, key: 'renterNetWorth' },
      ];
      for (const item of legendItems) {
        const itemDiv = document.createElement('div');
        itemDiv.style.cssText = 'display:flex; align-items:center; gap:6px; white-space:nowrap; cursor:pointer;';
        const swatch = document.createElement('div');
        swatch.style.cssText = 'width:14px; height:3px; background:' + item.color + '; opacity:' + (hiddenAccounts.has(item.key) ? '0.35' : '1') + '; transition:opacity 0.2s ease;';
        itemDiv.appendChild(swatch);
        const text = document.createElement('span');
        text.textContent = item.label;
        text.style.color = hiddenAccounts.has(item.key) ? '#999999' : '#292d29';
        itemDiv.appendChild(text);
        itemDiv.title = 'Click to toggle ' + item.label;
        itemDiv.addEventListener('click', () => {
          if (hiddenAccounts.has(item.key)) hiddenAccounts.delete(item.key);
          else hiddenAccounts.add(item.key);
          const nowHidden = hiddenAccounts.has(item.key);
          swatch.style.opacity = nowHidden ? '0.35' : '1';
          text.style.color = nowHidden ? '#999999' : '#292d29';
          renderCharts(lastResult, lastInputs);
        });
        legendDiv.appendChild(itemDiv);
      }
      container.appendChild(legendDiv);
    } catch (err) {
      console.error('renderCharts failed:', err);
    }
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

  const loadSaved = () => { try { const raw = localStorage.getItem(STORAGE_KEY); if (!raw) return null; return JSON.parse(raw); } catch (_) { return null; } };
  const saveInputs = (inputs) => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(inputs)); } catch (_) {} };
  const hydrate = () => {
    try {
      const saved = loadSaved() || {};
      for (const f of FIELDS) {
        const el = form && form.elements && form.elements.namedItem ? form.elements.namedItem(f.key) : null;
        if (el) {
          const v = saved[f.key] != null ? saved[f.key] : f.default;
          if (el.type === 'number') { el.value = String(v); }
          else { el.value = String(v); formatInputValue(el); syncSliderFromInput(f.key); }
        }
      }
      // Initialize slider fill tracks from synced values
      for (const f of FIELDS) {
        const s = getSlider(f.key);
        if (s) {
          const pct = s.max > s.min ? ((s.value - s.min) / (s.max - s.min) * 100) + '%' : '0%';
          s.style.setProperty('--fill', pct);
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
      lastInputs = out.inputs;
      renderResult(out.result, out.inputs);
    } catch (err) {
      console.error('doCalculate failed:', err);
      try { errorsBox.hidden = false; errorList.innerHTML = '<li>Calculation failed: ' + (err && err.message ? err.message : String(err)) + '</li>'; if (resultsBox) resultsBox.hidden = true; } catch (_) {}
    }
  };

  const doReset = () => {
    try {
      for (const f of FIELDS) {
        const el = form && form.elements && form.elements.namedItem ? form.elements.namedItem(f.key) : null;
        if (el) {
          if (el.type === 'number') el.value = String(f.default);
          else { el.value = String(f.default); formatInputValue(el); syncSliderFromInput(f.key); }
        }
      }
      clearErrors();
      if (resultsBox) resultsBox.hidden = true;
      lastResult = null; lastInputs = null;
      if (chartContainer) chartContainer.innerHTML = '';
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
      }
    } catch (_) {} });
    if (calcBtn) calcBtn.addEventListener('click', doCalculate);
    if (resetBtn) resetBtn.addEventListener('click', doReset);
    window.addEventListener('resize', () => { if (lastResult && lastInputs && chartSVG) renderCharts(lastResult, lastInputs); }, { passive: true });
  } catch (_) {}

  // Initialize
  try { hydrate(); } catch (_) {}
})();
