import type { GsTag } from './types';

/**
 * Curated canonical UPSC controlled vocabulary (~190 slugs).
 * Used for the normalized matching tier (taxonomy_tags) so cross-post
 * similarity matching works reliably instead of drifting across synonyms.
 */
export const UPSC_TAXONOMY_BY_GROUP: Record<string, readonly string[]> = {
  polity: [
    'constitution',
    'fundamental-rights',
    'dpsp',
    'fundamental-duties',
    'federalism',
    'cooperative-federalism',
    'centre-state-relations',
    'parliament',
    'legislative-reforms',
    'anti-defection-law',
    'speaker',
    'president',
    'governor',
    'judiciary',
    'supreme-court',
    'high-courts',
    'judicial-review',
    'collegium',
    'election-commission',
    'electoral-reforms',
    'panchayati-raj',
    'urban-local-bodies',
    'constitutional-amendment',
    'basic-structure',
    'article-14',
    'article-19',
    'article-21',
    'article-32',
    'article-142',
    'article-280',
    'article-356',
    'article-370',
    'finance-commission',
    'cag',
    'upsc',
    'civil-services',
    'governance',
    'e-governance',
    'rti',
    'citizens-charter',
    'tribunals',
    'citizenship',
    'uniform-civil-code',
    'reservation',
    'data-protection',
  ],
  economy: [
    'monetary-policy',
    'fiscal-policy',
    'rbi',
    'inflation',
    'interest-rates',
    'repo-rate',
    'gdp-growth',
    'union-budget',
    'fiscal-deficit',
    'frbm-act',
    'gst',
    'tax-reforms',
    'direct-taxes',
    'banking-reforms',
    'npa',
    'digital-currency',
    'upi',
    'fintech',
    'capital-markets',
    'sebi',
    'fdi',
    'balance-of-payments',
    'rupee-exchange-rate',
    'exports',
    'trade-policy',
    'wto',
    'fta',
    'manufacturing',
    'pli-scheme',
    'msme',
    'startups',
    'infrastructure',
    'gatishakti',
    'logistics',
    'energy-transition',
    'railways',
    'disinvestment',
    'unemployment',
    'skill-development',
    'poverty-alleviation',
    'inclusive-growth',
    'financial-inclusion',
    'agriculture',
    'msp',
    'food-security',
    'pds',
    'agri-reforms',
    'subsidies',
  ],
  environment: [
    'climate-change',
    'climate-finance',
    'cop-summit',
    'paris-agreement',
    'net-zero',
    'carbon-market',
    'renewable-energy',
    'solar-energy',
    'green-hydrogen',
    'biodiversity',
    'wildlife-conservation',
    'project-tiger',
    'wetlands',
    'ramsar-sites',
    'air-pollution',
    'water-conservation',
    'river-interlinking',
    'groundwater',
    'disaster-management',
    'ndma',
    'floods',
    'heatwaves',
    'eia',
    'forest-conservation',
    'circular-economy',
    'e-waste',
    'plastic-pollution',
  ],
  ir: [
    'foreign-policy',
    'neighbourhood-first',
    'india-china',
    'india-pakistan',
    'india-usa',
    'india-russia',
    'india-eu',
    'india-japan',
    'india-bangladesh',
    'india-sri-lanka',
    'india-nepal',
    'india-maldives',
    'india-middle-east',
    'indo-pacific',
    'quad',
    'brics',
    'g20',
    'un-reforms',
    'unsc',
    'global-south',
    'maritime-security',
    'diaspora',
    'energy-diplomacy',
    'soft-power',
    'border-management',
    'geopolitics',
  ],
  society_history: [
    'modern-history',
    'ancient-history',
    'medieval-history',
    'art-and-culture',
    'world-history',
    'social-justice',
    'women-empowerment',
    'gender-equality',
    'tribal-welfare',
    'minorities',
    'demography',
    'urbanisation',
    'migration',
    'education',
    'nep-2020',
    'healthcare',
    'public-health',
    'mental-health',
    'secularism',
    'communalism',
    'regionalism',
    'caste-system',
  ],
  science_security: [
    'artificial-intelligence',
    'ai-governance',
    'semiconductors',
    'quantum-computing',
    'space-tech',
    'isro',
    'biotechnology',
    'genomics',
    'cybersecurity',
    'digital-public-infrastructure',
    '5g-6g',
    'nuclear-energy',
    'internal-security',
    'left-wing-extremism',
    'terrorism',
    'defence-indigenisation',
    'drone-warfare',
    'money-laundering',
  ],
  ethics_essay: [
    'public-ethics',
    'integrity',
    'accountability',
    'transparency',
    'emotional-intelligence',
    'conflict-of-interest',
    'corporate-governance',
    'constitutional-morality',
    'welfare-state',
    'sustainable-development',
    'sdg',
    'philosophical-essay',
  ],
  geography: [
    'monsoon',
    'el-nino',
    'cyclones',
    'earthquakes',
    'landslides',
    'glaciers',
    'himalayas',
    'coastal-erosion',
    'mineral-resources',
    'critical-minerals',
    'soil-degradation',
  ],
};

export const UPSC_TAXONOMY_TAGS: readonly string[] = Array.from(
  new Set(Object.values(UPSC_TAXONOMY_BY_GROUP).flat())
);

