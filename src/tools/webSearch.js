/**
 * web_search tool — wraps Tavily, Brave, or rich mock data.
 *
 * Priority:
 *   1. TAVILY_API_KEY   → Tavily (best for AI agents)
 *   2. BRAVE_SEARCH_API_KEY → Brave Search
 *   3. Demo mock data   → realistic fixture data keyed by query tokens
 */
import fetch from 'node-fetch';

// ── Tool schema (passed to Anthropic tools array) ────────────
export const WEB_SEARCH_TOOL = {
  name: 'web_search',
  description:
    'Search the web for real-time information about companies, industries, ' +
    'technology stacks, funding rounds, recent news, and key personnel. ' +
    'Use specific queries to get the most relevant results.',
  input_schema: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description:
          'Search query. Be specific — e.g. "Acme Corp SaaS funding 2024" ' +
          'or "SaaS companies 50-200 employees churn prevention tools".',
      },
      num_results: {
        type: 'integer',
        description: 'Number of results (1-10). Defaults to 5.',
        default: 5,
      },
    },
    required: ['query'],
  },
};

// ── Public executor ───────────────────────────────────────────
export async function executeWebSearch(query, numResults = 5) {
  const n = Math.min(Math.max(1, numResults ?? 5), 10);

  if (process.env.TAVILY_API_KEY) return searchTavily(query, n);
  if (process.env.BRAVE_SEARCH_API_KEY) return searchBrave(query, n);
  return mockResults(query, n);
}

// ── Tavily ────────────────────────────────────────────────────
async function searchTavily(query, n) {
  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key: process.env.TAVILY_API_KEY,
      query,
      max_results: n,
      search_depth: 'advanced',
      include_answer: true,
    }),
  });
  if (!res.ok) throw new Error(`Tavily ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return {
    query,
    answer: data.answer ?? null,
    results: (data.results ?? []).map((r) => ({
      title: r.title,
      url: r.url,
      snippet: (r.content ?? '').slice(0, 600),
      score: r.score,
    })),
  };
}

// ── Brave Search ──────────────────────────────────────────────
async function searchBrave(query, n) {
  const url = new URL('https://api.search.brave.com/res/v1/web/search');
  url.searchParams.set('q', query);
  url.searchParams.set('count', String(n));
  url.searchParams.set('freshness', 'pm');

  const res = await fetch(url.toString(), {
    headers: {
      Accept: 'application/json',
      'Accept-Encoding': 'gzip',
      'X-Subscription-Token': process.env.BRAVE_SEARCH_API_KEY,
    },
  });
  if (!res.ok) throw new Error(`Brave ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return {
    query,
    results: (data.web?.results ?? []).map((r) => ({
      title: r.title,
      url: r.url,
      snippet: r.description ?? '',
    })),
  };
}

