// Reoptimize Life — Traditional → Roth IRA Conversion Ladder (website)
// Client-only ladder page. No backend call; inputs persist in localStorage.
// Mirrors the Financial Freedom Calculator input/tax conventions.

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
  const FED_STANDARD_DEDUCTION_2026 = { single: 16100, mfj: 32200 };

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

  // ---- Approximate progressive state brackets (chart illustration only) ----
  // Thresholds are approximate (based on recent published schedules), not tax advice.
  // CA does not model the 1% mental-health surcharge; NY does not model local taxes or state-specific deductions.
  const STATE_BRACKETS_APPROX = {
    CA: {
      single: [
        { rate: 0.01,   min: 0,        max: 10756 },
        { rate: 0.02,   min: 10756,    max: 25499 },
        { rate: 0.04,   min: 25499,    max: 40245 },
        { rate: 0.06,   min: 40245,    max: 55866 },
        { rate: 0.08,   min: 55866,    max: 70606 },
        { rate: 0.093,  min: 70606,    max: 360659 },
        { rate: 0.103,  min: 360659,   max: 432787 },
        { rate: 0.113,  min: 432787,   max: 721314 },
        { rate: 0.123,  min: 721314,   max: 1000000 },
        { rate: 0.133,  min: 1000000,  max: Infinity },
      ],
      mfj: [
        { rate: 0.01,   min: 0,        max: 21512 },
        { rate: 0.02,   min: 21512,    max: 50998 },
        { rate: 0.04,   min: 50998,    max: 80490 },
        { rate: 0.06,   min: 80490,    max: 111732 },
        { rate: 0.08,   min: 111732,   max: 141212 },
        { rate: 0.093,  min: 141212,   max: 721318 },
        { rate: 0.103,  min: 721318,   max: 865574 },
        { rate: 0.113,  min: 865574,   max: 1442628 },
        { rate: 0.123,  min: 1442628,  max: 2000000 },
        { rate: 0.133,  min: 2000000,  max: Infinity },
      ],
    },
    NY: {
      single: [
        { rate: 0.04,   min: 0,         max: 8500 },
        { rate: 0.045,  min: 8500,      max: 11700 },
        { rate: 0.0525, min: 11700,     max: 13900 },
        { rate: 0.055,  min: 13900,     max: 80650 },
        { rate: 0.06,   min: 80650,     max: 215400 },
        { rate: 0.0685, min: 215400,    max: 1077550 },
        { rate: 0.0965, min: 1077550,   max: 5000000 },
        { rate: 0.103,  min: 5000000,   max: 25000000 },
        { rate: 0.109,  min: 25000000,  max: Infinity },
      ],
      mfj: [
        { rate: 0.04,   min: 0,         max: 17150 },
        { rate: 0.045,  min: 17150,     max: 23600 },
        { rate: 0.0525, min: 23600,     max: 27900 },
        { rate: 0.055,  min: 27900,     max: 161550 },
        { rate: 0.06,   min: 161550,    max: 431100 },
        { rate: 0.0685, min: 431100,    max: 2155100 },
        { rate: 0.0965, min: 2155100,   max: 5000000 },
        { rate: 0.103,  min: 5000000,   max: 25000000 },
        { rate: 0.109,  min: 25000000,  max: Infinity },
      ],
    },
  };

  const STATE_BRACKET_COLORS = [
    '#fff4e6', '#ffe4c7', '#ffd1a3', '#fbbd7d', '#f5a85a',
    '#ec923c', '#df7b24', '#c96518', '#a94f12', '#7d390d',
  ];

  const STATE_NAMES = {
    AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado',
    CT: 'Connecticut', DE: 'Delaware', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho',
    IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana',
    ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi',
    MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey',
    NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma',
    OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota',
    TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington',
    WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming', DC: 'District of Columbia',
  };

  // Return the progressive bracket schedule for a state, or a single flat-rate bracket
  // using STATE_TAX_RATES for states without progressive data.
  const getStateBrackets = (state, filingStatus) => {
    const prog = STATE_BRACKETS_APPROX[state]?.[filingStatus];
    if (prog) return prog;
    const rate = STATE_TAX_RATES[state] || 0;
    return [{ rate, min: 0, max: Infinity }];
  };

  // Find the bracket containing income within an arbitrary bracket array.
  // Mirrors findBracket boundary behavior (income > min && income <= max).
  const findBracketIn = (brackets, income) => {
    if (!brackets || brackets.length === 0) return { rate: 0, min: 0, max: Infinity };
    for (const b of brackets) {
      if (income > b.min && income <= b.max) return b;
      if (income === 0) return brackets[0];
    }
    return brackets[brackets.length - 1];
  };

  // Format a state tax rate preserving up to two decimals (e.g. 9.3%, 5.25%, 4.95%).
  const formatRate = (rate) => {
    const pct = rate * 100;
    const rounded = Math.round(pct * 100) / 100;
    return rounded % 1 === 0 ? String(rounded) + '%' : rounded.toFixed(2) + '%';
  };

  const STORAGE_KEY = 'roth_conversion_ladder.inputs.v1';

  // ---- Field descriptors ----
  const FIELDS = [
    { key: 'currentIncome', label: 'Current annual income', suffix: '$', default: 80000 },
    { key: 'k401kContribution', label: 'Traditional 401(k) contribution', suffix: '$', default: 7000 },
    { key: 'filingStatus', label: 'Tax filing status', type: 'select', default: 'single' },
    { key: 'state', label: 'State', type: 'select', default: 'CA' },
    { key: 'traditionalBalance', label: 'Traditional 401(k)/IRA balance', suffix: '$', default: 200000 },
    { key: 'ladderYears', label: 'Years to ladder', suffix: 'yr', type: 'number', default: 5, min: 1, max: 30 },
  ];

  // ---- DOM refs ----
  const $ = (sel) => document.querySelector(sel);
  const form = $('#rcl-form');
  const calcBtn = $('#rcl-calc-btn');
  const resetBtn = $('#rcl-reset-btn');
  const errorsBox = $('#rcl-errors');
  const errorList = $('#rcl-error-list');
  const resultsBox = $('#rcl-results');

  // Result elements
  const RES = {
    taxableIncome: $('#rcl-res-taxableIncome'),
    currentBracket: $('#rcl-res-currentBracket'),
    currentStateBracket: $('#rcl-res-currentStateBracket'),
    bracketRoom: $('#rcl-res-bracketRoom'),
    stateRoom: $('#rcl-res-stateRoom'),
    nextBracket: $('#rcl-res-nextBracket'),
    annualConversion: $('#rcl-res-annualConversion'),
    taxPerConversion: $('#rcl-res-taxPerConversion'),
    effectiveRate: $('#rcl-res-effectiveRate'),
    firstPenaltyFree: $('#rcl-res-firstPenaltyFree'),
    ladderTable: $('#rclLadderTable'),
    bracketBars: $('#rclBracketBars'),
    stateBracketBars: $('#rclStateBracketBars'),
    stateBracketEmpty: $('#rclStateBracketEmpty'),
  };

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
    try {
      const el = form && form.elements && form.elements.namedItem ? form.elements.namedItem(key) : null;
      if (el) el.classList.toggle('rcl-invalid', invalid);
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

  const findBracket = (taxableIncome, filingStatus) => {
    const brackets = FED_BRACKETS_2026[filingStatus] || FED_BRACKETS_2026.mfj;
    for (const b of brackets) {
      if (taxableIncome > b.min && taxableIncome <= b.max) return b;
      if (taxableIncome === 0) return brackets[0];
    }
    return brackets[brackets.length - 1];
  };

  const computeStateTax = (ordinaryIncome, filingStatus, state) => {
    const rate = STATE_TAX_RATES[state] || 0;
    const std = FED_STANDARD_DEDUCTION_2026[filingStatus] || FED_STANDARD_DEDUCTION_2026.mfj;
    const taxable = Math.max(0, ordinaryIncome - std);
    return taxable * rate;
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
    if (Object.keys(errors).length > 0) return { ok: false, errors };

    const i = parsed;
    const std = FED_STANDARD_DEDUCTION_2026[i.filingStatus] || FED_STANDARD_DEDUCTION_2026.mfj;

    // MAGI = current income - traditional 401(k) contribution (401k reduces MAGI/AGI)
    const magi = Math.max(0, i.currentIncome - i.k401kContribution);
    // Taxable income = MAGI - standard deduction
    const taxableIncome = Math.max(0, magi - std);

    // Current federal bracket
    const currentBracket = findBracket(taxableIncome, i.filingStatus);
    const bracketRoom = Math.max(0, currentBracket.max - taxableIncome); // Infinity-safe
    const nextBracketMin = currentBracket.max === Infinity ? Infinity : currentBracket.max;

    // Incremental tax on a conversion amount
    const incrementalTaxOnConversion = (conversionAmount) => {
      const fedWithConversion = computeFederalTax(taxableIncome + conversionAmount, i.filingStatus);
      const fedWithout = computeFederalTax(taxableIncome, i.filingStatus);
      const fedInc = Math.max(0, fedWithConversion - fedWithout);

      const stateWith = computeStateTax(taxableIncome + conversionAmount, i.filingStatus, i.state);
      const stateWithout = computeStateTax(taxableIncome, i.filingStatus, i.state);
      const stateInc = Math.max(0, stateWith - stateWithout);

      return fedInc + stateInc;
    };

    // Determine planned annual conversion: use bracket room as default if not provided
    // For this tool, we show how much room exists and let the user see the tax on a
    // conversion equal to the room amount (max conversion staying in current bracket).
    const plannedConversion = Math.min(i.traditionalBalance, bracketRoom === Infinity ? i.traditionalBalance : bracketRoom);
    const taxOnPlanned = incrementalTaxOnConversion(plannedConversion);
    const effectiveRate = plannedConversion > 0 ? taxOnPlanned / plannedConversion : 0;

    // Year-by-year ladder schedule
    const schedule = [];
    let remainingBalance = i.traditionalBalance;
    let cumulativeConverted = 0;
    for (let year = 1; year <= i.ladderYears; year += 1) {
      const convertThisYear = Math.min(plannedConversion, remainingBalance);
      const taxThisYear = incrementalTaxOnConversion(convertThisYear);
      remainingBalance = Math.max(0, remainingBalance - convertThisYear);
      cumulativeConverted += convertThisYear;
      schedule.push({
        year,
        age: null, // not modeled
        conversion: convertThisYear,
        tax: taxThisYear,
        penaltyFreeYear: year + 5,
        remainingBalance,
      });
    }

    const firstPenaltyFree = schedule.length > 0 ? schedule[0].penaltyFreeYear : null;

    return { ok: true, inputs: i, result: {
      magi,
      taxableIncome,
      currentBracket,
      bracketRoom,
      nextBracketMin,
      plannedConversion,
      taxOnPlanned,
      effectiveRate,
      schedule,
      firstPenaltyFree,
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

  const renderBars = (taxableIncome, bracketRoom, filingStatus, sharedMaxX) => {
    const brackets = FED_BRACKETS_2026[filingStatus] || FED_BRACKETS_2026.mfj;
    const container = RES.bracketBars;
    if (!container) return;
    container.innerHTML = '';
    container.style.position = 'relative';
    container.style.overflow = 'visible';
    container.style.display = 'flex';
    container.style.flexDirection = 'column';
    container.style.alignItems = 'stretch';
    container.style.height = 'auto';

    const currentBracket = findBracket(taxableIncome, filingStatus);
    // Draw only up to (and including) the current bracket so the chart stays
    // proportional to the panel and never blasts off to the right. For the top
    // bracket (Infinity max) give enough headroom that the income marker stays on-panel.
    let maxX;
    if (sharedMaxX) {
      maxX = sharedMaxX;
    } else if (currentBracket.max === Infinity) {
      maxX = Math.max(currentBracket.min * 1.5, taxableIncome * 1.1);
    } else {
      maxX = currentBracket.max;
    }

    // Colors for brackets
    const bracketColors = ['#d8f3dc', '#b7e4c7', '#94d3b2', '#73c2a0', '#52b18e', '#31a07c', '#172B3A'];

    // Build bars and record geometry so labels can align above/below each bracket.
    const barInfos = [];
    let cumulative = 0;
    for (let bi = 0; bi < brackets.length; bi += 1) {
      const b = brackets[bi];
      if (b.min >= maxX) break;
      const bracketWidth = Math.min(b.max, maxX) - b.min;
      if (bracketWidth <= 0) continue;
      const pctWidth = (bracketWidth / maxX) * 100;
      const pctLeft = (cumulative / maxX) * 100;

      const bar = document.createElement('div');
      bar.className = 'rcl-bracket-bar';
      bar.style.flex = `0 0 ${pctWidth}%`;
      bar.style.position = 'relative';

      const fill = document.createElement('div');
      fill.className = 'rcl-bracket-bar-fill';
      fill.style.background = bracketColors[bi % bracketColors.length];
      fill.style.width = '100%';
      bar.appendChild(fill);

      // Shade conversion room if it falls in this bracket
      const roomStart = Math.max(taxableIncome, b.min);
      const roomEnd = b.max === Infinity ? maxX : Math.min(taxableIncome + bracketRoom, b.max);
      if (roomEnd > roomStart) {
        const roomPctLeft = ((roomStart - b.min) / bracketWidth) * 100;
        const roomPctWidth = ((roomEnd - roomStart) / bracketWidth) * 100;
        const roomShade = document.createElement('div');
        roomShade.className = 'rcl-bracket-room';
        roomShade.style.left = roomPctLeft + '%';
        roomShade.style.width = roomPctWidth + '%';
        bar.appendChild(roomShade);

        const roomAmount = roomEnd - roomStart;
        const nextBracket = brackets[bi + 1];
        if (roomAmount > 500 && roomPctWidth > 22 && nextBracket) {
          const gapLabel = document.createElement('div');
          gapLabel.className = 'rcl-bracket-gap';
          gapLabel.style.position = 'absolute';
          gapLabel.style.left = '50%';
          gapLabel.style.top = '45%';
          gapLabel.style.transform = 'translate(-50%, -50%)';
          gapLabel.style.fontSize = '0.7rem';
          gapLabel.style.fontWeight = '700';
          gapLabel.style.color = 'var(--rl-primary)';
          gapLabel.style.whiteSpace = 'nowrap';
          gapLabel.textContent = '+ ' + money(roomAmount) + ' → ' + Math.round(nextBracket.rate * 100) + '%';
          roomShade.appendChild(gapLabel);
        }
      }

      barInfos.push({ b, pctLeft, pctWidth });
      cumulative += bracketWidth;
    }

    const incomePct = Math.min(100, (taxableIncome / maxX) * 100);

    // ---- Row 1: bracket percents, one per bar centered over its band ----
    const percentsWrap = document.createElement('div');
    percentsWrap.style.position = 'relative';
    percentsWrap.style.height = '20px';
    for (const info of barInfos) {
      const pctLabel = document.createElement('div');
      pctLabel.style.position = 'absolute';
      pctLabel.style.left = (info.pctLeft + info.pctWidth / 2) + '%';
      pctLabel.style.transform = 'translateX(-50%)';
      pctLabel.style.top = '0';
      pctLabel.style.fontSize = '0.7rem';
      pctLabel.style.color = '#6b7a87';
      pctLabel.style.whiteSpace = 'nowrap';
      pctLabel.textContent = Math.round(info.b.rate * 100) + '%';
      percentsWrap.appendChild(pctLabel);
    }
    container.appendChild(percentsWrap);

    // ---- Row 2: the bar graph itself (wrapped, contained) ----
    const barsWrap = document.createElement('div');
    barsWrap.className = 'rcl-bracket-bars';
    barsWrap.style.display = 'flex';
    barsWrap.style.height = '44px';
    barsWrap.style.borderRadius = '6px';
    barsWrap.style.overflow = 'hidden';
    barsWrap.style.border = '1px solid var(--rl-line)';
    for (let bi = 0; bi < barInfos.length; bi += 1) {
      const b = barInfos[bi].b;
      const bracketWidth = Math.min(b.max, maxX) - b.min;
      const pctWidth = (bracketWidth / maxX) * 100;
      const bar = document.createElement('div');
      bar.className = 'rcl-bracket-bar';
      bar.style.flex = `0 0 ${pctWidth}%`;
      bar.style.position = 'relative';

      const fill = document.createElement('div');
      fill.className = 'rcl-bracket-bar-fill';
      fill.style.background = bracketColors[bi % bracketColors.length];
      fill.style.width = '100%';
      bar.appendChild(fill);

      // Shade conversion room if it falls in this bracket
      const roomStart = Math.max(taxableIncome, b.min);
      const roomEnd = b.max === Infinity ? maxX : Math.min(taxableIncome + bracketRoom, b.max);
      if (roomEnd > roomStart) {
        const roomPctLeft = ((roomStart - b.min) / bracketWidth) * 100;
        const roomPctWidth = ((roomEnd - roomStart) / bracketWidth) * 100;
        const roomShade = document.createElement('div');
        roomShade.className = 'rcl-bracket-room';
        roomShade.style.left = roomPctLeft + '%';
        roomShade.style.width = roomPctWidth + '%';
        bar.appendChild(roomShade);
      }
      barsWrap.appendChild(bar);
    }
    container.appendChild(barsWrap);

    // ---- Row 3: numerical cutoffs at each bracket boundary ----
    const cutoffsWrap = document.createElement('div');
    cutoffsWrap.style.position = 'relative';
    cutoffsWrap.style.height = '20px';
    const cutoffs = [];
    for (const info of barInfos) {
      const b = info.b;
      if (b.max === Infinity || b.max >= maxX) continue;
      const boundaryPct = (b.max / maxX) * 100;
      const cutoff = document.createElement('div');
      cutoff.className = 'rcl-bracket-cutoff';
      cutoff.style.position = 'absolute';
      cutoff.style.left = boundaryPct + '%';
      cutoff.style.transform = 'translateX(-50%)';
      cutoff.style.top = '0';
      cutoff.style.fontSize = '0.72rem';
      cutoff.style.color = 'var(--rl-ink-soft)';
      cutoff.style.fontWeight = '600';
      cutoff.style.whiteSpace = 'nowrap';
      cutoff.textContent = money(b.max);
      cutoffsWrap.appendChild(cutoff);

      cutoffs.push({ el: cutoff, leftPx: 0, rightPx: 0 });
    }
    container.appendChild(cutoffsWrap);

    // ---- Row 4: income marker triangle + income label underneath the bar ----
    const markerWrap = document.createElement('div');
    markerWrap.style.position = 'relative';
    markerWrap.style.height = '26px';
    const marker = document.createElement('div');
    marker.style.position = 'absolute';
    marker.style.top = '0';
    marker.style.left = incomePct + '%';
    marker.style.transform = 'translateX(-50%)';
    marker.style.width = '0';
    marker.style.height = '0';
    marker.style.borderLeft = '6px solid transparent';
    marker.style.borderRight = '6px solid transparent';
    marker.style.borderTop = '10px solid var(--rl-primary)';
    markerWrap.appendChild(marker);
    container.appendChild(markerWrap);

    // Income label sits below the bar, aligned with the income marker.
    const incomeLabelWrap = document.createElement('div');
    incomeLabelWrap.style.position = 'relative';
    incomeLabelWrap.style.height = '22px';
    const incomeLabel = document.createElement('div');
    incomeLabel.className = 'rcl-bracket-income';
    incomeLabel.style.position = 'absolute';
    incomeLabel.style.left = incomePct + '%';
    incomeLabel.style.transform = 'translateX(-50%)';
    incomeLabel.style.top = '0';
    incomeLabel.style.fontSize = '0.78rem';
    incomeLabel.style.fontWeight = '700';
    incomeLabel.style.color = 'var(--rl-primary)';
    incomeLabel.style.whiteSpace = 'nowrap';
    incomeLabel.textContent = 'Your income: ' + money(taxableIncome);
    incomeLabelWrap.appendChild(incomeLabel);
    container.appendChild(incomeLabelWrap);
  };

  // ---- State bracket chart ----
  const renderStateBars = (stateTaxableIncome, conversionRoom, state, filingStatus, sharedMaxX) => {
    const brackets = getStateBrackets(state, filingStatus);
    const container = RES.stateBracketBars;
    const empty = RES.stateBracketEmpty;
    if (!container) return;

    const stateName = STATE_NAMES[state] || state;
    const isFlatOrZero = brackets.length === 1 && brackets[0].max === Infinity;
    const rate = brackets[0].rate;

    container.innerHTML = '';
    container.style.position = 'relative';
    container.style.overflow = 'visible';
    container.style.display = 'flex';
    container.style.flexDirection = 'column';
    container.style.alignItems = 'stretch';
    container.style.height = 'auto';
    container.style.marginTop = '0.75rem';

    // Zero-tax state: no brackets to show.
    if (isFlatOrZero && rate === 0) {
      empty.textContent = stateName + ' has no state income tax, so there is no state bracket room to track.';
      empty.style.display = 'block';
      return;
    }

    // Flat-rate state: one bracket, no step-up; show flat message, no bar chart.
    if (isFlatOrZero && rate > 0) {
      empty.textContent = stateName + ' has a flat ' + formatRate(rate) + ' state income tax, so there is no state bracket step-up (room is unlimited).';
      empty.style.display = 'block';
      return;
    }

    // Progressive state: draw the bracket chart.
    empty.style.display = 'none';

    const currentBracket = findBracketIn(brackets, stateTaxableIncome);

    // Use shared maxX so the state bar spans the same monetary range as the federal bar.
    let maxX;
    if (sharedMaxX) {
      maxX = sharedMaxX;
    } else if (currentBracket.max === Infinity) {
      maxX = Math.max(currentBracket.min * 1.5, stateTaxableIncome * 1.1, 1);
    } else {
      maxX = currentBracket.max;
    }

    const barInfos = [];
    let cumulative = 0;
    for (let bi = 0; bi < brackets.length; bi += 1) {
      const b = brackets[bi];
      if (b.min >= maxX) break;
      const bracketWidth = Math.min(b.max, maxX) - b.min;
      if (bracketWidth <= 0) continue;
      const pctWidth = (bracketWidth / maxX) * 100;
      const pctLeft = (cumulative / maxX) * 100;

      const bar = document.createElement('div');
      bar.className = 'rcl-bracket-bar';
      bar.style.flex = `0 0 ${pctWidth}%`;
      bar.style.position = 'relative';

      const fill = document.createElement('div');
      fill.className = 'rcl-bracket-bar-fill';
      fill.style.background = STATE_BRACKET_COLORS[bi % STATE_BRACKET_COLORS.length];
      fill.style.width = '100%';
      bar.appendChild(fill);

      // Shade conversion room if it falls in this bracket
      const roomStart = Math.max(stateTaxableIncome, b.min);
      const roomEnd = b.max === Infinity ? maxX : Math.min(stateTaxableIncome + conversionRoom, b.max);
      if (roomEnd > roomStart) {
        const roomPctLeft = ((roomStart - b.min) / bracketWidth) * 100;
        const roomPctWidth = ((roomEnd - roomStart) / bracketWidth) * 100;
        const roomShade = document.createElement('div');
        roomShade.className = 'rcl-bracket-room rcl-state-room';
        roomShade.style.left = roomPctLeft + '%';
        roomShade.style.width = roomPctWidth + '%';
        bar.appendChild(roomShade);

        const roomAmount = roomEnd - roomStart;
        const nextBracket = brackets[bi + 1];
        if (roomAmount > 500 && roomPctWidth > 22 && nextBracket) {
          const gapLabel = document.createElement('div');
          gapLabel.className = 'rcl-bracket-gap';
          gapLabel.style.position = 'absolute';
          gapLabel.style.left = '50%';
          gapLabel.style.top = '45%';
          gapLabel.style.transform = 'translate(-50%, -50%)';
          gapLabel.style.fontSize = '0.7rem';
          gapLabel.style.fontWeight = '700';
          gapLabel.style.color = '#7d390d';
          gapLabel.style.whiteSpace = 'nowrap';
          gapLabel.textContent = '+ ' + money(roomAmount) + ' → ' + formatRate(nextBracket.rate);
          roomShade.appendChild(gapLabel);
        }
      }

      barInfos.push({ b, pctLeft, pctWidth });
      cumulative += bracketWidth;
    }

    const incomePct = Math.min(100, (stateTaxableIncome / maxX) * 100);

    // ---- Row 1: bracket percents ----
    const percentsWrap = document.createElement('div');
    percentsWrap.style.position = 'relative';
    percentsWrap.style.height = '20px';
    for (const info of barInfos) {
      const pctLabel = document.createElement('div');
      pctLabel.style.position = 'absolute';
      pctLabel.style.left = (info.pctLeft + info.pctWidth / 2) + '%';
      pctLabel.style.transform = 'translateX(-50%)';
      pctLabel.style.top = '0';
      pctLabel.style.fontSize = '0.7rem';
      pctLabel.style.color = '#6b7a87';
      pctLabel.style.whiteSpace = 'nowrap';
      pctLabel.textContent = formatRate(info.b.rate);
      percentsWrap.appendChild(pctLabel);
    }
    container.appendChild(percentsWrap);

    // ---- Row 2: the bar graph itself ----
    const barsWrap = document.createElement('div');
    barsWrap.className = 'rcl-bracket-bars';
    barsWrap.style.display = 'flex';
    barsWrap.style.height = '44px';
    barsWrap.style.borderRadius = '6px';
    barsWrap.style.overflow = 'hidden';
    barsWrap.style.border = '1px solid var(--rl-line)';
    for (let bi = 0; bi < barInfos.length; bi += 1) {
      const b = barInfos[bi].b;
      const bracketWidth = Math.min(b.max, maxX) - b.min;
      const pctWidth = (bracketWidth / maxX) * 100;
      const bar = document.createElement('div');
      bar.className = 'rcl-bracket-bar';
      bar.style.flex = `0 0 ${pctWidth}%`;
      bar.style.position = 'relative';

      const fill = document.createElement('div');
      fill.className = 'rcl-bracket-bar-fill';
      fill.style.background = STATE_BRACKET_COLORS[bi % STATE_BRACKET_COLORS.length];
      fill.style.width = '100%';
      bar.appendChild(fill);

      const roomStart = Math.max(stateTaxableIncome, b.min);
      const roomEnd = b.max === Infinity ? maxX : Math.min(stateTaxableIncome + conversionRoom, b.max);
      if (roomEnd > roomStart) {
        const roomPctLeft = ((roomStart - b.min) / bracketWidth) * 100;
        const roomPctWidth = ((roomEnd - roomStart) / bracketWidth) * 100;
        const roomShade = document.createElement('div');
        roomShade.className = 'rcl-bracket-room rcl-state-room';
        roomShade.style.left = roomPctLeft + '%';
        roomShade.style.width = roomPctWidth + '%';
        bar.appendChild(roomShade);
      }
      barsWrap.appendChild(bar);
    }
    container.appendChild(barsWrap);

    // ---- Row 3: numerical cutoffs at each bracket boundary ----
    const cutoffsWrap = document.createElement('div');
    cutoffsWrap.style.position = 'relative';
    cutoffsWrap.style.height = '20px';
    const cutoffs = [];
    for (const info of barInfos) {
      const b = info.b;
      if (b.max === Infinity || b.max >= maxX) continue;
      const boundaryPct = (b.max / maxX) * 100;
      const cutoff = document.createElement('div');
      cutoff.className = 'rcl-bracket-cutoff';
      cutoff.style.position = 'absolute';
      cutoff.style.left = boundaryPct + '%';
      cutoff.style.transform = 'translateX(-50%)';
      cutoff.style.top = '0';
      cutoff.style.fontSize = '0.72rem';
      cutoff.style.color = 'var(--rl-ink-soft)';
      cutoff.style.fontWeight = '600';
      cutoff.style.whiteSpace = 'nowrap';
      cutoff.textContent = money(b.max);
      cutoffsWrap.appendChild(cutoff);

      cutoffs.push({ el: cutoff, leftPx: 0, rightPx: 0 });
    }
    container.appendChild(cutoffsWrap);

    // ---- Row 4: state income marker triangle + label underneath the bar ----
    const markerWrap = document.createElement('div');
    markerWrap.style.position = 'relative';
    markerWrap.style.height = '26px';
    const marker = document.createElement('div');
    marker.style.position = 'absolute';
    marker.style.top = '0';
    marker.style.left = incomePct + '%';
    marker.style.transform = 'translateX(-50%)';
    marker.style.width = '0';
    marker.style.height = '0';
    marker.style.borderLeft = '6px solid transparent';
    marker.style.borderRight = '6px solid transparent';
    marker.style.borderTop = '10px solid var(--rcl-state-accent, #b45309)';
    markerWrap.appendChild(marker);
    container.appendChild(markerWrap);

    const incomeLabelWrap = document.createElement('div');
    incomeLabelWrap.style.position = 'relative';
    incomeLabelWrap.style.height = '22px';
    const incomeLabel = document.createElement('div');
    incomeLabel.className = 'rcl-bracket-income';
    incomeLabel.style.position = 'absolute';
    incomeLabel.style.left = incomePct + '%';
    incomeLabel.style.transform = 'translateX(-50%)';
    incomeLabel.style.top = '0';
    incomeLabel.style.fontSize = '0.78rem';
    incomeLabel.style.fontWeight = '700';
    incomeLabel.style.color = 'var(--rcl-state-accent, #b45309)';
    incomeLabel.style.whiteSpace = 'nowrap';
    incomeLabel.textContent = 'State taxable income: ' + money(stateTaxableIncome);
    incomeLabelWrap.appendChild(incomeLabel);
    container.appendChild(incomeLabelWrap);
  };

  const renderResult = (result, inputs) => {
    // Tax bracket stats
    RES.taxableIncome.textContent = money(result.taxableIncome);
    RES.currentBracket.textContent = Math.round(result.currentBracket.rate * 100) + '% bracket' +
      (result.currentBracket.max === Infinity ? ' (top)' : (' ($' + result.currentBracket.max.toLocaleString() + ')'));
    RES.bracketRoom.textContent = result.bracketRoom === Infinity ? 'Unlimited (top bracket)' : money(result.bracketRoom);
    RES.nextBracket.textContent = result.nextBracketMin === Infinity ? '— (top bracket)' : money(result.nextBracketMin);

    // Conversion stats
    RES.annualConversion.textContent = money(result.plannedConversion);
    RES.taxPerConversion.textContent = money(result.taxOnPlanned);
    RES.effectiveRate.textContent = pct(result.effectiveRate);
    RES.firstPenaltyFree.textContent = result.firstPenaltyFree ? 'Year ' + result.firstPenaltyFree : '—';

    // Bracket bars — compute a shared horizontal scale so federal and state bars
    // span the same monetary range and can be compared side by side.
    const fedBracket = result.currentBracket;
    const fedMaxX = fedBracket.max === Infinity
      ? Math.max(fedBracket.min * 1.5, result.taxableIncome * 1.1)
      : fedBracket.max;

    const stateBrackets = getStateBrackets(inputs.state, inputs.filingStatus);
    const stateBracket = findBracketIn(stateBrackets, result.taxableIncome);
    const stateMaxX = stateBracket.max === Infinity
      ? Math.max(stateBracket.min * 1.5, result.taxableIncome * 1.1, 1)
      : stateBracket.max;

    const sharedMaxX = Math.max(fedMaxX, stateMaxX);

    const stateRoom = stateBracket.max === Infinity
      ? Infinity
      : Math.max(0, stateBracket.max - result.taxableIncome);

    // State bracket stats (shown alongside federal stats in same row)
    RES.currentStateBracket.textContent = stateBracket.rate ? (Math.round(stateBracket.rate * 10000) / 100) + '% bracket' +
      (stateBracket.max === Infinity ? ' (top)' : (' ($' + stateBracket.max.toLocaleString() + ')')) : '—';
    RES.stateRoom.textContent = stateRoom === Infinity ? 'Unlimited (top bracket)' : money(stateRoom);

    renderBars(result.taxableIncome, result.bracketRoom, inputs.filingStatus, sharedMaxX);
    renderStateBars(result.taxableIncome, stateRoom, inputs.state, inputs.filingStatus, sharedMaxX);

    // Ladder table
    const rows = result.schedule.map((s) => `
      <tr>
        <td>Year ${s.year}</td>
        <td class="rcl-numeric">${money(s.conversion)}</td>
        <td class="rcl-numeric">${money(s.tax)}</td>
        <td class="rcl-numeric">Year ${s.penaltyFreeYear}</td>
        <td class="rcl-numeric">${money(s.remainingBalance)}</td>
      </tr>
    `).join('');

    RES.ladderTable.innerHTML = `
      <table class="rcl-table">
        <thead>
          <tr>
            <th style="width:28%;">Conversion year</th>
            <th class="rcl-numeric" style="width:20%;">Amount converted</th>
            <th class="rcl-numeric" style="width:20%;">Est. tax (fed + state)</th>
            <th class="rcl-numeric" style="width:16%;">Penalty-free from</th>
            <th class="rcl-numeric" style="width:16%;">Traditional balance after</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;

    resultsBox.hidden = false;
    resultsBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
        } else if (f.type === 'number') {
          el.value = useDefault ? String(f.default) : String(saved[f.key]);
        } else {
          el.value = useDefault ? String(f.default) : String(saved[f.key]);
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
