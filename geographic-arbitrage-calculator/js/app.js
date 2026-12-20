// Reoptimize Life — Geographic Arbitrage & Remote Work Calculator (website)
// Client-only calculator. No backend call; inputs persist in localStorage.
// Mirrors the Financial Freedom Calculator input/tax conventions.
// All tax and cost-of-living figures are estimates for illustrative comparison,
// not tax or financial advice. Data sources and assumptions are shown in results.

(function () {
  // =========================================================================
  // Tax-year metadata (displayed in results so assumptions are transparent)
  // =========================================================================
  const TAX_YEAR = 2026;
  const TAX_METADATA = {
    year: 2026,
    federal: '2026 progressive brackets and standard deduction — IRS Rev. Proc. 2025-32',
    fica: '2026 Social Security 6.2% up to wage base, Medicare 1.45%, +0.9% Additional Medicare above $200,000 (single) / $250,000 (MFJ)',
    state: 'Structured 2026 state data: no-tax states, statutory flat-rate states, and progressive estimates for major states. Each state labeled; manually overrideable.',
    local: 'Major-city / county local income tax presets are reference estimates only. Manual local rate + flat fee override always available.',
    col: '"Actual" uses your figures. "Estimate" uses standardized relative benchmarks (BEA Regional Price Parities / BLS Consumer Expenditure / Census housing-style baselines) scaled by state or metro — marked Est. and not authoritative. "Combined" locks in actuals and fills blanks with estimates.',
  };

  // -----------------------------------------------------------------------
  // 2026 Federal income tax brackets (IRS Rev. Proc. 2025-32)
  // Brackets apply to taxable income (after standard deduction).
  // -----------------------------------------------------------------------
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

  // -----------------------------------------------------------------------
  // 2026 FICA / payroll taxes (SSA / IRS; wage base figure to be verified
  // against the final SSA 2026 release — exposed as an editable assumption)
  // -----------------------------------------------------------------------
  const FICA_2026 = {
    ssRate: 0.062,
    ssWageBase: 184500,
    medicareRate: 0.0145,
    addlMedicareRate: 0.009,
    addlMedicareThreshold: { single: 200000, mfj: 250000 },
  };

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
      name: 'California', type: 'progressive', label: 'Progressive (2026 brackets)', hasLocalIncomeTax: false,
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
      name: 'District of Columbia', type: 'progressive', label: 'Progressive (DC brackets)', hasLocalIncomeTax: false,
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
      name: 'Hawaii', type: 'progressive', label: 'Progressive estimate', hasLocalIncomeTax: false,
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
      name: 'Minnesota', type: 'progressive', label: 'Progressive estimate', hasLocalIncomeTax: false,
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
      name: 'New Jersey', type: 'progressive', label: 'Progressive estimate', hasLocalIncomeTax: false,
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
      name: 'New York', type: 'progressive', label: 'Progressive estimate', hasLocalIncomeTax: true,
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
      name: 'Oregon', type: 'progressive', label: 'Progressive estimate', hasLocalIncomeTax: true,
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
      name: 'Vermont', type: 'progressive', label: 'Progressive estimate', hasLocalIncomeTax: false,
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
  // Local / city / county income tax presets (reference estimates only).
  // residentRate: % taxed on residents. nonResidentRate: % taxed on non-residents
  //               who work in the jurisdiction (e.g. Philadelphia wage tax).
  // flatFee: $/yr flat local tax. Every location also has manual overrides.
  // -----------------------------------------------------------------------
  const LOCAL_TAX_PRESETS = {
    'NYC,NY': { state: 'NY', city: 'New York City', residentRate: 0.036, nonResidentRate: 0.0, flatFee: 0, note: 'NYC resident income tax (approx. marginal, varies by income)' },
    'Philadelphia,PA': { state: 'PA', city: 'Philadelphia', residentRate: 0.0375, nonResidentRate: 0.0344, flatFee: 0, note: 'Philadelphia wage tax (resident / non-resident)' },
    'Detroit,MI': { state: 'MI', city: 'Detroit', residentRate: 0.024, nonResidentRate: 0.012, flatFee: 0, note: 'Detroit municipal income tax' },
    'Columbus,OH': { state: 'OH', city: 'Columbus', residentRate: 0.025, nonResidentRate: 0.025, flatFee: 0, note: 'Columbus municipal income tax' },
    'Cleveland,OH': { state: 'OH', city: 'Cleveland', residentRate: 0.02, nonResidentRate: 0.02, flatFee: 0, note: 'Cleveland municipal income tax' },
    'Baltimore,MD': { state: 'MD', city: 'Baltimore', residentRate: 0.0305, nonResidentRate: 0.0, flatFee: 0, note: 'Baltimore city income tax' },
    'Montgomery County,MD': { state: 'MD', city: 'Montgomery County', residentRate: 0.032, nonResidentRate: 0.0, flatFee: 0, note: 'Montgomery County MD income tax' },
    'Portland Metro,OR': { state: 'OR', city: 'Portland Metro', residentRate: 0.009, nonResidentRate: 0.0, flatFee: 0, note: 'Portland Metro supportive housing / transit surtaxes (above thresholds)' },
    'St. Louis,MO': { state: 'MO', city: 'St. Louis', residentRate: 0.01, nonResidentRate: 0.01, flatFee: 0, note: 'St. Louis earnings tax' },
    'Kansas City,MO': { state: 'MO', city: 'Kansas City', residentRate: 0.01, nonResidentRate: 0.01, flatFee: 0, note: 'Kansas City earnings tax' },
    'Custom / Other': { state: null, city: null, residentRate: 0, nonResidentRate: 0, flatFee: 0, note: 'Use manual local tax rate override below' },
  };

  // -----------------------------------------------------------------------
  // Reciprocal tax agreements (unordered state pairs). When a reciprocal
  // agreement exists between residence and work state, the work state taxes
  // 0% of wages and the residence state taxes 100%.
  // -----------------------------------------------------------------------
  const RECIPROCAL_AGREEMENTS = new Set([
    'PA-NJ', 'PA-OH', 'PA-MD', 'PA-VA', 'PA-WV', 'PA-IN',
    'DC-MD', 'DC-VA',
    'IL-IA', 'IL-KY', 'IL-MI', 'IL-WI',
    'MI-IL', 'MI-IN', 'MI-KY', 'MI-MN', 'MI-OH', 'MI-WI',
    'OH-IN', 'OH-KY', 'OH-MI', 'OH-PA', 'OH-WV',
    'VA-DC', 'VA-KY', 'VA-MD', 'VA-PA', 'VA-WV',
    'AZ-CA', 'AZ-IN', 'AZ-OR', 'AZ-VA',
    'MT-ND', 'NJ-PA',
  ]);

  // -----------------------------------------------------------------------
  // Convenience-of-Employer states. When the employer is based in one of these
  // states and the employee works remotely from another state, the employer
  // state may tax the employee's wages unless a bona fide home-office /
  // necessity exception applies. Surface an advisory and allow toggling.
  // -----------------------------------------------------------------------
  const CONVENIENCE_OF_EMPLOYER_STATES = {
    NY: { name: 'New York', note: 'Convenience-of-Employer rule: NY may tax non-resident remote workers for a NY employer unless home office is for employer necessity.' },
    CT: { name: 'Connecticut', note: 'Connecticut convenience-of-employer / retaliatory rule for remote workers.' },
    DE: { name: 'Delaware', note: 'Delaware convenience-of-employer rule may apply to remote workers.' },
    NE: { name: 'Nebraska', note: 'Nebraska convenience-of-employer rule may apply to remote workers.' },
    PA: { name: 'Pennsylvania', note: 'Pennsylvania convenience-of-employer rule may apply to remote workers.' },
    NJ: { name: 'New Jersey', note: 'New Jersey retaliatory rule for convenience-of-employer states.' },
  };

  // -----------------------------------------------------------------------
  // Cost-of-living standardized benchmarks (relative index, 100 = US average).
  // Reference estimates only — derived from BEA Regional Price Parities /
  // BLS Consumer Expenditure / Census housing-style baselines. Overridable.
  // -----------------------------------------------------------------------
  const COL_STATE_INDEX = {
    // general COL index, housing index (rent multiplier)
    AL: { general: 88, housing: 78 },
    AK: { general: 128, housing: 135 },
    AZ: { general: 100, housing: 105 },
    AR: { general: 89, housing: 80 },
    CA: { general: 142, housing: 165 },
    CO: { general: 115, housing: 128 },
    CT: { general: 112, housing: 118 },
    DE: { general: 106, housing: 108 },
    DC: { general: 152, housing: 170 },
    FL: { general: 99, housing: 108 },
    GA: { general: 93, housing: 90 },
    HI: { general: 188, housing: 210 },
    ID: { general: 98, housing: 104 },
    IL: { general: 95, housing: 92 },
    IN: { general: 90, housing: 82 },
    IA: { general: 91, housing: 83 },
    KS: { general: 89, housing: 81 },
    KY: { general: 89, housing: 80 },
    LA: { general: 90, housing: 83 },
    ME: { general: 106, housing: 110 },
    MD: { general: 110, housing: 120 },
    MA: { general: 130, housing: 150 },
    MI: { general: 89, housing: 85 },
    MN: { general: 98, housing: 99 },
    MS: { general: 86, housing: 76 },
    MO: { general: 89, housing: 82 },
    MT: { general: 100, housing: 102 },
    NE: { general: 90, housing: 84 },
    NV: { general: 104, housing: 112 },
    NH: { general: 110, housing: 120 },
    NJ: { general: 113, housing: 130 },
    NM: { general: 88, housing: 84 },
    NY: { general: 135, housing: 155 },
    NC: { general: 95, housing: 94 },
    ND: { general: 94, housing: 92 },
    OH: { general: 89, housing: 80 },
    OK: { general: 87, housing: 79 },
    OR: { general: 118, housing: 132 },
    PA: { general: 97, housing: 96 },
    RI: { general: 107, housing: 110 },
    SC: { general: 93, housing: 88 },
    SD: { general: 92, housing: 88 },
    TN: { general: 90, housing: 84 },
    TX: { general: 93, housing: 88 },
    UT: { general: 96, housing: 104 },
    VT: { general: 108, housing: 112 },
    VA: { general: 103, housing: 108 },
    WA: { general: 125, housing: 140 },
    WV: { general: 88, housing: 78 },
    WI: { general: 93, housing: 86 },
    WY: { general: 93, housing: 88 },
  };

  // National baseline monthly estimates (US average = 100). These are
  // standardized estimates, not authoritative figures for any specific address.
  const COL_BASELINE_MONTHLY = {
    rentMortgage: 1800,
    propertyTax: 250,        // annual ~$3,000
    homeInsurance: 150,
    utilities: 350,
    groceries: 450,
    restaurants: 300,
    transportation: 400,
    vehicle: 250,
    healthcare: 450,
    childcare: 900,
    entertainment: 200,
    other: 200,
  };

  // Which COL categories scale with housing index vs general index.
  const COL_HOUSING_CATEGORIES = ['rentMortgage', 'propertyTax', 'homeInsurance', 'utilities'];
  const COL_GENERAL_CATEGORIES = ['groceries', 'restaurants', 'transportation', 'vehicle', 'healthcare', 'childcare', 'entertainment', 'other'];

  const STORAGE_KEY = 'geographic_arbitrage.inputs.v1';

  // Persisted chart state
  let lastResult = null;
  const hiddenLocations = new Set();

  // =========================================================================
  // Field descriptors (keys match the `name` attributes in index.html).
  // Per-location fields are prefixed a_ / b_.
  // =========================================================================
  const FIELDS = [
    // --- Shared employment ---
    { key: 'gaSharedComp', label: 'Compensation basis', type: 'select', default: 'shared' },
    { key: 'gaPayMode', label: 'Pay type', type: 'select', default: 'salary' },
    { key: 'gaBaseSalary', label: 'Annual base salary', suffix: '$', default: 80000, min: 0 },
    { key: 'gaHourlyRate', label: 'Hourly rate', suffix: '$', default: 0, min: 0 },
    { key: 'gaHoursPerWeek', label: 'Hours per week', default: 40, min: 0, max: 168 },
    { key: 'gaWeeksPerYear', label: 'Weeks per year', default: 52, min: 0, max: 52 },
    { key: 'gaBonus', label: 'Annual bonus', suffix: '$', default: 0, min: 0 },
    { key: 'gaCommissions', label: 'Commissions', suffix: '$', default: 0, min: 0 },
    { key: 'gaEquity', label: 'Equity / RSUs (annual)', suffix: '$', default: 0, min: 0 },
    { key: 'gaOtherComp', label: 'Other taxable compensation', suffix: '$', default: 0, min: 0 },
    { key: 'gaFilingStatus', label: 'Tax filing status', type: 'select', default: 'single' },
    { key: 'gaHouseholdEarners', label: 'Household earners', type: 'select', default: '1' },
    { key: 'gaEarner2Gross', label: 'Earner 2 gross income', suffix: '$', default: 0, min: 0 },
    { key: 'gaPretaxRetirement', label: 'Pre-tax retirement (401(k)/403(b))', suffix: '$', default: 0, min: 0 },
    { key: 'gaHsaPretax', label: 'HSA / other pre-tax', suffix: '$', default: 0, min: 0 },
    { key: 'gaPretaxHealthcare', label: 'Pre-tax healthcare premiums (Sec. 125)', suffix: '$', default: 0, min: 0 },
    { key: 'gaOtherPretax', label: 'Other pre-tax deductions', suffix: '$', default: 0, min: 0 },
    { key: 'gaEmployerMatch', label: 'Employer retirement match (annual)', suffix: '$', default: 0, min: 0 },
    { key: 'gaPosttaxHealthcare', label: 'Post-tax healthcare / out-of-pocket', suffix: '$', default: 0, min: 0 },
    // --- Location B compensation (used when “Different compensation per location”) ---
    { key: 'gaBBaseSalary', label: 'Location B annual base salary', suffix: '$', default: 0, min: 0 },
    { key: 'gaBBonus', label: 'Location B annual bonus', suffix: '$', default: 0, min: 0 },
    { key: 'gaBCommissions', label: 'Location B commissions', suffix: '$', default: 0, min: 0 },
    { key: 'gaBEquity', label: 'Location B equity / RSUs (annual)', suffix: '$', default: 0, min: 0 },
    { key: 'gaBOtherComp', label: 'Location B other taxable compensation', suffix: '$', default: 0, min: 0 },
    { key: 'gaBPretaxRetirement', label: 'Location B pre-tax retirement', suffix: '$', default: 0, min: 0 },
    { key: 'gaBHsaPretax', label: 'Location B HSA / other pre-tax', suffix: '$', default: 0, min: 0 },
    { key: 'gaBPretaxHealthcare', label: 'Location B pre-tax healthcare premiums', suffix: '$', default: 0, min: 0 },
    { key: 'gaBOtherPretax', label: 'Location B other pre-tax deductions', suffix: '$', default: 0, min: 0 },
    { key: 'gaBEmployerMatch', label: 'Location B employer retirement match', suffix: '$', default: 0, min: 0 },
    { key: 'gaBPosttaxHealthcare', label: 'Location B post-tax healthcare', suffix: '$', default: 0, min: 0 },
    // --- Overrides & assumptions ---
    { key: 'gaManualFedRate', label: 'Manual federal income tax rate override', suffix: '%', default: '', min: 0, max: 100 },
    { key: 'gaCoeOverride', label: 'Apply Convenience-of-Employer rule', type: 'checkbox', default: false },
    { key: 'gaInvestmentReturn', label: 'Expected annual investment return', suffix: '%', default: 7, min: -20, max: 50 },
    // --- Location A ---
    { key: 'gaARescountry', label: 'Residence country', type: 'select', default: 'US' },
    { key: 'gaAResState', label: 'Residence state', type: 'select', default: 'CA' },
    { key: 'gaAResCity', label: 'Residence county / city', type: 'select', default: 'Custom / Other' },
    { key: 'gaAWorkSameAsRes', label: 'Work location same as residence', type: 'checkbox', default: true },
    { key: 'gaAWorkState', label: 'Physical work state', type: 'select', default: 'CA' },
    { key: 'gaAWorkCity', label: 'Work county / city', type: 'select', default: 'Custom / Other' },
    { key: 'gaAEmpState', label: 'Employer state (nexus)', type: 'select', default: 'CA' },
    { key: 'gaAWorkArrangement', label: 'Work arrangement', type: 'select', default: 'remote' },
    { key: 'gaATotalWorkDays', label: 'Total work days / year', default: 260, min: 0, max: 366 },
    { key: 'gaADaysInWorkState', label: 'Days physically in work state', default: 0, min: 0, max: 366 },
    { key: 'gaADaysInResState', label: 'Days physically in residence state', default: 260, min: 0, max: 366 },
    { key: 'gaColModeA', label: 'COL data mode', type: 'select', default: 'estimate' },
    { key: 'gaARentMortgage', label: 'Rent / Mortgage', suffix: '$', default: 0, min: 0 },
    { key: 'gaAPropertyTax', label: 'Property tax', suffix: '$', default: 0, min: 0 },
    { key: 'gaAHomeInsurance', label: 'Home / renters insurance', suffix: '$', default: 0, min: 0 },
    { key: 'gaAUtilities', label: 'Utilities', suffix: '$', default: 0, min: 0 },
    { key: 'gaAGroceries', label: 'Groceries', suffix: '$', default: 0, min: 0 },
    { key: 'gaARestaurants', label: 'Restaurants / dining', suffix: '$', default: 0, min: 0 },
    { key: 'gaATransportation', label: 'Transportation', suffix: '$', default: 0, min: 0 },
    { key: 'gaAVehicle', label: 'Vehicle expenses', suffix: '$', default: 0, min: 0 },
    { key: 'gaAHealthcareCol', label: 'Healthcare', suffix: '$', default: 0, min: 0 },
    { key: 'gaAChildcare', label: 'Childcare', suffix: '$', default: 0, min: 0 },
    { key: 'gaAEntertainment', label: 'Entertainment', suffix: '$', default: 0, min: 0 },
    { key: 'gaAOtherCol', label: 'Other discretionary', suffix: '$', default: 0, min: 0 },
    { key: 'gaAManualStateRate', label: 'Manual state tax rate', suffix: '%', default: '', min: 0, max: 100 },
    { key: 'gaAManualLocalRate', label: 'Manual local tax rate', suffix: '%', default: '', min: 0, max: 100 },
    { key: 'gaAManualLocalFlat', label: 'Manual local flat fee', suffix: '$', default: 0, min: 0 },
    // --- Location B ---
    { key: 'gaBRescountry', label: 'Residence country', type: 'select', default: 'US' },
    { key: 'gaBResState', label: 'Residence state', type: 'select', default: 'TX' },
    { key: 'gaBResCity', label: 'Residence county / city', type: 'select', default: 'Custom / Other' },
    { key: 'gaBWorkSameAsRes', label: 'Work location same as residence', type: 'checkbox', default: true },
    { key: 'gaBWorkState', label: 'Physical work state', type: 'select', default: 'TX' },
    { key: 'gaBWorkCity', label: 'Work county / city', type: 'select', default: 'Custom / Other' },
    { key: 'gaBEmpState', label: 'Employer state (nexus)', type: 'select', default: 'TX' },
    { key: 'gaBWorkArrangement', label: 'Work arrangement', type: 'select', default: 'remote' },
    { key: 'gaBTotalWorkDays', label: 'Total work days / year', default: 260, min: 0, max: 366 },
    { key: 'gaBDaysInWorkState', label: 'Days physically in work state', default: 0, min: 0, max: 366 },
    { key: 'gaBDaysInResState', label: 'Days physically in residence state', default: 260, min: 0, max: 366 },
    { key: 'gaColModeB', label: 'COL data mode', type: 'select', default: 'estimate' },
    { key: 'gaBRentMortgage', label: 'Rent / Mortgage', suffix: '$', default: 0, min: 0 },
    { key: 'gaBPropertyTax', label: 'Property tax', suffix: '$', default: 0, min: 0 },
    { key: 'gaBHomeInsurance', label: 'Home / renters insurance', suffix: '$', default: 0, min: 0 },
    { key: 'gaBUtilities', label: 'Utilities', suffix: '$', default: 0, min: 0 },
    { key: 'gaBGroceries', label: 'Groceries', suffix: '$', default: 0, min: 0 },
    { key: 'gaBRestaurants', label: 'Restaurants / dining', suffix: '$', default: 0, min: 0 },
    { key: 'gaBTransportation', label: 'Transportation', suffix: '$', default: 0, min: 0 },
    { key: 'gaBVehicle', label: 'Vehicle expenses', suffix: '$', default: 0, min: 0 },
    { key: 'gaBHealthcareCol', label: 'Healthcare', suffix: '$', default: 0, min: 0 },
    { key: 'gaBChildcare', label: 'Childcare', suffix: '$', default: 0, min: 0 },
    { key: 'gaBEntertainment', label: 'Entertainment', suffix: '$', default: 0, min: 0 },
    { key: 'gaBOtherCol', label: 'Other discretionary', suffix: '$', default: 0, min: 0 },
    { key: 'gaBManualStateRate', label: 'Manual state tax rate', suffix: '%', default: '', min: 0, max: 100 },
    { key: 'gaBManualLocalRate', label: 'Manual local tax rate', suffix: '%', default: '', min: 0, max: 100 },
    { key: 'gaBManualLocalFlat', label: 'Manual local flat fee', suffix: '$', default: 0, min: 0 },
  ];

  // =========================================================================
  // Helpers
  // =========================================================================
  const $ = (id) => document.getElementById(id);
  const money = (v) => {
    try { return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(v); } catch (_) { return '$' + String(Math.round(v)); }
  };
  const moneyDec = (v) => {
    try { return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v); } catch (_) { return '$' + String(v.toFixed(2)); }
  };
  const pct = (v) => {
    try { return new Intl.NumberFormat('en-US', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v); } catch (_) { return String(Math.round(v * 100)) + '%'; }
  };
  const fieldForKey = (key) => FIELDS.find((f) => f.key === key);

  const getInput = (key) => {
    try {
      const el = document.forms && document.forms['ga-form'] ? document.forms['ga-form'].elements.namedItem(key) : null;
      if (!el) {
        const el2 = document.querySelector('[name="' + key + '"]');
        if (!el2) return '';
        el = el2;
      }
      if (el.type === 'checkbox') return el.checked ? 'true' : 'false';
      return el.value;
    } catch (_) { return ''; }
  };

  const setInputInvalid = (key, invalid) => {
    try {
      const els = document.querySelectorAll('[name="' + key + '"]');
      for (const el of els) el.classList.toggle('ga-invalid', invalid);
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

  // -----------------------------------------------------------------------
  // Tax primitives
  // -----------------------------------------------------------------------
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

  const marginalFederalRate = (taxableIncome, filingStatus) => {
    const brackets = FED_BRACKETS_2026[filingStatus] || FED_BRACKETS_2026.mfj;
    for (let i = brackets.length - 1; i >= 0; i--) {
      if (taxableIncome > brackets[i].min) return brackets[i].rate;
    }
    return brackets[0].rate;
  };

  const computeStateTax = (taxableIncome, state, manualRate) => {
    const data = STATE_TAX_DATA[state] || STATE_TAX_DATA.CA;
    if (manualRate != null && String(manualRate).trim() !== '') {
      const r = parseFloat(manualRate) / 100.0;
      return { tax: Math.max(0, taxableIncome) * r, rateUsed: r, label: 'Manual override' };
    }
    if (data.type === 'none') return { tax: 0, rateUsed: 0, label: data.label || 'No state income tax' };
    if (data.type === 'flat') {
      return { tax: taxableIncome * data.flatRate, rateUsed: data.flatRate, label: data.label || 'Statutory flat ' + (data.flatRate * 100).toFixed(2) + '%' };
    }
    if (data.brackets) {
      let tax = 0;
      let topRate = 0;
      for (const b of data.brackets) {
        if (taxableIncome <= b.min) break;
        const taxableInBracket = Math.min(taxableIncome, b.max) - b.min;
        if (taxableInBracket > 0) tax += taxableInBracket * b.rate;
        topRate = b.rate;
      }
      const effRate = taxableIncome > 0 ? tax / taxableIncome : 0;
      return { tax, rateUsed: effRate, label: data.label || 'Progressive estimate', topRate };
    }
    // progressive estimate without brackets
    const rate = data.approxRate || 0;
    return { tax: taxableIncome * rate, rateUsed: rate, label: data.label || 'Progressive estimate' };
  };

  // Marginal state income tax rate for the next dollar of income, based on the
  // state's bracket schedule (or the manual override). Used for the displayed
  // marginal combined rate. State tax is computed on federal AGI, so the same
  // base is used here to keep the marginal rate consistent with the tax calc.
  const marginalStateRateFor = (taxableIncome, state, manualRate) => {
    const data = STATE_TAX_DATA[state] || STATE_TAX_DATA.CA;
    if (manualRate != null && String(manualRate).trim() !== '') {
      return parseFloat(manualRate) / 100.0;
    }
    if (data.type === 'none') return 0;
    if (data.type === 'flat') return data.flatRate || 0;
    if (data.brackets) {
      let rate = data.approxRate || 0;
      for (const b of data.brackets) {
        if (taxableIncome > b.min) rate = b.rate;
        else break;
      }
      return rate;
    }
    return data.approxRate || 0;
  };

  const computeFICA = (ficaWages, filingStatus, householdEarners) => {
    const ssTax = Math.min(ficaWages, FICA_2026.ssWageBase * Math.max(1, householdEarners)) * FICA_2026.ssRate;
    const medicareTax = ficaWages * FICA_2026.medicareRate;
    const threshold = FICA_2026.addlMedicareThreshold[filingStatus] || FICA_2026.addlMedicareThreshold.single;
    const addlMedicare = Math.max(0, ficaWages - threshold) * FICA_2026.addlMedicareRate;
    return { ssTax, medicareTax, addlMedicare, total: ssTax + medicareTax + addlMedicare };
  };

  // Build the lookup key for LOCAL_TAX_PRESETS. Dropdown values are preset keys
  // like 'NYC,NY' (already include the state) or 'Custom / Other'. Do not append
  // the state a second time, otherwise presets never match.
  const localTaxKey = (state, city) => {
    if (!city || city === 'Custom / Other') return 'Custom / Other';
    if (String(city).includes(',')) return String(city);
    return String(city) + ',' + state;
  };

  const computeLocalTax = (income, workRatio, resState, resCity, workState, workCity, manualRate, manualFlat, resSameAsWorkCity) => {
    let resLocalTax = 0;
    let workLocalTax = 0;
    let resLocalRateUsed = 0;
    let workLocalRateUsed = 0;
    let resLabel = 'None';
    let workLabel = 'None';

    // Residence local tax
    if (manualRate != null && String(manualRate).trim() !== '') {
      const r = parseFloat(manualRate) / 100.0;
      resLocalTax = income * r + (manualFlat || 0);
      resLocalRateUsed = r;
      resLabel = 'Manual override';
    } else {
      const preset = LOCAL_TAX_PRESETS[localTaxKey(resState, resCity)];
      if (preset) {
        resLocalRateUsed = preset.residentRate;
        resLocalTax = income * preset.residentRate + preset.flatFee;
        resLabel = preset.city ? preset.city + ' (est.)' : 'Custom / Other';
      }
    }

    // Work local tax (non-resident wage tax where applicable)
    if (!resSameAsWorkCity) {
      if (manualRate != null && String(manualRate).trim() !== '') {
        // manual rate already applied to residence; skip double work local unless separate
      } else {
        const preset = LOCAL_TAX_PRESETS[localTaxKey(workState, workCity)];
        if (preset && preset.nonResidentRate > 0) {
          workLocalRateUsed = preset.nonResidentRate;
          workLocalTax = (income * workRatio) * preset.nonResidentRate;
          workLabel = preset.city + ' non-resident (est.)';
        }
      }
    }

    return { resLocalTax, workLocalTax, total: resLocalTax + workLocalTax, resLocalRateUsed, workLocalRateUsed, resLabel, workLabel };
  };

  // -----------------------------------------------------------------------
  // Per-location calculation
  // -----------------------------------------------------------------------
  const computeLocation = (comp, p, shared, std) => {
    // --- Compensation ---
    const payMode = shared.gaPayMode;
    let baseAnnual = 0;
    if (payMode === 'hourly') {
      baseAnnual = (shared.gaHourlyRate || 0) * (shared.gaHoursPerWeek || 0) * (shared.gaWeeksPerYear || 0);
    } else {
      baseAnnual = comp.baseSalary || 0;
    }
    const grossAnnualComp = baseAnnual + (comp.bonus || 0) + (comp.commissions || 0) + (comp.equity || 0) + (comp.otherComp || 0);

    // Household earner 2 income (separate person; added for MFJ state/federal,
    // Social Security cap applied per earner).
    const earner2Gross = shared.gaHouseholdEarners === '2' ? (shared.gaEarner2Gross || 0) : 0;
    const totalGross = grossAnnualComp + earner2Gross;

    // --- Pre-tax deductions ---
    const pretaxRetirement = comp.pretaxRetirement || 0;
    const pretaxOther = (comp.hsaPretax || 0) + (comp.pretaxHealthcare || 0) + (comp.otherPretax || 0);
    const posttaxHealthcare = comp.posttaxHealthcare || 0;
    const employerMatch = comp.employerMatch || 0;

    // Pre-tax deductions reduce federal/state taxable income and FICA wages
    // (reasonable simplification; clearly labeled as an estimate).
    const ficaWages = Math.max(0, totalGross - pretaxRetirement - pretaxOther);
    const federalAgi = Math.max(0, totalGross - pretaxRetirement - pretaxOther);
    const federalTaxable = Math.max(0, federalAgi - std);

    // --- Federal tax ---
    let federalTax, federalRateUsed, federalLabel, marginalFedRate;
    if (shared.gaManualFedRate != null && String(shared.gaManualFedRate).trim() !== '') {
      const r = parseFloat(shared.gaManualFedRate) / 100.0;
      federalTax = federalAgi * r;
      federalRateUsed = r;
      federalLabel = 'Manual override';
      marginalFedRate = r;
    } else {
      federalTax = computeFederalTax(federalTaxable, shared.gaFilingStatus);
      federalRateUsed = federalAgi > 0 ? federalTax / federalAgi : 0;
      federalLabel = '2026 progressive brackets';
      marginalFedRate = marginalFederalRate(federalTaxable, shared.gaFilingStatus);
    }

    // --- FICA ---
    const fica = computeFICA(ficaWages, shared.gaFilingStatus, shared.gaHouseholdEarners);

    // --- Cross-state residence / work logic ---
    const resState = p.gaResState;
    const workState = p.gaWorkState;
    const empState = p.gaEmpState;
    const workSameAsRes = p.gaWorkSameAsRes === true;
    const arrangement = p.gaWorkArrangement;
    const totalWorkDays = Math.max(1, p.gaTotalWorkDays || 260);
    const daysInWorkState = Math.min(totalWorkDays, Math.max(0, p.gaDaysInWorkState || 0));
    const daysInResState = Math.min(totalWorkDays, Math.max(0, p.gaDaysInResState || 0));

    let workRatio = 1;
    let crossStateNote = '';
    let coeApplied = false;
    let reciprocalApplied = false;
    let workStateTaxedAmount = 0;
    let workStateTax = 0;
    let resStateTaxBeforeCredit = 0;
    let otherStateCredit = 0;
    let netResStateTax = 0;
    let totalStateTax = 0;
    let stateLabelRes = '';
    let stateLabelWork = '';

    const pairKey = (a, b) => [a, b].sort().join('-');
    const isReciprocal = RECIPROCAL_AGREEMENTS.has(resState + '-' + workState) || RECIPROCAL_AGREEMENTS.has(workState + '-' + resState);
    const empIsCoe = CONVENIENCE_OF_EMPLOYER_STATES[empState] && shared.gaCoeOverride === true;
    const coeRelevant = empState !== resState && CONVENIENCE_OF_EMPLOYER_STATES[empState];

    // 1. Convenience-of-Employer takes priority: employer state taxes the wages
    if (empIsCoe && empState !== resState) {
      coeApplied = true;
      workRatio = 1;
      workStateTaxedAmount = federalAgi;
      const workCalc = computeStateTax(federalAgi, empState, p.gaManualStateRate);
      workStateTax = workCalc.tax;
      stateLabelWork = workCalc.label;
      const resCalc = computeStateTax(federalAgi, resState, p.gaManualStateRate);
      resStateTaxBeforeCredit = resCalc.tax;
      stateLabelRes = resCalc.label;
      otherStateCredit = Math.min(workStateTax, resStateTaxBeforeCredit);
      netResStateTax = Math.max(0, resStateTaxBeforeCredit - otherStateCredit);
      totalStateTax = netResStateTax + workStateTax;
      crossStateNote = 'Convenience-of-Employer rule applied for ' + empState + ' employer. ' + empState + ' tax: ' + money(workStateTax) + ', ' + resState + ' tax after credit: ' + money(netResStateTax) + '.';
    } else if (coeRelevant && shared.gaCoeOverride !== true) {
      // COE state is relevant but override is off — advisory only, residence taxes
      workRatio = 1;
      workStateTaxedAmount = federalAgi;
      const resCalc = computeStateTax(federalAgi, resState, p.gaManualStateRate);
      netResStateTax = resCalc.tax;
      stateLabelRes = resCalc.label;
      totalStateTax = netResStateTax;
      workStateTax = 0;
      resStateTaxBeforeCredit = netResStateTax;
      crossStateNote = 'Remote work for a ' + empState + ' employer. ' + CONVENIENCE_OF_EMPLOYER_STATES[empState].note + ' Toggle the Convenience-of-Employer assumption above to apply it.';
    } else if (workSameAsRes || arrangement === 'remote') {
      // Work performed in residence state (or fully remote from residence)
      workRatio = 1;
      workStateTaxedAmount = federalAgi;
      const resCalc = computeStateTax(federalAgi, resState, p.gaManualStateRate);
      netResStateTax = resCalc.tax;
      stateLabelRes = resCalc.label;
      totalStateTax = netResStateTax;
      workStateTax = 0;
      resStateTaxBeforeCredit = netResStateTax;
      if (isReciprocal) {
        crossStateNote = 'Reciprocal agreement between ' + resState + ' and ' + workState + ' — wages taxed in residence state only.';
        reciprocalApplied = true;
      } else {
        crossStateNote = 'Residence and work state are the same (' + resState + ').';
      }
    } else if (isReciprocal) {
      // Reciprocal: work state taxes 0%, residence taxes 100%
      reciprocalApplied = true;
      workRatio = 0;
      workStateTaxedAmount = 0;
      workStateTax = 0;
      const resCalc = computeStateTax(federalAgi, resState, p.gaManualStateRate);
      netResStateTax = resCalc.tax;
      stateLabelRes = resCalc.label;
      totalStateTax = netResStateTax;
      resStateTaxBeforeCredit = netResStateTax;
      crossStateNote = 'Reciprocal agreement (' + resState + '–' + workState + '): ' + workState + ' taxes 0% of wages; ' + resState + ' taxes 100%.';
    } else {
      // Standard multi-state physical presence: prorate by days worked
      workRatio = daysInWorkState / totalWorkDays;
      workStateTaxedAmount = federalAgi * workRatio;
      const workCalc = computeStateTax(workStateTaxedAmount, workState, p.gaManualStateRate);
      workStateTax = workCalc.tax;
      stateLabelWork = workCalc.label;
      const resCalc = computeStateTax(federalAgi, resState, p.gaManualStateRate);
      resStateTaxBeforeCredit = resCalc.tax;
      stateLabelRes = resCalc.label;
      otherStateCredit = Math.min(workStateTax, resStateTaxBeforeCredit * workRatio);
      netResStateTax = Math.max(0, resStateTaxBeforeCredit - otherStateCredit);
      totalStateTax = netResStateTax + workStateTax;
      crossStateNote = 'Prorated by days worked: ' + Math.round(workRatio * 100) + '% in ' + workState + ', remainder in ' + resState + '. Credit for taxes paid to ' + workState + ' applied to ' + resState + ' tax.';
    }

    // --- Local tax ---
    const resCity = p.gaResCity;
    const workCity = p.gaWorkCity || 'Custom / Other';
    const resSameAsWorkCity = (resCity === workCity);
    const local = computeLocalTax(
      federalAgi, workRatio, resState, resCity, workState, workCity,
      p.gaManualLocalRate, p.gaManualLocalFlat, resSameAsWorkCity
    );

    // --- Total taxes & take-home ---
    const totalTaxes = federalTax + fica.total + totalStateTax + local.total;
    const annualTakeHome = Math.max(0, totalGross - totalTaxes - posttaxHealthcare);
    const monthlyTakeHome = annualTakeHome / 12.0;

    // --- Effective / marginal rates ---
    const effectiveTaxRate = totalGross > 0 ? totalTaxes / totalGross : 0;
    const marginalStateRate = marginalStateRateFor(federalAgi, resState, p.gaManualStateRate);
    const marginalLocalRate = local.resLocalRateUsed + local.workLocalRateUsed;
    const marginalFicaRate = ficaWages < FICA_2026.ssWageBase ? (FICA_2026.ssRate + FICA_2026.medicareRate) : FICA_2026.medicareRate;
    const marginalCombinedRate = marginalFedRate + marginalStateRate + marginalLocalRate + marginalFicaRate;

    // --- Cost of living ---
    const colMode = p.gaColMode;
    const index = COL_STATE_INDEX[p.gaResState] || { general: 100, housing: 100 };
    const housingIdx = index.housing / 100.0;
    const generalIdx = index.general / 100.0;

    const colCategories = [
      { key: 'rentMortgage', label: 'Rent / Mortgage', type: 'housing' },
      { key: 'propertyTax', label: 'Property tax', type: 'housing' },
      { key: 'homeInsurance', label: 'Home / renters insurance', type: 'housing' },
      { key: 'utilities', label: 'Utilities', type: 'housing' },
      { key: 'groceries', label: 'Groceries', type: 'general' },
      { key: 'restaurants', label: 'Restaurants / dining', type: 'general' },
      { key: 'transportation', label: 'Transportation', type: 'general' },
      { key: 'vehicle', label: 'Vehicle expenses', type: 'general' },
      { key: 'healthcare', label: 'Healthcare', type: 'general' },
      { key: 'childcare', label: 'Childcare', type: 'general' },
      { key: 'entertainment', label: 'Entertainment', type: 'general' },
      { key: 'other', label: 'Other discretionary', type: 'general' },
    ];

    const colDetail = [];
    let annualCol = 0;
    for (const cat of colCategories) {
      const shortKey = 'ga' + cat.key.charAt(0).toUpperCase() + cat.key.slice(1);
      const actualVal = p[shortKey] || 0;
      let estVal = 0;
      const baseline = COL_BASELINE_MONTHLY[cat.key] || 0;
      if (cat.type === 'housing') estVal = baseline * housingIdx;
      else estVal = baseline * generalIdx;

      let usedVal, source;
      if (colMode === 'actual') {
        usedVal = actualVal;
        source = actualVal > 0 ? 'Actual' : 'Actual ($0)';
      } else if (colMode === 'estimate') {
        usedVal = estVal;
        source = 'Est.';
      } else {
        // combined: use actual if provided (>0), else estimate
        usedVal = actualVal > 0 ? actualVal : estVal;
        source = actualVal > 0 ? 'Actual' : 'Est.';
      }
      annualCol += usedVal * 12;
      colDetail.push({ key: cat.key, label: cat.label, monthly: usedVal, annual: usedVal * 12, source, est: estVal, actual: actualVal });
    }
    const monthlyCol = annualCol / 12.0;

    // --- Disposable income & savings ---
    const annualDisposable = annualTakeHome - annualCol;
    const monthlyDisposable = annualDisposable / 12.0;
    const annualCashSavings = annualDisposable;
    const annualTotalSavings = annualCashSavings + pretaxRetirement + (shared.gaHsaPretax || 0) + employerMatch;

    // --- Ratios ---
    const cashSavingsRate = annualTakeHome > 0 ? annualCashSavings / annualTakeHome : 0;
    const totalSavingsRate = (totalGross + employerMatch) > 0 ? annualTotalSavings / (totalGross + employerMatch) : 0;
    const annualHousingCost = (p.gaRentMortgage || 0) * 12
      + (p.gaPropertyTax || 0) * 12
      + (p.gaHomeInsurance || 0) * 12;
    const housingAffordabilityPct = totalGross > 0 ? annualHousingCost / totalGross : 0;

    return {
      prefix: p.prefix,
      label: p.label,
      baseAnnual,
      grossAnnualComp,
      earner2Gross,
      totalGross,
      pretaxRetirement,
      pretaxOther,
      posttaxHealthcare,
      employerMatch,
      ficaWages,
      federalAgi,
      federalTaxable,
      federalTax,
      federalRateUsed,
      federalLabel,
      marginalFedRate,
      fica,
      workRatio,
      crossStateNote,
      coeApplied,
      reciprocalApplied,
      empIsCoe,
      coeRelevant,
      resState,
      workState,
      empState,
      workStateTaxedAmount,
      workStateTax,
      resStateTaxBeforeCredit,
      otherStateCredit,
      netResStateTax,
      totalStateTax,
      stateLabelRes,
      stateLabelWork,
      local,
      totalTaxes,
      annualTakeHome,
      monthlyTakeHome,
      effectiveTaxRate,
      marginalStateRate,
      marginalLocalRate,
      marginalFicaRate,
      marginalCombinedRate,
      colMode,
      colDetail,
      annualCol,
      monthlyCol,
      annualDisposable,
      monthlyDisposable,
      annualCashSavings,
      annualTotalSavings,
      cashSavingsRate,
      totalSavingsRate,
      annualHousingCost,
      housingAffordabilityPct,
    };
  };

  // -----------------------------------------------------------------------
  // Long-term wealth projection (annual compounding, end-of-year)
  // -----------------------------------------------------------------------
  const projectWealth = (annualSavings, r, years) => {
    const rows = [];
    let portfolio = 0;
    let contributions = 0;
    for (let t = 1; t <= years; t++) {
      contributions += annualSavings;
      portfolio = portfolio * (1.0 + r) + annualSavings;
      const growth = portfolio - contributions;
      rows.push({ year: t, contributions, growth, portfolio });
    }
    return rows;
  };

  // =========================================================================
  // Main calculation
  // =========================================================================
  const calculate = (raw) => {
    const errors = {};
    const parsed = {};
    for (const f of FIELDS) {
      const v = parseInput(raw[f.key] || '', f);
      if (v === null && (raw[f.key] || '').trim() !== '') {
        if (f.min != null && f.max != null) errors[f.key] = 'Must be between ' + f.min + ' and ' + f.max;
        else if (f.max != null) errors[f.key] = 'Must be between 0 and ' + f.max;
        else errors[f.key] = 'Enter a number';
        continue;
      }
      parsed[f.key] = v;
    }
    if (Object.keys(errors).length > 0) return { ok: false, errors };

    const s = parsed; // shared
    const std = FED_STANDARD_DEDUCTION_2026[s.gaFilingStatus] || FED_STANDARD_DEDUCTION_2026.mfj;

    // Build per-location input bundles with prefix-specific keys.
    const makeLocation = (prefix, label) => {
      const p = { prefix, label };
      for (const f of FIELDS) {
        if (f.key.startsWith('ga' + prefix.charAt(0).toUpperCase() + prefix.slice(1))) {
          // strip the gaA / gaB prefix to get the short key
        }
      }
      // Map long keys to short keys for computeLocation
      const map = {
        gaResState: 'ga' + prefix.toUpperCase() + 'ResState',
        gaResCity: 'ga' + prefix.toUpperCase() + 'ResCity',
        gaWorkSameAsRes: 'ga' + prefix.toUpperCase() + 'WorkSameAsRes',
        gaWorkState: 'ga' + prefix.toUpperCase() + 'WorkState',
        gaWorkCity: 'ga' + prefix.toUpperCase() + 'WorkCity',
        gaEmpState: 'ga' + prefix.toUpperCase() + 'EmpState',
        gaWorkArrangement: 'ga' + prefix.toUpperCase() + 'WorkArrangement',
        gaTotalWorkDays: 'ga' + prefix.toUpperCase() + 'TotalWorkDays',
        gaDaysInWorkState: 'ga' + prefix.toUpperCase() + 'DaysInWorkState',
        gaDaysInResState: 'ga' + prefix.toUpperCase() + 'DaysInResState',
        gaColMode: 'ga' + prefix.toUpperCase() + 'ColMode',
        gaManualStateRate: 'ga' + prefix.toUpperCase() + 'ManualStateRate',
        gaManualLocalRate: 'ga' + prefix.toUpperCase() + 'ManualLocalRate',
        gaManualLocalFlat: 'ga' + prefix.toUpperCase() + 'ManualLocalFlat',
      };
      // COL actual fields
      const colMap = {
        rentMortgage: 'RentMortgage',
        propertyTax: 'PropertyTax',
        homeInsurance: 'HomeInsurance',
        utilities: 'Utilities',
        groceries: 'Groceries',
        restaurants: 'Restaurants',
        transportation: 'Transportation',
        vehicle: 'Vehicle',
        healthcare: 'HealthcareCol',
        childcare: 'Childcare',
        entertainment: 'Entertainment',
        other: 'OtherCol',
      };
      for (const [short, longPart] of Object.entries(colMap)) {
        p['ga' + short] = parsed['ga' + prefix.toUpperCase() + longPart];
      }
      for (const [short, long] of Object.entries(map)) {
        p[short] = parsed[long];
      }
      return p;
    };

    // Compensation object for a location: shared by default, or Location B's
    // own fields when “Different compensation per location” is selected.
    const compFor = (prefix) => {
      const cap = prefix.charAt(0).toUpperCase() + prefix.slice(1);
      if (prefix === 'b' && s.gaSharedComp === 'separate') {
        return {
          baseSalary: s['gaBBaseSalary'] || 0,
          bonus: s['gaBBonus'] || 0,
          commissions: s['gaBCommissions'] || 0,
          equity: s['gaBEquity'] || 0,
          otherComp: s['gaBOtherComp'] || 0,
          pretaxRetirement: s['gaBPretaxRetirement'] || 0,
          hsaPretax: s['gaBHsaPretax'] || 0,
          pretaxHealthcare: s['gaBPretaxHealthcare'] || 0,
          otherPretax: s['gaBOtherPretax'] || 0,
          employerMatch: s['gaBEmployerMatch'] || 0,
          posttaxHealthcare: s['gaBPosttaxHealthcare'] || 0,
        };
      }
      return {
        baseSalary: s.gaBaseSalary || 0,
        bonus: s.gaBonus || 0,
        commissions: s.gaCommissions || 0,
        equity: s.gaEquity || 0,
        otherComp: s.gaOtherComp || 0,
        pretaxRetirement: s.gaPretaxRetirement || 0,
        hsaPretax: s.gaHsaPretax || 0,
        pretaxHealthcare: s.gaPretaxHealthcare || 0,
        otherPretax: s.gaOtherPretax || 0,
        employerMatch: s.gaEmployerMatch || 0,
        posttaxHealthcare: s.gaPosttaxHealthcare || 0,
      };
    };

    const compA = compFor('a');
    const compB = compFor('b');
    const locA = computeLocation(compA, makeLocation('a', 'Location A'), s, std);
    const locB = computeLocation(compB, makeLocation('b', 'Location B'), s, std);

    // --- Comparison deltas ---
    const diff = (a, b) => b - a;
    const deltas = {
      gross: diff(locA.totalGross, locB.totalGross),
      federalTax: diff(locA.federalTax, locB.federalTax),
      fica: diff(locA.fica.total, locB.fica.total),
      stateTax: diff(locA.totalStateTax, locB.totalStateTax),
      localTax: diff(locA.local.total, locB.local.total),
      totalTaxes: diff(locA.totalTaxes, locB.totalTaxes),
      takeHome: diff(locA.annualTakeHome, locB.annualTakeHome),
      col: diff(locA.annualCol, locB.annualCol),
      disposable: diff(locA.annualDisposable, locB.annualDisposable),
      cashSavings: diff(locA.annualCashSavings, locB.annualCashSavings),
      totalSavings: diff(locA.annualTotalSavings, locB.annualTotalSavings),
      effectiveRate: diff(locA.effectiveTaxRate, locB.effectiveTaxRate),
    };

    // --- Wealth projection ---
    const r = s.gaInvestmentReturn / 100.0;
    const years = 20;
    const projA = projectWealth(locA.annualTotalSavings, r, years);
    const projB = projectWealth(locB.annualTotalSavings, r, years);
    const wealthSnapshots = [5, 10, 15, 20].map((y) => {
      const ra = projA[y - 1];
      const rb = projB[y - 1];
      return {
        year: y,
        contributions: rb.contributions - ra.contributions,
        growth: rb.growth - ra.growth,
        portfolioA: ra.portfolio,
        portfolioB: rb.portfolio,
        wealthDiff: rb.portfolio - ra.portfolio,
      };
    });

    const verdict = (() => {
      const monthlyDiff = deltas.disposable / 12.0;
      const twentyYearDiff = wealthSnapshots[3].wealthDiff;
      if (monthlyDiff > 5) {
        return { kind: 'positive', text: 'Location B leaves you about ' + money(monthlyDiff) + ' more per month (' + money(deltas.disposable) + ' per year) in disposable income. Over 20 years that difference compounds to roughly ' + money(twentyYearDiff) + ' of additional wealth.' };
      }
      if (monthlyDiff < -5) {
        return { kind: 'negative', text: 'Location B leaves you about ' + money(-monthlyDiff) + ' less per month (' + money(-deltas.disposable) + ' per year) in disposable income. Over 20 years that is roughly ' + money(-twentyYearDiff) + ' less accumulated wealth.' };
      }
      return { kind: 'neutral', text: 'The two locations are roughly equivalent on disposable income (' + money(deltas.disposable) + ' per year difference).' };
    })();

    return {
      ok: true,
      inputs: parsed,
      result: {
        locA,
        locB,
        deltas,
        projA,
        projB,
        wealthSnapshots,
        verdict,
        taxYear: TAX_YEAR,
        ficaWageBase: FICA_2026.ssWageBase,
        std,
        investmentReturn: r,
      },
    };
  };

  // =========================================================================
  // Rendering
  // =========================================================================
  const renderResult = (result, inputs) => {
    try {
      const resultsBox = $('ga-results');
      if (resultsBox) { resultsBox.hidden = false; resultsBox.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    } catch (_) {}

    const locA = result.locA;
    const locB = result.locB;
    const deltas = result.deltas;
    const verdict = result.verdict;

    // Verdict banner
    const verdictEl = $('ga-verdict');
    if (verdictEl) {
      verdictEl.className = 'ga-verdict ga-verdict--' + verdict.kind;
      verdictEl.innerHTML = '<span style="font-size:1.1rem;">' + (verdict.kind === 'positive' ? '📈' : verdict.kind === 'negative' ? '📉' : '⚖️') + '</span>' + verdict.text;
    }

    // Helper to render a table row
    const fmt = (v, kind) => kind === 'pct' ? pct(v) : money(v);
    const diffClass = (d) => {
      if (d > 5) return 'ga-diff-positive';
      if (d < -5) return 'ga-diff-negative';
      return '';
    };
    const valClass = (v) => v < 0 ? 'ga-val-negative' : v > 0 ? 'ga-val-positive' : '';
    const rowClass = (row) => (row.bold || row.highlight) ? 'ga-row-highlight' : '';
    const dText = (row) => row.d === 0 ? '—' : (row.d > 0 ? '+' : '') + fmt(row.d, row.kind);
    const labelCell = (row) => row.label + (row.note ? ' <span style="font-weight:400;font-size:0.8rem;color:var(--ga-ink-soft);display:block;margin-top:2px;">' + row.note + '</span>' : '');
    const renderRows = (rows, id, { colorValues = false, highlight = false } = {}) => {
      const tbody = $(id);
      if (!tbody) return;
      tbody.innerHTML = rows.map((row) => {
        const dClass = diffClass(row.d);
        const rClass = highlight ? rowClass(row) : '';
        const vClassA = colorValues ? ` ${valClass(row.a)}` : '';
        const vClassB = colorValues ? ` ${valClass(row.b)}` : '';
        return `
          <tr class="${rClass}">
            <td>${labelCell(row)}</td>
            <td class="ga-numeric${vClassA}">${fmt(row.a, row.kind)}</td>
            <td class="ga-numeric${vClassB}">${fmt(row.b, row.kind)}</td>
            <td class="ga-numeric ${dClass}">${dText(row)}</td>
          </tr>
        `;
      }).join('');
    };

    const summaryRows = [
      { label: 'Gross annual compensation', a: locA.totalGross, b: locB.totalGross, d: deltas.gross, kind: 'money' },
      { label: 'Federal income tax', a: locA.federalTax, b: locB.federalTax, d: deltas.federalTax, kind: 'money', note: locA.federalLabel + ' / ' + locB.federalLabel },
      { label: 'Payroll tax (FICA)', a: locA.fica.total, b: locB.fica.total, d: deltas.fica, kind: 'money' },
      { label: 'State income tax', a: locA.totalStateTax, b: locB.totalStateTax, d: deltas.stateTax, kind: 'money' },
      { label: 'Local / city tax', a: locA.local.total, b: locB.local.total, d: deltas.localTax, kind: 'money' },
      { label: 'Total taxes', a: locA.totalTaxes, b: locB.totalTaxes, d: deltas.totalTaxes, kind: 'money', bold: true },
      { label: 'Annual cost of living', a: locA.annualCol, b: locB.annualCol, d: deltas.col, kind: 'money' },
      { label: 'Effective tax rate', a: locA.effectiveTaxRate, b: locB.effectiveTaxRate, d: deltas.effectiveRate, kind: 'pct' },
      { label: 'Annual take-home pay', a: locA.annualTakeHome, b: locB.annualTakeHome, d: deltas.takeHome, kind: 'money', bold: true },
    ];

    const detailRows = [
      { label: 'Pre-tax & healthcare deductions', a: locA.pretaxRetirement + locA.pretaxOther + locA.posttaxHealthcare, b: locB.pretaxRetirement + locB.pretaxOther + locB.posttaxHealthcare, d: 0, kind: 'money' },
      { label: 'Monthly take-home pay', a: locA.monthlyTakeHome, b: locB.monthlyTakeHome, d: deltas.takeHome / 12, kind: 'money' },
      { label: 'Monthly cost of living', a: locA.monthlyCol, b: locB.monthlyCol, d: deltas.col / 12, kind: 'money' },
      { label: 'Annual disposable income', a: locA.annualDisposable, b: locB.annualDisposable, d: deltas.disposable, kind: 'money', highlight: true },
      { label: 'Monthly disposable income', a: locA.monthlyDisposable, b: locB.monthlyDisposable, d: deltas.disposable / 12, kind: 'money' },
      { label: 'Annual savings potential (cash)', a: locA.annualCashSavings, b: locB.annualCashSavings, d: deltas.cashSavings, kind: 'money' },
      { label: 'Annual savings (incl. retirement + match)', a: locA.annualTotalSavings, b: locB.annualTotalSavings, d: deltas.totalSavings, kind: 'money' },
      { label: 'Marginal combined rate', a: locA.marginalCombinedRate, b: locB.marginalCombinedRate, d: 0, kind: 'pct' },
      { label: 'Savings rate (cash)', a: locA.cashSavingsRate, b: locB.cashSavingsRate, d: 0, kind: 'pct' },
      { label: 'Housing affordability (% of gross)', a: locA.housingAffordabilityPct, b: locB.housingAffordabilityPct, d: 0, kind: 'pct' },
    ];

    renderRows(summaryRows, 'ga-table-body-summary', { colorValues: false, highlight: true });
    renderRows(detailRows, 'ga-table-body-detail', { colorValues: true, highlight: true });

    // Cross-state tax breakdown card
    const crossCard = $('ga-cross-state-card');
    const crossA = $('gaCrossA');
    const crossB = $('gaCrossB');
    if (crossCard) {
      const showCross = locA.resState !== locA.workState || locA.empState !== locA.resState || locA.coeRelevant ||
                        locB.resState !== locB.workState || locB.empState !== locB.resState || locB.coeRelevant;
      crossCard.hidden = !showCross;
    }
    if (crossA) {
      crossA.textContent = locA.crossStateNote + ' State tax: ' + money(locA.netResStateTax) + ' (' + locA.stateLabelRes + ')' + (locA.workStateTax > 0 ? ', work-state tax: ' + money(locA.workStateTax) + ' (' + locA.stateLabelWork + ')' : '') + (locA.otherStateCredit > 0 ? ', credit for taxes paid: ' + money(locA.otherStateCredit) : '');
    }
    if (crossB) {
      crossB.textContent = locB.crossStateNote + ' State tax: ' + money(locB.netResStateTax) + ' (' + locB.stateLabelRes + ')' + (locB.workStateTax > 0 ? ', work-state tax: ' + money(locB.workStateTax) + ' (' + locB.stateLabelWork + ')' : '') + (locB.otherStateCredit > 0 ? ', credit for taxes paid: ' + money(locB.otherStateCredit) : '');
    }

    // Wealth chart
    renderChart(result.projA, result.projB, result.wealthSnapshots, result.investmentReturn, hiddenLocations);

    // Wealth milestone table
    const wtbody = $('ga-wealth-table-body');
    if (wtbody) {
      wtbody.innerHTML = result.wealthSnapshots.map((s) => `
        <tr>
          <td class="ga-numeric">${s.year} years</td>
          <td class="ga-numeric">${money(s.contributions)}</td>
          <td class="ga-numeric">${money(s.growth)}</td>
          <td class="ga-numeric">${money(s.portfolioA)}</td>
          <td class="ga-numeric">${money(s.portfolioB)}</td>
          <td class="ga-numeric ${s.wealthDiff > 0 ? 'ga-diff-positive' : s.wealthDiff < -0 ? 'ga-diff-negative' : ''}">${money(s.wealthDiff)}</td>
        </tr>
      `).join('');
    }
  };

  const renderChart = (projA, projB, snapshots, r, hiddenLocations) => {
    try {
      const container = $('gaChartWealth');
      if (!container) return;
      const width = container.clientWidth || 700;
      const svgHeight = 300;
      const margin = { top: 30, right: 60, bottom: 55, left: 70 };
      const chartW = width - margin.left - margin.right;
      const chartH = svgHeight - margin.top - margin.bottom;

      const years = projA.map(d => d.year);
      const visibleProjs = [];
      if (!hiddenLocations.has('a')) visibleProjs.push(...projA.map(d => d.portfolio));
      if (!hiddenLocations.has('b')) visibleProjs.push(...projB.map(d => d.portfolio));
      const maxPortfolio = visibleProjs.length > 0 ? Math.max(...visibleProjs) : 100000;
      const minPortfolio = visibleProjs.length > 0 ? Math.min(...visibleProjs) : 0;
      const yMaxVal = maxPortfolio > 0 ? maxPortfolio : 100000;
      const yMinVal = minPortfolio < 0 ? minPortfolio : 0;
      const yRange = yMaxVal - yMinVal;

      const svgNS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(svgNS, 'svg');
      svg.setAttribute('width', width);
      svg.setAttribute('height', svgHeight);
      svg.setAttribute('viewBox', '0 0 ' + width + ' ' + svgHeight);
      svg.style.fontFamily = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      svg.style.fontSize = '11px';
      svg.style.display = 'block';

      const bg = document.createElementNS(svgNS, 'rect');
      bg.setAttribute('x', margin.left); bg.setAttribute('y', margin.top);
      bg.setAttribute('width', chartW); bg.setAttribute('height', chartH);
      bg.setAttribute('fill', '#ffffff'); bg.setAttribute('stroke', 'var(--ga-line)'); bg.setAttribute('stroke-width', '1');
      svg.appendChild(bg);

      // Grid
      const gridCount = 5;
      for (let i = 0; i <= gridCount; i++) {
        const frac = i / gridCount;
        const y = margin.top + chartH - frac * chartH;
        const val = yMinVal + frac * yRange;
        const line = document.createElementNS(svgNS, 'line');
        line.setAttribute('x1', margin.left); line.setAttribute('y1', y);
        line.setAttribute('x2', margin.left + chartW); line.setAttribute('y2', y);
        line.setAttribute('stroke', val === 0 ? '#b9c4c2' : '#e4dcd0'); line.setAttribute('stroke-width', val === 0 ? '1.5' : '1');
        svg.appendChild(line);
        const label = document.createElementNS(svgNS, 'text');
        label.setAttribute('x', margin.left - 8); label.setAttribute('y', y + 4);
        label.setAttribute('text-anchor', 'end'); label.setAttribute('fill', val === 0 ? '#5c625c' : '#5c625c'); label.setAttribute('font-size', '10');
        label.textContent = val >= 1000000 ? '$' + (val / 1000000).toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + 'M' : '$' + Math.round(val / 1000).toLocaleString() + 'k';
        svg.appendChild(label);
      }

      // X labels
      years.forEach((yr, idx) => {
        if (yr % 5 !== 0 && yr !== years[0] && yr !== years[years.length - 1]) return;
        const x = margin.left + (idx / Math.max(1, years.length - 1)) * chartW;
        const label = document.createElementNS(svgNS, 'text');
        label.setAttribute('x', x); label.setAttribute('y', margin.top + chartH + 18);
        label.setAttribute('text-anchor', 'middle'); label.setAttribute('fill', '#5c625c'); label.setAttribute('font-size', '10');
        label.textContent = String(yr);
        svg.appendChild(label);
      });

      const xTitle = document.createElementNS(svgNS, 'text');
      xTitle.setAttribute('x', margin.left + chartW / 2); xTitle.setAttribute('y', margin.top + chartH + 38);
      xTitle.setAttribute('text-anchor', 'middle'); xTitle.setAttribute('fill', '#292d29'); xTitle.setAttribute('font-size', '12'); xTitle.setAttribute('font-weight', '600');
      xTitle.textContent = 'Year';
      svg.appendChild(xTitle);

      const yTitle = document.createElementNS(svgNS, 'text');
      yTitle.setAttribute('x', margin.left - 55); yTitle.setAttribute('y', margin.top + chartH / 2);
      yTitle.setAttribute('text-anchor', 'middle'); yTitle.setAttribute('transform', 'rotate(-90, ' + (margin.left - 55) + ', ' + (margin.top + chartH / 2) + ')');
      yTitle.setAttribute('fill', '#292d29'); yTitle.setAttribute('font-size', '12'); yTitle.setAttribute('font-weight', '600');
      yTitle.textContent = 'Projected portfolio ($)';
      svg.appendChild(yTitle);

      const title = document.createElementNS(svgNS, 'text');
      title.setAttribute('x', margin.left + chartW / 2); title.setAttribute('y', margin.top - 8);
      title.setAttribute('text-anchor', 'middle'); title.setAttribute('fill', '#292d29'); title.setAttribute('font-size', '13'); title.setAttribute('font-weight', '600');
      title.textContent = 'Projected portfolio value over 20 years (return: ' + (r * 100).toFixed(0) + '% p.a.)';
      svg.appendChild(title);

      const lineFor = (proj, color, labelName) => {
        const points = [];
        proj.forEach((d, idx) => {
          const x = margin.left + (idx / Math.max(1, years.length - 1)) * chartW;
          const y = margin.top + chartH - ((d.portfolio - yMinVal) / yRange) * chartH;
          points.push(x + ',' + y);
          const dot = document.createElementNS(svgNS, 'circle');
          dot.setAttribute('cx', x); dot.setAttribute('cy', y); dot.setAttribute('r', '6');
          dot.setAttribute('fill', color); dot.setAttribute('opacity', '0.8');
          dot.style.cursor = 'pointer';
          dot.dataset.year = d.year;
          dot.dataset.location = labelName;
          dot.dataset.portfolio = Math.round(d.portfolio).toLocaleString();
          dot.dataset.contributions = Math.round(d.contributions).toLocaleString();
          dot.dataset.growth = Math.round(d.growth).toLocaleString();
          dot.addEventListener('mouseover', (e) => {
            tooltip.textContent = 'Year ' + d.year + '\n' + labelName + ': $' + Math.round(d.portfolio).toLocaleString() + '\nContributions: $' + Math.round(d.contributions).toLocaleString() + '\nGrowth: $' + Math.round(d.growth).toLocaleString();
            tooltip.style.display = 'block';
            dot.setAttribute('r', '8');
            dot.setAttribute('opacity', '1');
          });
          dot.addEventListener('mousemove', (e) => {
            const rect = container.getBoundingClientRect();
            tooltip.style.left = (e.clientX - rect.left + 12) + 'px';
            tooltip.style.top = (e.clientY - rect.top - 44) + 'px';
          });
          dot.addEventListener('mouseout', () => {
            tooltip.style.display = 'none';
            dot.setAttribute('r', '6');
            dot.setAttribute('opacity', '0.8');
          });
          svg.appendChild(dot);
        });
        const polyline = document.createElementNS(svgNS, 'polyline');
        polyline.setAttribute('points', points.join(' '));
        polyline.setAttribute('fill', 'none'); polyline.setAttribute('stroke', color); polyline.setAttribute('stroke-width', '2.5'); polyline.setAttribute('stroke-opacity', '0.85');
        svg.appendChild(polyline);
      };

      if (!hiddenLocations.has('a')) lineFor(projA, 'var(--ga-primary)', 'Location A');
      if (!hiddenLocations.has('b')) lineFor(projB, 'var(--ga-accent)', 'Location B');

      container.innerHTML = '';
      container.appendChild(svg);

      container.style.position = 'relative';
      const tooltip = document.createElement('div');
      tooltip.style.cssText = 'position:absolute;pointer-events:none;padding:6px 8px;background:#292d29;color:#fff;font-size:11px;border-radius:4px;box-shadow:0 2px 8px rgba(0,0,0,0.15);white-space:pre-line;display:none;z-index:10;font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;';
      container.appendChild(tooltip);

      const legendDiv = document.createElement('div');
      legendDiv.style.cssText = 'display:flex; flex-wrap:wrap; gap:14px; margin-top:10px; font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; font-size:11px; justify-content:center;';
      const items = [
        { label: 'Location A projected portfolio', color: 'var(--ga-primary)', key: 'a' },
        { label: 'Location B projected portfolio', color: 'var(--ga-accent)', key: 'b' },
      ];
      for (const item of items) {
        const itemDiv = document.createElement('div');
        itemDiv.style.cssText = 'display:flex; align-items:center; gap:6px; white-space:nowrap; cursor:pointer;';
        const swatch = document.createElement('div');
        swatch.style.cssText = 'width:14px; height:14px; border:2px solid ' + item.color + ';';
        itemDiv.appendChild(swatch);
        const text = document.createElement('span');
        text.textContent = item.label;
        text.style.color = hiddenLocations.has(item.key) ? '#999999' : '#292d29';
        itemDiv.appendChild(text);
        itemDiv.title = 'Click to toggle ' + item.label;
        itemDiv.addEventListener('click', () => {
          if (hiddenLocations.has(item.key)) hiddenLocations.delete(item.key);
          else hiddenLocations.add(item.key);
          text.style.color = hiddenLocations.has(item.key) ? '#999999' : '#292d29';
          if (lastResult) renderChart(lastResult.projA, lastResult.projB, lastResult.wealthSnapshots, lastResult.investmentReturn, hiddenLocations);
        });
        legendDiv.appendChild(itemDiv);
      }
      container.appendChild(legendDiv);

      // When both projections are identical and both locations visible,
      // Location A sits directly underneath Location B. Explain why only one line is visible.
      const bothVisible = !hiddenLocations.has('a') && !hiddenLocations.has('b');
      const identical = bothVisible && snapshots.every(s => s.wealthDiff === 0);
      if (identical) {
        const info = document.createElement('div');
        info.style.cssText = 'margin-top:6px;font-size:11px;color:var(--ga-ink-soft);text-align:center;font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;';
        info.textContent = 'Location A and Location B projections are identical — Location A\u2019s line is directly underneath Location B. Adjust Location B\u2019s compensation or salary to see them diverge.';
        container.appendChild(info);
      }
    } catch (err) {
      console.error('renderChart failed:', err);
      try { const container = $('gaChartWealth'); if (container) container.innerHTML = '<p style="color:var(--ga-ink-soft);text-align:center;padding:2rem;font-family:Inter,sans-serif;">Chart failed to render. <a href="#" onclick="location.reload()" style="color:var(--ga-primary);text-decoration:underline;">Refresh page</a></p>'; } catch (_) {}
    }
  };

  const renderErrors = (errors) => {
    try {
      const errorsBox = $('ga-errors');
      const errorList = $('ga-error-list');
      const resultsBox = $('ga-results');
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
      const errorsBox = $('ga-errors');
      const errorList = $('ga-error-list');
      errorsBox.hidden = true;
      errorList.innerHTML = '';
      for (const f of FIELDS) setInputInvalid(f.key, false);
    } catch (_) {}
  };

  const renderTotals = () => {
    try {
      const totalByPrefix = (prefix) => {
        let sum = 0;
        const keys = ['RentMortgage', 'PropertyTax', 'HomeInsurance', 'Utilities', 'Groceries', 'Restaurants', 'Transportation', 'Vehicle', 'HealthcareCol', 'Childcare', 'Entertainment', 'OtherCol'];
        const cap = prefix.charAt(0).toUpperCase() + prefix.slice(1);
        for (const k of keys) {
          const v = parseInput(getInput('ga' + cap + k), fieldForKey('ga' + cap + k));
          sum += v || 0;
        }
        return sum;
      };
      const ta = totalByPrefix('a');
      const tb = totalByPrefix('b');
      const taEl = $('gaATotalValue');
      const tbEl = $('gaBTotalValue');
      if (taEl) taEl.textContent = money(ta);
      if (tbEl) tbEl.textContent = money(tb);
    } catch (_) {}
  };

  // =========================================================================
  // Persistence
  // =========================================================================
  const loadSaved = () => { try { const raw = localStorage.getItem(STORAGE_KEY); if (!raw) return null; return JSON.parse(raw); } catch (_) { return null; } };
  const saveInputs = (inputs) => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(inputs)); } catch (_) {} };
  const hasMeaningfulSaved = (saved) => FIELDS.some((f) => {
    if (f.type === 'select') return false;
    const v = saved[f.key];
    return v != null && String(v).replace(/,/g, '').trim() !== '' && Number(v) !== 0;
  });

  const populateStateDropdown = (selectId) => {
    const sel = $(selectId);
    if (!sel) return;
    if (sel.options.length > 0) return; // already populated
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Select a state';
    placeholder.disabled = true;
    placeholder.selected = true;
    sel.appendChild(placeholder);
    for (const st of US_STATES) {
      const o = document.createElement('option');
      o.value = st.code;
      o.textContent = st.name + ' (' + st.code + ')';
      sel.appendChild(o);
    }
  };

  const populateCityDropdown = (selectId, stateCode) => {
    const sel = $(selectId);
    if (!sel) return;
    const currentValue = sel.value;
    sel.innerHTML = '';
    // Add "Custom / Other" always
    const custom = document.createElement('option');
    custom.value = 'Custom / Other';
    custom.textContent = 'Custom / Other (manual local tax override)';
    sel.appendChild(custom);
    // Add presets for this state
    for (const [key, preset] of Object.entries(LOCAL_TAX_PRESETS)) {
      if (preset.state === stateCode && preset.city) {
        const o = document.createElement('option');
        o.value = key;
        o.textContent = preset.city;
        sel.appendChild(o);
      }
    }
    // Try restore previous value if still valid
    if (currentValue) {
      const found = Array.from(sel.options).some(o => o.value === currentValue);
      if (found) sel.value = currentValue;
    }
  };

  // Re-populate city dropdowns for the current state values and re-apply the
  // work-location field visibility based on the "work same as residence"
  // checkboxes. Called after any bulk state change (hydrate, reset, swap) so
  // dependent UI stays in sync with the underlying values. When `saved` and
  // `useDefaults` are supplied (hydrate), city values are restored from saved
  // input or the field default when no option is currently selected.
  const refreshDependentUI = (saved, useDefaults) => {
    const citySpecs = [
      { id: 'gaAResCity', stateId: 'gaAResState', defState: 'CA' },
      { id: 'gaBResCity', stateId: 'gaBResState', defState: 'TX' },
      { id: 'gaAWorkCity', stateId: 'gaAWorkState', defState: 'CA' },
      { id: 'gaBWorkCity', stateId: 'gaBWorkState', defState: 'TX' },
    ];
    for (const spec of citySpecs) {
      const stateSel = $(spec.stateId);
      populateCityDropdown(spec.id, (stateSel && stateSel.value) || spec.defState);
      const sel = $(spec.id);
      if (!sel) continue;
      // populateCityDropdown restores sel.value only if it was already a valid
      // option. If nothing is selected (e.g. hydrate set the value on an empty
      // select earlier), fall back to the saved value or field default.
      if (sel.value === '') {
        const f = fieldForKey(sel.name);
        const val = useDefaults
          ? String(f.default)
          : String(saved && saved[sel.name] != null ? saved[sel.name] : f.default);
        if (Array.from(sel.options).some((o) => o.value === val)) sel.value = val;
      }
    }
    const aChk = $('gaAWorkSameAsRes');
    const bChk = $('gaBWorkSameAsRes');
    for (const el of document.querySelectorAll('.ga-a-work-loc')) {
      el.style.display = (aChk && aChk.checked === false) ? '' : 'none';
    }
    for (const el of document.querySelectorAll('.ga-b-work-loc')) {
      el.style.display = (bChk && bChk.checked === false) ? '' : 'none';
    }
  };

  const hydrate = () => {
    try {
      const saved = loadSaved() || {};
      const useDefaults = !hasMeaningfulSaved(saved);
      // 1. Populate state dropdowns first so saved state values can match options.
      populateStateDropdown('gaAResState');
      populateStateDropdown('gaAWorkState');
      populateStateDropdown('gaAEmpState');
      populateStateDropdown('gaBResState');
      populateStateDropdown('gaBWorkState');
      populateStateDropdown('gaBEmpState');
      // 2. Set all field values. States now have options; cities do not yet.
      for (const f of FIELDS) {
        const els = document.querySelectorAll('[name="' + f.key + '"]');
        for (const el of els) {
          if (el.type === 'checkbox') {
            el.checked = useDefaults ? !!f.default : (saved[f.key] != null ? String(saved[f.key]) === 'true' : f.default);
          } else if (f.type === 'select') {
            el.value = useDefaults ? String(f.default) : String(saved[f.key] != null ? saved[f.key] : f.default);
          } else {
            el.value = useDefaults ? String(f.default) : String(saved[f.key] != null ? saved[f.key] : f.default);
            formatInputValue(el);
          }
        }
      }
      // 3. Re-populate city dropdowns and sync work-location field visibility
      //    based on the now-set state and checkbox values.
      refreshDependentUI(saved, useDefaults);
      renderTotals();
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
        const errorsBox = $('ga-errors');
        const errorList = $('ga-error-list');
        errorsBox.hidden = false;
        errorList.innerHTML = '<li>Calculation failed: ' + (err && err.message ? err.message : String(err)) + '</li>';
        const resultsBox = $('ga-results');
        if (resultsBox) resultsBox.hidden = true;
      } catch (_) {}
    }
  };

  const doReset = () => {
    try {
      for (const f of FIELDS) {
        const els = document.querySelectorAll('[name="' + f.key + '"]');
        for (const el of els) {
          if (el.type === 'checkbox') el.checked = !!f.default;
          else if (f.type === 'select') el.value = String(f.default);
          else { el.value = String(f.default); formatInputValue(el); }
        }
      }
      clearErrors();
      hiddenLocations.clear();
      const resultsBox = $('ga-results');
      if (resultsBox) resultsBox.hidden = true;
      try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
      refreshDependentUI(null, true);
      renderTotals();
    } catch (_) {}
  };

  // =========================================================================
  // Event wiring
  // =========================================================================
  try {
    const form = document.forms['ga-form'] || document.querySelector('#ga-form');
    const calcBtn = $('ga-calc-btn');
    const resetBtn = $('ga-reset-btn');
    const swapBtn = $('ga-swap-btn');

    form.addEventListener('focusin', (e) => {
      try { const el = e.target; if (el && el.matches && el.matches('input[type="text"][inputmode="numeric"]')) el.select(); } catch (_) {}
    });
    form.addEventListener('input', (e) => {
      try {
        if (e.target && e.target.matches && e.target.matches('input[name]')) {
          formatInputValue(e.target);
          renderTotals();
        }
      } catch (_) {}
    });

    // Pay mode toggles hourly fields
    const payModeSel = document.querySelector('[name="gaPayMode"]');
    const hourlyEls = document.querySelectorAll('.ga-hourly');
    const toggleHourly = () => {
      const show = payModeSel && payModeSel.value === 'hourly';
      for (const el of hourlyEls) el.style.display = show ? '' : 'none';
    };
    if (payModeSel) {
      payModeSel.addEventListener('change', toggleHourly);
      toggleHourly();
    }

    // Shared compensation toggle shows/hides Location B compensation column
    const sharedCompSel = document.querySelector('[name="gaSharedComp"]');
    const bCompCol = $('gaBCompColumn');
    const compGrid = $('gaCompCompareGrid');
    const toggleSharedComp = () => {
      const show = sharedCompSel && sharedCompSel.value === 'separate';
      if (bCompCol) bCompCol.style.display = show ? '' : 'none';
      if (compGrid) compGrid.classList.toggle('ga-comp-both', show);
    };
    if (sharedCompSel) {
      sharedCompSel.addEventListener('change', toggleSharedComp);
      toggleSharedComp();
    }

    // Work-same-as-residence toggles work-location fields
    const setupWorkToggle = (chkId, workCls) => {
      const chk = $(chkId);
      const workEls = document.querySelectorAll(workCls);
      const toggleWork = () => {
        const show = chk && chk.checked === false;
        for (const el of workEls) el.style.display = show ? '' : 'none';
      };
      if (chk) {
        chk.addEventListener('change', toggleWork);
        toggleWork();
      }
    };
    setupWorkToggle('gaAWorkSameAsRes', '.ga-a-work-loc');
    setupWorkToggle('gaBWorkSameAsRes', '.ga-b-work-loc');

    // State -> city dropdown dependency
    const setupStateCity = (stateId, cityId) => {
      const stateSel = $(stateId);
      const citySel = $(cityId);
      if (!stateSel || !citySel) return;
      stateSel.addEventListener('change', () => {
        populateCityDropdown(cityId, stateSel.value);
        // update rule hint text
        const hintId = stateId === 'gaAResState' ? 'gaAWorkRule' : (stateId === 'gaBResState' ? 'gaBWorkRule' : null);
        if (hintId) {
          const hintEl = $(hintId);
          const data = STATE_TAX_DATA[stateSel.value];
          if (hintEl && data) {
            hintEl.textContent = data.label || '';
            if (data.hasLocalIncomeTax) hintEl.textContent += ' — this state has local income taxes; consider a manual local rate override.';
          }
        }
      });
    };
    setupStateCity('gaAResState', 'gaAResCity');
    setupStateCity('gaBResState', 'gaBResCity');
    setupStateCity('gaAWorkState', 'gaAWorkCity');
    setupStateCity('gaBWorkState', 'gaBWorkCity');

    if (calcBtn) calcBtn.addEventListener('click', doCalculate);
    if (resetBtn) resetBtn.addEventListener('click', doReset);
    if (swapBtn) {
      swapBtn.addEventListener('click', () => {
        // Swap A and B values for location-specific fields
        const pairs = [
          ['gaAResState', 'gaBResState'],
          ['gaAResCity', 'gaBResCity'],
          ['gaAWorkState', 'gaBWorkState'],
          ['gaAWorkCity', 'gaBWorkCity'],
          ['gaAEmpState', 'gaBEmpState'],
          ['gaAWorkArrangement', 'gaBWorkArrangement'],
          ['gaATotalWorkDays', 'gaBTotalWorkDays'],
          ['gaADaysInWorkState', 'gaBDaysInWorkState'],
          ['gaADaysInResState', 'gaBDaysInResState'],
          ['gaColModeA', 'gaColModeB'],
          ['gaARentMortgage', 'gaBRentMortgage'],
          ['gaAPropertyTax', 'gaBPropertyTax'],
          ['gaAHomeInsurance', 'gaBHomeInsurance'],
          ['gaAUtilities', 'gaBUtilities'],
          ['gaAGroceries', 'gaBGroceries'],
          ['gaARestaurants', 'gaBRestaurants'],
          ['gaATransportation', 'gaBTransportation'],
          ['gaAVehicle', 'gaBVehicle'],
          ['gaAHealthcareCol', 'gaBHealthcareCol'],
          ['gaAChildcare', 'gaBChildcare'],
          ['gaAEntertainment', 'gaBEntertainment'],
          ['gaAOtherCol', 'gaBOtherCol'],
          ['gaAManualStateRate', 'gaBManualStateRate'],
          ['gaAManualLocalRate', 'gaBManualLocalRate'],
          ['gaAManualLocalFlat', 'gaBManualLocalFlat'],
        ];
        for (const [ka, kb] of pairs) {
          const ea = document.querySelector('[name="' + ka + '"]');
          const eb = document.querySelector('[name="' + kb + '"]');
          if (!ea || !eb) continue;
          const va = ea.value;
          ea.value = eb.value;
          eb.value = va;
          if (ea.type === 'checkbox') { ea.checked = eb.checked === true ? true : false; } // handled by value swap for checkboxes via checked attr
          formatInputValue(ea);
          formatInputValue(eb);
        }
        // Swap checkboxes separately
        const cbPairs = [['gaAWorkSameAsRes', 'gaBWorkSameAsRes']];
        for (const [ka, kb] of cbPairs) {
          const ea = document.querySelector('[name="' + ka + '"]');
          const eb = document.querySelector('[name="' + kb + '"]');
          if (ea && eb) { const ca = ea.checked; ea.checked = eb.checked; eb.checked = ca; }
        }
        // Re-populate city dropdowns after swap and sync work-location visibility
        refreshDependentUI();
        renderTotals();
      });
    }

    hydrate();
    renderTotals();
  } catch (_) {}
})();
