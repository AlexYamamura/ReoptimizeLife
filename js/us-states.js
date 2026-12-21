// Reoptimize Life — Shared US states + state income tax reference data
// Single source of truth used by all calculators (geographic-arbitrage,
// roth-conversion-ladder, financial-freedom-calculator).
//
// US_STATES: all 50 states + DC, for dropdowns.
// STATE_NAMES: code -> display name lookup.
// STATE_TAX_DATA: structured 2026 state income tax data (progressive brackets,
//   flat rates, no-tax states) used by the Geographic Arbitrage calculator.
// STATE_TAX_RATES: flat approximate rates derived from STATE_TAX_DATA for
//   calculators that use a single flat rate (Roth Conversion Ladder,
//   Financial Freedom Calculator).

(function () {
  'use strict';

  // -----------------------------------------------------------------------
  // US states + DC, for dropdowns
  // -----------------------------------------------------------------------
  const US_STATES = [
    { code: 'AL', name: 'Alabama' }, { code: 'AK', name: 'Alaska' },
    { code: 'AZ', name: 'Arizona' }, { code: 'AR', name: 'Arkansas' },
    { code: 'CA', name: 'California' }, { code: 'CO', name: 'Colorado' },
    { code: 'CT', name: 'Connecticut' }, { code: 'DE', name: 'Delaware' },
    { code: 'DC', name: 'District of Columbia' }, { code: 'FL', name: 'Florida' },
    { code: 'GA', name: 'Georgia' }, { code: 'HI', name: 'Hawaii' },
    { code: 'ID', name: 'Idaho' }, { code: 'IL', name: 'Illinois' },
    { code: 'IN', name: 'Indiana' }, { code: 'IA', name: 'Iowa' },
    { code: 'KS', name: 'Kansas' }, { code: 'KY', name: 'Kentucky' },
    { code: 'LA', name: 'Louisiana' }, { code: 'ME', name: 'Maine' },
    { code: 'MD', name: 'Maryland' }, { code: 'MA', name: 'Massachusetts' },
    { code: 'MI', name: 'Michigan' }, { code: 'MN', name: 'Minnesota' },
    { code: 'MS', name: 'Mississippi' }, { code: 'MO', name: 'Missouri' },
    { code: 'MT', name: 'Montana' }, { code: 'NE', name: 'Nebraska' },
    { code: 'NV', name: 'Nevada' }, { code: 'NH', name: 'New Hampshire' },
    { code: 'NJ', name: 'New Jersey' }, { code: 'NM', name: 'New Mexico' },
    { code: 'NY', name: 'New York' }, { code: 'NC', name: 'North Carolina' },
    { code: 'ND', name: 'North Dakota' }, { code: 'OH', name: 'Ohio' },
    { code: 'OK', name: 'Oklahoma' }, { code: 'OR', name: 'Oregon' },
    { code: 'PA', name: 'Pennsylvania' }, { code: 'RI', name: 'Rhode Island' },
    { code: 'SC', name: 'South Carolina' }, { code: 'SD', name: 'South Dakota' },
    { code: 'TN', name: 'Tennessee' }, { code: 'TX', name: 'Texas' },
    { code: 'UT', name: 'Utah' }, { code: 'VT', name: 'Vermont' },
    { code: 'VA', name: 'Virginia' }, { code: 'WA', name: 'Washington' },
    { code: 'WV', name: 'West Virginia' }, { code: 'WI', name: 'Wisconsin' },
    { code: 'WY', name: 'Wyoming' },
  ];

  const STATE_NAMES = {};
  for (const st of US_STATES) STATE_NAMES[st.code] = st.name;

  // -----------------------------------------------------------------------
  // Structured 2026 state income tax data.
  // type 'none' = no state income tax.
  // type 'flat' = statutory flat rate (labelled Statutory flat).
  // type 'progressive' = brackets when available, otherwise approxRate
  //                    labelled Progressive estimate.
  // hasLocalIncomeTax flags states with notable municipal/county income taxes.
  // -----------------------------------------------------------------------
  const STATE_TAX_DATA = {
    AL: { name: 'Alabama', type: 'progressive', approxRate: 0.040, hasLocalIncomeTax: true },
    AK: { name: 'Alaska', type: 'none', label: 'No state income tax', hasLocalIncomeTax: false },
    AZ: { name: 'Arizona', type: 'flat', flatRate: 0.025, label: 'Statutory flat 2.5%', hasLocalIncomeTax: false },
    AR: { name: 'Arkansas', type: 'progressive', approxRate: 0.047, hasLocalIncomeTax: false },
    CA: {
      name: 'California', type: 'progressive', approxRate: 0.093, label: 'Progressive (2026 brackets)', hasLocalIncomeTax: false,
      brackets: [
        { rate: 0.01, min: 0, max: 10756 },
        { rate: 0.02, min: 10756, max: 25499 },
        { rate: 0.04, min: 25499, max: 40245 },
        { rate: 0.06, min: 40245, max: 54988 },
        { rate: 0.08, min: 54988, max: 70170 },
        { rate: 0.093, min: 70170, max: 360660 },
        { rate: 0.1033, min: 360660, max: 432792 },
        { rate: 0.1133, min: 432792, max: 721318 },
        { rate: 0.1233, min: 721318, max: 1000000 },
        { rate: 0.133, min: 1000000, max: Infinity },
      ],
    },
    CO: { name: 'Colorado', type: 'flat', flatRate: 0.044, label: 'Statutory flat 4.4%', hasLocalIncomeTax: false },
    CT: { name: 'Connecticut', type: 'progressive', approxRate: 0.060, hasLocalIncomeTax: false },
    DE: { name: 'Delaware', type: 'progressive', approxRate: 0.055, hasLocalIncomeTax: true },
    DC: {
      name: 'District of Columbia', type: 'progressive', approxRate: 0.085, label: 'Progressive (DC brackets)', hasLocalIncomeTax: false,
      brackets: [
        { rate: 0.04, min: 0, max: 10000 },
        { rate: 0.06, min: 10000, max: 40000 },
        { rate: 0.065, min: 40000, max: 60000 },
        { rate: 0.085, min: 60000, max: 250000 },
        { rate: 0.0925, min: 250000, max: Infinity },
      ],
    },
    FL: { name: 'Florida', type: 'none', label: 'No state income tax', hasLocalIncomeTax: false },
    GA: { name: 'Georgia', type: 'flat', flatRate: 0.0549, label: 'Statutory flat 5.49%', hasLocalIncomeTax: false },
    HI: {
      name: 'Hawaii', type: 'progressive', approxRate: 0.08, label: 'Progressive estimate', hasLocalIncomeTax: false,
      brackets: [
        { rate: 0.014, min: 0, max: 4800 },
        { rate: 0.032, min: 4800, max: 9600 },
        { rate: 0.055, min: 9600, max: 19200 },
        { rate: 0.064, min: 19200, max: 28800 },
        { rate: 0.068, min: 28800, max: 48000 },
        { rate: 0.072, min: 48000, max: 150000 },
        { rate: 0.09, min: 150000, max: 175000 },
        { rate: 0.10, min: 175000, max: 200000 },
        { rate: 0.11, min: 200000, max: Infinity },
      ],
    },
    ID: { name: 'Idaho', type: 'progressive', approxRate: 0.058, hasLocalIncomeTax: false },
    IL: { name: 'Illinois', type: 'flat', flatRate: 0.0495, label: 'Statutory flat 4.95%', hasLocalIncomeTax: false },
    IN: { name: 'Indiana', type: 'flat', flatRate: 0.030, label: 'Statutory flat 3.0%', hasLocalIncomeTax: true },
    IA: { name: 'Iowa', type: 'progressive', approxRate: 0.055, hasLocalIncomeTax: false },
    KS: { name: 'Kansas', type: 'progressive', approxRate: 0.052, hasLocalIncomeTax: false },
    KY: { name: 'Kentucky', type: 'flat', flatRate: 0.040, label: 'Statutory flat 4.0%', hasLocalIncomeTax: true },
    LA: { name: 'Louisiana', type: 'progressive', approxRate: 0.0425, hasLocalIncomeTax: false },
    ME: { name: 'Maine', type: 'progressive', approxRate: 0.0715, hasLocalIncomeTax: false },
    MD: { name: 'Maryland', type: 'progressive', approxRate: 0.0575, hasLocalIncomeTax: true },
    MA: { name: 'Massachusetts', type: 'flat', flatRate: 0.050, label: 'Statutory flat 5.0%', hasLocalIncomeTax: false },
    MI: { name: 'Michigan', type: 'flat', flatRate: 0.0425, label: 'Statutory flat 4.25%', hasLocalIncomeTax: true },
    MN: {
      name: 'Minnesota', type: 'progressive', approxRate: 0.068, label: 'Progressive estimate', hasLocalIncomeTax: false,
      brackets: [
        { rate: 0.0535, min: 0, max: 31310 },
        { rate: 0.068, min: 31310, max: 102270 },
        { rate: 0.0785, min: 102270, max: 179580 },
        { rate: 0.0985, min: 179580, max: Infinity },
      ],
    },
    MS: { name: 'Mississippi', type: 'flat', flatRate: 0.040, label: 'Statutory flat 4.0%', hasLocalIncomeTax: false },
    MO: { name: 'Missouri', type: 'progressive', approxRate: 0.048, hasLocalIncomeTax: true },
    MT: { name: 'Montana', type: 'progressive', approxRate: 0.067, hasLocalIncomeTax: false },
    NE: { name: 'Nebraska', type: 'progressive', approxRate: 0.0584, hasLocalIncomeTax: false },
    NV: { name: 'Nevada', type: 'none', label: 'No state income tax', hasLocalIncomeTax: false },
    NH: { name: 'New Hampshire', type: 'none', label: 'No state income tax (interest/dividends only)', hasLocalIncomeTax: false },
    NJ: {
      name: 'New Jersey', type: 'progressive', approxRate: 0.0637, label: 'Progressive estimate', hasLocalIncomeTax: false,
      brackets: [
        { rate: 0.014, min: 0, max: 20000 },
        { rate: 0.0175, min: 20000, max: 35000 },
        { rate: 0.0245, min: 35000, max: 40000 },
        { rate: 0.035, min: 40000, max: 75000 },
        { rate: 0.05525, min: 75000, max: 500000 },
        { rate: 0.0637, min: 500000, max: 1000000 },
        { rate: 0.08, min: 1000000, max: 5000000 },
        { rate: 0.09, min: 5000000, max: Infinity },
      ],
    },
    NM: { name: 'New Mexico', type: 'progressive', approxRate: 0.047, hasLocalIncomeTax: false },
    NY: {
      name: 'New York', type: 'progressive', approxRate: 0.0645, label: 'Progressive estimate', hasLocalIncomeTax: true,
      brackets: [
        { rate: 0.04, min: 0, max: 8500 },
        { rate: 0.045, min: 8500, max: 11700 },
        { rate: 0.0525, min: 11700, max: 13900 },
        { rate: 0.0585, min: 13900, max: 21400 },
        { rate: 0.0625, min: 21400, max: 80650 },
        { rate: 0.0685, min: 80650, max: 215400 },
        { rate: 0.0965, min: 215400, max: 1076550 },
        { rate: 0.103, min: 1076550, max: 5000000 },
        { rate: 0.109, min: 5000000, max: 25000000 },
        { rate: 0.1148, min: 25000000, max: Infinity },
      ],
    },
    NC: { name: 'North Carolina', type: 'flat', flatRate: 0.0425, label: 'Statutory flat 4.25%', hasLocalIncomeTax: false },
    ND: { name: 'North Dakota', type: 'progressive', approxRate: 0.025, hasLocalIncomeTax: false },
    OH: { name: 'Ohio', type: 'progressive', approxRate: 0.0375, hasLocalIncomeTax: true },
    OK: { name: 'Oklahoma', type: 'progressive', approxRate: 0.045, hasLocalIncomeTax: false },
    OR: {
      name: 'Oregon', type: 'progressive', approxRate: 0.0875, label: 'Progressive estimate', hasLocalIncomeTax: true,
      brackets: [
        { rate: 0.0475, min: 0, max: 4300 },
        { rate: 0.0675, min: 4300, max: 10750 },
        { rate: 0.0875, min: 10750, max: 125000 },
        { rate: 0.099, min: 125000, max: Infinity },
      ],
    },
    PA: { name: 'Pennsylvania', type: 'flat', flatRate: 0.0307, label: 'Statutory flat 3.07%', hasLocalIncomeTax: true },
    RI: { name: 'Rhode Island', type: 'progressive', approxRate: 0.0475, hasLocalIncomeTax: false },
    SC: { name: 'South Carolina', type: 'progressive', approxRate: 0.060, hasLocalIncomeTax: false },
    SD: { name: 'South Dakota', type: 'none', label: 'No state income tax', hasLocalIncomeTax: false },
    TN: { name: 'Tennessee', type: 'none', label: 'No state income tax', hasLocalIncomeTax: false },
    TX: { name: 'Texas', type: 'none', label: 'No state income tax', hasLocalIncomeTax: false },
    UT: { name: 'Utah', type: 'flat', flatRate: 0.0465, label: 'Statutory flat 4.65%', hasLocalIncomeTax: false },
    VT: {
      name: 'Vermont', type: 'progressive', approxRate: 0.075, label: 'Progressive estimate', hasLocalIncomeTax: false,
      brackets: [
        { rate: 0.0335, min: 0, max: 42150 },
        { rate: 0.066, min: 42150, max: 102200 },
        { rate: 0.076, min: 102200, max: 209400 },
        { rate: 0.0875, min: 209400, max: Infinity },
      ],
    },
    VA: { name: 'Virginia', type: 'progressive', approxRate: 0.054, hasLocalIncomeTax: false },
    WA: { name: 'Washington', type: 'none', label: 'No state income tax', hasLocalIncomeTax: false },
    WV: { name: 'West Virginia', type: 'progressive', approxRate: 0.050, hasLocalIncomeTax: false },
    WI: { name: 'Wisconsin', type: 'progressive', approxRate: 0.053, hasLocalIncomeTax: false },
    WY: { name: 'Wyoming', type: 'none', label: 'No state income tax', hasLocalIncomeTax: false },
  };

  // -----------------------------------------------------------------------
  // Flat approximate state tax rates derived from STATE_TAX_DATA for
  // calculators that use a single flat rate (Roth Conversion Ladder,
  // Financial Freedom Calculator).
  // -----------------------------------------------------------------------
  const STATE_TAX_RATES = {};
  for (const [code, data] of Object.entries(STATE_TAX_DATA)) {
    if (data.type === 'none') {
      STATE_TAX_RATES[code] = 0.0;
    } else if (data.type === 'flat') {
      STATE_TAX_RATES[code] = data.flatRate;
    } else {
      STATE_TAX_RATES[code] = data.approxRate || 0;
    }
  }

  // Expose globally for calculators that use classic script tags (no ES modules).
  window.US_STATES = US_STATES;
  window.STATE_NAMES = STATE_NAMES;
  window.STATE_TAX_DATA = STATE_TAX_DATA;
  window.STATE_TAX_RATES = STATE_TAX_RATES;
})();