// ── Rich mock data ────────────────────────────────────────────
const MOCK_COMPANIES = {
  saas: [
    {
      title: 'CustomerSuccess.io — SaaS Retention Platform',
      url: 'https://customersuccess.io',
      snippet:
        'B2B SaaS platform helping companies reduce churn by 40%. Founded 2019, 120 employees, Series B $18 M. HQ: Austin TX. CTO: James Park. Stack: React, Node.js, AWS, Postgres. Integrated with Salesforce & HubSpot.',
    },
    {
      title: 'RetainAI — Predictive Churn Prevention',
      url: 'https://retainai.com',
      snippet:
        'ML-powered churn prediction for SaaS. 85 employees, Series A $12 M (2023). San Francisco CA. VP Engineering: Sara Okonkwo. Stack: Python, FastAPI, GCP, Pinecone.',
    },
    {
      title: 'ChurnZero — Customer Success Platform',
      url: 'https://churnzero.com',
      snippet:
        'Real-time customer success for SaaS. 180 employees, Series B $25 M. Washington DC. CEO: You Mon Tsang. Salesforce & Zendesk compatible.',
    },
    {
      title: 'Vitally — Customer Success for B2B SaaS',
      url: 'https://vitally.io',
      snippet:
        '50 employees, Series B $30 M. New York NY. Focused on fast-growing SaaS teams. VP Sales: Tyler King. Stack: React, Node.js, MongoDB.',
    },
    {
      title: 'PulseHQ — SaaS Health Scoring & Analytics',
      url: 'https://pulsehq.io',
      snippet:
        '65 employees, Seed $5 M. Boston MA. CTO: Priya Nair. Stack: Python, Django, PostgreSQL, Redis. Recently launched AI-driven health scoring module.',
    },
    {
      title: 'Planhat — Customer Platform for SaaS',
      url: 'https://planhat.com',
      snippet:
        '100 employees, profitable. Stockholm (global). Co-founder & CEO: Niklas Hammar. Deep analytics, CS workflow automation. Growing 80% YoY.',
    },
    {
      title: 'Gainsight — Enterprise Customer Success',
      url: 'https://gainsight.com',
      snippet:
        '1 000+ employees, Series E $144 M. San Francisco. Enterprise-grade CS platform, widely adopted in Fortune 500. CEO: Nick Mehta.',
    },
    {
      title: 'EverAfter — B2B Customer Experience',
      url: 'https://everafter.ai',
      snippet:
        '45 employees, Seed $8 M. Tel Aviv. AI-powered customer portals that cut churn signals 30%. VP Product: Michal Cohen.',
    },
    {
      title: 'Catalyst — Modern Customer Success Software',
      url: 'https://catalyst.io',
      snippet:
        '75 employees, Series A $15 M. New York. Slack-native CS workflows. Head of Sales: David Liao. Integrates with Salesforce, HubSpot, Jira.',
    },
    {
      title: 'Totango — Enterprise CS Platform',
      url: 'https://totango.com',
      snippet:
        '200 employees, $100 M+ total funding. San Francisco. Enterprise customer journey management. CEO: Guy Nirpaz.',
    },
  ],
  fintech: [
    {
      title: 'PaymentStack — SMB Payments Processing',
      url: 'https://paymentstack.io',
      snippet:
        'Payment processing API for SMBs. 90 employees, Series A $15 M. New York. CTO: Alex Rivera. Stack: Go, Kubernetes, Stripe & Plaid integration.',
    },
    {
      title: 'LedgerFlow — Accounting Automation for Finance Teams',
      url: 'https://ledgerflow.com',
      snippet:
        '70 employees, Seed $9 M. Chicago. VP Engineering: Fatima Al-Hassan. Python, Django, AWS. Handles $2 B in transactions annually.',
    },
    {
      title: 'ComplianceAI — RegTech for FinTech',
      url: 'https://complianceai.io',
      snippet:
        '55 employees, Series A $11 M. London. ML-driven AML & KYC automation. CEO: Oliver Hughes.',
    },
    {
      title: 'CashFlowIQ — Working Capital Analytics',
      url: 'https://cashflowiq.com',
      snippet:
        '60 employees, Seed $7 M. Austin TX. Helps CFOs predict 90-day cash positions. Stack: Node.js, React, PostgreSQL.',
    },
    {
      title: 'FundPilot — Venture Debt Management',
      url: 'https://fundpilot.com',
      snippet:
        '40 employees, Seed $5 M. San Francisco. Automates debt facility management for funded startups. CEO: Kiran Desai.',
    },
  ],
  ecommerce: [
    {
      title: 'RetentionCart — E-commerce Loyalty Platform',
      url: 'https://retentioncart.com',
      snippet:
        '80 employees, Series A $13 M. New York. Loyalty & subscription tools for D2C brands. Stack: Shopify Plus, Node.js, Redis.',
    },
    {
      title: 'ShipIQ — Intelligent Order Fulfillment',
      url: 'https://shipiq.io',
      snippet:
        '110 employees, Series B $20 M. LA. ML-driven routing reduces shipping cost 18%. CTO: Marcus Lee.',
    },
    {
      title: 'SearchMesh — E-commerce Search & Discovery',
      url: 'https://searchmesh.com',
      snippet:
        '65 employees, Seed $8 M. Seattle. AI product search & recommendations for mid-market retailers. Stack: Elasticsearch, Python.',
    },
  ],
  hr: [
    {
      title: 'HireFlow — AI-Powered Recruiting Platform',
      url: 'https://hireflow.ai',
      snippet:
        '95 employees, Series A $16 M. SF. Reduces time-to-hire 50% via AI screening. CTO: Janet Zhou. Stack: React, FastAPI, GCP.',
    },
    {
      title: 'PeopleIQ — HR Analytics & Workforce Planning',
      url: 'https://peopleiq.com',
      snippet:
        '75 employees, Seed $10 M. Chicago. Predictive attrition models. Head of Sales: Brian Nguyen.',
    },
  ],

  manufacturing: [
    {
      title: 'Acumatica Manufacturing — Cloud ERP for Factories',
      url: 'https://acumatica.com/manufacturing',
      snippet:
        'Cloud ERP & MES for mid-market manufacturers. 500 employees, Series C $100 M. Bellevue WA. VP Operations: Mark Torrence. Stack: .NET, Azure, SQL Server. Serves automotive, food & beverage, electronics OEMs.',
    },
    {
      title: 'MachineMetrics — Industrial IoT & OEE Platform',
      url: 'https://machinemetrics.com',
      snippet:
        '120 employees, Series B $25 M. Northampton MA. Real-time machine monitoring, OEE dashboards, downtime alerts. CTO: Bill Bither. Stack: Python, React, AWS. Integrates with Fanuc, Mazak, Haas CNC machines.',
    },
    {
      title: 'Plex Systems — Smart Manufacturing Platform',
      url: 'https://plex.com',
      snippet:
        '700 employees, acquired by Rockwell Automation. Troy MI. Cloud-native MES & ERP for automotive, aerospace, and food manufacturers. CEO: Bill Berutti. Stack: Azure, C#, SQL. 700+ factory deployments.',
    },
    {
      title: 'Tulip Interfaces — Factory App Platform',
      url: 'https://tulip.co',
      snippet:
        '200 employees, Series C $100 M. Somerville MA. No-code factory floor apps, digital work instructions, quality tracking. CEO: Natan Linder. Stack: Node.js, MongoDB, AWS. Used by Johnson & Johnson, Bosch.',
    },
    {
      title: 'Sight Machine — Manufacturing Analytics AI',
      url: 'https://sightmachine.com',
      snippet:
        '150 employees, Series C $55 M. San Francisco CA. AI-powered production analytics, defect detection, yield optimization. CTO: Jon Sobel. Stack: Python, Spark, GCP. Clients: Corning, Nissan, Treehouse Foods.',
    },
    {
      title: 'Parsable — Connected Worker Platform',
      url: 'https://parsable.com',
      snippet:
        '180 employees, Series D $60 M. San Francisco CA. Digital work instructions and safety checklists for plant workers. CEO: Lawrence Whittle. Stack: React Native, Node.js, AWS. Deployed in 150+ plants globally.',
    },
    {
      title: 'ProShop ERP — Manufacturing ERP & MES',
      url: 'https://proshoperp.com',
      snippet:
        '80 employees, bootstrapped. Bellingham WA. ERP + MES for precision manufacturers and machine shops. Founder: Kelcey McLeod. Stack: Python, PostgreSQL, React. 1,000+ job shop customers.',
    },
    {
      title: 'Augury — Machine Health & Predictive Maintenance',
      url: 'https://augury.com',
      snippet:
        '350 employees, Series E $180 M. New York NY. AI-driven predictive maintenance for pumps, motors, compressors. CEO: Saar Yoskovitz. Stack: Python, TensorFlow, AWS IoT. Clients: Heineken, Colgate-Palmolive.',
    },
    {
      title: 'Fictiv — Digital Manufacturing Network',
      url: 'https://fictiv.com',
      snippet:
        '200 employees, Series E $100 M. San Francisco CA. On-demand CNC machining & injection molding marketplace. CEO: Dave Evans. Stack: Python, Django, GCP. Serves aerospace, medical device, and industrial OEMs.',
    },
    {
      title: 'Drishti — AI Video Analytics for Assembly Lines',
      url: 'https://drishti.com',
      snippet:
        '100 employees, Series B $35 M. Mountain View CA. Computer vision for manual assembly quality & cycle time analysis. CTO: Prasad Akella. Stack: Python, TensorFlow, NVIDIA GPUs. Clients: Jabil, Flex, Aptiv.',
    },
    {
      title: 'Instrumental — AI-Powered Manufacturing Inspection',
      url: 'https://instrumental.com',
      snippet:
        '75 employees, Series B $20 M. Palo Alto CA. AI defect detection and root-cause analysis for electronics manufacturers. CEO: Anna-Katrina Shedletsky. Stack: Python, PyTorch, AWS. Used by Fortune 500 OEMs.',
    },
    {
      title: 'Amper Technologies — Factory Floor Intelligence',
      url: 'https://amper.xyz',
      snippet:
        '60 employees, Seed $10 M. Chicago IL. Plug-and-play machine monitoring for SMB manufacturers. CEO: Steve Daniels. Stack: Node.js, React, AWS IoT. Reduces unplanned downtime 30% on average.',
    },
  ],
};

