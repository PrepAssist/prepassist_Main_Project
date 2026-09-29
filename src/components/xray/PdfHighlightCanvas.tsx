import React, { useState, useMemo } from "react";
import { ExternalLink, Sparkles } from "lucide-react";
import ReactMarkdown from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import { sanitizeXrayMarkdown, trimIncompleteTrailingSentence } from "@/lib/normalize-content";

interface PdfHighlightCanvasProps {
  extractedText: string;
  documentTitle?: string;
  sentences?: Array<{ text: string; is_key_insight?: boolean; type?: "yellow" | "blue" | "none"; payload?: any; [key: string]: any }>;
  dictionary?: Array<{ word: string; meaning: string }>;
  yellowHighlights?: string[];
  blueHighlights?: string[];
  onSentenceClick: (sentence: any) => void;
  onWordClick: (wordObj: { word: string; meaning: string }) => void;
}

// Strict Stop Words: Blacklist all trivial, elementary, calendar, and common words
const STOP_WORDS = new Set([
  "quota", "police", "reservation", "guard", "forest guard", "mining", "warden",
  "job", "jobs", "loan", "loans", "post", "posts", "haryana", "chandigarh", "panchkula",
  "delhi", "new delhi", "punjab", "mumbai", "bengaluru", "kolkata", "chennai", "india", "indian",
  "state", "states", "country", "countries", "people", "city", "cities", "hospital", "hospitals",
  "year", "years", "month", "months", "week", "weeks", "day", "days", "today", "yesterday", "tomorrow",
  "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
  "january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december",
  "during december", "during january", "during february", "during march", "during april", "during may", "during june",
  "during july", "during august", "during september", "during october", "during november",
  "winter", "summer", "monsoon", "spring", "autumn", "season", "seasons", "weekend", "weekends", "holiday", "holidays",
  "other places", "other", "places", "properties", "property", "rooms", "room", "segment", "segments",
  "industry speak", "industry", "speak", "story", "staycation story", "meet", "seller", "sellers", "buyer", "buyers",
  "client", "clients", "footfall", "footfalls", "occupancy", "occupancies", "growth", "positioning", "flourishing",
  "inflow", "re-writing", "rewriting", "escapes", "escape", "spur-of-the-moment", "packed", "strong", "consistent",
  "especially", "festive", "periods", "period", "weekday", "demand", "improving", "year-on-year", "experienced",
  "experiencing", "annually", "average", "dominated", "peak", "senior", "booked", "living", "outside", "locals", "local",
  "future", "depends", "initiatives", "initiative",
  "party", "parties", "time", "times", "court", "courts", "news", "event", "events", "order", "orders",
  "case", "cases", "report", "reports", "source", "sources", "flight", "flights", "citizen", "citizens",
  "person", "persons", "issue", "issues", "service", "services", "express", "express news service",
  "press trust of india", "pti", "reuters", "ani", "ians", "afp", "bloomberg", "hindu", "the hindu",
  "indian express", "times of india", "hindustan times", "special correspondent", "staff reporter",
  "author", "former", "private", "limited", "printed", "edition", "rights", "reserved", "published",
  "http", "https", "telegram", "targetgovtjobs", "which", "there", "their", "these", "those", "would",
  "could", "should", "government", "ministry", "minister", "modi", "shah", "general", "chief", "spokesperson",
  "spokesman", "official", "officials", "leader", "leaders", "special", "protocols", "established",
  "maintain", "maintains", "maintaining", "announced", "announces", "announcement", "decision",
  "decisions", "meeting", "meetings", "policy", "policies", "scheme", "schemes", "program", "programs",
  "project", "projects", "sector", "sectors", "fund", "funds", "money", "rupees", "crore", "lakh",
  "percent", "percentage", "number", "numbers", "total", "rate", "rates", "level", "levels",
  "high", "higher", "highest", "low", "lower", "lowest", "increase", "increased", "increasing",
  "decrease", "decreased", "decreasing", "action", "actions", "plan", "plans",
  "rule", "rules", "law", "laws", "act", "acts", "centre", "center", "central", "national", "international",
  "public", "common", "major", "minor", "important", "significant",
  "department", "departments", "infrastructure", "guidelines", "compliance", "mechanisms", "provisions",
  "governance", "procurement", "allocations", "self-employment", "doda", "rajouri", "the", "a", "an",
  "under", "in", "of", "and", "to", "from", "for", "with", "by", "at", "as", "on", "sandr", "anil", "sharma",
  "deepak", "chowdhury", "ramesh", "agarwal", "paul", "director", "gm", "md", "the sandr",
  // common first/last names that are NOT UPSC concepts
  "arvind", "sahay", "arvind sahay", "anand", "kumar", "singh", "sharma", "verma", "gupta", "mishra",
  "pandey", "tiwari", "joshi", "rao", "nair", "menon", "iyer", "pillai", "krishna", "suresh", "mahesh",
  "rajesh", "ramesh", "naresh", "ganesh", "lokesh", "mukesh", "dinesh", "ritesh", "suresh"
]);

