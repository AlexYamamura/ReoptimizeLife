// Reoptimize Life — Social Security Claiming Calculator (website)
// Client-only calculator. No backend call; inputs persist in localStorage.
// Models SSA early-claiming reductions, delayed retirement credits, and
// cumulative lifetime benefits for a chosen life expectancy.

(function () {
  const STORAGE_KEY = 'social_security_calculator.inputs.v2';

  const CURRENT_YEAR = new Date().getFullYear();
  const MAX_CLAIM_MONTHS = 70 * 12;

  // ---- Field descriptors ----
  const FIELDS = [
    { key: 'pia', label: 'Monthly benefit at full retirement age', suffix: '$', default: 2500, min: 0, max: 10000 },
    { key: 'currentAge', label: 'Current age', default: 45, min: 18, max: 70, type: 'number' },
    { key: 'deathAge', label: 'Life expectancy (age at death)', default: 85, min: 62, max: 110, type: 'number' },
    { key: 'compareAge', label: 'Claiming age to compare', default: 62, min: 62, max: 70, type: 'number' },
    { key: 'discountRate', label: 'Discount rate (annual, real)', suffix: '%', default: 0, min: 0, max: 15, type: 'number' },
  ];

  // ---- DOM refs ----
  const $ = (sel) => document.querySelector(sel);
  const form = $('#ss-form');
  const calcBtn = $('#ss-calc-btn');
  const resetBtn = $('#ss-reset-btn');
  const errorsBox = $('#ss-errors');
  const errorList = $('#ss-error-list');
  const resultsBox = $('#ss-results');
  const fraLive = $('#ss-fra-live');

  const RES = {
    fra: $('#ss-res-fra'),
    optimalAge: $('#ss-res-optimalAge'),
    optimalMonthly: $('#ss-res-optimalMonthly'),
    optimalTotalLabel: $('#ss-res-optimalTotalLabel'),
    optimalTotal: $('#ss-res-optimalTotal'),
    compareMonthlyLabel: $('#ss-res-compareMonthlyLabel'),
    compareMonthly: $('#ss-res-compareMonthly'),
    compareVsFra: $('#ss-res-compareVsFra'),
    pastNote: $('#ss-past-note'),
    legend: $('#ssLegend'),
    chart: $('#ssChart'),
    table: $('#ssTable'),
  };

  let hasCalculated = false;

  // Hides the active chart hover tooltip (set by the latest chart render).
  let activeHideHover = null;

  // True while the compare-age input is following the current-age floor
  // automatically (set when the floor pushes it up, cleared by manual edits).
  let compareAgeAutoClamped = false;

  // ---- Formatting helpers ----
  const money = (v) => {
    try { return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(v); } catch (_) { return '$' + String(Math.round(v)); }
  };

  const compactMoney = (v) => {
    const abs = Math.abs(v);
    if (abs >= 1000000) {
      const m = v / 1000000;
      return '$' + (Math.abs(m - Math.round(m)) < 0.05 ? Math.round(m) : m.toFixed(1)) + 'M';
    }
    if (abs >= 1000) return '$' + Math.round(v / 1000) + 'k';
    return '$' + Math.round(v);
  };

  // Percentage of FRA benefit, e.g. 70%, 86.7%, 124%.
  const pctOfFra = (multiplier) => {
    const rounded = Math.round(multiplier * 1000) / 10;
    return (Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)) + '%';
  };

  // Signed percentage difference vs FRA, e.g. (-30%) red, (+8%) green.
  const pctDeltaBadge = (multiplier) => {
    const delta = Math.round((multiplier - 1) * 1000) / 10;
    if (delta === 0) return '';
    const text = (delta > 0 ? '+' : '') + delta.toFixed(1).replace(/\.0$/, '');
    const cls = delta < 0 ? 'ss-pct-reduction' : 'ss-pct-increase';
    return `<span class="${cls}">(${text}%) </span>`;
  };

  const formatAgeTotal = (months) => {
    const y = Math.floor(months / 12);
    const m = months % 12;
    return m === 0 ? y + ' yrs' : y + 'y ' + m + 'm';
  };

  const claimAgeLabel = (months) => {
    const y = Math.floor(months / 12);
    const m = months % 12;
    return m === 0 ? 'Age ' + y : 'Age ' + y + 'y ' + m + 'm';
  };

  const breakEvenLabel = (months) => {
    if (months == null) return 'Never';
    const y = Math.floor(months / 12);
    const m = months % 12;
    return 'Age ' + y + 'y ' + m + 'm';
  };

  const niceCeil = (v) => {
    if (!(v > 0)) return 1;
    const exp = Math.floor(Math.log10(v));
    const base = Math.pow(10, exp);
    const f = v / base;
    let nice;
    if (f <= 1) nice = 1;
    else if (f <= 2) nice = 2;
    else if (f <= 2.5) nice = 2.5;
    else if (f <= 5) nice = 5;
    else nice = 10;
    return nice * base;
  };

  // ---- SSA rules ----

  // Full Retirement Age in months, derived from birth year (SSA schedule).
  const getFraMonths = (birthYear) => {
    const y = Math.round(birthYear);
    if (y <= 1937) return 65 * 12;
    if (y <= 1942) return 65 * 12 + (y - 1937) * 2;
    if (y <= 1954) return 66 * 12;
    if (y <= 1959) return 66 * 12 + (y - 1954) * 2;
    return 67 * 12;
  };

  // Benefit multiplier relative to PIA for a given claiming age (in months).
  // Early: -5/9 of 1% per month for first 36 months, -5/12 of 1% beyond that.
  // Delayed: +2/3 of 1% (8%/yr) per month after FRA, capped at age 70.
  const computeBenefitMultiplier = (claimMonths, fraMonths) => {
    const diff = claimMonths - fraMonths;
    if (diff < 0) {
      const early = -diff;
      const first36 = Math.min(early, 36);
      const rest = Math.max(0, early - 36);
      return 1 - first36 * (5 / 900) - rest * (5 / 1200);
    }
    const maxDelayedMonths = Math.max(0, MAX_CLAIM_MONTHS - fraMonths);
    const delayed = Math.min(diff, maxDelayedMonths);
    return 1 + delayed * (2 / 300);
  };

  const discountFactor = (monthIndex, annualDiscountRate, refMonths) => {
    if (!(annualDiscountRate > 0)) return 1;
    const yearsFromStart = (monthIndex - refMonths) / 12;
    return Math.pow(1 + annualDiscountRate, -yearsFromStart);
  };

  // Sum monthly benefits from claiming age until death, discounted to refMonths.
  const cumulativeBenefit = (claimMonths, deathMonths, monthlyBenefit, annualDiscountRate, refMonths) => {
    if (deathMonths <= claimMonths) return 0;
    let total = 0;
    for (let m = claimMonths; m < deathMonths; m += 1) {
      total += monthlyBenefit * discountFactor(m, annualDiscountRate, refMonths);
    }
    return total;
  };

  // Cumulative value at each whole age from startAge to maxAge (for charting).
  const buildCumulativeByAge = (claimMonths, startAge, maxAge, monthlyBenefit, annualDiscountRate, refMonths) => {
    const values = [];
    let total = 0;
    let m = claimMonths;
    for (let age = startAge; age <= maxAge; age += 1) {
      const end = age * 12;
      while (m < end) {
        total += monthlyBenefit * discountFactor(m, annualDiscountRate, refMonths);
        m += 1;
      }
      values.push(total);
    }
    return values;
  };

  // First month at which cumulative benefits of `claimMonths` catch up to
  // claiming at `baselineMonths`. Searches to age 110; returns null if never.
  const findBreakEvenMonths = (claimMonths, monthlyBenefit, baselineMonths, baselineBenefit, annualDiscountRate, refMonths) => {
    if (claimMonths <= baselineMonths) return null;
    const limit = 110 * 12;
    let cum = 0;
    let baseCum = 0;
    for (let m = refMonths; m < limit; m += 1) {
      const factor = discountFactor(m, annualDiscountRate, refMonths);
      if (m >= claimMonths) cum += monthlyBenefit * factor;
      if (m >= baselineMonths) baseCum += baselineBenefit * factor;
      if (m >= claimMonths && cum > 0 && cum >= baseCum) return m;
    }
    return null;
  };

  // ---- Input parsing ----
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
      if (el) el.classList.toggle('ss-invalid', invalid);
    } catch (_) {}
  };

  const parseInput = (text, field) => {
    try {
      const trimmed = (text || '').trim();
      if (trimmed === '') return field.default;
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

  const updateSliderFill = (slider) => {
    try {
      if (!slider) return;
      const min = parseFloat(slider.min) || 0;
      const max = parseFloat(slider.max) || 0;
      const pct = max > min ? ((parseFloat(slider.value) - min) / (max - min) * 100) + '%' : '0%';
      slider.style.setProperty('--fill', pct);
    } catch (_) {}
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
      } else {
        v = parseFloat(trimmed.replace(/,/g, ''));
        if (!Number.isFinite(v) || v < 0) return;
      }
      const min = parseFloat(slider.min) || 0;
      const max = parseFloat(slider.max) || 0;
      if (max > 0 && v > max) v = max;
      if (v < min) v = min;
      slider.value = String(v);
      updateSliderFill(slider);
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

  // Estimate birth year from current age so FRA can follow the SSA schedule.
  const deriveBirthYear = (currentAge) => CURRENT_YEAR - Math.round(currentAge);

  const updateFraLive = () => {
    try {
      if (!fraLive) return;
      const field = fieldForKey('currentAge');
      const v = parseInput(getInput('currentAge'), field);
      if (v === null) {
        fraLive.textContent = 'Full Retirement Age: —';
        return;
      }
      const birthYear = deriveBirthYear(v);
      fraLive.textContent = 'Full Retirement Age: ' + formatAgeTotal(getFraMonths(birthYear)) + ' (est. birth year ' + birthYear + ')';
    } catch (_) {}
  };

  // Claiming ages in the past are not available. Keep the dependent
  // compare/expectancy inputs at or above max(62, currentAge).
  const syncDependentBounds = () => {
    try {
      const ageField = fieldForKey('currentAge');
      const ageVal = parseInput(getInput('currentAge'), ageField);
      const startAge = Math.max(62, ageVal == null ? 62 : Math.round(ageVal));

      for (const key of ['compareAge', 'deathAge']) {
        const field = fieldForKey(key);
        const el = form && form.elements && form.elements.namedItem ? form.elements.namedItem(key) : null;
        if (el) {
          el.min = String(startAge);
          const raw = (el.value || '').trim();
          const v = raw === '' ? field.default : parseFloat(raw);
          if (Number.isFinite(v)) {
            if (v < startAge) {
              el.value = String(startAge);
              if (key === 'compareAge') compareAgeAutoClamped = true;
            } else if (key === 'compareAge' && compareAgeAutoClamped && v > startAge) {
              // The compare age followed the floor up; follow it back down.
              el.value = String(startAge);
            }
          }
        }
        const slider = getSlider(key);
        if (slider) {
          slider.min = String(startAge);
          const sv = parseFloat(slider.value);
          if (!Number.isFinite(sv) || sv < startAge) slider.value = String(startAge);
        }
        syncSliderFromInput(key);
        updateSliderFill(getSlider(key));
      }
    } catch (_) {}
  };

  // ---- Calculation ----
  const calculate = (raw) => {
    const errors = {};
    const parsed = {};
    for (const f of FIELDS) {
      const v = parseInput(raw[f.key] || '', f);
      if (v === null && (raw[f.key] || '').trim() !== '') {
        if (f.min != null && f.max != null) errors[f.key] = 'Must be between ' + f.min + ' and ' + f.max;
        else errors[f.key] = 'Enter a valid number';
        continue;
      }
      parsed[f.key] = v;
    }
    if (Object.keys(errors).length > 0) return { ok: false, errors };

    const i = parsed;
    const currentAge = Math.round(i.currentAge);
    const birthYear = deriveBirthYear(currentAge);
    const fraMonths = getFraMonths(birthYear);
    const startAge = Math.max(62, currentAge);
    const startMonths = startAge * 12;

    if (Math.round(i.compareAge) < startAge) {
      errors.compareAge = 'Must be at least your current age (' + startAge + ')';
    }
    if (Math.round(i.deathAge) < startAge) {
      errors.deathAge = 'Must be at least your current age (' + startAge + ')';
    }
    if (Object.keys(errors).length > 0) return { ok: false, errors };

    const deathMonths = Math.round(i.deathAge) * 12;
    const annualDiscountRate = i.discountRate / 100;
    const pia = i.pia;

    // Baseline for break-even comparisons: earliest claiming age still available.
    const baselineMultiplier = computeBenefitMultiplier(startMonths, fraMonths);
    const baselineMonthly = pia * baselineMultiplier;

    // Candidate claiming ages: whole years from the earliest available age
    // (max of 62 and current age) through 70, plus exact FRA if fractional and
    // still in the future.
    const candidateMonths = [];
    for (let age = startAge; age <= 70; age += 1) candidateMonths.push(age * 12);
    if (fraMonths % 12 !== 0 && fraMonths >= startMonths && fraMonths <= MAX_CLAIM_MONTHS) {
      candidateMonths.push(fraMonths);
    }
    candidateMonths.sort((a, b) => a - b);

    const candidates = candidateMonths.map((claimMonths) => {
      const multiplier = computeBenefitMultiplier(claimMonths, fraMonths);
      const monthly = pia * multiplier;
      const annual = monthly * 12;
      const cumulative = cumulativeBenefit(claimMonths, deathMonths, monthly, annualDiscountRate, startMonths);
      const breakEvenMonths = findBreakEvenMonths(claimMonths, monthly, startMonths, baselineMonthly, annualDiscountRate, startMonths);
      return {
        claimMonths,
        multiplier,
        monthly,
        annual,
        cumulative,
        breakEvenMonths,
        isFra: claimMonths === fraMonths,
        isOptimal: false,
      };
    });

    // Optimal claim age = highest cumulative benefit at death age.
    // Ties favor the earliest claiming age.
    let optimal = candidates[0];
    for (const c of candidates) {
      if (c.cumulative > optimal.cumulative + 1e-9) optimal = c;
    }
    optimal.isOptimal = true;

    // Selected comparison age.
    const compareMonths = Math.round(i.compareAge) * 12;
    let compare = candidates.find((c) => c.claimMonths === compareMonths);
    if (!compare) {
      const multiplier = computeBenefitMultiplier(compareMonths, fraMonths);
      const monthly = pia * multiplier;
      compare = {
        claimMonths: compareMonths,
        multiplier,
        monthly,
        annual: monthly * 12,
        cumulative: cumulativeBenefit(compareMonths, deathMonths, monthly, annualDiscountRate, startMonths),
        breakEvenMonths: findBreakEvenMonths(compareMonths, monthly, startMonths, baselineMonthly, annualDiscountRate, startMonths),
        isFra: compareMonths === fraMonths,
        isOptimal: false,
      };
    }

    return {
      ok: true,
      inputs: i,
      result: {
        currentAge,
        birthYear,
        fraMonths,
        startAge,
        startMonths,
        deathAge: Math.round(i.deathAge),
        compareAge: Math.round(i.compareAge),
        discountRate: annualDiscountRate,
        pia,
        candidates,
        optimal,
        compare,
        baselineMonthly,
      },
    };
  };

  // ---- Rendering helpers ----
  const renderErrors = (errors) => {
    try {
      errorsBox.hidden = false;
      errorList.innerHTML = '';
      for (const f of FIELDS) setInputInvalid(f.key, false);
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

  // ---- SVG chart: cumulative lifetime benefits by age ----
  const svgEl = (name, attrs) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
    return el;
  };

  const renderChart = (result) => {
    const container = RES.chart;
    const legendEl = RES.legend;
    if (!container || !legendEl) return;
    container.innerHTML = '';
    legendEl.innerHTML = '';

    const { fraMonths, startAge, startMonths, optimal, pia, discountRate, compareAge, deathAge } = result;

    // Build curve definitions for feasible claiming ages, deduped by age.
    const curves = [];
    const addCurve = (claimMonths, label, color) => {
      if (claimMonths < startMonths) return;
      if (curves.some((c) => c.claimMonths === claimMonths)) return;
      const multiplier = computeBenefitMultiplier(claimMonths, fraMonths);
      curves.push({ claimMonths, label, color, monthly: pia * multiplier });
    };
    addCurve(startMonths, startAge === 62 ? 'Claim at 62' : 'Claim at ' + startAge + ' (earliest)', '#c2410c');
    addCurve(fraMonths, 'Claim at FRA (' + formatAgeTotal(fraMonths) + ')', '#3E7C78');
    addCurve(70 * 12, 'Claim at 70', '#172B3A');
    addCurve(optimal.claimMonths, 'Optimal (' + claimAgeLabel(optimal.claimMonths) + ')', '#2563eb');
    addCurve(compareAge * 12, 'Selected (' + claimAgeLabel(compareAge * 12) + ')', '#7c3aed');

    const maxAge = Math.max(95, deathAge, compareAge, 70);
    let maxValue = 0;
    for (const c of curves) {
      c.values = buildCumulativeByAge(c.claimMonths, startAge, maxAge, c.monthly, discountRate, startMonths);
      maxValue = Math.max(maxValue, c.values[c.values.length - 1]);
    }
    const yMax = niceCeil(maxValue);

    // Legend
    for (const c of curves) {
      const item = document.createElement('span');
      item.className = 'ss-legend-item';
      const sw = document.createElement('span');
      sw.className = 'ss-legend-swatch';
      sw.style.background = c.color;
      item.appendChild(sw);
      item.appendChild(document.createTextNode(c.label));
      legendEl.appendChild(item);
    }

    // SVG layout
    const W = 760;
    const H = 340;
    const padL = 68;
    const padR = 18;
    const padT = 18;
    const padB = 44;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const x = (age) => padL + ((age - startAge) / (maxAge - startAge)) * plotW;
    const y = (value) => padT + plotH - (value / yMax) * plotH;

    const svg = svgEl('svg', {
      viewBox: '0 0 ' + W + ' ' + H,
      role: 'img',
      'aria-label': 'Cumulative Social Security benefits by age for different claiming ages',
      preserveAspectRatio: 'xMidYMid meet',
    });

    // Y gridlines + labels (no baseline line across the bottom)
    const yTicks = 4;
    for (let t = 0; t <= yTicks; t += 1) {
      const val = (yMax / yTicks) * t;
      const yy = y(val);
      if (t > 0) {
        svg.appendChild(svgEl('line', {
          x1: padL, y1: yy, x2: W - padR, y2: yy,
          stroke: '#e8ecef', 'stroke-width': 1,
        }));
      }
      const label = svgEl('text', {
        x: padL - 8, y: yy + 3.5, 'text-anchor': 'end',
        'font-size': 11, fill: '#6b7a87',
      });
      label.textContent = compactMoney(val);
      svg.appendChild(label);
    }

    // X ticks (every 5 years)
    const xTickStep = maxAge - startAge <= 20 ? 2 : 5;
    for (let age = Math.ceil(startAge / xTickStep) * xTickStep; age <= maxAge; age += xTickStep) {
      const xx = x(age);
      svg.appendChild(svgEl('line', {
        x1: xx, y1: padT, x2: xx, y2: padT + plotH,
        stroke: '#f1f4f6', 'stroke-width': 1,
      }));
      const label = svgEl('text', {
        x: xx, y: H - padB + 18, 'text-anchor': 'middle',
        'font-size': 11, fill: '#6b7a87',
      });
      label.textContent = String(age);
      svg.appendChild(label);
    }

    // Axes
    svg.appendChild(svgEl('line', {
      x1: padL, y1: padT + plotH, x2: W - padR, y2: padT + plotH,
      stroke: '#c9d2d9', 'stroke-width': 1.5,
    }));
    svg.appendChild(svgEl('line', {
      x1: padL, y1: padT, x2: padL, y2: padT + plotH,
      stroke: '#c9d2d9', 'stroke-width': 1.5,
    }));

    // Axis titles
    const xTitle = svgEl('text', {
      x: padL + plotW / 2, y: H - 8, 'text-anchor': 'middle',
      'font-size': 12, 'font-weight': 600, fill: '#344B5E',
    });
    xTitle.textContent = 'Age';
    svg.appendChild(xTitle);

    const yTitle = svgEl('text', {
      x: 15, y: padT + plotH / 2, 'text-anchor': 'middle',
      'font-size': 12, 'font-weight': 600, fill: '#344B5E',
      transform: 'rotate(-90 15 ' + (padT + plotH / 2) + ')',
    });
    yTitle.textContent = discountRate > 0 ? 'Cumulative benefits (present value)' : "Cumulative benefits (today's dollars)";
    svg.appendChild(yTitle);

    // Life-expectancy vertical line
    const dxx = x(deathAge);
    svg.appendChild(svgEl('line', {
      x1: dxx, y1: padT, x2: dxx, y2: padT + plotH,
      stroke: '#b00020', 'stroke-width': 1.5, 'stroke-dasharray': '5 4',
    }));
    const deathLabel = svgEl('text', {
      x: Math.min(Math.max(dxx, padL + 44), W - padR - 44),
      y: padT + 11, 'text-anchor': 'middle',
      'font-size': 11, 'font-weight': 700, fill: '#b00020',
    });
    deathLabel.textContent = 'Life expectancy: ' + deathAge;
    svg.appendChild(deathLabel);

    // Curves (start each line at its claiming age, not along the zero baseline)
    for (const c of curves) {
      const firstAge = Math.max(startAge, Math.ceil(c.claimMonths / 12));
      const points = c.values
        .map((v, idx) => ({ age: startAge + idx, v }))
        .filter((p) => p.age >= firstAge)
        .map((p) => x(p.age) + ',' + y(p.v))
        .join(' ');
      svg.appendChild(svgEl('polyline', {
        points: points,
        fill: 'none',
        stroke: c.color,
        'stroke-width': 2.5,
        'stroke-linejoin': 'round',
        'stroke-linecap': 'round',
      }));

      // Marker at life expectancy with tooltip value.
      const deathIdx = Math.min(c.values.length - 1, Math.max(0, deathAge - startAge));
      const valueAtDeath = c.values[deathIdx];
      const dot = svgEl('circle', {
        cx: x(deathAge), cy: y(valueAtDeath), r: 4,
        fill: c.color, stroke: '#fff', 'stroke-width': 1.5,
      });
      const tip = svgEl('title', {});
      tip.textContent = c.label + ' at age ' + deathAge + ': ' + money(valueAtDeath);
      dot.appendChild(tip);
      svg.appendChild(dot);
    }

    container.appendChild(svg);

    // ---- Hover interaction: age crosshair, curve dots, value tooltip ----
    const tooltip = document.createElement('div');
    tooltip.className = 'ss-chart-tooltip';
    tooltip.setAttribute('aria-hidden', 'true');
    container.appendChild(tooltip);

    const hoverGroup = svgEl('g', { 'pointer-events': 'none', visibility: 'hidden' });
    const guide = svgEl('line', {
      x1: 0, y1: padT, x2: 0, y2: padT + plotH,
      stroke: '#8a99a6', 'stroke-width': 1, 'stroke-dasharray': '3 3',
    });
    hoverGroup.appendChild(guide);
    const hoverDots = curves.map((c) => {
      const dot = svgEl('circle', {
        cx: 0, cy: 0, r: 4,
        fill: c.color, stroke: '#fff', 'stroke-width': 1.5,
      });
      hoverGroup.appendChild(dot);
      return dot;
    });
    svg.appendChild(hoverGroup);

    const hideHover = () => {
      hoverGroup.setAttribute('visibility', 'hidden');
      tooltip.style.display = 'none';
    };
    activeHideHover = hideHover;

    const showHoverAt = (clientX, clientY) => {
      const rect = svg.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      // Account for letterboxing from preserveAspectRatio="xMidYMid meet".
      const scale = Math.min(rect.width / W, rect.height / H);
      if (!(scale > 0)) return;
      const offsetX = (rect.width - W * scale) / 2;
      const offsetY = (rect.height - H * scale) / 2;
      const vx = (clientX - rect.left - offsetX) / scale;
      const vy = (clientY - rect.top - offsetY) / scale;
      if (vx < padL - 6 || vx > padL + plotW + 6 || vy < padT - 6 || vy > padT + plotH + 6) {
        hideHover();
        return;
      }

      const rawAge = startAge + ((vx - padL) / plotW) * (maxAge - startAge);
      const age = Math.min(maxAge, Math.max(startAge, Math.round(rawAge)));
      const idx = age - startAge;
      const xx = x(age);

      guide.setAttribute('x1', xx);
      guide.setAttribute('x2', xx);

      tooltip.innerHTML = '';
      const head = document.createElement('div');
      head.className = 'ss-tip-age';
      head.textContent = 'Age ' + age;
      tooltip.appendChild(head);

      curves.forEach((c, i) => {
        const value = c.values[idx];
        const row = document.createElement('div');
        row.className = 'ss-tip-row';

        const sw = document.createElement('span');
        sw.className = 'ss-tip-swatch';
        sw.style.background = c.color;
        row.appendChild(sw);

        const label = document.createElement('span');
        label.className = 'ss-tip-label';
        label.textContent = c.label;
        row.appendChild(label);

        const notYetClaiming = c.claimMonths > age * 12;
        const val = document.createElement('span');
        val.className = 'ss-tip-value';
        val.textContent = notYetClaiming ? 'Not yet claiming' : money(value);
        row.appendChild(val);
        tooltip.appendChild(row);

        const dot = hoverDots[i];
        if (notYetClaiming) {
          dot.setAttribute('visibility', 'hidden');
        } else {
          dot.setAttribute('visibility', 'visible');
          dot.setAttribute('cx', xx);
          dot.setAttribute('cy', y(value));
        }
      });

      hoverGroup.setAttribute('visibility', 'visible');
      tooltip.style.display = 'block';

      // Position the tooltip inside the chart container.
      const cRect = container.getBoundingClientRect();
      let left = clientX - cRect.left + 14;
      let top = clientY - cRect.top + 16;
      const tw = tooltip.offsetWidth;
      const th = tooltip.offsetHeight;
      if (left + tw > cRect.width - 8) left = clientX - cRect.left - tw - 14;
      if (top + th > cRect.height - 8) top = clientY - cRect.top - th - 16;
      left = Math.max(8, Math.min(left, cRect.width - tw - 8));
      top = Math.max(8, top);
      tooltip.style.left = left + 'px';
      tooltip.style.top = top + 'px';
    };

    svg.addEventListener('pointermove', (e) => showHoverAt(e.clientX, e.clientY));
    svg.addEventListener('pointerdown', (e) => showHoverAt(e.clientX, e.clientY));
    svg.addEventListener('pointerleave', hideHover);
    svg.addEventListener('pointercancel', hideHover);
  };

  // ---- Comparison table ----
  const renderTable = (result) => {
    const container = RES.table;
    if (!container) return;
    const { candidates, deathAge, discountRate, startAge, startMonths } = result;
    const totalSuffix = discountRate > 0 ? ' (PV)' : '';

    const rows = candidates.map((c) => {
      const badges =
        (c.isFra ? '<span class="ss-badge ss-badge--fra">FRA</span>' : '') +
        (c.isOptimal ? '<span class="ss-badge">Optimal</span>' : '');
      const breakEven = c.breakEvenMonths == null
        ? (c.claimMonths <= startMonths ? 'Baseline' : 'Never')
        : breakEvenLabel(c.breakEvenMonths);
      return `
        <tr class="${c.isOptimal ? 'ss-row-optimal' : ''}">
          <td>${claimAgeLabel(c.claimMonths)}${badges}</td>
          <td class="ss-numeric">${money(c.monthly)}</td>
          <td class="ss-numeric">${pctDeltaBadge(c.multiplier)}${pctOfFra(c.multiplier)}</td>
          <td class="ss-numeric">${money(c.annual)}</td>
          <td class="ss-numeric">${money(c.cumulative)}</td>
          <td class="ss-numeric">${breakEven}</td>
        </tr>`;
    }).join('');

    container.innerHTML = `
      <table class="ss-table">
        <thead>
          <tr>
            <th>Claiming age</th>
            <th class="ss-numeric">Monthly benefit</th>
            <th class="ss-numeric">% of FRA</th>
            <th class="ss-numeric">Annual benefit</th>
            <th class="ss-numeric">Total by age ${deathAge}${totalSuffix}</th>
            <th class="ss-numeric">Break-even vs age ${startAge}</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  };

  // ---- Render results ----
  const renderResult = (result) => {
    const { currentAge, fraMonths, startAge, deathAge, compareAge, discountRate, optimal, compare } = result;

    if (RES.pastNote) {
      if (startAge > 62) {
        const fraPassed = fraMonths < startAge * 12;
        RES.pastNote.textContent = fraPassed
          ? 'At age ' + currentAge + ', claiming ages before ' + startAge + ' are in the past and excluded. Your full retirement age (' + formatAgeTotal(fraMonths) + ') has already passed, so the calculation continues from age ' + startAge + ' up to age 70, where delaying adds no further credits.'
          : 'At age ' + currentAge + ', claiming ages before ' + startAge + ' are in the past and excluded. The calculation continues from age ' + startAge + ' through your full retirement age (' + formatAgeTotal(fraMonths) + ') and up to the maximum benefit at age 70.';
        RES.pastNote.hidden = false;
      } else {
        RES.pastNote.hidden = true;
        RES.pastNote.textContent = '';
      }
    }

    RES.fra.textContent = formatAgeTotal(fraMonths);
    RES.optimalAge.textContent = claimAgeLabel(optimal.claimMonths);
    RES.optimalMonthly.textContent = money(optimal.monthly) + ' / mo';
    if (RES.optimalTotalLabel) {
      RES.optimalTotalLabel.textContent = 'Lifetime benefits by age ' + deathAge + (discountRate > 0 ? ' (present value)' : '');
    }
    RES.optimalTotal.textContent = money(optimal.cumulative);

    if (RES.compareMonthlyLabel) {
      RES.compareMonthlyLabel.textContent = 'Monthly benefit at ' + claimAgeLabel(compareAge * 12);
    }
    RES.compareMonthly.textContent = money(compare.monthly) + ' / mo';

    const delta = compare.monthly - result.pia;
    let deltaText = '';
    if (Math.abs(delta) < 0.5) {
      deltaText = ' (same as FRA)';
    } else {
      const sign = delta > 0 ? '+' : '−';
      deltaText = ' (' + sign + money(Math.abs(delta)) + '/mo)';
    }
    RES.compareVsFra.textContent = pctOfFra(compare.multiplier) + ' of FRA' + deltaText;

    if (resultsBox) resultsBox.hidden = false;
    renderChart(result);
    renderTable(result);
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
        el.value = useDefault ? String(f.default) : String(saved[f.key]);
        formatInputValue(el);
        syncSliderFromInput(f.key);
      }
      compareAgeAutoClamped = false;
      syncDependentBounds();
      updateFraLive();
    } catch (_) {}
  };

  const allRaw = () => { const raw = {}; for (const f of FIELDS) raw[f.key] = getInput(f.key); return raw; };

  const doCalculate = (opts = {}) => {
    const silent = !!opts.silent;
    try {
      const out = calculate(allRaw());
      if (!out.ok) {
        if (!silent) renderErrors(out.errors);
        return;
      }
      clearErrors();
      saveInputs(out.inputs);
      renderResult(out.result);
      hasCalculated = true;
      if (opts.scroll) {
        const scrollTarget = $('#ss-graph-card') || resultsBox;
        if (scrollTarget) {
          try { scrollTarget.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (_) {}
        }
      }
    } catch (err) {
      console.error('doCalculate failed:', err);
      if (!silent) {
        try {
          errorsBox.hidden = false;
          errorList.innerHTML = '<li>Calculation failed: ' + (err && err.message ? err.message : String(err)) + '</li>';
          if (resultsBox) resultsBox.hidden = true;
        } catch (_) {}
      }
    }
  };

  const doReset = () => {
    try {
      for (const f of FIELDS) {
        const el = form && form.elements && form.elements.namedItem ? form.elements.namedItem(f.key) : null;
        if (!el) continue;
        el.value = String(f.default);
        formatInputValue(el);
        syncSliderFromInput(f.key);
      }
      clearErrors();
      if (resultsBox) resultsBox.hidden = true;
      hasCalculated = false;
      compareAgeAutoClamped = false;
      syncDependentBounds();
      updateFraLive();
      try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
    } catch (_) {}
  };

  // ---- Event wiring ----
  try {
    form.addEventListener('focusin', (e) => {
      try {
        const el = e.target;
        if (el && el.matches && el.matches('input[type="text"][inputmode="numeric"]')) el.select();
      } catch (_) {}
    });

    form.addEventListener('input', (e) => {
      try {
        const el = e.target;
        let changedKey = null;
        if (el && el.matches && el.matches('input[type="range"][data-slider-for]')) {
          changedKey = el.dataset.sliderFor;
          updateSliderFill(el);
          syncInputFromSlider(changedKey, el.value);
        } else if (el && el.matches && el.matches('input[name]')) {
          changedKey = el.name;
          formatInputValue(el);
          syncSliderFromInput(changedKey);
        } else {
          return;
        }
        if (changedKey === 'compareAge') compareAgeAutoClamped = false;
        if (changedKey === 'currentAge') syncDependentBounds();
        updateFraLive();
        if (hasCalculated) doCalculate({ silent: true });
      } catch (_) {}
    });

    if (calcBtn) calcBtn.addEventListener('click', () => doCalculate({ scroll: true }));
    if (resetBtn) resetBtn.addEventListener('click', doReset);

    window.addEventListener('resize', () => {
      try { if (activeHideHover) activeHideHover(); } catch (_) {}
    });

    hydrate();
  } catch (_) {}
})();
