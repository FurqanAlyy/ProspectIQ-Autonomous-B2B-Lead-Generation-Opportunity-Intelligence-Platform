import Link from "next/link";

const features = [
  {
    number: "01",
    icon: "◎",
    title: "Research that follows the evidence.",
    text: "Define your ideal customer. The agent investigates missing criteria, chooses its next research action, and keeps a record of why.",
  },
  {
    number: "02",
    icon: "↗",
    title: "Spot a reason to start a conversation.",
    text: "Find signals in company research—from hiring to expansion. See the observed facts separately from potential opportunities.",
  },
  {
    number: "03",
    icon: "✳",
    title: "Make your first message matter.",
    text: "Prepare email and LinkedIn drafts grounded in company-specific observations, with source references you can review.",
  },
];

const sampleCriteria = [
  {
    label: "Industry · B2B logistics software",
    status: "Supported",
    quote:
      "“Built for regional freight brokers and third-party logistics teams automating dispatch.”",
    source: "northstarfreight.example/platform",
  },
  {
    label: "Geography · Serves UK & Ireland",
    status: "Supported",
    quote:
      "“Supporting distribution hubs across Manchester, Birmingham, and Dublin.”",
    source: "northstarfreight.example/about",
  },
  {
    label: "Exclusion · Consumer marketplace",
    status: "Clear",
    quote: "No consumer marketplace indicators found across researched pages.",
    source: "Verified against 2 sources",
  },
];

const guardrails = [
  {
    tag: "EXACT PROVENANCE",
    title: "Quoted verbatim, never paraphrased",
    text: "Every supported criterion and signal must match an exact excerpt inside a saved Olostep page from that company's domain.",
  },
  {
    tag: "HONEST GAPS",
    title: "Unknown stays unknown",
    text: "When public pages do not confirm headquarters, service area, or criteria, ProspectIQ flags the gap for review instead of guessing.",
  },
  {
    tag: "BOUNDED BUDGETS",
    title: "Predictable scope on every run",
    text: "Runs research up to five companies with strict search, scrape, and model caps—preserving partial results if a provider fails.",
  },
  {
    tag: "PRIVATE BY DEFAULT",
    title: "Your workspace, your outreach",
    text: "Research stays isolated to your account. Nothing is synced to a CRM or sent automatically without your review.",
  },
];

const faqs = [
  {
    question: "Where does ProspectIQ find company information?",
    answer:
      "ProspectIQ uses Olostep live web search and page scraping to discover companies and inspect their public websites in real time—never stale static lists.",
  },
  {
    question: "Does a high fit score guarantee buying intent?",
    answer:
      "No. Fit scores reflect how clearly a company's public pages support your ICP criteria and how completely those criteria were covered—not purchase intent.",
  },
  {
    question: "How does the follow-up research agent decide what to check?",
    answer:
      "After initial pages are assessed, the planner prioritizes unresolved required criteria, inspects unseen relevant pages on the same domain, or runs one targeted follow-up search within budget.",
  },
  {
    question: "Does ProspectIQ send emails or LinkedIn messages for me?",
    answer:
      "No. ProspectIQ composes grounded email and LinkedIn drafts for qualified matches with verified citations so you can review, edit, and send them yourself.",
  },
];

