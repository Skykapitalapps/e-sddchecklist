// ---------------------------------------------------------------------------
// The grievance categories.
//
// One list, used by the submission form, the API that validates what it sends,
// and the script that folded the old free-text entries into it. Typing the
// category by hand produced 29 spellings of 14 things -- "pollution  air
// water  soil" and "Pollution (air, water, soil)" counted as two categories on
// every dashboard, chart and lender report.
//
// Grouped the way IFC PS reporting expects, so a lender reading the breakdown
// sees the standard headings.
// ---------------------------------------------------------------------------

const NATURE_GROUPS = [
  {
    label: 'Land, livelihood and compensation',
    options: [
      'Land acquisition and associated concerns',
      'Compensation concerns',
      'Impact on livelihood',
      'Loss or damage to assets/properties',
    ],
  },
  {
    label: 'Environment',
    options: [
      'Pollution (air, water, soil)',
      'Noise and vibration',
      'Damage to cultural heritage',
    ],
  },
  {
    label: 'Community and workers',
    options: [
      'Community health and safety',
      'Occupational health',
      'Employment-related requests',
      'Security issues',
    ],
  },
  {
    label: 'Project and governance',
    options: [
      'Impacts on infrastructure or utilities',
      'Governance, structure and management',
      'Compliance, ethics and transparency',
      'Other',
    ],
  },
];

const NATURES = NATURE_GROUPS.flatMap(g => g.options);

// Everything that was ever typed into the box, mapped to the category it
// belongs to. Matching ignores case, punctuation and repeated spaces, so a new
// variant of an existing spelling still lands in the right place.
const normaliseKey = s => String(s || '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

const ALIASES = {
  // the canonical names themselves
  ...Object.fromEntries(NATURES.map(n => [normaliseKey(n), n])),

  'employment related requests':              'Employment-related requests',
  'loss or damage to assets properties':      'Loss or damage to assets/properties',
  'loss damage to asset properties':          'Loss or damage to assets/properties',
  'loss damage to assets properties':         'Loss or damage to assets/properties',
  'pollution air water soil':                 'Pollution (air, water, soil)',
  'compensation':                             'Compensation concerns',
  'impact on livelihood':                     'Impact on livelihood',
  'community health and safety':              'Community health and safety',
  'land acquisition and associated concerns': 'Land acquisition and associated concerns',
  'impacts on infrastructure or utilities':   'Impacts on infrastructure or utilities',
  'damage to cultural heritage':              'Damage to cultural heritage',
  'security issues':                          'Security issues',
  'governance structure management':          'Governance, structure and management',
  'occupational health':                      'Occupational health',
  'vibrations':                               'Noise and vibration',
  'vibration':                                'Noise and vibration',
  'noise':                                    'Noise and vibration',
  'compliance ethics and transparency':       'Compliance, ethics and transparency',
  'other':                                    'Other',

  // Typed into the old free-text box between the first clean-up and the day
  // the dropdown went live.
  'employment':                               'Employment-related requests',
  'pollution water':                          'Pollution (air, water, soil)',
  'health safety':                            'Community health and safety',
};

// The category a stored value belongs to, or null if nothing matches.
function toCanonical(value) {
  if (!value) return null;
  return ALIASES[normaliseKey(value)] || null;
}

const isCanonical = value => NATURES.includes(value);

module.exports = { NATURE_GROUPS, NATURES, ALIASES, toCanonical, isCanonical, normaliseKey };
