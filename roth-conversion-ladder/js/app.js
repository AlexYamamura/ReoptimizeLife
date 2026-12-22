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
  // Sourced from shared js/us-states.js (window.STATE_TAX_RATES).
  // States with no income tax are 0. These are rough averages, not precise brackets.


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

  // State names sourced from shared js/us-states.js (window.STATE_NAMES).

  // Return the progressive bracket schedule for a state, or a single flat-rate bracket
  // using window.STATE_TAX_RATES for states without progressive data.
  const getStateBrackets = (state, filingStatus) => {
    const prog = STATE_BRACKETS_APPROX[state]?.[filingStatus];
    if (prog) return prog;
    const rate = window.STATE_TAX_RATES[state] || 0;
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

  // Last chart render inputs, kept for responsive / font-ready re-layout.
  let lastRender = null;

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
    const rate = window.STATE_TAX_RATES[state] || 0;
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

  // ---- Federal bracket chart (vertical bar graph, horizontal text labels) ----
  const renderBars = (taxableIncome, bracketRoom, filingStatus) => {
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
    container.style.padding = '0';

    const currentBracket = findBracket(taxableIncome, filingStatus);
    let maxX;
    if (currentBracket.max === Infinity) {
      maxX = Math.max(currentBracket.min * 1.5, taxableIncome * 1.1, 1);
    } else {
      maxX = currentBracket.max * 1.5;
    }

    const bracketColors = ['#d8f3dc', '#b7e4c7', '#94d3b2', '#73c2a0', '#52b18e', '#31a07c', '#172B3A'];

    // Build bracket bar data: one vertical bar per bracket.
    const bars = [];
    let maxBarHeightPct = 0;
    for (let bi = 0; bi < brackets.length; bi += 1) {
      const b = brackets[bi];
      if (b.min >= maxX) break;
      const barHeightPct = (b.max === Infinity ? maxX : Math.min(b.max, maxX)) / maxX * 100;
      bars.push({ b, barHeightPct, index: bi });
      maxBarHeightPct = Math.max(maxBarHeightPct, barHeightPct);
    }

    const incomePct = Math.min(100, (taxableIncome / maxX) * 100);
    const currentIdx = bars.findIndex((bd) => {
      const b = bd.b;
      return taxableIncome >= b.min && (b.max === Infinity || taxableIncome < b.max);
    });

    const labelSpacePx = 34; // two lines of text per column
    const maxBarPx = Math.round((maxBarHeightPct / 100) * 170);

    // ---- Vertical bar chart container ----
    const chartWrap = document.createElement('div');
    chartWrap.style.position = 'relative';
    chartWrap.style.display = 'flex';
    chartWrap.style.flexDirection = 'row';
    chartWrap.style.alignItems = 'flex-end';
    chartWrap.style.justifyContent = 'space-between';
    chartWrap.style.height = (maxBarPx + labelSpacePx) + 'px';
    chartWrap.style.width = '100%';

    for (let bi = 0; bi < bars.length; bi += 1) {
      const barData = bars[bi];
      const b = barData.b;

      // One column per bracket: vertical bar with text labels above it.
      const barCol = document.createElement('div');
      barCol.style.display = 'flex';
      barCol.style.flexDirection = 'column';
      barCol.style.alignItems = 'center';
      barCol.style.justifyContent = 'flex-end';
      barCol.style.position = 'relative';
      barCol.style.flex = '1';
      barCol.style.minWidth = '0';
      barCol.style.height = '100%';

      // Bar fill (grows upward from bottom, height proportional to bracket cutoff).
      const barFill = document.createElement('div');
      barFill.style.position = 'relative';
      barFill.style.width = '100%';
      barFill.style.height = Math.round((barData.barHeightPct / 100) * maxBarPx) + 'px';
      barFill.style.background = bracketColors[bi % bracketColors.length];
      barFill.style.borderRadius = '4px 4px 0 0';
      barCol.appendChild(barFill);

      // Shade room left in current bracket: from your income up to bracket top.
      if (bi === currentIdx) {
        if (b.max === Infinity) {
          // Top bracket: shade from income up to top of visible bar.
          const roomShade = document.createElement('div');
          roomShade.style.position = 'absolute';
          roomShade.style.left = '0';
          roomShade.style.right = '0';
          roomShade.style.bottom = incomePct + '%';
          roomShade.style.top = '0';
          roomShade.style.background = 'rgba(37, 99, 235, 0.35)';
          roomShade.style.pointerEvents = 'none';
          barFill.appendChild(roomShade);
        } else if (taxableIncome < b.max) {
          const roomShade = document.createElement('div');
          roomShade.style.position = 'absolute';
          roomShade.style.left = '0';
          roomShade.style.right = '0';
          roomShade.style.bottom = incomePct + '%';
          roomShade.style.top = '0';
          roomShade.style.background = 'rgba(37, 99, 235, 0.35)';
          roomShade.style.pointerEvents = 'none';
          barFill.appendChild(roomShade);
        }
      }

      // Labels stacked above bar: dollar on top, percent below.
      const labelStack = document.createElement('div');
      labelStack.style.display = 'flex';
      labelStack.style.flexDirection = 'column';
      labelStack.style.alignItems = 'center';
      labelStack.style.marginTop = '4px';
      labelStack.style.marginBottom = '4px';

      // Dollar amount (top line).
      const dollarWrap = document.createElement('div');
      dollarWrap.style.whiteSpace = 'nowrap';
      dollarWrap.style.fontSize = '0.8rem';
      dollarWrap.style.fontWeight = '800';
      dollarWrap.style.color = 'var(--rl-ink)';
      dollarWrap.textContent = b.max === Infinity ? 'No limit' : money(b.max);
      labelStack.appendChild(dollarWrap);

      // Percent (bottom line).
      const pctWrap = document.createElement('div');
      pctWrap.style.whiteSpace = 'nowrap';
      pctWrap.style.fontSize = '0.75rem';
      pctWrap.style.color = '#4a5a68';
      pctWrap.textContent = Math.round(b.rate * 100) + '%';
      labelStack.appendChild(pctWrap);

      barCol.appendChild(labelStack);

      chartWrap.appendChild(barCol);
    }

    container.appendChild(chartWrap);

    // Your income label below chart: room to bracket top on top (bold), income underneath.
    const incomeLabelWrap = document.createElement('div');
    incomeLabelWrap.style.position = 'relative';
    incomeLabelWrap.style.height = 'auto';
    const roomLine1 = document.createElement('div');
    roomLine1.style.position = 'absolute';
    roomLine1.style.top = '0';
    roomLine1.style.fontSize = '0.8rem';
    roomLine1.style.fontWeight = '700';
    roomLine1.style.color = 'var(--rl-primary)';
    roomLine1.style.whiteSpace = 'nowrap';
    const roomToTop = currentIdx === -1 ? '—' : (bars[currentIdx].b.max === Infinity ? '∞' : money(Math.max(0, bars[currentIdx].b.max - taxableIncome)));
    roomLine1.textContent = 'Room to bracket top: ' + roomToTop;
    incomeLabelWrap.appendChild(roomLine1);

    const incomeLine2 = document.createElement('div');
    incomeLine2.style.position = 'absolute';
    incomeLine2.style.top = '16px';
    incomeLine2.style.fontSize = '0.7rem';
    incomeLine2.style.color = '#9aa7b1';
    incomeLine2.style.whiteSpace = 'nowrap';
    incomeLine2.textContent = 'Your income: ' + money(taxableIncome);
    incomeLabelWrap.appendChild(incomeLine2);

    container.appendChild(incomeLabelWrap);

    // Deferred layout: clamp income labels to panel bounds.
    const doLayout = (attempt = 0) => {
      const cw = chartWrap.clientWidth;
      if (cw <= 0 && attempt < 20) {
        requestAnimationFrame(() => doLayout(attempt + 1));
        return;
      }
      if (cw <= 0) return;
      const labelRect1 = roomLine1.getBoundingClientRect();
      const labelW1 = labelRect1.width;
      const clampedLeft1 = Math.max(0, Math.min(cw / 2 - labelW1 / 2, Math.max(0, cw - labelW1)));
      roomLine1.style.left = clampedLeft1 + 'px';
      roomLine1.style.transform = 'none';

      const labelRect2 = incomeLine2.getBoundingClientRect();
      const labelW2 = labelRect2.width;
      const clampedLeft2 = Math.max(0, Math.min(cw / 2 - labelW2 / 2, Math.max(0, cw - labelW2)));
      incomeLine2.style.left = clampedLeft2 + 'px';
      incomeLine2.style.transform = 'none';

      incomeLabelWrap.style.height = Math.max(36, Math.ceil(labelRect1.height) + Math.ceil(labelRect2.height) + 8) + 'px';
    };
    doLayout();
  };
  // ---- State bracket chart (vertical bar graph, horizontal text labels) ----
  const renderStateBars = (stateTaxableIncome, conversionRoom, state, filingStatus) => {
    const brackets = getStateBrackets(state, filingStatus);
    const container = RES.stateBracketBars;
    const empty = RES.stateBracketEmpty;
    if (!container) return;

    const stateName = window.STATE_NAMES[state] || state;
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
    container.style.padding = '0';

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

    // Each chart uses its own optimal horizontal scale.
    let maxX;
    if (currentBracket.max === Infinity) {
      maxX = Math.max(currentBracket.min * 1.5, stateTaxableIncome * 1.1, 1);
    } else {
      maxX = currentBracket.max * 1.5;
    }

    const bracketColors = STATE_BRACKET_COLORS;

    // Build bracket bar data: one vertical bar per bracket.
    const bars = [];
    let maxBarHeightPct = 0;
    for (let bi = 0; bi < brackets.length; bi += 1) {
      const b = brackets[bi];
      if (b.min >= maxX) break;
      const barHeightPct = (b.max === Infinity ? maxX : Math.min(b.max, maxX)) / maxX * 100;
      bars.push({ b, barHeightPct, index: bi });
      maxBarHeightPct = Math.max(maxBarHeightPct, barHeightPct);
    }

    const incomePct = Math.min(100, (stateTaxableIncome / maxX) * 100);
    const currentIdx = bars.findIndex((bd) => {
      const b = bd.b;
      return stateTaxableIncome >= b.min && (b.max === Infinity || stateTaxableIncome < b.max);
    });

    const labelSpacePx = 34; // two lines of text per column
    const maxBarPx = Math.round((maxBarHeightPct / 100) * 170);

    // ---- Vertical bar chart container ----
    const chartWrap = document.createElement('div');
    chartWrap.style.position = 'relative';
    chartWrap.style.display = 'flex';
    chartWrap.style.flexDirection = 'row';
    chartWrap.style.alignItems = 'flex-end';
    chartWrap.style.justifyContent = 'space-between';
    chartWrap.style.height = (maxBarPx + labelSpacePx) + 'px';
    chartWrap.style.width = '100%';

    for (let bi = 0; bi < bars.length; bi += 1) {
      const barData = bars[bi];
      const b = barData.b;

      // One column per bracket: vertical bar with text labels above it.
      const barCol = document.createElement('div');
      barCol.style.display = 'flex';
      barCol.style.flexDirection = 'column';
      barCol.style.alignItems = 'center';
      barCol.style.justifyContent = 'flex-end';
      barCol.style.position = 'relative';
      barCol.style.flex = '1';
      barCol.style.minWidth = '0';
      barCol.style.height = '100%';

      // Bar fill (grows upward from bottom, height proportional to bracket cutoff).
      const barFill = document.createElement('div');
      barFill.style.position = 'relative';
      barFill.style.width = '100%';
      barFill.style.height = Math.round((barData.barHeightPct / 100) * maxBarPx) + 'px';
      barFill.style.background = bracketColors[bi % bracketColors.length];
      barFill.style.borderRadius = '4px 4px 0 0';
      barCol.appendChild(barFill);

      // Shade room left in current bracket: from your income up to bracket top.
      if (bi === currentIdx) {
        if (b.max === Infinity) {
          // Top bracket: shade from income up to top of visible bar.
          const roomShade = document.createElement('div');
          roomShade.style.position = 'absolute';
          roomShade.style.left = '0';
          roomShade.style.right = '0';
          roomShade.style.bottom = incomePct + '%';
          roomShade.style.top = '0';
          roomShade.style.background = 'rgba(168, 75, 15, 0.35)';
          roomShade.style.pointerEvents = 'none';
          barFill.appendChild(roomShade);
        } else if (stateTaxableIncome < b.max) {
          const roomShade = document.createElement('div');
          roomShade.style.position = 'absolute';
          roomShade.style.left = '0';
          roomShade.style.right = '0';
          roomShade.style.bottom = incomePct + '%';
          roomShade.style.top = '0';
          roomShade.style.background = 'rgba(168, 75, 15, 0.35)';
          roomShade.style.pointerEvents = 'none';
          barFill.appendChild(roomShade);
        }
      }

      // Labels stacked above bar: dollar on top, percent below.
      const labelStack = document.createElement('div');
      labelStack.style.display = 'flex';
      labelStack.style.flexDirection = 'column';
      labelStack.style.alignItems = 'center';
      labelStack.style.marginTop = '4px';
      labelStack.style.marginBottom = '4px';

      // Dollar amount (top line).
      const dollarWrap = document.createElement('div');
      dollarWrap.style.whiteSpace = 'nowrap';
      dollarWrap.style.fontSize = '0.8rem';
      dollarWrap.style.fontWeight = '800';
      dollarWrap.style.color = 'var(--rl-ink)';
      dollarWrap.textContent = b.max === Infinity ? 'No limit' : money(b.max);
      labelStack.appendChild(dollarWrap);

      // Percent (bottom line).
      const pctWrap = document.createElement('div');
      pctWrap.style.whiteSpace = 'nowrap';
      pctWrap.style.fontSize = '0.75rem';
      pctWrap.style.color = '#4a5a68';
      pctWrap.textContent = formatRate(b.rate);
      labelStack.appendChild(pctWrap);

      barCol.appendChild(labelStack);

      chartWrap.appendChild(barCol);
    }

    container.appendChild(chartWrap);

    // Your income label below chart: room to bracket top on top (bold), income underneath.
    const incomeLabelWrap = document.createElement('div');
    incomeLabelWrap.style.position = 'relative';
    incomeLabelWrap.style.height = 'auto';
    const roomLine1 = document.createElement('div');
    roomLine1.style.position = 'absolute';
    roomLine1.style.top = '0';
    roomLine1.style.fontSize = '0.8rem';
    roomLine1.style.fontWeight = '700';
    roomLine1.style.color = 'var(--rcl-state-accent, #b45309)';
    roomLine1.style.whiteSpace = 'nowrap';
    const roomToTop = currentIdx === -1 ? '—' : (bars[currentIdx].b.max === Infinity ? '∞' : money(Math.max(0, bars[currentIdx].b.max - stateTaxableIncome)));
    roomLine1.textContent = 'Room to bracket top: ' + roomToTop;
    incomeLabelWrap.appendChild(roomLine1);

    const incomeLine2 = document.createElement('div');
    incomeLine2.style.position = 'absolute';
    incomeLine2.style.top = '16px';
    incomeLine2.style.fontSize = '0.7rem';
    incomeLine2.style.color = '#9aa7b1';
    incomeLine2.style.whiteSpace = 'nowrap';
    incomeLine2.textContent = 'State taxable income: ' + money(stateTaxableIncome);
    incomeLabelWrap.appendChild(incomeLine2);

    container.appendChild(incomeLabelWrap);

    // Deferred layout: clamp income labels to panel bounds.
    const doLayout = (attempt = 0) => {
      const cw = chartWrap.clientWidth;
      if (cw <= 0 && attempt < 20) {
        requestAnimationFrame(() => doLayout(attempt + 1));
        return;
      }
      if (cw <= 0) return;
      const labelRect1 = roomLine1.getBoundingClientRect();
      const labelW1 = labelRect1.width;
      const clampedLeft1 = Math.max(0, Math.min(cw / 2 - labelW1 / 2, Math.max(0, cw - labelW1)));
      roomLine1.style.left = clampedLeft1 + 'px';
      roomLine1.style.transform = 'none';

      const labelRect2 = incomeLine2.getBoundingClientRect();
      const labelW2 = labelRect2.width;
      const clampedLeft2 = Math.max(0, Math.min(cw / 2 - labelW2 / 2, Math.max(0, cw - labelW2)));
      incomeLine2.style.left = clampedLeft2 + 'px';
      incomeLine2.style.transform = 'none';

      incomeLabelWrap.style.height = Math.max(36, Math.ceil(labelRect1.height) + Math.ceil(labelRect2.height) + 8) + 'px';
    };
    doLayout();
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

    // Bracket bars — each chart uses its own optimal horizontal scale so
    // brackets aren't compressed by a shared maxX.
    const stateBrackets = getStateBrackets(inputs.state, inputs.filingStatus);
    const stateBracket = findBracketIn(stateBrackets, result.taxableIncome);

    const stateRoom = stateBracket.max === Infinity
      ? Infinity
      : Math.max(0, stateBracket.max - result.taxableIncome);

    // State bracket stats (shown alongside federal stats in same row)
    RES.currentStateBracket.textContent = stateBracket.rate ? (Math.round(stateBracket.rate * 10000) / 100) + '% bracket' +
      (stateBracket.max === Infinity ? ' (top)' : (' ($' + stateBracket.max.toLocaleString() + ')')) : '—';
    RES.stateRoom.textContent = stateRoom === Infinity ? 'Unlimited (top bracket)' : money(stateRoom);

    resultsBox.hidden = false;

    lastRender = {
      taxableIncome: result.taxableIncome,
      bracketRoom: result.bracketRoom,
      filingStatus: inputs.filingStatus,
      stateTaxableIncome: result.taxableIncome,
      conversionRoom: stateRoom,
      state: inputs.state,
    };

    renderBars(result.taxableIncome, result.bracketRoom, inputs.filingStatus);
    renderStateBars(result.taxableIncome, stateRoom, inputs.state, inputs.filingStatus);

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
          syncSliderFromInput(f.key);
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
        else { el.value = String(f.default); formatInputValue(el); syncSliderFromInput(f.key); }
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

    // ---- Responsive / font-ready re-layout ----
    // Re-run the staggered label layout when the container resizes or the
    // Inter webfont finishes loading (which changes label widths).
    const relayoutCharts = () => {
      if (!lastRender) return;
      const { taxableIncome, bracketRoom, filingStatus, stateTaxableIncome, conversionRoom, state } = lastRender;
      renderBars(taxableIncome, bracketRoom, filingStatus);
      renderStateBars(stateTaxableIncome, conversionRoom, state, filingStatus);
    };

    const observer = new ResizeObserver(() => {
      requestAnimationFrame(relayoutCharts);
    });
    if (RES.bracketBars) observer.observe(RES.bracketBars);
    if (RES.stateBracketBars) observer.observe(RES.stateBracketBars);

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        requestAnimationFrame(relayoutCharts);
      });
    }

    window.addEventListener('resize', () => {
      requestAnimationFrame(relayoutCharts);
    });

    hydrate();
  } catch (_) {}
})();