export default function Home() {
  return (
    <main className="landing">
      <section className="hero-section">
        <div className="hero-copy">
          <div className="launch-pill">
            <span className="dot" /> THE B2B RESEARCH WORKSPACE
          </div>
          <h1>
            Find the fit.
            <br />
            See the evidence.
            <br />
            <em>Start the conversation.</em>
          </h1>
          <p>
            Turn your ideal customer profile into a researched shortlist,
            opportunity signals, and a thoughtful first message.
          </p>
          <div className="hero-actions">
            <Link href="/signup" className="primary-button hero-cta">
              Build your shortlist <span aria-hidden="true">↗</span>
            </Link>
            <Link href="/login" className="secondary-button">
              Log in <span aria-hidden="true">→</span>
            </Link>
          </div>
          <div className="hero-caption">
            <span className="check-small">✓</span> Live research. Visible
            sources. Drafts you control.
          </div>
        </div>
        <div
          className="hero-visual"
          aria-label="Illustration of the research workflow"
        >
          <div className="visual-top">
            <span className="mini-brand">↗</span>
            <span>From profile to possibility</span>
            <span className="preview-label">WORKFLOW PREVIEW</span>
          </div>
          <div className="preview-profile">
            <div className="eyebrow">YOUR IDEAL CUSTOMER</div>
            <div className="preview-tags">
              <span>Industry</span>
              <span>Location</span>
              <span>Must-haves</span>
            </div>
          </div>
          <div className="flow-connector" aria-hidden="true">
            ↓
          </div>
          <div className="preview-research">
            <div className="preview-icon">◎</div>
            <div>
              <strong>Autonomous research</strong>
              <p>Discover · investigate · qualify</p>
            </div>
            <span className="mini-badge">Olostep</span>
          </div>
          <div className="preview-evidence">
            <div className="preview-card-title">
              <span>Evidence behind the fit</span>
              <span className="source-dot" />
            </div>
            <div className="evidence-line">
              <span>Company criteria</span>
              <span className="preview-check">✓</span>
            </div>
            <div className="evidence-line">
              <span>Source references</span>
              <span className="preview-check">↗</span>
            </div>
            <div className="evidence-line">
              <span>Gaps & uncertainty</span>
              <span className="preview-question">?</span>
            </div>
          </div>
          <div className="preview-output">
            <div>
              <span>↗</span>
              <strong>Opportunity signals</strong>
              <small>Facts, then possibilities</small>
            </div>
            <div>
              <span>✳</span>
              <strong>Personalized outreach</strong>
              <small>Ready for your review</small>
            </div>
          </div>
          <div className="visual-bottom">
            Every good conversation starts with understanding.
          </div>
        </div>
      </section>

      <div className="principles-strip">
        <span>BUILT FOR THOUGHTFUL B2B PROSPECTING</span>
        <strong>Live web data</strong>
        <span className="strip-dot">·</span>
        <strong>Evidence-backed fit</strong>
        <span className="strip-dot">·</span>
        <strong>Human-reviewed outreach</strong>
      </div>

      <section className="features-section" id="features">
        <div className="section-intro">
          <div className="eyebrow">CONTEXT BEFORE CONTACT</div>
          <h2>
            More than a list.
            <br />
            <span>A reason to reach out.</span>
          </h2>
          <p>
            Bring discovery, investigation, and your next action into one
            focused workspace.
          </p>
        </div>
        <div className="feature-grid">
          {features.map((f) => (
            <article className="feature-card" key={f.number}>
              <div className="feature-top">
                <span className="feature-symbol">{f.icon}</span>
                <span>{f.number}</span>
              </div>
              <h3>{f.title}</h3>
              <p>{f.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="dossier-section" id="sample-dossier">
        <div className="section-intro">
          <div className="eyebrow">WHAT YOU RECEIVE</div>
          <h2>
            Every lead, backed by
            <br />
            <span>a transparent dossier.</span>
          </h2>
          <p>
            Inspect exact citations, follow-up planner choices, opportunity
            observations, and grounded drafts side by side.
          </p>
        </div>
        <div
          className="dossier-frame"
          aria-label="Illustrative example of a company research dossier"
        >
          <div className="dossier-header">
            <div className="dossier-company">
              <span className="dossier-badge">ILLUSTRATIVE EXAMPLE</span>
              <h3>Northstar Freight Systems</h3>
              <p>northstarfreight.example · 2 verified Olostep pages</p>
            </div>
            <div className="dossier-score">
              <span className="score-pill">Match · 92 fit</span>
              <small>100% criteria covered</small>
            </div>
          </div>
          <div className="dossier-grid">
            <div className="dossier-panel">
              <div className="panel-label">CRITERION EVIDENCE</div>
              <ul className="dossier-criteria">
                {sampleCriteria.map((item) => (
                  <li key={item.label}>
                    <div className="criterion-top">
                      <strong>{item.label}</strong>
                      <span className="criterion-status">{item.status}</span>
                    </div>
                    <p className="criterion-quote">{item.quote}</p>
                    <span className="criterion-source">{item.source}</span>
                  </li>
                ))}
              </ul>
              <div className="planner-note">
                <span>Planner log</span>
                <p>
                  Checked <code>/about</code> for service coverage → all
                  required criteria resolved → stopped.
                </p>
              </div>
            </div>
            <div className="dossier-side">
              <div className="dossier-panel">
                <div className="panel-label">OPPORTUNITY SIGNAL</div>
                <div className="signal-box">
                  <span className="signal-tag">EXPANSION · OBSERVED FACT</span>
                  <p className="signal-quote">
                    “Opening a new Midlands fulfillment coordination desk in Q1
                    to handle growing regional carrier volume.”
                  </p>
                  <div className="signal-hypothesis">
                    <strong>Conditional angle</strong>
                    <p>
                      New regional dispatch volume may increase onboarding and
                      coordination overhead—worth exploring in outreach.
                    </p>
                  </div>
                </div>
              </div>
              <div className="dossier-panel dossier-draft">
                <div className="panel-label">GROUNDED OUTREACH DRAFT</div>
                <div className="draft-subject">
                  Subject: Following your company update —
                  northstarfreight.example
                </div>
                <p className="draft-preview">
                  “Hello — your website mentions opening a new Midlands
                  fulfillment coordination desk in Q1. Would you be open to a
                  short conversation about whether our workflow tooling could be
                  useful to your team?”
                </p>
                <span className="draft-footnote">
                  Draft only · Grounded in verified source · You decide when to
                  send
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="how-section" id="how-it-works">
        <div className="how-heading">
          <span className="eyebrow">A SIMPLE PATH TO YOUR NEXT CUSTOMER</span>
          <h2>
            You set the direction.
            <br />
            The agent does the research.
          </h2>
          <Link href="/signup" className="text-link">
            Create your workspace ↗
          </Link>
        </div>
        <ol className="how-list">
          {[
            {
              title: "Define your ideal customer",
              text: "Tell us what you offer and which businesses you want to reach. Set must-haves, preferences, and exclusions.",
            },
            {
              title: "Let the agent investigate",
              text: "Olostep finds and researches company websites. The agent follows evidence gaps within a bounded research budget.",
            },
            {
              title: "Review, then make your move",
              text: "Compare fit, inspect sources, explore potential opportunities, and prepare a message. You decide what happens next.",
            },
          ].map((s, i) => (
            <li key={s.title}>
              <span className="how-number">0{i + 1}</span>
              <div>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="guardrails-section" id="guardrails">
        <div className="guardrails-lead">
          <span className="eyebrow">BUILT FOR TRUST</span>
          <h2>
            Strict evidence rules.
            <br />
            <em>Zero invented claims.</em>
          </h2>
          <p>
            Most tools blur the line between a real website fact and an AI
            guess. ProspectIQ keeps verified excerpts, missing evidence, and
            conditional sales hypotheses clearly separated.
          </p>
          <div className="guardrails-metrics">
            <div>
              <strong>1–5</strong>
              <span>Companies per run</span>
            </div>
            <div>
              <strong>100%</strong>
              <span>Excerpt-checked claims</span>
            </div>
            <div>
              <strong>0</strong>
              <span>Auto-sent messages</span>
            </div>
          </div>
        </div>
        <div className="guardrails-grid">
          {guardrails.map((item) => (
            <article className="guardrail-card" key={item.tag}>
              <span className="guardrail-tag">{item.tag}</span>
              <h3>{item.title}</h3>
              <p>{item.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="faq-section" id="faq">
        <div className="faq-heading">
          <span className="eyebrow">COMMON QUESTIONS</span>
          <h2>Clarity before you start.</h2>
        </div>
        <div className="faq-grid">
          {faqs.map((item) => (
            <article className="faq-card" key={item.question}>
              <h3>{item.question}</h3>
              <p>{item.answer}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="landing-cta">
        <div>
          <span className="eyebrow">MAKE YOUR NEXT APPROACH INFORMED</span>
          <h2>
            Better research.
            <br />
            <em>More relevant conversations.</em>
          </h2>
        </div>
        <div>
          <Link href="/signup" className="primary-button">
            Create an account <span aria-hidden="true">↗</span>
          </Link>
          <p>
            Already have a workspace? <Link href="/login">Log in →</Link>
          </p>
        </div>
      </section>
    </main>
  );
}
