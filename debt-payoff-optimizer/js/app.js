// Reoptimize Life — Debt Payoff Optimizer (website)
// Client-only calculator. No backend call; inputs persist in localStorage.

(function () {
  // ---- Strategies ----
  const STRATEGIES = [
    { key: 'avalanche', label: 'Debt Avalanche — highest interest rate first' },
    { key: 'snowball', label: 'Debt Snowball — smallest balance first' },
    { key: 'custom', label: 'Custom repayment priority' },
    { key: 'equal', label: 'Equal allocation of additional payments' },
  ];

  const STORAGE_KEY = 'debt_payoff_optimizer.inputs.v1';

  // ---- Top-level field descriptors ----
  const FIELDS = [
    { key: 'monthlyBudget', label: 'Total monthly debt payment budget', suffix: '$', default: 0, min: 0 },
    { key: 'additionalMonthly', label: 'Additional monthly payments', suffix: '$', default: 0, min: 0 },
    { key: 'lumpSum', label: 'One-time lump-sum payment', suffix: '$', default: 0, min: 0 },
    { key: 'strategy', label: 'Preferred repayment strategy', type: 'select', default: 'avalanche' },
  ];

  // ---- DOM refs ----
  const $ = (sel) => document.querySelector(sel);
  const form = $('#dpo-form');
  const calcBtn = $('#dpo-calc-btn');
  const resetBtn = $('#dpo-reset-btn');
  const addDebtBtn = $('#dpo-add-debt');
  const errorsBox = $('#dpo-errors');
  const errorList = $('#dpo-error-list');
  const resultsBox = $('#dpo-results');
  const debtsBody = $('#dpo-debts-body');
  const strategySelect = form && form.elements && form.elements.namedItem ? form.elements.namedItem('strategy') : null;
  const strategyHint = $('#dpo-strategy-hint');

  // Result elements
  const RES = {
    debtFreeDate: $('#dpo-res-debtFreeDate'),
    months: $('#dpo-res-months'),
    totalInterest: $('#dpo-res-totalInterest'),
    totalPaid: $('#dpo-res-totalPaid'),
    interestSaved: $('#dpo-res-interestSaved'),
    comparisonTable: $('#dpoComparisonTable'),
    debtBreakdownTable: $('#dpoDebtBreakdownTable'),
    monthlyTableWrap: $('#dpoMonthlyTableWrap'),
    chartContainer: $('#dpoChartDebt'),
  };

  // Strategy tabs (results side-by-side viewer)
  const tabs = Array.from(document.querySelectorAll('.dpo-tab'));

  // State
  let lastResult = null;
  let lastInputs = null;
  let autoCalcEnabled = false;
  let debounceTimer = null;

  // ---- Helpers ----
  const money = (v) => {
    try { return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(v); } catch (_) { return '$' + String(Math.round(v)); }
  };

  const pct = (v) => {
    try { return new Intl.NumberFormat('en-US', { style: 'percent', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(v); } catch (_) { return String(Math.round(v * 100)) + '%'; }
  };

  const fmtDate = (d) => {
    try { return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); } catch (_) { return String(d); }
  };

  const escapeHtml = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const strategyLabel = (key) => {
    const s = STRATEGIES.find((x) => x.key === key);
    return s ? s.label : key;
  };

  const snap = (v) => (Math.abs(v) < 1e-6 ? 0 : v);

  const snapAll = (state) => {
    for (const d of state) d.balance = snap(d.balance);
  };

  const sumBalances = (state) => state.reduce((s, d) => s + d.balance, 0);

  // Anchor to the 1st of the month to avoid Date setMonth overflow on short months.
  const addMonths = (date, months) => new Date(date.getFullYear(), date.getMonth() + months, 1);

  // ---- Debt row management (DOM-backed) ----

  const readDebtRows = () => {
    const rows = debtsBody.querySelectorAll('.dpo-debt-row');
    const out = [];
    rows.forEach((row) => {
      const g = (field) => {
        const el = row.querySelector('[data-field="' + field + '"]');
        return el ? el.value : '';
      };
      out.push({
        name: g('name'),
        balance: g('balance'),
        rate: g('rate'),
        minPayment: g('minPayment'),
        priority: g('priority'),
      });
    });
    return out;
  };

  const isBlankRow = (d) => (d.name || '').trim() === '' && (d.balance || '').trim() === '' && (d.rate || '').trim() === '' && (d.minPayment || '').trim() === '';

  const nextDebtPriority = (rows) => {
    let max = 0;
    rows.forEach((d) => { const p = Number(d.priority) || 0; if (p > max) max = p; });
    return max + 1;
  };

  const buildDebtRowHtml = (d, idx, priorityVisible) => {
    const name = escapeHtml((d.name || '').trim() || 'Debt ' + (idx + 1));
    return [
      '<td class="dpo-debt-cell"><input type="text" data-field="name" placeholder="e.g. Credit Card" value="' + escapeHtml(d.name || '') + '"></td>',
      '<td class="dpo-debt-cell dpo-numeric"><input type="text" inputmode="numeric" pattern="[0-9,]*" data-field="balance" placeholder="0" value="' + escapeHtml(d.balance || '') + '"></td>',
      '<td class="dpo-debt-cell dpo-numeric"><input type="text" inputmode="numeric" pattern="[0-9,]*" data-field="rate" placeholder="0" value="' + escapeHtml(d.rate || '') + '"></td>',
      '<td class="dpo-debt-cell dpo-numeric"><input type="text" inputmode="numeric" pattern="[0-9,]*" data-field="minPayment" placeholder="0" value="' + escapeHtml(d.minPayment || '') + '"></td>',
      '<td class="dpo-debt-cell dpo-numeric dpo-cell-priority"><input type="number" data-field="priority" min="1" value="' + escapeHtml(d.priority || '') + '" style="width:100%; padding:0.45rem 0.6rem; font-size:0.92rem; font-family:inherit; border:1px solid var(--dpo-line); border-radius:10px; background:#fff; color:var(--dpo-ink); text-align:right;"></td>',
      '<td class="dpo-debt-cell" style="text-align:right;"><button type="button" class="dpo-remove-btn" data-remove="' + idx + '">Remove</button></td>',
    ].join('');
  };

  const renderDebtRows = () => {
    const rows = readDebtRows();
    const priorityVisible = strategySelect ? strategySelect.value === 'custom' : false;
    debtsBody.innerHTML = '';
    rows.forEach((d, i) => {
      const row = document.createElement('tr');
      row.className = 'dpo-debt-row';
      row.innerHTML = buildDebtRowHtml(d, i, priorityVisible);
      debtsBody.appendChild(row);
    });
    if (priorityVisible) debtsBody.classList.add('dpo-body--show-priority');
    else debtsBody.classList.remove('dpo-body--show-priority');
  };

  const addDebtRow = () => {
    const rows = readDebtRows();
    rows.push({ name: '', balance: '', rate: '', minPayment: '', priority: String(nextDebtPriority(rows)) });
    renderDebtRows();
  };

  const removeDebtRow = (idx) => {
    const rows = readDebtRows();
    if (rows.length <= 1) return; // keep at least one row
    rows.splice(idx, 1);
    renderDebtRows();
  };

  // ---- Calculation engine ----

  const strategyOrder = (active, strategy) => {
    // active: array of {index, balance, rate, priority}
    const arr = [...active];
    switch (strategy) {
      case 'avalanche':
        arr.sort((a, b) => b.rate - a.rate || b.balance - a.balance || a.index - b.index);
        break;
      case 'snowball':
        arr.sort((a, b) => a.balance - b.balance || b.rate - a.rate || a.index - b.index);
        break;
      case 'custom':
        arr.sort((a, b) => {
          const pa = Number(a.priority) || Infinity;
          const pb = Number(b.priority) || Infinity;
          return pa - pb || b.rate - a.rate || a.index - b.index;
        });
        break;
      case 'equal':
      default:
        arr.sort((a, b) => a.index - b.index);
        break;
    }
    return arr.map((d) => d.index);
  };

  // Water-filling equal split: leftover from a debt paid below its share is redistributed.
  const distributeEqual = (state, activeIdx, extra, monthPayment) => {
    let remaining = extra;
    let changed = true;
    while (remaining > 1e-6 && changed) {
      changed = false;
      const idxs = activeIdx.filter((i) => state[i].balance > 0);
      if (idxs.length === 0) break;
      const share = remaining / idxs.length;
      let leftover = 0;
      for (const i of idxs) {
        const d = state[i];
        const pay = Math.min(share, d.balance);
        if (pay > 0) changed = true;
        d.balance = snap(d.balance - pay);
        leftover += share - pay;
        d.totalPaid += pay;
        monthPayment[d.index] = (monthPayment[d.index] || 0) + pay;
      }
      remaining = leftover;
    }
  };

  const simulate = (debtsRaw, monthlyBudget, additionalMonthly, lumpSum, strategy, startDate) => {
    const state = debtsRaw.map((d, idx) => ({
      index: idx,
      name: d.name || ('Debt ' + (idx + 1)),
      balance: Math.max(0, Number(d.balance) || 0),
      rate: Math.max(0, Number(d.rate) || 0),
      minPayment: Math.max(0, Number(d.minPayment) || 0),
      priority: Number(d.priority) || 0,
      paidOff: false,
      payoffMonth: null,
      totalInterest: 0,
      totalPaid: 0,
    }));

    const start = new Date(startDate.getFullYear(), startDate.getMonth(), 1);
    const maxMonths = 600;
    const timeline = [{ month: 0, date: new Date(start), totalBalance: sumBalances(state), balances: state.map((d) => d.balance) }];
    const monthlyPayments = [];

    // Month 0: one-time lump sum applied before any interest accrues.
    let lumpRemaining = Math.max(0, Number(lumpSum) || 0);
    if (lumpRemaining > 0) {
      const activeState = state.filter((d) => d.balance > 0);
      const order = strategyOrder(activeState.map((d) => ({ index: d.index, balance: d.balance, rate: d.rate, priority: d.priority })), strategy);
      if (strategy === 'equal') {
        distributeEqual(state, order, lumpRemaining, {});
      } else {
        for (const i of order) {
          const d = state[i];
          if (d.balance <= 0) continue;
          const pay = Math.min(lumpRemaining, d.balance);
          d.balance = snap(d.balance - pay);
          d.totalPaid += pay;
          lumpRemaining -= pay;
          if (lumpRemaining <= 0) break;
        }
      }
    }

    snapAll(state);

    const monthlyPool = Math.max(0, Number(monthlyBudget) || 0) + Math.max(0, Number(additionalMonthly) || 0);

    let months = 0;
    let allPaidOff = state.every((d) => d.balance <= 0);

    for (let m = 1; m <= maxMonths && !allPaidOff; m++) {
      const active = state.filter((d) => d.balance > 0);
      if (active.length === 0) break;

      months = m;

      // 1. Accrue monthly interest on each active debt.
      let monthlyInterest = 0;
      for (const d of active) {
        const interest = d.balance * d.rate / 100.0 / 12.0;
        d.balance = snap(d.balance + interest);
        d.totalInterest += interest;
        monthlyInterest += interest;
      }

      // 2. Pay minimums on every active debt.
      let totalMin = 0;
      const monthPayment = {};
      for (const d of active) {
        const pay = Math.min(d.minPayment, d.balance);
        d.balance = snap(d.balance - pay);
        totalMin += pay;
        d.totalPaid += pay;
        monthPayment[d.index] = (monthPayment[d.index] || 0) + pay;
      }

      // 3. Distribute remaining budget per strategy.
      let extra = monthlyPool - totalMin;
      if (extra > 0) {
        const order = strategyOrder(state.filter((d) => d.balance > 0).map((d) => ({ index: d.index, balance: d.balance, rate: d.rate, priority: d.priority })), strategy);
        if (strategy === 'equal') {
          distributeEqual(state, order, extra, monthPayment);
        } else {
          for (const i of order) {
            const d = state[i];
            if (d.balance <= 0) continue;
            const pay = Math.min(extra, d.balance);
            d.balance = snap(d.balance - pay);
            extra -= pay;
            d.totalPaid += pay;
            monthPayment[d.index] = (monthPayment[d.index] || 0) + pay;
            if (extra <= 0) break;
          }
        }
      }

      snapAll(state);

      // 4. Record payoffs.
      for (const d of active) {
        if (d.balance <= 0 && !d.paidOff) {
          d.balance = 0;
          d.paidOff = true;
          d.payoffMonth = m;
        }
      }

      timeline.push({ month: m, date: addMonths(start, m), totalBalance: sumBalances(state), balances: state.map((d) => d.balance) });
      monthlyPayments.push({ month: m, date: addMonths(start, m), payments: monthPayment, totalBalance: sumBalances(state), interest: monthlyInterest });

      allPaidOff = state.every((d) => d.balance <= 0);
    }

    const debtFreeDate = months > 0 ? addMonths(start, months) : new Date(start);
    const totalInterest = state.reduce((s, d) => s + d.totalInterest, 0);
    const totalPaid = state.reduce((s, d) => s + d.totalPaid, 0);
    const totalPrincipal = debtsRaw.reduce((s, d) => s + (Number(d.balance) || 0), 0);

    const perDebt = state.map((d) => ({
      name: d.name,
      originalBalance: Number(debtsRaw[d.index].balance) || 0,
      rate: d.rate,
      minPayment: d.minPayment,
      totalPaid: d.totalPaid,
      totalInterest: d.totalInterest,
      payoffMonth: d.payoffMonth,
      paidOff: d.paidOff,
    }));

    return {
      paidOff: allPaidOff,
      months,
      debtFreeDate,
      totalInterest,
      totalPaid,
      totalPrincipal,
      timeline,
      monthlyPayments,
      perDebt,
    };
  };

  // ---- Validation & calculation ----

  const parseField = (text, field) => {
    // Reuse the shared parseInput logic inline to keep this module self-contained.
    const trimmed = (text || '').trim();
    if (trimmed === '') return field.default;
    const v = parseFloat(trimmed.replace(/,/g, ''));
    if (!Number.isFinite(v) || v < (field.min || 0)) return null;
    if (field.max != null && v > field.max) return null;
    return v;
  };

  const calculate = (raw) => {
    const errors = {};

    // Read + validate debts from the DOM table.
    const debtRows = readDebtRows();
    const parsedDebts = [];
    let hasError = false;

    debtRows.forEach((d, i) => {
      if (isBlankRow(d)) return; // skip empty placeholder rows
      const prefix = 'debt_' + i;
      const balance = parseField(d.balance, { key: prefix + '_balance', default: 0, min: 0 });
      const rate = parseField(d.rate, { key: prefix + '_rate', default: 0, min: 0 });
      const minPayment = parseField(d.minPayment, { key: prefix + '_min', default: 0, min: 0 });
      const priority = parseField(d.priority, { key: prefix + '_priority', default: i + 1, min: 1 });

      if (balance === null && (d.balance || '').trim() !== '') { errors[prefix + '_balance'] = 'Enter a number'; hasError = true; }
      if (rate === null && (d.rate || '').trim() !== '') { errors[prefix + '_rate'] = 'Enter a number'; hasError = true; }
      if (minPayment === null && (d.minPayment || '').trim() !== '') { errors[prefix + '_min'] = 'Enter a number'; hasError = true; }
      if (priority === null && (d.priority || '').trim() !== '') { errors[prefix + '_priority'] = 'Enter a number'; hasError = true; }

      parsedDebts.push({
        name: (d.name || '').trim() || 'Debt ' + (i + 1),
        balance: balance === null ? 0 : balance,
        rate: rate === null ? 0 : rate,
        minPayment: minPayment === null ? 0 : minPayment,
        priority: priority === null ? i + 1 : priority,
      });
    });

    const hasBalance = parsedDebts.some((d) => d.balance > 0);

    // At least one debt with a balance greater than 0.
    if (parsedDebts.length === 0) {
      errors['debtBalance_0'] = 'Add at least one debt';
      hasError = true;
    } else if (!hasBalance) {
      errors['debtBalance_0'] = 'Enter at least one debt with a balance greater than 0';
      hasError = true;
    }

    // Top-level fields.
    const monthlyBudgetRaw = raw.monthlyBudget || '';
    const monthlyBudget = parseField(monthlyBudgetRaw, { key: 'monthlyBudget', default: 0, min: 0 });
    const additionalMonthly = parseField(raw.additionalMonthly || '', { key: 'additionalMonthly', default: 0, min: 0 });
    const lumpSum = parseField(raw.lumpSum || '', { key: 'lumpSum', default: 0, min: 0 });
    const strategy = raw.strategy || 'avalanche';

    if (monthlyBudget === null && monthlyBudgetRaw.trim() !== '') { errors['monthlyBudget'] = 'Enter a number'; hasError = true; }
    if (additionalMonthly === null && (raw.additionalMonthly || '').trim() !== '') { errors['additionalMonthly'] = 'Enter a number'; hasError = true; }
    if (lumpSum === null && (raw.lumpSum || '').trim() !== '') { errors['lumpSum'] = 'Enter a number'; hasError = true; }

    const sumMins = parsedDebts.reduce((s, d) => s + d.minPayment, 0);

    let monthlyBudgetFinal = monthlyBudget;
    if (monthlyBudgetRaw.trim() === '') {
      monthlyBudgetFinal = sumMins; // default: pay minimums only
    } else if (monthlyBudget !== null && sumMins > 0 && monthlyBudget < sumMins) {
      errors['monthlyBudget'] = 'Budget must be at least the total minimum payments (' + money(sumMins) + ')';
      hasError = true;
    }

    if (hasError || Object.keys(errors).length > 0) return { ok: false, errors };

    const startDate = new Date();

    const selected = simulate(parsedDebts, monthlyBudgetFinal, additionalMonthly, lumpSum, strategy, startDate);
    selected.strategy = strategy;

    const allStrategies = STRATEGIES.map((s) => {
      const r = simulate(parsedDebts, monthlyBudgetFinal, additionalMonthly, lumpSum, s.key, startDate);
      return { key: s.key, label: s.label, ...r };
    });

    // Baseline: minimum-payments-only (no additional payments, no lump sum).
    const baseline = simulate(parsedDebts, sumMins, 0, 0, 'avalanche', startDate);
    const interestSaved = baseline.totalInterest - selected.totalInterest;

    return {
      ok: true,
      inputs: { monthlyBudget: monthlyBudgetFinal, additionalMonthly, lumpSum, strategy, debts: parsedDebts },
      result: { selected, allStrategies, baseline, interestSaved, startDate },
    };
  };

  // ---- Rendering ----

  const renderComparisonTable = (allStrategies, baseline, activeKey) => {
    const container = RES.comparisonTable;
    const rows = allStrategies.map((s) => {
      const paid = s.paidOff;
      const saved = baseline.totalInterest - s.totalInterest;
      return [
        '<tr>',
        '<td class="' + (s.key === activeKey ? 'dpo-cell-bold' : '') + '">' + escapeHtml(strategyLabel(s.key)) + '</td>',
        '<td class="dpo-numeric">' + (paid ? fmtDate(s.debtFreeDate) : '—') + '</td>',
        '<td class="dpo-numeric">' + (paid ? String(s.months) : '600+') + '</td>',
        '<td class="dpo-numeric">' + money(s.totalInterest) + '</td>',
        '<td class="dpo-numeric">' + money(s.totalPaid) + '</td>',
        '<td class="dpo-numeric ' + (saved > 0 ? 'dpo-cell-good' : 'dpo-cell-muted') + '">' + (saved > 0 ? '-' + money(saved) : '—') + '</td>',
        '</tr>',
      ].join('');
    }).join('');

    container.innerHTML = [
      '<table class="dpo-table">',
      '<thead><tr>',
      '<th>Strategy</th>',
      '<th class="dpo-numeric">Debt-free date</th>',
      '<th class="dpo-numeric">Months</th>',
      '<th class="dpo-numeric">Total interest</th>',
      '<th class="dpo-numeric">Total paid</th>',
      '<th class="dpo-numeric">Interest saved vs. minimum-only</th>',
      '</tr></thead>',
      '<tbody>' + rows + '</tbody>',
      '</table>',
    ].join('');
  };

  const renderDebtBreakdown = (perDebt) => {
    const container = RES.debtBreakdownTable;
    const rows = perDebt.map((d) => {
      const payoff = d.payoffMonth != null ? 'Month ' + d.payoffMonth : (d.paidOff ? 'Paid' : '—');
      return [
        '<tr>',
        '<td>' + escapeHtml(d.name) + '</td>',
        '<td class="dpo-numeric">' + money(d.originalBalance) + '</td>',
        '<td class="dpo-numeric">' + pct(d.rate / 100) + '</td>',
        '<td class="dpo-numeric">' + money(d.minPayment) + '</td>',
        '<td class="dpo-numeric">' + money(d.totalPaid) + '</td>',
        '<td class="dpo-numeric">' + money(d.totalInterest) + '</td>',
        '<td class="dpo-numeric">' + payoff + '</td>',
        '</tr>',
      ].join('');
    }).join('');

    container.innerHTML = [
      '<table class="dpo-table">',
      '<thead><tr>',
      '<th>Debt</th>',
      '<th class="dpo-numeric">Original balance</th>',
      '<th class="dpo-numeric">Interest rate</th>',
      '<th class="dpo-numeric">Min. payment</th>',
      '<th class="dpo-numeric">Total paid</th>',
      '<th class="dpo-numeric">Total interest</th>',
      '<th class="dpo-numeric">Payoff month</th>',
      '</tr></thead>',
      '<tbody>' + rows + '</tbody>',
      '</table>',
    ].join('');
  };

  const renderMonthlyTable = (monthlyPayments) => {
    const wrap = RES.monthlyTableWrap;
    const rows = monthlyPayments.map((m) => {
      const totalPayment = Object.values(m.payments).reduce((a, b) => a + b, 0);
      const interest = m.interest || 0;
      const principal = Math.max(0, totalPayment - interest);
      return [
        '<tr>',
        '<td class="dpo-numeric">Month ' + m.month + '</td>',
        '<td class="dpo-numeric">' + fmtDate(m.date) + '</td>',
        '<td class="dpo-numeric">' + money(totalPayment) + '</td>',
        '<td class="dpo-numeric">' + money(interest) + '</td>',
        '<td class="dpo-numeric">' + money(principal) + '</td>',
        '<td class="dpo-numeric dpo-cell-bold">' + money(m.totalBalance) + '</td>',
        '</tr>',
      ].join('');
    }).join('');

    wrap.innerHTML = [
      '<table class="dpo-table">',
      '<thead><tr>',
      '<th class="dpo-numeric">Month</th>',
      '<th class="dpo-numeric">Date</th>',
      '<th class="dpo-numeric">Total payment</th>',
      '<th class="dpo-numeric">Interest</th>',
      '<th class="dpo-numeric">Principal</th>',
      '<th class="dpo-numeric">Remaining balance</th>',
      '</tr></thead>',
      '<tbody>' + rows + '</tbody>',
      '</table>',
    ].join('');
  };

  // Downsample a timeline to at most maxPoints, keeping the first and last points.
  const downsampleTimeline = (timeline, maxPoints) => {
    if (timeline.length <= maxPoints) return timeline.slice();
    const result = [timeline[0]];
    const step = (timeline.length - 1) / (maxPoints - 1);
    for (let i = 1; i < maxPoints - 1; i++) {
      result.push(timeline[Math.round(i * step)]);
    }
    result.push(timeline[timeline.length - 1]);
    return result;
  };

  const renderChart = (timeline) => {
    const container = RES.chartContainer;
    container.innerHTML = '';
    const width = container.clientWidth || 700;
    const svgHeight = 300;
    const margin = { top: 25, right: 40, bottom: 40, left: 70 };
    const chartW = width - margin.left - margin.right;
    const chartH = svgHeight - margin.top - margin.bottom;

    const points = downsampleTimeline(timeline, 52);
    const nPoints = points.length;

    let maxVal = 0;
    for (const p of points) maxVal = Math.max(maxVal, p.totalBalance);
    const yMax = maxVal > 0 ? maxVal : 10000;

    const colors = ['#172B3A', '#3E7C78', '#b00020', '#1a7e4d', '#d97706', '#6b21a8', '#0f766e'];
    const svgNS = 'http://www.w3.org/2000/svg';

    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('width', width);
    svg.setAttribute('height', svgHeight);
    svg.setAttribute('viewBox', '0 0 ' + width + ' ' + svgHeight);
    svg.style.fontFamily = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    svg.style.fontSize = '11px';
    svg.style.display = 'block';

    // Background
    const bg = document.createElementNS(svgNS, 'rect');
    bg.setAttribute('x', margin.left);
    bg.setAttribute('y', margin.top);
    bg.setAttribute('width', chartW);
    bg.setAttribute('height', chartH);
    bg.setAttribute('fill', '#ffffff');
    bg.setAttribute('stroke', 'var(--dpo-line)');
    bg.setAttribute('stroke-width', '1');
    svg.appendChild(bg);

    // Grid lines + y labels
    const gridCount = 4;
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
      const fmtY = (v) => (v >= 1000000 ? '$' + (v / 1000000).toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + 'M' : '$' + Math.round(v / 1000).toLocaleString() + 'k');
      label.textContent = fmtY(val);
      svg.appendChild(label);
    }

    // Stacked bars: each segment is one debt's remaining balance.
    const barW = Math.min(chartW / nPoints * 0.72, 52);
    const barPadding = chartW * 0.02;
    for (let i = 0; i < nPoints; i++) {
      const p = points[i];
      const x = margin.left + barPadding + (i / Math.max(1, nPoints - 1)) * (chartW - barPadding * 2);
      const barX = x - barW / 2;
      let stackY = margin.top + chartH;
      const barGroup = document.createElementNS(svgNS, 'g');
      barGroup.setAttribute('data-month', p.month);
      for (let di = 0; di < p.balances.length; di++) {
        const val = p.balances[di];
        if (val <= 0) continue;
        const color = colors[di % colors.length];
        const barH = (val / yMax) * chartH;
        const rect = document.createElementNS(svgNS, 'rect');
        rect.setAttribute('x', barX);
        rect.setAttribute('y', stackY - barH);
        rect.setAttribute('width', barW);
        rect.setAttribute('height', barH);
        rect.setAttribute('fill', color);
        rect.style.cursor = 'pointer';
        const title = document.createElementNS(svgNS, 'title');
        title.textContent = 'Month ' + p.month + ' (' + fmtDate(p.date) + ')\n' + escapeHtml(p._debtNames ? p._debtNames[di] : ('Debt ' + (di + 1))) + ': $' + Math.round(val).toLocaleString() + '\nTotal remaining: $' + Math.round(p.totalBalance).toLocaleString();
        rect.appendChild(title);
        barGroup.appendChild(rect);
        stackY -= barH;
      }
      svg.appendChild(barGroup);
    }

    // X axis labels: first, last, and every Nth.
    for (let i = 0; i < nPoints; i++) {
      const showLabel = i === 0 || i === nPoints - 1 || i % Math.max(1, Math.floor(nPoints / 6)) === 0;
      if (!showLabel) continue;
      const p = points[i];
      const x = margin.left + barPadding + (i / Math.max(1, nPoints - 1)) * (chartW - barPadding * 2);
      const label = document.createElementNS(svgNS, 'text');
      label.setAttribute('x', x);
      label.setAttribute('y', margin.top + chartH + 18);
      label.setAttribute('text-anchor', 'middle');
      label.setAttribute('fill', '#5c625c');
      label.setAttribute('font-size', '10');
      label.textContent = 'M' + p.month;
      svg.appendChild(label);
    }

    const xTitle = document.createElementNS(svgNS, 'text');
    xTitle.setAttribute('x', margin.left + chartW / 2);
    xTitle.setAttribute('y', margin.top + chartH + 36);
    xTitle.setAttribute('text-anchor', 'middle');
    xTitle.setAttribute('fill', '#292d29');
    xTitle.setAttribute('font-size', '12');
    xTitle.setAttribute('font-weight', '600');
    xTitle.textContent = 'Month';
    svg.appendChild(xTitle);

    const yTitle = document.createElementNS(svgNS, 'text');
    yTitle.setAttribute('x', margin.left - 52);
    yTitle.setAttribute('y', margin.top + chartH / 2);
    yTitle.setAttribute('text-anchor', 'middle');
    yTitle.setAttribute('transform', 'rotate(-90, ' + (margin.left - 52) + ', ' + (margin.top + chartH / 2) + ')');
    yTitle.setAttribute('fill', '#292d29');
    yTitle.setAttribute('font-size', '12');
    yTitle.setAttribute('font-weight', '600');
    yTitle.textContent = 'Remaining balance ($)';
    svg.appendChild(yTitle);

    const title = document.createElementNS(svgNS, 'text');
    title.setAttribute('x', margin.left + chartW / 2);
    title.setAttribute('y', margin.top - 6);
    title.setAttribute('text-anchor', 'middle');
    title.setAttribute('fill', '#292d29');
    title.setAttribute('font-size', '13');
    title.setAttribute('font-weight', '600');
    title.textContent = 'Total remaining debt over time (stacked by debt)';
    svg.appendChild(title);

    container.appendChild(svg);
  };

  const renderResult = (result, inputs) => {
    try {
      if (resultsBox) { resultsBox.hidden = false; resultsBox.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    } catch (_) {}

    const { selected, allStrategies, baseline, interestSaved, startDate } = result.result;

    // Stat cards
    if (RES.debtFreeDate) RES.debtFreeDate.textContent = selected.paidOff ? fmtDate(selected.debtFreeDate) : 'Never (within 600 months)';
    if (RES.months) RES.months.textContent = selected.paidOff ? String(selected.months) : '600+';
    if (RES.totalInterest) RES.totalInterest.textContent = money(selected.totalInterest);
    if (RES.totalPaid) RES.totalPaid.textContent = money(selected.totalPaid);
    if (RES.interestSaved) {
      RES.interestSaved.textContent = money(interestSaved);
      RES.interestSaved.style.color = interestSaved > 0 ? 'var(--dpo-success)' : 'var(--dpo-ink)';
    }

    // Warning when not paid off within the horizon.
    let warnBox = $('#dpo-warning-banner');
    if (!selected.paidOff) {
      if (!warnBox) {
        warnBox = document.createElement('div');
        warnBox.id = 'dpo-warning-banner';
        warnBox.style.cssText = 'background:rgba(176,0,32,0.08);border:1px solid var(--dpo-error);color:var(--dpo-error);border-radius:8px;padding:0.85rem 1rem;margin-bottom:1rem;font-size:0.92rem;';
        resultsBox.querySelector('.dpo-results-card').prepend(warnBox);
      }
      warnBox.textContent = 'Heads-up: with this budget the debts are not projected to be paid off within 600 months (50 years). Increase your monthly budget or additional payments.';
    } else if (warnBox) {
      warnBox.remove();
    }

    renderComparisonTable(allStrategies, baseline, selected.strategy);
    renderDebtBreakdown(selected.perDebt);
    renderMonthlyTable(selected.monthlyPayments);

    // Attach debt names to timeline for chart tooltips.
    const timelineWithNames = selected.timeline.map((p, i) => {
      const c = { month: p.month, date: p.date, totalBalance: p.totalBalance, balances: p.balances };
      c._debtNames = selected.perDebt.map((d) => d.name);
      return c;
    });
    renderChart(timelineWithNames);
  };

  const renderTabs = (activeKey) => {
    tabs.forEach((t) => {
      if (t.getAttribute('data-strategy') === activeKey) {
        t.classList.add('dpo-tab--active');
        t.setAttribute('aria-pressed', 'true');
      } else {
        t.classList.remove('dpo-tab--active');
        t.setAttribute('aria-pressed', 'false');
      }
    });
  };

  const renderSelectedStrategy = (key) => {
    if (!lastResult) return;
    const { allStrategies, baseline } = lastResult;
    const selected = allStrategies.find((s) => s.key === key) || allStrategies[0];
    const result = { selected, allStrategies, baseline, interestSaved: baseline.totalInterest - selected.totalInterest, startDate: lastResult.startDate };
    renderResult({ result }, lastInputs);
    renderTabs(key);
  };

  const renderErrors = (errors) => {
    errorsBox.hidden = false;
    errorList.innerHTML = '';
    clearErrors();
    for (const [key, msg] of Object.entries(errors)) {
      // Top-level field.
      const el = form && form.elements && form.elements.namedItem ? form.elements.namedItem(key) : null;
      if (el) { el.classList.add('dpo-invalid'); }
      else {
        // Debt field: debt_<row>_<field>
        const m = key.match(/^debt_(\d+)_(balance|rate|min|priority)$/);
        if (m) {
          const row = debtsBody.querySelectorAll('.dpo-debt-row')[Number(m[1])];
          if (row) {
            const input = row.querySelector('[data-field="' + m[2] + '"]');
            if (input) input.classList.add('dpo-invalid');
          }
        }
      }
      const li = document.createElement('li');
      let label = key;
      if (key.startsWith('debt_')) {
        const m = key.match(/^debt_(\d+)_(.+)$/);
        if (m) label = 'Debt ' + (Number(m[1]) + 1) + ' — ' + m[2].replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
      } else {
        const f = FIELDS.find((x) => x.key === key);
        label = f ? f.label : key;
      }
      li.textContent = label + ': ' + msg;
      errorList.appendChild(li);
    }
    if (resultsBox) resultsBox.hidden = true;
  };

  const clearErrors = () => {
    errorsBox.hidden = true;
    errorList.innerHTML = '';
    for (const f of FIELDS) {
      const el = form && form.elements && form.elements.namedItem ? form.elements.namedItem(f.key) : null;
      if (el) el.classList.remove('dpo-invalid');
    }
    debtsBody.querySelectorAll('input').forEach((inp) => inp.classList.remove('dpo-invalid'));
  };

  // ---- Persistence ----

  const loadSaved = () => { try { const raw = localStorage.getItem(STORAGE_KEY); if (!raw) return null; return JSON.parse(raw); } catch (_) { return null; } };
  const saveInputs = (inputs) => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(inputs)); } catch (_) {} };

  const hydrate = () => {
    try {
      const saved = loadSaved() || {};
      // Top-level fields.
      if (saved.monthlyBudget != null) {
        const el = form.elements.namedItem('monthlyBudget');
        if (el) { el.value = String(saved.monthlyBudget); formatInputValue(el); }
      }
      if (saved.additionalMonthly != null) {
        const el = form.elements.namedItem('additionalMonthly');
        if (el) { el.value = String(saved.additionalMonthly); formatInputValue(el); }
      }
      if (saved.lumpSum != null) {
        const el = form.elements.namedItem('lumpSum');
        if (el) { el.value = String(saved.lumpSum); formatInputValue(el); }
      }
      if (saved.strategy && strategySelect) strategySelect.value = saved.strategy;

      // Debts.
      const debts = Array.isArray(saved.debts) && saved.debts.length > 0 ? saved.debts : [{ name: '', balance: '', rate: '', minPayment: '', priority: '1' }];
      // Rebuild DOM rows from saved values.
      debtsBody.innerHTML = '';
      const priorityVisible = strategySelect ? strategySelect.value === 'custom' : false;
      debts.forEach((d, i) => {
        const row = document.createElement('tr');
        row.className = 'dpo-debt-row';
        row.innerHTML = buildDebtRowHtml(d, i, priorityVisible);
        debtsBody.appendChild(row);
      });
      if (priorityVisible) debtsBody.classList.add('dpo-body--show-priority');
      else debtsBody.classList.remove('dpo-body--show-priority');
    } catch (_) {}
  };

  const allRaw = () => { const raw = {}; for (const f of FIELDS) raw[f.key] = getInput(f.key); return raw; };

  const getInput = (key) => {
    try {
      const el = form && form.elements && form.elements.namedItem ? form.elements.namedItem(key) : null;
      if (!el) return '';
      if (el.type === 'checkbox') return el.checked ? 'true' : 'false';
      return el.value;
    } catch (_) { return ''; }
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

  // ---- Actions ----

  const doCalculate = () => {
    try {
      clearErrors();
      autoCalcEnabled = true;
      const out = calculate(allRaw());
      if (!out.ok) { renderErrors(out.errors); return; }
      saveInputs(out.inputs);
      lastResult = out.result;
      lastInputs = out.inputs;
      renderResult(out.result, out.inputs);
      renderTabs(out.inputs.strategy);
    } catch (err) {
      console.error('doCalculate failed:', err);
      try {
        errorsBox.hidden = false;
        errorList.innerHTML = '<li>Calculation failed: ' + (err && err.message ? err.message : String(err)) + '</li>';
        if (resultsBox) resultsBox.hidden = true;
      } catch (_) {}
    }
  };

  const doAutoCalculate = () => {
    try {
      const out = calculate(allRaw());
      if (out.ok) {
        saveInputs(out.inputs);
        lastResult = out.result;
        lastInputs = out.inputs;
        renderResult(out.result, out.inputs);
        renderTabs(out.inputs.strategy);
        resultsBox.hidden = false;
      } else {
        resultsBox.hidden = true;
        if (autoCalcEnabled) renderErrors(out.errors);
      }
    } catch (err) { console.error('doAutoCalculate failed:', err); }
  };

  const doReset = () => {
    try {
      for (const f of FIELDS) {
        const el = form && form.elements && form.elements.namedItem ? form.elements.namedItem(f.key) : null;
        if (el) {
          if (f.type === 'select') el.value = String(f.default);
          else { el.value = String(f.default); formatInputValue(el); }
        }
      }
      debtsBody.innerHTML = '';
      const row = document.createElement('tr');
      row.className = 'dpo-debt-row';
      row.innerHTML = buildDebtRowHtml({ name: '', balance: '', rate: '', minPayment: '', priority: '1' }, 0, false);
      debtsBody.appendChild(row);
      debtsBody.classList.remove('dpo-body--show-priority');
      clearErrors();
      if (resultsBox) resultsBox.hidden = true;
      lastResult = null;
      lastInputs = null;
      autoCalcEnabled = false;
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
        if (e.target && e.target.matches && e.target.matches('input[name]')) formatInputValue(e.target);
        // Debt inputs are not named; format them explicitly.
        if (e.target && e.target.matches && e.target.matches('[data-field]')) formatInputValue(e.target);
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(doAutoCalculate, 300);
      } catch (_) {}
    });

    if (calcBtn) calcBtn.addEventListener('click', doCalculate);
    if (resetBtn) resetBtn.addEventListener('click', doReset);

    if (addDebtBtn) addDebtBtn.addEventListener('click', addDebtRow);

    // Remove debt row via delegation.
    if (debtsBody) {
      debtsBody.addEventListener('click', (e) => {
        const btn = e.target.closest && e.target.closest('.dpo-remove-btn');
        if (!btn) return;
        const idx = Number(btn.getAttribute('data-remove'));
        if (!Number.isNaN(idx)) removeDebtRow(idx);
      });
    }

    // Strategy change: toggle priority column, update hint, auto-recalc.
    if (strategySelect) {
      strategySelect.addEventListener('change', () => {
        const custom = strategySelect.value === 'custom';
        const hints = {
          avalanche: 'Avalanche minimizes total interest by attacking the highest-rate debt first.',
          snowball: 'Snowball builds momentum by paying off the smallest balance first.',
          custom: 'Custom uses the priority number on each debt row (1 = paid first).',
          equal: 'Equal splits the additional payment across all active debts each month.',
        };
        if (strategyHint) strategyHint.textContent = hints[strategySelect.value] || hints.avalanche;
        renderDebtRows();
        doAutoCalculate();
      });
    }

    // Results strategy tabs.
    tabs.forEach((t) => {
      t.addEventListener('click', () => {
        const key = t.getAttribute('data-strategy');
        if (key && lastResult) renderSelectedStrategy(key);
      });
    });

    // Initialize.
    hydrate();
    doAutoCalculate();
  } catch (_) {}
})();