export const SYNONYM_MAP: Record<string, string> = {
  'reserve-bank-of-india': 'rbi',
  'reserve-bank': 'rbi',
  'central-bank': 'rbi',
  'sc': 'supreme-court',
  'apex-court': 'supreme-court',
  'hc': 'high-courts',
  'high-court': 'high-courts',
  'fc': 'finance-commission',
  '16th-finance-commission': 'finance-commission',
  'fifteenth-finance-commission': 'finance-commission',
  'eci': 'election-commission',
  'ec': 'election-commission',
  'art-280': 'article-280',
  'art-21': 'article-21',
  'art-14': 'article-14',
  'art-19': 'article-19',
  'art-32': 'article-32',
  'art-142': 'article-142',
  'art-356': 'article-356',
  'art-370': 'article-370',
  'ai': 'artificial-intelligence',
  'gen-ai': 'artificial-intelligence',
  'generative-ai': 'artificial-intelligence',
  'dpi': 'digital-public-infrastructure',
  'goods-and-services-tax': 'gst',
  'minimum-support-price': 'msp',
  'public-distribution-system': 'pds',
  'environmental-impact-assessment': 'eia',
  'national-education-policy': 'nep-2020',
  'right-to-information': 'rti',
  'uniform-civil-code': 'uniform-civil-code',
  'ucc': 'uniform-civil-code',
  'gdp': 'gdp-growth',
  'cpi': 'inflation',
  'wpi': 'inflation',
  'cop28': 'cop-summit',
  'cop29': 'cop-summit',
  'cop30': 'cop-summit',
  'un': 'un-reforms',
  'united-nations': 'un-reforms',
  'pm-gatishakti': 'gatishakti',
  'pm-gati-shakti': 'gatishakti',
  'us': 'india-usa',
  'usa': 'india-usa',
  'united-states': 'india-usa',
  'china': 'india-china',
  'pakistan': 'india-pakistan',
  'russia': 'india-russia',
  'eu': 'india-eu',
  'european-union': 'india-eu',
  'sdgs': 'sdg',
  'npa-crisis': 'npa',
  'non-performing-assets': 'npa',
  'cyber-security': 'cybersecurity',
  'renewable': 'renewable-energy',
  'renewables': 'renewable-energy',
  'green-energy': 'renewable-energy',
  'center-state-relations': 'centre-state-relations',
  'urbanization': 'urbanisation',
  'defense-indigenisation': 'defence-indigenisation',
  'defence-indigenization': 'defence-indigenisation',
  'climate': 'climate-change',
  'frbm': 'frbm-act',
  'cbdc': 'digital-currency',
  'e-rupee': 'digital-currency',
  'lwe': 'left-wing-extremism',
  'naxalism': 'left-wing-extremism',
  'pmla': 'money-laundering',
  'dpdp': 'data-protection',
  'dpdp-act': 'data-protection',
};

export function normalizeTaxonomyTag(raw: string): string {
  const slug = String(raw || '')
    .toLowerCase()
    .trim()
    .replace(/^#+/, '')
    .replace(/&/g, 'and')
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .slice(0, 40)
    .replace(/^-|-$/g, '');
  if (!slug || slug.length < 2) return '';
  return SYNONYM_MAP[slug] || slug;
}

/**
 * Normalizes and deduplicates taxonomy tags (max 25 total).
 * Accepts string[] or comma-separated string.
 */
export function sanitizeTaxonomyTags(
  raw: unknown,
  visibleTags: string[] = [],
  maxTags = 25
): string[] {
  const items: string[] = [];
  if (Array.isArray(raw)) {
    for (const v of raw) {
      if (typeof v === 'string') items.push(v);
    }
  } else if (typeof raw === 'string') {
    items.push(...raw.split(/[,\n]/));
  }

  const out: string[] = [];
  const seen = new Set<string>();

  const pushTag = (t: string) => {
    const norm = normalizeTaxonomyTag(t);
    if (!norm || seen.has(norm)) return;
    seen.add(norm);
    out.push(norm);
  };

  for (const t of items) {
    if (out.length >= maxTags) break;
    pushTag(t);
  }
  for (const vt of visibleTags) {
    if (out.length >= maxTags) break;
    pushTag(vt);
  }
  return out;
}

/**
 * Helper to return suggested taxonomy tags for a GS paper in the UI picker.
 */
export function getTaxonomySuggestionsForGs(gsTag: GsTag): string[] {
  switch (gsTag) {
    case 'GS1':
      return [...UPSC_TAXONOMY_BY_GROUP.society_history, ...UPSC_TAXONOMY_BY_GROUP.geography];
    case 'GS2':
      return [...UPSC_TAXONOMY_BY_GROUP.polity, ...UPSC_TAXONOMY_BY_GROUP.ir];
    case 'GS3':
      return [
        ...UPSC_TAXONOMY_BY_GROUP.economy,
        ...UPSC_TAXONOMY_BY_GROUP.environment,
        ...UPSC_TAXONOMY_BY_GROUP.science_security,
      ];
    case 'GS4':
    case 'Essay':
      return [...UPSC_TAXONOMY_BY_GROUP.ethics_essay, ...UPSC_TAXONOMY_BY_GROUP.polity.slice(0, 15)];
    default:
      return [...UPSC_TAXONOMY_TAGS.slice(0, 60)];
  }
}