function mockResults(query, n) {
  const q = query.toLowerCase();

  let pool;
  if (
    q.includes('manufactur') || q.includes('factory') || q.includes('factories') ||
    q.includes('plant') || q.includes('industrial') || q.includes('production') ||
    q.includes('automotive') || q.includes('aerospace') || q.includes('fmcg') ||
    q.includes('textile') || q.includes('chemical') || q.includes('pharma') ||
    q.includes('oee') || q.includes('mes') || q.includes('downtime') ||
    q.includes('assembly line') || q.includes('supply chain') || q.includes('iot') ||
    q.includes('predictive maintenance') || q.includes('quality control')
  ) {
    pool = MOCK_COMPANIES.manufacturing;
  } else if (q.includes('fintech') || q.includes('finance') || q.includes('payment')) {
    pool = MOCK_COMPANIES.fintech;
  } else if (q.includes('ecomm') || q.includes('retail') || q.includes('shop')) {
    pool = MOCK_COMPANIES.ecommerce;
  } else if (q.includes('hr') || q.includes('recruit') || q.includes('talent')) {
    pool = MOCK_COMPANIES.hr;
  } else {
    pool = MOCK_COMPANIES.saas; // default
  }

  // Shuffle slightly so repeated calls feel different
  const shuffled = [...pool].sort(() => Math.random() - 0.5);

  return {
    query,
    results: shuffled.slice(0, n),
    _demo: true,
    _note:
      'DEMO MODE — set TAVILY_API_KEY or BRAVE_SEARCH_API_KEY in .env for live web search.',
  };
}