// Helper to score UPSC Key Insight sentences
function scoreSentenceForUPSCInsight(s: string): number {
  const clean = s.trim();
  if (clean.length < 30 || clean.length > 350) return -100;
  if (/^#{1,6}\s+/.test(clean)) return -100;
  if (clean === clean.toUpperCase() && clean.length < 120) return -100;
  if (!/[.!?]["'”’\)]*$/.test(clean)) return -50;

  // Heavily penalize spokesperson / manager quotes
  if (/,\s*(?:GM|MD|Director|CEO|COO|Chairman|Spokesperson|Spokesman|Correspondent|Reporter|Secretary|Minister|Officer)\b/i.test(clean)) return -80;
  if (/\b(?:said|stated|told|claimed)\s+(?:Mr\.|Ms\.|the|officials|reporters|[A-Z][a-z]+)/i.test(clean)) return -60;
  if (/\b(?:Anil Sharma|Deepak Paul|Ramesh Agarwal|The Sandr)\b/i.test(clean)) return -90;

  let score = 0;

  // Analytical indicators
  const indicators = [
    /\b(?:positioning|inbound|footfalls|growth|segments?|initiatives?|tourism|industry|foreign|clients?|properties|occupancy|domestic|international|economy|policy|statutory|ecosystem|biodiversity|reforms?|investment|expenditure|revenue|deficit|constitutional|governance|mandate|framework|infrastructure|allocation|mechanism|commission|resolution|guidelines|provisions?)\b/gi,
    /\b(?:\d+%(?:\s+growth|\s+average|\s+occupancy|\s+devolution)?|crore|billion|million)\b/gi
  ];

  indicators.forEach(rx => {
    const matches = clean.match(rx);
    if (matches) score += matches.length * 15;
  });

  // Prefer optimal length sentences
  if (clean.length >= 60 && clean.length <= 220) score += 20;

  return score;
}

// Clean sentence from trailing attributions and leading kickers
function cleanSentenceInsight(s: string): string {
  let clean = s.replace(/^[\s*\-•\d+.)]+/, '').trim();
  // Strip leading ALL-CAPS kicker or banner line if present (e.g. "THE HINDU EXPLAINS\n")
  clean = clean.replace(/^[A-Z0-9\s&,:\-]{3,40}\n+/m, '').trim();
  // Strip trailing attribution like " Anil Sharma, GM, The Sandr"
  clean = clean.replace(/(?:[,\s]+(?:Anil|Deepak|Ramesh|[A-Z][a-z]+)\s+[A-Z][a-z]+)?,\s*(?:GM|MD|Director|CEO|COO|Chairman|Spokesperson|Spokesman|Correspondent|Reporter|Secretary|Minister|Officer)[^.]*$/i, '').trim();
  return clean;
}

export const PdfHighlightCanvas: React.FC<PdfHighlightCanvasProps> = ({
  extractedText = "",
  documentTitle = "How can States use disaster funds for heatwaves?",
  sentences = [],
  dictionary = [],
  yellowHighlights = [],
  blueHighlights = [],
  onSentenceClick,
  onWordClick,
}) => {
  // 1. Sanitize text and eradicate all LLM vision preambles & trailing cutoffs
  const cleanExtractedText = useMemo(() => {
    if (!extractedText) return "";
    let sanitized = sanitizeXrayMarkdown(extractedText);
    // Double-safeguard: Strip any stray vision conversational preambles
    sanitized = sanitized.replace(/(?:^|\n)\s*#*\s*(?:Here(?:'s|’s|\s+is|\s+are|\s+have\s+been)|Below\s+(?:is|are)|Sure!?|Certainly!?|Transcribed\s+text|Text\s+from\s+(?:the\s+)?image)[^\n]*(?:\n+|$)/gi, '\n\n');
    return sanitized.trim();
  }, [extractedText]);

  // Helper: Flexible sentence matching regex handling straight/curly quotes, apostrophes, hyphens/dashes, and variable OCR whitespace
  const makeFlexibleSentenceRegex = (yh: string): RegExp => {
    const cleanYh = yh.replace(/^[\s*\-•\d+.)]+/, '').trim();
    if (cleanYh.length < 10) return /(?!)/;
    const escaped = cleanYh.replace(/[\/\\^$*+?.()|[\]{}]/g, '\\$&');
    const flexible = escaped
      .replace(/["“”]/g, '["“”]')
      .replace(/['’‘]/g, "['’‘]")
      .replace(/[-–—]/g, '[-–—]')
      .replace(/\s+/g, '[\\s\\n]+');
    return new RegExp(`(${flexible})`, 'i');
  };

  // Comprehensive UPSC Standard Dictionary across GS-1, GS-2, GS-3, GS-4 & Science/Tech
  const defaultDictionary: Record<string, string> = {

    // --- SCIENCE & TECHNOLOGY / GS-3 & GS-4 ---
    "artificial intelligence": "Simulation of human intelligence by machines — including learning, reasoning, and self-correction — regulated under India's emerging AI governance frameworks and NASSCOM guidelines.",
    "ai": "Artificial Intelligence — simulation of human cognitive functions by computer systems including learning, reasoning, perception, and problem-solving.",
    "machine learning": "A subset of AI enabling systems to automatically learn and improve from experience without being explicitly programmed.",
    "cognitive offloading": "The process of delegating cognitive tasks such as memory, reasoning, or problem-solving to external tools or digital devices, reducing active mental engagement.",
    "digital technology": "Technologies based on digital systems — including computing, internet, AI, and data analytics — driving Industry 4.0 and India's Digital India mission.",
    "social media": "Digital platforms enabling user-generated content, social networking, and real-time communication — subject to IT Rules 2021 and intermediary liability norms.",
    "executive functioning": "Higher-order cognitive processes — including planning, working memory, and cognitive flexibility — crucial for learning, self-regulation, and decision-making.",
    "working memory": "Short-term cognitive system that temporarily holds and manipulates information — critical for learning, comprehension, and complex reasoning tasks.",
    "attention span": "Duration for which a person can concentrate on a task — increasingly studied under digital well-being and child development regulatory frameworks.",
    "screen time": "Total time spent by individuals — especially children — interacting with digital screens, linked to cognitive and developmental outcomes under national health advisories.",
    "digital well-being": "Holistic state of mental and physical health in relation to technology use — regulated under India's emerging digital rights and children's online safety frameworks.",
    "neural plasticity": "The brain's ability to reorganize itself by forming new neural connections in response to learning, experience, or environmental stimulation.",
    "algorithm": "A set of rules or instructions given to an AI, computer program, or search engine — raising concerns of filter bubbles, bias, and manipulation under digital governance frameworks.",
    "data privacy": "Right of individuals to control how their personal data is collected, stored, and used — protected under the Digital Personal Data Protection Act 2023.",
    "data protection": "Legal and technical mechanisms safeguarding personal data from unauthorized access — governed by the DPDP Act 2023 and Supreme Court's Puttaswamy judgment.",
    "digital personal data protection act": "India's comprehensive data privacy law enacted in 2023 establishing rights of data principals and obligations of data fiduciaries.",
    "internet governance": "Multi-stakeholder framework for policy development covering infrastructure, security, content regulation, and access to the global internet.",
    "cybersecurity": "Protection of computer systems, networks, and data from digital attacks — governed under the IT Act 2000, CERT-In regulations, and National Cyber Security Policy.",
    "it act": "Information Technology Act 2000 — India's primary legislation governing electronic transactions, digital signatures, cybercrime, and intermediary liability.",
    "disinformation": "Deliberately false or misleading information spread to deceive public opinion — addressed under IT Rules 2021 and Fake News regulations.",
    "misinformation": "False information spread without deliberate intent to deceive — a key concern under digital literacy and platform accountability debates.",
    "deepfake": "AI-generated synthetic media — audio, video, or images — that realistically misrepresent real people, raising legal and ethical governance concerns.",
    "generative ai": "AI systems capable of creating new content (text, images, audio, code) — subject to emerging regulatory frameworks and ethical AI guidelines.",
    "large language model": "AI system trained on large datasets to understand and generate human-like text — raising concerns of bias, accountability, and regulatory oversight.",
    "digital divide": "Gap in access to digital technologies between different demographic groups — a key equity concern under India's BharatNet and Digital India programmes.",
    "critical thinking": "Higher-order analytical skill involving objective evaluation of evidence and arguments — listed as a core competency under NEP 2020.",
    "higher-order thinking": "Cognitive skills beyond memorization — including analysis, evaluation, and synthesis — emphasized under the National Education Policy 2020.",
    "nep 2020": "National Education Policy 2020 — India's overhaul of the education system emphasizing multidisciplinary learning, critical thinking, and digital competency.",
    "national education policy": "National Education Policy 2020 aiming to transform Indian education through competency-based learning, digital tools, and mother-tongue instruction.",
    "public health": "The science and practice of protecting and improving the health of communities through surveillance, policy, and research interventions.",
    "mental health": "A state of well-being encompassing psychological, emotional, and social health — recognized as a fundamental right under the Mental Healthcare Act 2017.",
    "tech regulation": "Legal and policy frameworks governing the development and deployment of technology companies, platforms, and AI systems.",
    "platform accountability": "Legal and ethical responsibility of digital intermediaries for content hosted and actions enabled on their platforms under IT Rules 2021.",
    "regulatory framework": "Structured system of laws, rules, and oversight mechanisms governing specific sectors — essential under rule of law and statutory governance.",
    "child development": "Holistic growth of a child's physical, cognitive, emotional, and social capacities — protected under POCSO, NCPCR guidelines, and NEP 2020.",
    "adolescent brain": "The developing neural architecture of teenagers (13-19 years) characterized by heightened neuroplasticity and vulnerability to environmental stimuli.",

    // --- ECONOMY, TRADE & INDUSTRY ---
    "b2b expo": "Business-to-Business Trade Exposition facilitating enterprise supply-chain linkages, wholesale commerce, and industry networking.",
    "b2b": "Business-to-Business commerce model involving commercial transactions conducted between businesses rather than between a business and individual consumers.",
    "b2c": "Business-to-Consumer transactions where businesses sell products or services directly to end consumers.",
    "mice tourism": "Meetings, Incentives, Conferences, and Exhibitions (MICE) — high-yield niche tourism segment driving business travel and hospitality infrastructure.",
    "mice movements": "Meetings, Incentives, Conferences, and Exhibitions (MICE) business travel movements driving corporate hospitality demand and service GDP growth.",
    "mice": "Meetings, Incentives, Conferences, and Exhibitions — a high-value sub-sector of the tourism and hospitality industry driving business travel and service GDP growth.",
    "inbound tourism": "Inflow of non-resident international visitors traveling to a country for leisure or business, generating foreign exchange earnings.",
    "inbound market": "The market segment comprising international and non-resident visitors entering a destination, driving external capital inflow and service exports.",
    "inbound footfalls": "Total count of incoming domestic and international visitors entering a tourist destination or state.",
    "staycation": "Short-distance domestic tourism and leisure travel segment driving local hospitality demand and urban consumption.",
    "service sector": "Tertiary sector of the economy comprising hospitality, financial services, IT, and trade, contributing over 50% to India's Gross Value Added (GVA).",
    "service sector gdp": "Gross Value Added (GVA) generated by the tertiary sector, serving as the largest contributor to India's national income.",
    "garment industry": "Employment-intensive manufacturing sector vital for merchandise exports, MSMEs, and rural-urban female labour force participation.",
    "textile sector": "Key industrial sector contributing significantly to industrial output, employment generation, and export earnings under PM MITRA park initiatives.",
    "capex": "Capital Expenditure incurred by the government or private sector on creating physical infrastructure, productive assets, and long-term economic capacity.",
    "capital expenditure": "Government spending directed toward asset creation, infrastructure development, and debt repayment that increases long-term productive capacity.",
    "revenue expenditure": "Government operational spending for administrative maintenance, salaries, pensions, and subsidies that does not create physical assets.",
    "fiscal deficit": "The excess of total government expenditure over total non-debt receipts, representing total net borrowing requirements of the government.",
    "primary deficit": "Fiscal deficit minus net interest payments on accumulated debt, measuring current fiscal stance excluding past interest obligations.",
    "revenue deficit": "The shortfall when government revenue expenditure exceeds revenue receipts, indicating dissaving for current consumption.",
    "current account deficit": "Macroeconomic indicator measuring the shortfall when a nation's total imports of goods, services, and transfers exceed its exports.",
    "balance of payments": "Systematic statistical record of all economic transactions conducted between residents of a country and the rest of the world.",
    "fdi": "Foreign Direct Investment in physical assets, enterprises, and equity stakes in Indian companies, fostering technology transfer and capital formation.",
    "foreign direct investment": "Investment made by non-resident entities into productive business assets and corporate ownership in India under automatic or government approval routes.",
    "fpi": "Foreign Portfolio Investment in domestic financial securities and equities, representing volatile portfolio capital flows.",
    "msme": "Micro, Small, and Medium Enterprises categorized under the MSMED Act 2020 based on composite turnover and investment criteria.",
    "gdp": "Gross Domestic Product — total monetary value of all finished goods and services produced within a country's domestic territory during a financial year.",
    "gross domestic product": "Total monetary value of all finished goods and services produced within a country's borders in a specific time period.",
    "gva": "Gross Value Added — measure of total output and income in the economy after deducting the cost of intermediate consumption.",
    "gross value added": "Economic metric measuring the value of goods and services produced in an economy after deducting intermediate input costs.",
    "inflation": "Persistent rise in the general price level of goods and services over time, measured through CPI and WPI indices.",
    "cpi": "Consumer Price Index measuring retail price changes of a representative basket of goods and services consumed by households.",
    "wpi": "Wholesale Price Index measuring price movements of commodities at the wholesale level.",
    "repo rate": "Benchmark policy rate at which the Reserve Bank of India lends short-term funds to commercial banks against government collateral.",
    "reverse repo rate": "Interest rate at which commercial banks park surplus liquidity with the Reserve Bank of India.",
    "cash reserve ratio": "Mandatory percentage of total Net Demand and Time Liabilities (NDTL) that commercial banks must maintain as cash reserves with the RBI.",
    "statutory liquidity ratio": "Mandatory percentage of NDTL that commercial banks must maintain in liquid assets such as government bonds, gold, and cash.",
    "standing deposit facility": "Collateral-free liquidity absorption window introduced by RBI under Section 17 of RBI Act to absorb excess systemic liquidity.",
    "marginal standing facility": "Penal emergency lending window by RBI allowing commercial banks to borrow overnight against approved SLR securities.",
    "priority sector lending": "Mandatory 40% credit allocation required of commercial banks toward designated vulnerable sectors including agriculture and MSMEs.",
    "prompt corrective action": "Regulatory framework invoked by the RBI to enforce corrective operational measures on financially stressed commercial banks.",
    "monetary policy committee": "Statutory 6-member committee under Section 45ZB of RBI Act 1934 setting policy repo rates for 4% (+/-2%) flexible inflation targeting.",
    "insolvency and bankruptcy code": "Comprehensive statutory bankruptcy framework enacted in 2016 for time-bound corporate insolvency resolution (CIRP).",
    "sebi": "Securities and Exchange Board of India, the statutory market regulator established under SEBI Act 1992 protecting investor interests.",
    "rbi": "Reserve Bank of India, the central monetary authority and banking regulator established under the RBI Act 1934.",
    "cacp": "Commission for Agricultural Costs and Prices, a statutory advisory body recommending Minimum Support Prices (MSP) based on A2, A2+FL, and C2 metrics.",
    "msp": "Minimum Support Price, an agricultural price guarantee announced by the Government of India for 22 mandated crops and FRP for sugarcane.",
    "frbm act": "Fiscal Responsibility and Budget Management Act 2003 setting targets for fiscal deficit, debt-to-GDP ratios, and escape clauses.",
    "tax devolution": "Vertical sharing of divisible pool of central net tax proceeds with state governments recommended by the Finance Commission under Article 280.",
    "cess and surcharge": "Earmarked taxes levied by the Union under Articles 270 and 271 that do not form part of the divisible tax pool shared with States.",
    "rate rationalization": "Process of streamlining and consolidating multi-tiered GST tax brackets (5%, 12%, 18%, 28%) to reduce classification disputes.",
    "pli scheme": "Production Linked Incentive scheme providing financial incentives to domestic manufacturers to boost domestic manufacturing capacity and exports.",
    "trade deficit": "Amount by which the cost of a country's imports exceeds the value of its exports in merchandise trade.",
    "circular economy": "Economic model aimed at minimizing waste and maximizing resource efficiency through reuse, recycling, and sustainable manufacturing.",

    // --- ENVIRONMENT, ECOLOGY, CLIMATE & GEOGRAPHY ---
    "sundarban biosphere reserve": "UNESCO World Heritage Site and Biosphere Reserve in the Ganga-Brahmaputra-Meghna delta hosting the world's largest mangrove forest.",
    "sundarban": "Sundarban Biosphere Reserve and UNESCO World Heritage Site comprising the world's largest contiguous mangrove delta ecosystem (Ganga-Brahmaputra-Meghna).",
    "biosphere reserve": "Internationally recognized terrestrial and coastal ecosystem designated under UNESCO's Man and the Biosphere (MAB) programme.",
    "biodiversity": "Variability among living organisms from all sources including terrestrial, marine, and ecological complexes of which they are part.",
    "biodiversity hotspot": "Biogeographic region with significant levels of biodiversity that is threatened with destruction (e.g. Western Ghats, Eastern Himalayas).",
    "eco-tourism": "Responsible travel to natural areas that conserves the environment, sustains the well-being of local people, and involves interpretation and education.",
    "wetlands": "Ecosystems saturated with water either seasonally or permanently, regulated under the Wetlands (Conservation and Management) Rules 2017.",
    "ramsar site": "Wetland designated to be of international importance under the Ramsar Convention on Wetlands (1971).",
    "ramsar convention": "Intergovernmental treaty establishing the framework for national action and international cooperation for the conservation and wise use of wetlands.",
    "mangrove ecosystem": "Tolerant littoral plant formation of tropical and subtropical sheltered coastlines providing natural buffers against cyclones and coastal erosion.",
    "mangroves": "Salt-tolerant coastal halophytes providing critical coastal protection, blue carbon sequestration, and nursery habitats for marine species.",
    "ecologically sensitive zones": "Regulated transition buffer zones notified around National Parks and Wildlife Sanctuaries under Environment (Protection) Act 1986.",
    "coastal regulation zone": "Regulated coastal areas categorized CRZ-I to CRZ-IV notified under EPA 1986 to protect marine ecosystems and coastal livelihoods.",
    "precautionary principle": "Environmental law doctrine mandating preventative measures where there are threats of serious or irreversible ecological harm.",
    "polluter pays principle": "Environmental principle requiring the polluting party to bear the full financial costs of cleanup and environmental remediation.",
    "public trust doctrine": "Legal doctrine affirmed in M.C. Mehta holding that natural resources are held by the state in trust for public enjoyment.",
    "campa act": "Compensatory Afforestation Fund Act 2016 establishing National and State funds with 90:10 devolution of compensatory levies for forest conservation.",
    "national green tribunal": "Specialized quasi-judicial environmental tribunal established under the NGT Act 2010 for expeditious disposal of environmental cases.",
    "climate change": "Long-term shifts in temperatures and weather patterns driven primarily by anthropogenic greenhouse gas emissions.",
    "carbon footprint": "Total amount of greenhouse gases generated directly and indirectly by an individual, organization, event, or product.",
    "carbon neutrality": "State of net-zero carbon dioxide emissions achieved by balancing carbon emissions with carbon removal or eliminating emissions.",
    "net zero": "Cutting greenhouse gas emissions to as close to zero as possible, with remaining residual emissions re-absorbed from the atmosphere.",
    "renewable energy": "Energy derived from natural resources that replenish themselves faster than they are consumed (solar, wind, hydro, biomass).",
    "green hydrogen": "Hydrogen produced by splitting water into hydrogen and oxygen using renewable electricity via electrolysis with zero carbon emissions.",
    "air quality index": "Standardized metric measuring concentrations of major air pollutants (PM2.5, PM10, NO2, SO2, CO, O3, NH3, Pb) into a single health-risk category.",
    "environment partnership summit": "Institutional multi-stakeholder summit fostering industrial compliance, green technology adoption, and ecological sustainability standards.",
    "sustainable development": "Development that meets the needs of the present without compromising the ability of future generations to meet their own needs.",
    "sustainable development goals": "17 global interlinked goals adopted by UN member states in 2015 as part of the 2030 Agenda for Sustainable Development.",
    "cop28": "28th Conference of the Parties to the UNFCCC held in Dubai culminating in the UAE Consensus and operationalization of Loss and Damage Fund.",
    "national park": "Strictly protected area notified under Section 35 of the Wildlife (Protection) Act 1972 where human activities and grazing are completely prohibited.",
    "wildlife sanctuary": "Protected area declared under Section 26A of WPA 1972 allowing regulated limited human activities and traditional rights.",
    "tiger reserve": "Statutory protected area notified under Section 38V of the Wildlife (Protection) Act 1972 governed by the National Tiger Conservation Authority (NTCA).",
    "elephant corridor": "Linear ecological pathway facilitating safe seasonal migration of elephant populations between fragmented forest habitats.",
    "joypur forest": "Sal forest ecosystem in Bankura, West Bengal, serving as an eco-tourism destination and crucial elephant migration buffer corridor.",
    "mayapur": "Major spiritual and pilgrimage tourism destination in Nadia district, West Bengal, serving as the global headquarters of ISKCON.",
    "tarapith": "Prominent Shakti Peetha pilgrimage center in Birbhum district, West Bengal, driving cultural tourism and decentralized regional services.",
    "religious tourism": "Cultural and pilgrimage travel segment supported under schemes like PRASHAD to develop infrastructure around heritage shrines.",
    "pilgrimage tourism": "Socio-economic travel domain focused on historic places of worship, promoting regional employment and cultural heritage conservation.",
    "prashad scheme": "Pilgrimage Rejuvenation and Spiritual, Heritage Augmentation Drive launched by the Ministry of Tourism for holistic development of pilgrimage sites.",
    "unesco world heritage site": "Landmark or area legally protected by UNESCO under the 1972 World Heritage Convention for possessing outstanding universal value.",
    "geographical indication": "Intellectual property right granted under the GI of Goods Act 1999 identifying goods having specific geographical origin and reputation.",
    "gi tag": "Geographical Indication certification protecting regional artisanal and agricultural products possessing unique regional characteristics.",

    // --- POLITY, CONSTITUTION & GOVERNANCE ---
    "article 280": "Constitutional mandate under Article 280 requiring the President to constitute a Finance Commission every 5 years for vertical and horizontal revenue devolution.",
    "article 279a": "Constitutional provision establishing the GST Council with joint Union-State decision-making and weighted voting mechanisms.",
    "article 32": "Fundamental Right to Constitutional Remedies empowering citizens to petition the Supreme Court directly for enforcement of Part III rights.",
    "article 226": "Constitutional provision empowering High Courts to issue prerogative writs for enforcement of Fundamental Rights and any other legal rights.",
    "article 142": "Inherent constitutional power of the Supreme Court to pass any decree or order necessary for doing complete justice in any cause or matter.",
    "article 356": "Constitutional provision for imposition of President's Rule in a State upon failure of constitutional machinery, subject to S.R. Bommai guidelines.",
    "article 324": "Constitutional mandate vesting superintendence, direction, and control of elections in the autonomous Election Commission of India.",
    "article 148": "Constitutional office of the Comptroller and Auditor General (CAG) of India, acting as the independent auditor of public finance.",
    "article 131": "Original jurisdiction of the Supreme Court to adjudicate federal disputes between the Centre and States or between States.",
    "article 136": "Special Leave Petition (SLP) granted by the Supreme Court at its discretion against any judgment from any tribunal or court in India.",
    "article 105": "Powers, privileges, and immunities of Parliament and its members, including freedom of speech within the House.",
    "article 110": "Constitutional definition of a Money Bill containing exclusively provisions related to taxation, borrowing, and the Consolidated Fund.",
    "article 112": "Annual Financial Statement (Union Budget) laid before Parliament detailing estimated receipts and expenditure.",
    "article 123": "Executive power of the President to promulgate Ordinances during parliamentary recess.",
    "article 213": "Power of the State Governor to promulgate Ordinances when the State Legislative Assembly is not in session.",
    "article 239aa": "Special constitutional provisions for the National Capital Territory of Delhi creating a legislative assembly and council of ministers.",
    "article 371": "Special provisions providing affirmative governance safeguards for specific States (Maharashtra, Gujarat, Nagaland, Assam, etc.).",
    "article 300a": "Constitutional right to property stipulating that no person shall be deprived of their property save by authority of law.",
    "article 262": "Constitutional provision empowering Parliament to adjudicate inter-state river water disputes and bar court jurisdiction.",
    "article 263": "Provisions for the establishment of an Inter-State Council by the President to investigate and coordinate policy disputes between States.",
    "article 275": "Statutory grants-in-aid charged on the Consolidated Fund of India recommended by the Finance Commission for specific States.",
    "article 282": "Discretionary grants made by the Union or a State for any public purpose outside Finance Commission recommendations.",
    "article 14": "Constitutional guarantee of equality before the law and equal protection of the laws within the territory of India.",
    "article 15": "Constitutional prohibition of discrimination on grounds of religion, race, caste, sex or place of birth, with affirmative action clauses.",
    "article 16": "Constitutional right guaranteeing equality of opportunity in matters of public employment.",
    "article 19": "Protection of six fundamental freedoms including speech, assembly, association, movement, residence, and profession.",
    "article 21": "Protection of life and personal liberty, expanded through judicial interpretation to include right to privacy, clean environment, and dignity.",
    "seventh schedule": "Constitutional division of legislative powers between Union and States across List I (Union), List II (State), and List III (Concurrent).",
    "fifth schedule": "Constitutional governance framework for Scheduled Areas in 10 states under PESA Act 1996 and Governor's regulatory powers.",
    "sixth schedule": "Autonomous District Councils (ADCs) with legislative and judicial powers in tribal areas of Assam, Meghalaya, Tripura, and Mizoram.",
    "tenth schedule": "Anti-Defection Law introduced by the 52nd Amendment Act 1985 disqualifying legislators on grounds of defection.",
    "basic structure doctrine": "Landmark constitutional doctrine established in Kesavananda Bharati (1973) holding that Parliament cannot alter core constitutional features.",
    "doctrine of severability": "Constitutional test where unconstitutional provisions of an Act are severed while retaining valid parts.",
    "doctrine of eclipse": "Pre-constitutional laws violating Fundamental Rights remain dormant/eclipsed rather than dead.",
    "pith and substance": "Judicial doctrine determining the true nature and character of a legislation to ascertain which legislative list it falls under.",
    "colorable legislation": "Constitutional principle stating that what the legislature cannot do directly due to lack of competence, it cannot do indirectly.",
    "habeas corpus": "Prerogative writ commanding the production of a detained individual before the court to examine the legal validity of detention.",
    "mandamus": "Prerogative writ issued to command a public authority or lower court to perform a mandatory statutory duty.",
    "quo warranto": "Prerogative writ inquiring into the legality of the claim by which an individual holds a substantive public office.",
    "certiorari": "Prerogative writ issued to quash an order passed by an inferior court or tribunal in excess of jurisdiction or violating natural justice.",
    "prohibition": "Prerogative writ issued by a superior court to prevent a lower court or quasi-judicial tribunal from exceeding its jurisdiction.",
    "collegium system": "System of judicial appointments evolved through the Three Judges Cases (1981-1998) headed by the CJI and 4 senior-most Supreme Court judges.",
    "curative petition": "Final judicial remedy evolved in Rupa Ashok Hurra (2002) to cure gross miscarriage of justice after dismissal of a review petition.",
    "panchayati raj": "Three-tier local self-governance system formalized by the 73rd Constitutional Amendment Act 1992 under Part IX and Eleventh Schedule.",
    "finance commission": "Constitutional body under Article 280 determining vertical devolution of taxes and horizontal distribution among States.",
    "fifteenth finance commission": "Recommended 41% tax devolution to states for 2021-2026 and introduced disaster risk management allocation methodologies.",
    "sixteenth finance commission": "Chaired by Dr. Arvind Panagariya to recommend vertical and horizontal devolution formulas and grants-in-aid for 2026-2031.",
    "gst council": "Constitutional apex decision-making body under Article 279A determining tax rates, exemptions, and threshold limits under GST.",
    "election commission": "Autonomous constitutional authority under Article 324 conducting elections to Parliament, State Legislatures, and President/Vice President.",
    "election commissioners": "Members of the Election Commission of India appointed under Article 324 to conduct free and fair elections.",
    "comptroller and auditor general": "Autonomous constitutional authority under Article 148 auditing all receipts and expenditures of Union and State governments.",
    "niti aayog": "Apex public policy think tank replacing the Planning Commission in 2015 to promote cooperative and competitive federalism.",
    "national disaster management authority": "Apex statutory body for disaster management constituted under DM Act 2005, chaired ex-officio by the Prime Minister.",
    "disaster management act": "Enacted in 2005 establishing institutional mechanisms including NDMA, SDMA, NDRF, and SDRF for disaster risk management.",
    "sdrf": "State Disaster Response Fund constituted under Section 48(1)(a) of DM Act 2005 with 75:25 funding ratio (90:10 for Special Category/Himalayan states).",
    "ndrf": "National Disaster Response Fund constituted under Section 46 of the DM Act 2005 for supplementing state response to calamities of severe nature.",
    "sdmf": "State Disaster Mitigation Fund established under Section 48(1)(c) of DM Act 2005 dedicated to funding proactive disaster risk reduction projects.",
    "ndmf": "National Disaster Mitigation Fund established under Section 47 of DM Act 2005 for financing nationwide structural hazard mitigation.",
    "consolidated fund of india": "Primary government fund constituted under Article 266(1) receiving all revenues, loans, and recoveries, requiring Appropriation Act for outlays.",
    "contingency fund of india": "Emergency fund placed at the disposal of the President under Article 267 with an imprest corpus for meeting unforeseen expenditure.",
    "public account of india": "Fund established under Article 266(2) accounting for public money held in trust operable without parliamentary vote.",
    "money bill": "Special legislative bill defined under Article 110 passed exclusively by Lok Sabha with Rajya Sabha limited to 14-day recommendations.",
    "appropriation bill": "Statutory bill passed under Article 114 authorizing the government to draw funds from the Consolidated Fund of India for budgetary expenditure.",
    "finance bill": "Annual legislative enactment introduced under Article 117 to give effect to the taxation proposals of the Central Government.",
    "guillotine motion": "Parliamentary procedure where all outstanding budgetary demands for grants are put to vote without debate upon closure time.",
    "adjournment motion": "Extraordinary parliamentary device in Lok Sabha to draw immediate attention to a definite matter of urgent public importance.",
    "calling attention motion": "Parliamentary notice moved by a member to call the attention of a Minister to a matter of urgent public importance.",
    "privilege motion": "Motion moved by a member when a minister or official is deemed to have breached parliamentary privileges by withholding or distorting facts.",
    "anti-defection law": "Provisions under the Tenth Schedule disqualifying legislators for voluntarily giving up party membership or voting against party whip.",
    "gram nyayalayas": "Mobile village courts established under the Gram Nyayalayas Act 2008 to provide speedy and affordable justice at the grassroots level.",
    "central vigilance commission": "Apex integrity institution created by the CVC Act 2003 with statutory superintendence over the CBI for anti-corruption investigations.",
    "lokpal and lokayuktas": "Statutory anti-corruption ombudsman bodies established under the Lokpal Act 2013 to investigate corruption allegations against public functionaries.",
    "prevention of money laundering act": "Statutory framework enacted in 2002 empowering the Enforcement Directorate to confiscate assets derived from scheduled offences.",
    "enforcement directorate": "Multi-disciplinary financial investigation agency under Department of Revenue enforcing PMLA 2002 and FEMA 1999.",
    "right to information act": "Statutory transparency legislation enacted in 2005 empowering citizens to access information held by public authorities.",
    "exclusive economic zone": "Maritime zone under UNCLOS 1982 extending up to 200 nautical miles from the baseline where coastal states exercise sovereign resource rights.",
    "line of actual control": "Notional demarcation line separating Indian-controlled territory from Chinese-controlled territory across Western, Middle, and Eastern sectors.",
    "line of control": "Military control line separating Indian and Pakistani controlled parts of Jammu and Kashmir formalized by the 1972 Simla Agreement.",
    "special category status": "Historical classification for resource-constrained states granting 90:10 grant-loan split in Centrally Sponsored Schemes.",
    "delimitation commission": "High-power statutory commission constituted under Article 82 to redraw parliamentary and assembly constituency boundaries based on census data.",

    // --- DEFENCE & SECURITY ---
    "agniveer": "Recruits under the Agnipath Scheme for non-officer cadres in the Indian Armed Forces serving on a 4-year tenure with Seva Nidhi financial benefits.",
    "agniveers": "Recruits under the Agnipath Scheme for non-officer cadres in the Indian Armed Forces serving on a 4-year tenure with Seva Nidhi financial benefits.",
    "agnipath scheme": "A military human resource reform introduced in 2022 to recruit soldiers, sailors, and airmen for a 4-year fixed tenure.",
    "chief of defence staff": "Four-star military officer acting as permanent chairman of Chiefs of Staff Committee and head of Department of Military Affairs.",
    "integrated theater commands": "Unified military operational commands integrating Army, Navy, and Air Force assets under a single theater commander.",
    "armed forces": "The military forces of the Republic of India comprising the Army, Navy, and Air Force under the supreme command of the President of India (Article 53(2)).",
    "army chief": "Chief of the Army Staff (COAS), the highest-ranking military officer and operational commander of the Indian Army under the Ministry of Defence.",
    "internal security": "Maintenance of national peace, sovereignty, and territorial integrity against cross-border terrorism, insurgencies, and law-and-order threats."
  };

  // Build active dictionary map with dynamic concept harvester
  const dictionaryMap = useMemo(() => {
    const map = new Map<string, string>();
    Object.entries(defaultDictionary).forEach(([term, def]) => {
      map.set(term.toLowerCase(), def);
    });
    dictionary.forEach(item => {
      if (item.word && item.meaning) {
        map.set(item.word.toLowerCase(), item.meaning);
      }
    });

    if (cleanExtractedText) {
      // 1. Dynamic Acronym Harvester (2 to 6 letters)
      const acronymMatches = cleanExtractedText.match(/\b[A-Z]{2,6}\b/g) || [];
      acronymMatches.forEach(acr => {
        const lower = acr.toLowerCase();
        if (!STOP_WORDS.has(lower) && !map.has(lower) && lower.length >= 2) {
          map.set(lower, `UPSC Concept: ${acr} is an important institutional/economic entity relevant to GS syllabus and macro analysis.`);
        }
      });

      // 2. Dynamic Title Case Multi-Word Entity Harvester (2-3 words)
      // Only harvest phrases that look like institutions/bodies/places, NOT person first+last names
      const titleCaseMatches = cleanExtractedText.match(/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2}\b/g) || [];
      titleCaseMatches.forEach(phrase => {
        const lower = phrase.toLowerCase();
        const words = lower.split(" ");
        const hasStopWord = words.some(w => STOP_WORDS.has(w));
        // Reject pure 2-word person names (firstname lastname) — no institutional suffix
        const isPurePersonName = words.length === 2 && !/(?:commission|committee|court|tribunal|council|board|authority|ministry|department|fund|act|policy|scheme|centre|center|institute|academy|university|college|bank|reserve|agency|mission|summit|forum|corps|force|zone|park|reserve|sanctuary)/.test(lower);
        if (!hasStopWord && lower.length >= 5 && !map.has(lower) && !isPurePersonName) {
          map.set(lower, `UPSC Concept: ${phrase} is a key geographical, sectoral, or institutional domain entity.`);
        }
      });
    }

    return map;
  }, [dictionary, cleanExtractedText]);

  // Clean raw PARAGRAPH BODY sentences parsed from the document (strictly excluding headings, titles, and preambles)
  const rawDocumentSentences = useMemo<string[]>(() => {
    if (!cleanExtractedText) return [];
    
    // Split into structural blocks to isolate body paragraphs from headlines
    const blocks = cleanExtractedText.split(/\n\n+/);
    const bodyBlocks = blocks.filter((block, idx) => {
      const trimmed = block.trim();
      if (!trimmed) return false;
      if (/^#{1,6}\s+/.test(trimmed)) return false;
      if (trimmed.startsWith('|')) return false;
      if (trimmed === trimmed.toUpperCase() && trimmed.length < 140) return false;
      if (/^(?:Express News Service|PTI|Reuters|Special Correspondent|Staff Reporter|By\s+[A-Z]|Ritika Chopra|EXPRESS INVESTIGATION)/i.test(trimmed)) return false;
      // Reject standalone author/byline name blocks: 1-4 words, all Title Case, no punctuation (e.g. "Arvind Sahay", "John Smith")
      if (/^([A-Z][a-z]+(?:\s+[A-Z][a-z.]+){0,3})$/.test(trimmed) && trimmed.split(' ').length <= 4 && !/[.!?,]/.test(trimmed)) return false;
      if (idx <= 1 && trimmed.length < 250 && !/[.!?]$/.test(trimmed)) return false;
      return true;
    });

    return bodyBlocks.join("\n\n")
      .split(/(?<=[.!?])\s+|\n\n+/)
      .map(s => cleanSentenceInsight(s))
      .filter(s => {
        if (s.length < 25) return false;
        if (s.startsWith('#') || s.startsWith('|')) return false;
        // Strictly reject ALL-CAPS headlines
        if (s === s.toUpperCase() && s.length < 120) return false;
        // Strictly reject titles/subheads that lack terminal punctuation and are short
        if (s.length < 90 && !/[.!?]["'”’\)]*$/.test(s)) return false;
        // Reject news wire signatures / bylines
        if (/Express News Service|PTI|Reuters|Special Correspondent|Staff Reporter|Ritika Chopra|EXPRESS INVESTIGATION/i.test(s) && !/[.!?]$/.test(s)) return false;
        // Must contain lowercase characters
        if (!/[a-z]/.test(s)) return false;
        // Strictly reject any conversational transcription preambles
        if (/transcribed into markdown|text from (?:the )?image/i.test(s)) return false;
        return true;
      });
  }, [cleanExtractedText]);

  // Use backend provided sentences or build clean fallback sentences
  const sentenceItems = useMemo<any[]>(() => {
    if (sentences && sentences.length > 0) {
      // Filter out any backend sentences that are headings, ALL-CAPS, or conversational preambles
      const cleanSentences = sentences.filter(sObj => {
        const t = cleanSentenceInsight(sObj.text || '');
        if (t.length < 25) return false;
        if (t.startsWith('#') || t.startsWith('|')) return false;
        if (t === t.toUpperCase() && t.length < 120) return false;
        if (t.length < 90 && !/[.!?]["'”’\)]*$/.test(t)) return false;
        if (/transcribed into markdown|text from (?:the )?image/i.test(t)) return false;
        return true;
      }).map(sObj => ({
        ...sObj,
        text: cleanSentenceInsight(sObj.text || '')
      }));
      if (cleanSentences.length > 0) return cleanSentences;
    }
    return rawDocumentSentences.map(t => ({ text: t }));
  }, [sentences, rawDocumentSentences]);

  // Reject spokesperson / corporate attribution sentences from yellow highlights
  // STRICT: Only reject sentences with EXPLICIT corporate title attribution (CTO, CEO, MD, etc)
  // Do NOT reject valid analytical sentences like "Research says" or "Data says"
  const isSpokesPerson = (t: string): boolean => {
    // Reject ONLY sentences with named person + corporate title attribution
    // e.g. "Ohrie, MD at Broadridge" or "Ravuri, CTO, Publicis Sapient, says"
    if (/,\s*(?:CTO|CEO|MD|GM|COO|CFO|Director|VP|President|Founder|Chief Executive|Managing Director)\b/i.test(t)) return true;
    // Reject "he/she says." or ", he says" at sentence end — clear attribution pattern
    if (/,\s*(?:he|she)\s+says[.]/i.test(t)) return true;
    if (/["']\s*,?\s*(?:he|she)\s+says[.,]/i.test(t)) return true;
    return false;
  };

  // GUARANTEE MINIMUM 5 YELLOW HIGHLIGHTS (Body Paragraph Sentences ONLY)
  const activeYellows = useMemo(() => {
    const chosen = new Set<string>();

    // 1. First add explicit yellow highlights passed from props (filtering out headings/preambles/spokespersons)
    (yellowHighlights || []).forEach(yh => {
      if (!yh) return;
      const t = cleanSentenceInsight(yh);
      if (
        t.length >= 25 &&
        !t.startsWith('#') &&
        !(t === t.toUpperCase() && t.length < 120) &&
        !/transcribed into markdown|text from (?:the )?image/i.test(t) &&
        !isSpokesPerson(t)  // Fix 2: reject corporate spokesperson quotes
      ) {
        chosen.add(t);
      }
    });

    // 2. Add backend marked key insight sentences — but reject spokesperson quotes
    sentenceItems.forEach(sObj => {
      if ((sObj.is_key_insight || sObj.type === "yellow") && sObj.text && sObj.text.length >= 25) {
        const t = cleanSentenceInsight(sObj.text);
        if (
          !(t === t.toUpperCase() && t.length < 120) &&
          !/transcribed into markdown|text from (?:the )?image/i.test(t) &&
          !isSpokesPerson(t)  // Fix 2: reject corporate spokesperson quotes
        ) {
          chosen.add(t);
        }
      }
    });

    // 3. Score all raw document sentences and pick top UPSC policy/analytical insights
    if (chosen.size < 5 && rawDocumentSentences.length > 0) {
      const scored = rawDocumentSentences
        .filter(s => !isSpokesPerson(s))  // Fix 2: also filter from fallback pool
        .map(s => ({ text: s, score: scoreSentenceForUPSCInsight(s) }))
        .sort((a, b) => b.score - a.score);

      for (const item of scored) {
        if (chosen.size >= 5) break;
        if (!chosen.has(item.text) && item.score > -50) {
          chosen.add(item.text);
        }
      }

      // If still under 5, fill from remaining non-spokesperson sentences
      for (const s of rawDocumentSentences) {
        if (chosen.size >= 5) break;
        if (!isSpokesPerson(s)) chosen.add(s);
      }
    }

    // Return chosen sentences as-is — do NOT merge sentences here.
    // Merging breaks makeFlexibleSentenceRegex injection because the merged
    // string does not exist verbatim in the document markdown.
    return Array.from(chosen);
  }, [yellowHighlights, sentenceItems, rawDocumentSentences]);

  // GUARANTEE MINIMUM 5 BLUE STATUTORY HIGHLIGHT TERMS (UPSC Terms ONLY)
  const blueTermsList = useMemo(() => {
    const candidateTerms = new Set<string>();

    // 1. ONLY add terms from backend-provided blueHighlights prop.
    //    These are single words already chosen by the backend LLM for this specific document.
    //    The static defaultDictionary is for DEFINITIONS ONLY — never for regex matching.
    (blueHighlights || []).forEach(b => {
      if (b && typeof b === "string") {
        const lower = b.toLowerCase().trim();
        if (!STOP_WORDS.has(lower) && lower.length >= 3) {
          candidateTerms.add(lower);
        }
      }
    });

    // 2. Also add backend-provided dictionary words (word+meaning pairs from the LLM extraction).
    //    These are document-specific terms, not the 300-key static dictionary.
    (dictionary || []).forEach(item => {
      if (item.word && typeof item.word === "string") {
        const lower = item.word.toLowerCase().trim();
        if (!STOP_WORDS.has(lower) && lower.length >= 3) {
          candidateTerms.add(lower);
        }
      }
    });

    const textLower = cleanExtractedText.toLowerCase();

    // Filter valid terms: 3 to 50 chars, not stop words, not person names
    const validTerms = Array.from(candidateTerms).filter(term =>
      term && term.length >= 3 && term.length < 50 && !STOP_WORDS.has(term)
    );

    // Only inject terms that actually appear in the extracted text
    const appearingTerms = validTerms.filter(term => {
      const escaped = term.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
      return new RegExp(`\\b${escaped}\\b`, 'i').test(textLower);
    });

    // Fallback: if backend sent fewer than 5 blue terms, harvest uppercase acronyms from the article text itself
    if (appearingTerms.length < 5 && cleanExtractedText) {
      const seenFallback = new Set(appearingTerms.map(t => t.toLowerCase()));
      const acronymMatches = cleanExtractedText.match(/\b[A-Z]{2,6}\b/g) || [];
      for (const acr of acronymMatches) {
        if (appearingTerms.length >= 15) break;
        const lower = acr.toLowerCase();
        if (!STOP_WORDS.has(lower) && !seenFallback.has(lower) && lower.length >= 2) {
          seenFallback.add(lower);
          appearingTerms.push(lower);
        }
      }
    }

    // Sort by length descending so longer/more specific terms match first
    appearingTerms.sort((a, b) => b.length - a.length);

    return appearingTerms.slice(0, 35);
  }, [blueHighlights, dictionary, cleanExtractedText]);

  // Pre-process markdown string to inject HTML <mark> tags into BODY PARAGRAPHS ONLY
  const processedMarkdown = useMemo(() => {
    if (!cleanExtractedText) return "";

    // Fix glued or inline ### headings (e.g. "word### HEADING" -> "word\n\n### HEADING\n\n")
    let md = cleanExtractedText.replace(/([^\n\s])\s*#{1,6}\s*/g, '$1\n\n### ');
    // Ensure any ### in the middle of a line starts on its own paragraph
    md = md.replace(/(?<!\n)(#{1,6}\s+[^\n]+)/g, '\n\n$1\n\n');
    // Strip raw rogue consecutive # symbols that are stuck inside words (e.g. "an###" -> "an")
    md = md.replace(/#{2,}/g, '');
    // Fix hyphenated line breaks from OCR (e.g. "offi-\ncer" -> "officer")
    md = md.replace(/-\s*\n\s*/g, '');
    // Strip leading spaces to prevent markdown from rendering text as code blocks (dark boxes)
    md = md.replace(/^[ \t]+/gm, '');
    // Strip any rogue HTML <mark> tags that the AI vision model hallucinated in the OCR text
    md = md.replace(/<\/?mark[^>]*>/gi, '');
    // Strip OCR hallucinated headline markers like "--#"
    md = md.replace(/^--#\s*/gm, '');

    // Track globally injected counts
    const seenBlue = new Set<string>();
    const injectedYellows: string[] = [];

    // Split markdown into paragraph blocks to protect HEADINGS, BYLINES, and METADATA from any highlights
    const blocks = md.split(/\n\n+/);
    // Detect standalone byline blocks: short, all Title Case, no punctuation (e.g. "Arvind Sahay", "John Smith")
    const isBylineBlock = (s: string) => /^([A-Z][a-z]+(?:\s+[A-Z][a-z.]+){0,3})$/.test(s.trim()) && s.trim().split(' ').length <= 4 && !/[.!?,]/.test(s.trim());


    const processedBlocks = blocks.map((block, blockIdx) => {
      const trimmed = block.trim();
      if (!trimmed) return block;

      // 1. Check if block is a Heading, Sub-heading, Table row, or Byline
      const isHeading = /^#{1,6}\s+/.test(trimmed);
      const isTableRow = trimmed.startsWith('|');
      const isAllCapsHeadline = (trimmed === trimmed.toUpperCase() && trimmed.length < 140 && /[A-Z]/.test(trimmed));
      const isByline = /^(?:Express News Service|PTI|Reuters|Special Correspondent|Staff Reporter|By\s+[A-Z]|Ritika Chopra|EXPRESS INVESTIGATION)/i.test(trimmed);
      
      // Top headline protection: The first short block before body paragraphs is protected
      const isFirstTitleBlock = blockIdx === 0 && (trimmed.length < 180 && !/[.!?]$/.test(trimmed));

      // If it's a heading or byline, NEVER inject marks into it! Keep plain broadsheet text.
      if (isHeading || isTableRow || isAllCapsHeadline || isByline || isFirstTitleBlock) {
        return block;
      }

      let processedBlock = block;

      // 2. Inject Yellow Marks into Body Paragraphs
      activeYellows.forEach((yh) => {
        if (!yh || yh.trim().length < 10) return;
        const regex = makeFlexibleSentenceRegex(yh);
        if (regex.test(processedBlock)) {
          processedBlock = processedBlock.replace(regex, `<mark class="yellow-insight" data-sentence="${encodeURIComponent(yh)}">$1</mark>`);
          if (!injectedYellows.includes(yh)) {
            injectedYellows.push(yh);
          }
        }
      });

      return processedBlock;
    });

    // 1b. Fallback: If fewer than 5 yellow highlights matched, inject remaining rawDocumentSentences into body blocks
    if (injectedYellows.length < 5 && rawDocumentSentences.length > 0) {
      for (let i = 0; i < processedBlocks.length && injectedYellows.length < 5; i++) {
        let block = processedBlocks[i];
        const trimmed = block.trim();
        if (/^#{1,6}\s+/.test(trimmed) || trimmed.startsWith('|') || (trimmed === trimmed.toUpperCase() && trimmed.length < 140) || (i === 0 && trimmed.length < 180 && !/[.!?]$/.test(trimmed))) {
          continue;
        }

        for (const cand of rawDocumentSentences) {
          if (injectedYellows.length >= 5) break;
          if (injectedYellows.includes(cand)) continue;
          const regex = makeFlexibleSentenceRegex(cand);
          if (regex.test(block)) {
            block = block.replace(regex, `<mark class="yellow-insight" data-sentence="${encodeURIComponent(cand)}">$1</mark>`);
            injectedYellows.push(cand);
          }
        }
        processedBlocks[i] = block;
      }
    }

    // Hierarchy Rule: Yellow highlights count must ALWAYS be >= Blue highlights count.
    const maxBlueAllowed = Math.max(5, injectedYellows.length);

    // 3. Inject Blue Marks into Body Paragraphs (outside yellow marks ONLY)
    const sortedBlue = [...blueTermsList].sort((a, b) => b.length - a.length);
    const escapedBlue = sortedBlue.map(t => t.replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&"));
    const blueRegex = escapedBlue.length > 0 ? new RegExp(`\\b(${escapedBlue.join("|")})\\b`, "gi") : null;

    const finalBlocks = processedBlocks.map((block, blockIdx) => {
      const trimmed = block.trim();
      // Protect headings, titles, all-caps headlines, bylines, and standalone author name blocks from blue marks
      if (
        /^#{1,6}\s+/.test(trimmed) ||
        trimmed.startsWith('|') ||
        (trimmed === trimmed.toUpperCase() && trimmed.length < 140) ||
        /^(?:Express News Service|PTI|Reuters|Special Correspondent|Staff Reporter|By\s+[A-Z]|Ritika Chopra|EXPRESS INVESTIGATION)/i.test(trimmed) ||
        isBylineBlock(trimmed) ||
        (blockIdx === 0 && trimmed.length < 180 && !/[.!?]$/.test(trimmed))
      ) {
        return block;
      }

      if (!blueRegex) return block;

      // Split block by yellow blocks so we never touch inside yellow marks
      const parts = block.split(/(<mark class="yellow-insight" data-sentence="[^"]*">[\s\S]*?<\/mark>)/);

      return parts.map(part => {
        if (part.startsWith("<mark")) return part; // protected yellow block

        return part.replace(blueRegex, (match) => {
          // Enforce hierarchy: blue highlights cannot exceed maxBlueAllowed
          if (seenBlue.size >= maxBlueAllowed) return match;

          const lower = match.toLowerCase();
          // Never blue-highlight a person name (stop word check)
          if (STOP_WORDS.has(lower)) return match;
          if (seenBlue.has(lower)) return match;
          seenBlue.add(lower);
          return `<mark class="blue-term" data-term="${encodeURIComponent(match)}">${match}</mark>`;
        });
      }).join("");
    });

    return finalBlocks.join("\n\n");
  }, [cleanExtractedText, activeYellows, rawDocumentSentences, blueTermsList]);

  return (
    <div className="bg-slate-100 border border-slate-300 rounded-3xl p-4 md:p-8 shadow-sm space-y-6 animate-in fade-in duration-300">
      {/* Top Controls Switcher */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-black text-lg shadow-md">
            📝
          </div>
          <div>
            <h3 className="text-base font-black text-slate-900 tracking-tight">PrepAssist Markdown Reader</h3>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-3 text-xs font-bold mr-2">
            <div className="flex items-center gap-1.5 bg-sky-100 border border-sky-300 text-sky-900 px-2.5 py-1 rounded-lg">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-400 border border-sky-500"></span>
              <span>Cyan: Statutory/Articles</span>
            </div>

            <div className="flex items-center gap-1.5 bg-amber-100 border border-amber-300 text-amber-900 px-2.5 py-1 rounded-lg">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400 border border-amber-500"></span>
              <span>Yellow: Key Insights</span>
            </div>
          </div>
        </div>
      </div>

      {/* MARKDOWN CANVAS */}
      <div className="bg-white border-2 border-slate-300 rounded-2xl p-6 md:p-12 shadow-lg max-w-4xl mx-auto font-sans leading-relaxed text-slate-900 text-sm md:text-base space-y-6 relative overflow-hidden">
          
          <div className="border-b-4 border-slate-900 pb-4 mb-6">
            <div className="flex items-start justify-between gap-4">
              <h1 className="text-2xl md:text-3xl font-black text-slate-950 tracking-tight leading-tight max-w-4xl">
                {documentTitle || "Document Analysis"}
              </h1>
            </div>
          </div>

          <div className="prose prose-slate prose-base max-w-none prose-headings:font-bold prose-headings:tracking-tight prose-h1:text-2xl prose-h2:text-xl prose-p:leading-relaxed prose-li:my-1 marker:text-slate-400">
            <ReactMarkdown
              rehypePlugins={[rehypeRaw]}
              components={{
                mark: ({ node, className, children, ...props }: any) => {
                  const cls = className || props.className || "";
                  
                  // Helper to recursively extract plain text from React children array / nodes
                  const extractTextFromChildren = (c: any): string => {
                    if (!c) return "";
                    if (typeof c === "string") return c;
                    if (typeof c === "number") return String(c);
                    if (Array.isArray(c)) return c.map(extractTextFromChildren).join("");
                    if (c?.props?.children) return extractTextFromChildren(c.props.children);
                    return "";
                  };

                  const childText = extractTextFromChildren(children).trim();
                  if (!childText || childText.length < 3) {
                    return <>{children}</>;
                  }
                  
                  if (cls.includes("yellow-insight")) {
                    const encodedSentence = props["data-sentence"] ?? props.dataSentence ?? node?.properties?.["data-sentence"] ?? node?.properties?.dataSentence;
                    let targetSentence = childText;
                    if (encodedSentence) {
                      try {
                        targetSentence = decodeURIComponent(encodedSentence);
                      } catch {
                        targetSentence = encodedSentence;
                      }
                    }
                    const sObj = sentenceItems.find(s => s.text === targetSentence || (targetSentence && s.text && (s.text.includes(targetSentence) || targetSentence.includes(s.text)))) || { text: targetSentence, is_key_insight: true };
                    return (
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          onSentenceClick(sObj);
                        }}
                        className="bg-amber-200/80 cursor-pointer transition-colors duration-200 hover:bg-amber-300 rounded-sm inline"
                        title="Click for UPSC Mentorship X-Ray Drawer"
                      >
                        {children}
                      </span>
                    );
                  }
                  
                  if (cls.includes("blue-term")) {
                    const encodedTerm = props["data-term"] ?? props.dataTerm ?? node?.properties?.["data-term"] ?? node?.properties?.dataTerm;
                    let term = childText;
                    if (encodedTerm) {
                      try {
                        term = decodeURIComponent(encodedTerm).trim();
                      } catch {
                        term = String(encodedTerm).trim();
                      }
                    }
                    const meaning = dictionaryMap.get(term.toLowerCase()) || `UPSC Concept: ${term} is a key statutory/domain entity.`;
                    return (
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          onWordClick({ word: term, meaning });
                        }}
                        className="bg-sky-200 text-sky-950 border-b border-sky-400 hover:bg-sky-300 font-semibold cursor-pointer px-1 mx-0.5 rounded-xs transition-all duration-150 inline"
                        title="Click for UPSC Dictionary Definition"
                      >
                        {children}
                      </span>
                    );
                  }

                  return <mark>{children}</mark>;
                },
                a: ({ node, children, href, ...props }) => (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sky-700 font-semibold underline mx-1 inline-flex items-center gap-0.5"
                    title={`Visit link: ${href}`}
                  >
                    {children}
                    <ExternalLink className="w-3 h-3 inline text-sky-600" />
                  </a>
                )
              }}
            >
              {processedMarkdown}
            </ReactMarkdown>
          </div>
      </div>
    </div>
  );
};
