/*
 * Work Tracker landing page interactivity & animations.
 * Pure vanilla JS — zero dependencies, works on HTTP and file://.
 */
(function () {
  "use strict";

  var REPO = "nathanmota-dev/work-tracker";
  var RELEASES_URL = "https://github.com/" + REPO + "/releases/latest";
  var LANG_KEY = "wt-lp-lang";
  var RELEASE_KEY = "wt-lp-release";
  var RELEASE_TTL = 60 * 60 * 1000;

  function store(key, value) {
    try {
      if (value === undefined) return window.localStorage.getItem(key);
      window.localStorage.setItem(key, value);
    } catch (_) {
      return null;
    }
    return null;
  }

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function demo(name) { return $('[data-demo="' + name + '"]'); }
  function icon(name, extra) {
    return '<svg class="icon ' + (extra || "") + '" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  }
  function esc(val) {
    return String(val).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* ================================================================ i18n */

  var EN = {
    "meta.title": "Work Tracker: your job search workspace for Linux",
    "meta.description": "Work Tracker is an Electron desktop app for Linux that unifies LinkedIn discovery, deterministic ATS scoring, LaTeX tailored resumes, assisted Chrome portal autofill, application boards, recruiters, interviews and local ACP AI agents.",
    "skip": "Skip to content",
    "nav.label": "Main",
    "nav.flow": "Flow",
    "nav.features": "Features",
    "nav.details": "App UI",
    "nav.privacy": "Local-first",
    "nav.install": "Install",
    "nav.palette": "Navigate…",
    "nav.github": "Work Tracker on GitHub",
    "lang.label": "Language",
    "hero.available": "AppImage available for Linux x64",
    "hero.title": "Your entire job search <span class=\"dim\">in one local</span> <span class=\"grad\">workspace</span><em>.</em>",
    "hero.lead": "An Electron desktop app for Linux combining LinkedIn discovery, deterministic ATS match, LaTeX resumes tailored by local agents, assisted Chrome portal autofill, Kanban tracking, recruiters and interviews. Everything stays on your machine.",
    "hero.download": "Download Linux AppImage",
    "hero.explore": "Explore interactive screens",
    "hero.howto": "How to install",
    "hero.meta1": "Linux x64 · Electron + local SQLite",
    "hero.meta2": "ACP (OpenCode &amp; Claude Code) + MCP",
    "hero.meta3": "Open source (MIT) · ~/.work-tracker",
    "hero.hint": "Coded UI replica of the real app · click the sidebar",
    "hero.demoLabel": "Interactive preview of the Work Tracker desktop window",
    "hero.release": "Version",
    "hero.tabJobs": "Jobs",
    "hero.tabAgent": "ACP Agent",
    "app.search": "Search anything...",
    "mod.dashboard": "Dashboard",
    "mod.jobs": "Jobs",
    "mod.applications": "Applications",
    "mod.interviews": "Interviews &amp; Prep",
    "mod.contacts": "Contacts &amp; Outreach",
    "mod.resumes": "Resume Library",
    "mod.agent": "ACP Agent",
    "stats.screens": "integrated screens from discovery to offer",
    "stats.ats": "canonical tech terms in the deterministic ATS engine",
    "stats.zero": "cloud servers, accounts or telemetry",
    "stats.mit": "open source for Linux x64, with in-app updates",
    "flow.eyebrow": "Connected journey",
    "flow.title": "From LinkedIn discovery to final offer, without scattered spreadsheets",
    "flow.lead": "Every step feeds the next inside one local SQLite database. Local AI agents speed up research, scoring, LaTeX resumes and form filling — while review and final submission always stay with you.",
    "pipe.0.t": "Discovery",
    "pipe.0.s": "Search LinkedIn roles via MCP or add opportunities manually by URL.",
    "pipe.1.t": "Triage &amp; ATS",
    "pipe.1.s": "Instant ATS match, language/work-auth deal-breakers and batch ranking.",
    "pipe.2.t": "LaTeX Resume",
    "pipe.2.s": "Tailor your base resume in the job language and compile a verified PDF.",
    "pipe.3.t": "Portal Fill",
    "pipe.3.s": "Autofill external ATS portals in Chrome from reusable answers.",
    "pipe.4.t": "Board &amp; Prep",
    "pipe.4.s": "Kanban stages, follow-up drafts, recruiter outreach and interview prep.",
    "features.eyebrow": "All in one place",
    "features.title": "Built for engineers who run their job search like a pipeline",
    "features.lead": "Instead of juggling browser tabs, spreadsheets, PDF folders and ad-hoc prompts, every step has a dedicated screen backed by the same local history.",
    "f.dash.t": "Today Dashboard &amp; Funnel",
    "f.dash.d": "Prioritized daily actions (deadlines, follow-ups, pending submits, interviews) paired with your real conversion funnel and 8-week trend.",
    "f.jobs.t": "Discovery &amp; Shortlist",
    "f.jobs.d": "Search LinkedIn via MCP or add jobs manually with application deadlines, work-type filters and urgency badges.",
    "f.ats.t": "Zero-LLM ATS Score",
    "f.ats.d": "Instant deterministic keyword coverage across 115+ canonical terms weighted between must-haves and nice-to-haves, cached locally.",
    "f.gates.t": "Batch AI Triage &amp; Gates",
    "f.gates.d": "Scores shortlisted roles on Technical, Experience and Career Alignment while flagging language or work-auth deal-breakers.",
    "f.apply.t": "Apply &amp; LaTeX Studio",
    "f.apply.d": "Generates a job-language tailored resume via pdfLaTeX, compares Base vs Tailored PDFs side by side and versions every run.",
    "f.fill.t": "Assisted Portal Fill",
    "f.fill.d": "Opens the portal via Chrome MCP, fills fields from your saved answers and hands you a checklist to review and submit.",
    "f.resumes.t": "Reusable Resume Variants",
    "f.resumes.d": "Generate once per role &amp; stack (e.g. Back-End · Node/TS) or import PDFs, with live ATS score rings on every tile.",
    "f.board.t": "Kanban Board &amp; Follow-ups",
    "f.board.d": "Track configurable stages as a board or cards. Quiet applications (10+ days) trigger 60–120 word follow-up &amp; thank-you drafts.",
    "f.int.t": "Interviews &amp; Prep Cache",
    "f.int.d": "Weekly interview calendar plus 30-day cached company research with verified sources to prep each round faster.",
    "f.rec.t": "Recruiters &amp; Outreach",
    "f.rec.d": "Discover technical recruiters, edit 300-char connection notes, track company cooldowns and manage your InMail budget.",
    "f.prof.t": "Profile &amp; Reusable Answers",
    "f.prof.d": "Import your LinkedIn PDF export, JSON or any PDF resume. Work Tracker extracts structured data and autofills your answers catalog.",
    "f.acp.t": "ACP Agents + Local CLI",
    "f.acp.d": "Run OpenCode or Claude Code locally over ACP with explicit permission controls, live streaming and a full CLI.",
    "spot.eyebrow": "App screens in detail",
    "spot.title": "Inspect and test the real interface, built in code",
    "spot.lead": "Every preview below mirrors Work Tracker’s real dark UI and workflows. Click tabs, check off Today tasks, advance Kanban cards and run simulated agent streams.",
    "s1.title": "What needs you today — and whether your search is working",
    "s1.lead": "The dashboard combines urgency-grouped actions (deadlines, follow-ups, pending submissions and interviews) with your real conversion funnel and weekly reply trend.",
    "s1.p1": "Actions grouped into <strong>Due today</strong>, <strong>This week</strong> and <strong>When you can</strong>",
    "s1.p2": "4-stage outcome funnel with step-to-step conversion rates",
    "s1.p3": "Submitted applications vs. first replies across the last 8 weeks",
    "s1.note": "Try it: click the check button next to any action to complete it and update the counter.",
    "s2.title": "Batch triage with transparent ATS match and deal-breaker gates",
    "s2.lead": "Filter saved roles by true fit before spending effort. The ATS engine scores keyword coverage locally without LLM calls, while batch AI triage evaluates Technical, Experience and Career Alignment.",
    "s2.p1": "Sort by <strong>Best ATS match</strong>, <strong>Fit score</strong> or <strong>Deadline</strong>",
    "s2.p2": "<strong>Hide failed</strong> collapses roles that fail your language or work-auth deal-breakers",
    "s2.p3": "Multi-select checkboxes to queue batch preparation or ranking",
    "s2.note": "Try it: click any role to inspect ATS keywords or check boxes to open the batch bar.",
    "s3.title": "Tailored LaTeX resumes and portal autofill under your control",
    "s3.lead": "From posting text to confirmed submission in 4 clear steps. Generate a tailored PDF in the job language or pick a saved variant, inspect highlights and review filled fields in Chrome.",
    "s3.p1": "4-step workspace: <strong>Description → Resume → Fill → Submission</strong>",
    "s3.p2": "Local <code>pdflatex</code> compilation with page checks and ATS score comparison",
    "s3.p3": "The agent fills the form and pauses for review: you always click Submit",
    "s3.note": "Try it: switch steps in the stepper, toggle Base vs. Tailored PDF or trigger the agent run.",
    "s4.title": "Every process in configurable stages — with automatic follow-up nudges",
    "s4.lead": "Switch between Kanban board and Cards layout. Applications silent for 10+ days surface automatically with 60–120 word follow-up drafts grounded only in what you sent.",
    "s4.p1": "Clear origin tracking: agent-prepared or manually logged applications",
    "s4.p2": "Full stage history, attached PDF artifacts and interview notes",
    "s4.p3": "Ready-to-copy follow-up and post-interview thank-you drafts",
    "s4.note": "Try it: click “Advance →” on any card to move it across columns or open the follow-up draft.",
    "d1.title": "Weekly interview calendar &amp; cached company research",
    "d1.lead": "See upcoming rounds at a glance and open your interview prep pack with 30-day cached company notes and verified sources.",
    "d2.title": "Prioritized recruiters &amp; disciplined outreach",
    "d2.lead": "Find technical recruiters, edit connection invites within the 300-character cap, respect company cooldowns and track InMail credits.",
    "d3.title": "Generate once per stack, reuse for matching jobs",
    "d3.lead": "Keep your base resume alongside role/stack variants or imported PDFs. Each tile displays its ATS score ring and alerts when your profile changes.",
    "d4.title": "OpenCode or Claude Code running locally over ACP",
    "d4.lead": "Pick your preferred provider and model, watch live execution streams and approve sensitive tool actions inside isolated <code>~/.work-tracker</code> storage.",
    "priv.eyebrow": "Privacy &amp; Architecture",
    "priv.title": "Your career data stays on your computer",
    "priv.lead": "No mandatory account, no SaaS locking in your history and zero telemetry. Work Tracker runs a local Node.js + SQLite backend and only connects to integrations you enable.",
    "priv.c1t": "Local SQLite database",
    "priv.c1": "Jobs, resumes, generated PDFs, applications, interviews and reusable answers live in <code>~/.work-tracker/work-tracker.db</code> (WAL mode) with pre-migration backups.",
    "priv.c2t": "Isolated agent sessions",
    "priv.c2": "OpenCode, Claude Code credentials and Chrome sign-in profiles stay isolated in <code>~/.work-tracker/agents</code> and <code>browsers/</code> — never touching global terminal configs.",
    "priv.c3t": "Human-in-the-loop &amp; MIT",
    "priv.c3": "No blind auto-apply spam, no ads and no tracking. The entire codebase is open source under the MIT license on GitHub.",
    "inst.eyebrow": "Linux Installation",
    "inst.title": "Up and running on Linux in one minute",
    "inst.lead": "Work Tracker ships as a Linux x64 AppImage with one-click in-app updates. The commands below automatically reference the latest GitHub release.",
    "inst.tabAppImage": "AppImage (recommended)",
    "inst.tabDeps": "PDF &amp; ACP Agents",
    "inst.tabSource": "From source",
    "inst.ai1t": "Download the latest AppImage",
    "inst.file": "File",
    "inst.downloadAppImage": "Download AppImage",
    "inst.ai2t": "Make it executable in a writable folder",
    "inst.ai2": "Keeping the AppImage in a writable directory enables one-click updates in <strong>Settings → Updates</strong> without touching your data.",
    "inst.ai3t": "Ubuntu AppArmor blocking the sandbox?",
    "inst.ai3": "Common on Ubuntu 24.04+: pass <code>--no-sandbox</code> explicitly when AppArmor restricts unprivileged user namespaces.",
    "inst.dep1t": "Install LaTeX &amp; Poppler for PDF generation",
    "inst.dep1": "Provides <code>latexmk</code>, <code>pdflatex</code>, <code>pdfinfo</code>, <code>pdftotext</code> plus Roboto, titlesec, enumitem and fancyhdr.",
    "inst.dep2t": "Isolated OpenCode login (optional for custom providers)",
    "inst.dep2": "OpenCode works out of the box with its free models; run this once if you want to connect your own providers.",
    "inst.dep3t": "Isolated Claude Code login",
    "inst.dep3": "Agents do not reuse logins from your global terminal — credentials stay isolated inside <code>~/.work-tracker/agents/</code>.",
    "inst.src1t": "Clone and install dependencies (Node.js 24+)",
    "inst.src2t": "Start dev mode or build the AppImage",
    "inst.src2": "Default MCP servers (LinkedIn &amp; Chrome DevTools) are automatically installed by the backend into <code>~/.work-tracker/tools</code>.",
    "inst.reqT": "Requirements",
    "inst.req1": "Linux x64 (Ubuntu, Debian and derivatives) with FUSE (<code>libfuse2</code> / <code>libfuse2t64</code>) for AppImage.",
    "inst.req2": "Optional for PDFs: <code>latexmk</code>, <code>pdflatex</code> and Poppler (<code>pdfinfo</code>, <code>pdftotext</code>).",
    "inst.req3": "Optional for AI agents: OpenCode or Claude Code installed locally.",
    "inst.req4": "Current official release targets Linux x64 (no official Windows/macOS package yet).",
    "inst.updT": "Automatic updates",
    "inst.upd": "The AppImage checks for new releases every 12 hours. In <strong>Settings → Updates</strong> you can download and restart with one click while keeping <code>~/.work-tracker</code> untouched.",
    "inst.guideT": "Development &amp; .desktop menu guide",
    "inst.guide": "Learn how to register Work Tracker in your Linux app launcher, use the standalone CLI and verify tools with <code>work-tracker doctor</code>.",
    "inst.copy": "Copy command",
    "cta.title": "Ready to take control of <span class=\"dim\">your next role?</span>",
    "cta.lead": "Free, open source (MIT), 100% local and built for Linux.",
    "cta.repo": "View on GitHub",
    "footer.tagline": "Desktop app for Linux uniting job discovery, tailored LaTeX resumes, assisted portal autofill, recruiters and interviews.",
    "footer.label": "Footer",
    "footer.product": "Product",
    "footer.project": "Project",
    "footer.docs": "Documentation",
    "footer.source": "Source code",
    "footer.releases": "Releases",
    "footer.issues": "Report an issue",
    "footer.dev": "Linux &amp; CLI Guide",
    "footer.license": "MIT license",
    "footer.top": "Back to top"
  };

  var PT = {};
  var lang = store(LANG_KEY) === "en" ? "en" : "pt";

  function capturePortuguese() {
    PT["meta.title"] = document.title;
    var desc = $('meta[name="description"]');
    if (desc) PT["meta.description"] = desc.getAttribute("content") || "";
    $all("[data-i18n]").forEach(function (el) {
      PT[el.getAttribute("data-i18n")] = el.innerHTML;
    });
    $all("[data-i18n-attr]").forEach(function (el) {
      el.getAttribute("data-i18n-attr").split(",").forEach(function (pair) {
        var parts = pair.split(":");
        if (parts.length === 2) PT[parts[1].trim()] = el.getAttribute(parts[0].trim()) || "";
      });
    });
  }

  function applyLang(next) {
    lang = next === "en" ? "en" : "pt";
    store(LANG_KEY, lang);
    document.documentElement.lang = lang === "en" ? "en" : "pt-BR";
    var dict = lang === "en" ? EN : PT;
    if (dict["meta.title"]) document.title = dict["meta.title"];
    var desc = $('meta[name="description"]');
    if (desc && dict["meta.description"]) desc.setAttribute("content", dict["meta.description"]);

    $all("[data-i18n]").forEach(function (el) {
      var k = el.getAttribute("data-i18n");
      if (dict[k] !== undefined) el.innerHTML = dict[k];
    });
    $all("[data-i18n-attr]").forEach(function (el) {
      el.getAttribute("data-i18n-attr").split(",").forEach(function (pair) {
        var parts = pair.split(":");
        if (parts.length === 2) {
          var k = parts[1].trim();
          if (dict[k] !== undefined) el.setAttribute(parts[0].trim(), dict[k]);
        }
      });
    });
    $all("[data-set-lang]").forEach(function (btn) {
      btn.setAttribute("aria-pressed", String(btn.getAttribute("data-set-lang") === lang));
    });
    renderAllDemos();
  }

  /* ================================================================ DATA */

  var DATA = {
    pt: {
      pipeline: [
        {
          title: "Descoberta no LinkedIn ou cadastro direto por URL",
          desc: "Pesquise vagas no LinkedIn pelo MCP integrado ou salve oportunidades externas manualmente com prazo de inscrição, salário e descrição completa. O backend busca descrições pendentes em segundo plano sem travar a interface.",
          chips: ["LinkedIn MCP", "Deduplicação automática", "Prazo de inscrição (YYYY-MM-DD)"],
          cmd: "work-tracker job save --company \"Linear\" --title \"Staff Full-Stack Engineer\" --deadline 2026-12-18",
          out: "✓ Vaga #42 salva · ATS calculado em 8ms (Strong match: 89%)"
        },
        {
          title: "Triagem inteligente + motor ATS determinístico (0 tokens)",
          desc: "Antes mesmo de acionar o agente, o motor ATS analisa 115+ termos técnicos ponderando requisitos obrigatórios (peso 3) e diferenciais (peso 1). Em seguida, a triagem IA em lote avalia Technical, Experience e Career Alignment e bloqueia deal-breakers.",
          chips: ["115+ termos canônicos", "Portões de idioma/visto", "Ranking em lote"],
          cmd: "work-tracker ranking candidates --limit 10",
          out: "✓ 8 elegíveis · 2 reprovadas em Deal-breakers (fuso/idioma) · Strong Fit: 4"
        },
        {
          title: "Currículo LaTeX adaptado no idioma da vaga",
          desc: "O agente ACP lê seu perfil estruturado e experiências salvas, adapta o LaTeX sem inventar fatos, compila com pdflatex e valida página única e texto extraível via Poppler. Currículos aprovados viram variantes reutilizáveis.",
          chips: ["pdfLaTeX local", "Comparação Base vs. Adaptado", "Variantes por stack"],
          cmd: "work-tracker ats score --job-id 42",
          out: "✓ Base: 64% (Partial) → Tailored PDF: 92% (Strong match · 1 página validada)"
        },
        {
          title: "Preenchimento assistido no Chrome — você revisa e envia",
          desc: "O Chrome DevTools MCP abre o portal (Greenhouse, Lever, Ashby ou genérico), preenche campos com suas respostas reutilizáveis e anexa o PDF escolhido. Nada é enviado automaticamente: você confere o checklist e clica em Enviar.",
          chips: ["Chrome DevTools MCP", "Respostas reutilizáveis", "Revisão humana obrigatória"],
          cmd: "work-tracker detect-portal --url https://boards.greenhouse.io/acme/jobs/7182",
          out: "✓ Portal Greenhouse detectado · 14/15 campos preenchidos · 1 pergunta aguarda sua revisão"
        },
        {
          title: "Quadro Kanban, follow-ups, recrutadores e entrevistas",
          desc: "Confirmar o envio coloca a candidatura direto no quadro. Processos parados há 10+ dias ganham rascunho de follow-up; entrevistas aparecem no calendário com pesquisa de empresa em cache de 30 dias.",
          chips: ["Etapas configuráveis", "Follow-up 10+ dias", "Cache de pesquisa 30d"],
          cmd: "work-tracker company-research get --company \"Stripe\"",
          out: "✓ Cache fresco (4 dias) · 4 fontes verificadas · 6 perguntas técnicas prontas"
        }
      ],
      todayActions: [
        { id: "a1", group: "today", icon: "calendar-clock", title: "Revisar prep: System Design · Stripe", sub: "Entrevista hoje às 15:00 · dossiê em cache há 4 dias", cta: "Abrir prep" },
        { id: "a2", group: "today", icon: "clipboard-check", title: "Confirmar envio no portal · Vercel", sub: "14/14 campos preenchidos no Chrome · PDF adaptado 92%", cta: "Revisar" },
        { id: "a3", group: "week", icon: "mail", title: "Follow-up pendente (11 dias) · Datadog", sub: "Rascunho de 84 palavras pronto para copiar", cta: "Rascunho" },
        { id: "a4", group: "later", icon: "users", title: "Conectar com 2 recrutadores · Linear", sub: "Notas abaixo de 300 caracteres aguardando aprovação", cta: "Contatos" }
      ],
      groups: { today: "Due today", week: "This week", later: "When you can" },
      doneOf: function (d, t) { return d + " de " + t + " concluídas"; },
      funnelTitle: "As candidaturas viram entrevistas?",
      funnelSteps: [
        { label: "Enviadas", val: 24, rate: null, hint: "Últimos 30 dias" },
        { label: "Respostas", val: 10, rate: "42%", hint: "1º retorno real" },
        { label: "Entrevistas", val: 6, rate: "60%", hint: "Rodadas técnicas" },
        { label: "Ofertas", val: 2, rate: "33%", hint: "Em negociação" }
      ],
      facts: [
        { k: "Taxa de resposta", v: "41.7%", d: "+9% vs. mês anterior" },
        { k: "Tempo médio de retorno", v: "5.4 dias", d: "Mediana das respostas" },
        { k: "Processos ativos", v: "9", d: "3 entrevistas esta semana" }
      ],
      jobs: [
        {
          id: "j1", tab: "shortlist", company: "Stripe", initials: "ST", title: "Senior Full-Stack Engineer, Billing",
          loc: "Remoto · LATAM", ats: 91, fit: 88, tone: "good", gate: "pass", deadline: "Vence em 3d", deadlineTone: "warn",
          bestResume: "Full-Stack · TypeScript, React, Node",
          covered: ["TypeScript", "React", "Node.js", "PostgreSQL", "GraphQL", "CI/CD", "AWS"],
          missing: ["Ruby", "Terraform"]
        },
        {
          id: "j2", tab: "new", company: "Vercel", initials: "VC", title: "Staff Frontend Platform Engineer",
          loc: "Remoto · Global", ats: 86, fit: 84, tone: "good", gate: "pass", deadline: "Vence em 6d", deadlineTone: "muted",
          bestResume: "Front-End · React, Next.js, Vite",
          covered: ["TypeScript", "React", "Next.js", "Vite", "Tailwind CSS", "Edge"],
          missing: ["Rust"]
        },
        {
          id: "j3", tab: "new", company: "Datadog", initials: "DD", title: "Senior Backend Engineer, Telemetry",
          loc: "Híbrido · São Paulo", ats: 64, fit: 71, tone: "warn", gate: "pass", deadline: "", deadlineTone: "",
          bestResume: "Back-End · Node.js, Go, Postgres",
          covered: ["Go", "Docker", "Kubernetes", "PostgreSQL"],
          missing: ["Kafka", "gRPC", "ClickHouse"]
        },
        {
          id: "j4", tab: "new", company: "EuroBank AG", initials: "EB", title: "Principal Java Architect",
          loc: "Berlim · Presencial", ats: 42, fit: 36, tone: "bad", gate: "fail", deadline: "", deadlineTone: "",
          gateReason: "Exige alemão C1 + residência UE",
          bestResume: "Currículo Base",
          covered: ["SQL", "Docker", "AWS"],
          missing: ["Java", "Spring Boot", "Oracle DB", "German C1"]
        }
      ],
      applySteps: [
        { key: "description", label: "Descrição", sub: "Limpa e validada", state: "done" },
        { key: "resume", label: "Currículo", sub: "LaTeX PDF · 92%", state: "current" },
        { key: "fill", label: "Preenchimento", sub: "Chrome MCP · 14/15", state: "upcoming" },
        { key: "submission", label: "Envio", sub: "Confirmação manual", state: "upcoming" }
      ],
      boardCols: [
        { id: "applied", name: "Applied" },
        { id: "recruiter", name: "Recruiter" },
        { id: "technical", name: "Technical" },
        { id: "offer", name: "Offer" }
      ],
      boardCards: [
        { id: "c1", col: "applied", company: "Datadog", role: "Senior Backend", origin: "Agent", score: 82, quiet: true },
        { id: "c2", col: "applied", company: "Linear", role: "Product Engineer", origin: "Agent", score: 89, quiet: false },
        { id: "c3", col: "recruiter", company: "Vercel", role: "Staff Frontend", origin: "Agent", score: 92, quiet: false },
        { id: "c4", col: "technical", company: "Stripe", role: "Senior Full-Stack", origin: "Agent", score: 91, quiet: false },
        { id: "c5", col: "offer", company: "Nubank", role: "Lead Engineer", origin: "Manual", score: 85, quiet: false }
      ],
      followupDraft: "Olá Marina, tudo bem? Enviei minha candidatura para Senior Backend Engineer na Datadog há 11 dias com foco em observabilidade distribuída em Go e Kubernetes. Continuo bastante animado com o time de Telemetry e fico à disposição para conversarmos sobre os próximos passos. Abraço!",
      interviews: [
        { id: "i1", day: 0, dayLabel: "Seg 08", time: "11:00", company: "Vercel", stage: "Recruiter screen", cls: "ev-blue", cacheAge: "2 dias", sources: 4, topics: ["Arquitetura de build & DX", "Experiência com Vite/Turbopack", "Alinhamento de escopo Staff"] },
        { id: "i2", day: 2, dayLabel: "Qua 10", time: "15:00", company: "Stripe", stage: "System Design", cls: "ev-purple", cacheAge: "4 dias", sources: 5, topics: ["Idempotência em webhooks de billing", "Consistência eventual & ledger", "Trade-offs de latência global"] },
        { id: "i3", day: 3, dayLabel: "Qui 11", time: "10:30", company: "Stripe", stage: "Pair coding", cls: "ev-green", cacheAge: "4 dias", sources: 5, topics: ["Modelagem TypeScript estrita", "Testes unitários e edge cases", "Refatoração incremental"] },
        { id: "i4", day: 4, dayLabel: "Sex 12", time: "16:00", company: "Nubank", stage: "Offer chat", cls: "ev-orange", cacheAge: "1 dia", sources: 3, topics: ["Pacote total & equity", "Expectativa dos primeiros 90 dias", "Data de início"] }
      ],
      recruiters: [
        { id: "r1", initials: "MC", name: "Marina Costa", role: "Staff Technical Recruiter · Stripe", mutuals: "12 em comum", badge: "Just added", note: "Oi Marina! Vi que você lidera o hiring de Billing na Stripe. Acabei de me candidatar para Senior Full-Stack com 7+ anos em TypeScript, Node e sistemas de pagamento — adoraria conectar." },
        { id: "r2", initials: "RL", name: "Rafael Lima", role: "Engineering Talent · Vercel", mutuals: "8 em comum", badge: "Prioridade alta", note: "Olá Rafael! Acompanho o trabalho da Vercel em developer tooling e apliquei para Staff Frontend Platform. Tenho experiência profunda com Vite, Electron e performance web. Vamos conectar?" }
      ],
      resumes: [
        { id: "rv0", name: "Currículo Base", role: "base", roleLabel: "Gerado do Profile", stacks: ["LaTeX", "Auto-sync"], score: null },
        { id: "rv1", name: "Full-Stack · TS & React", role: "fullstack", roleLabel: "Full-Stack", stacks: ["TypeScript", "React", "Node.js"], score: 91 },
        { id: "rv2", name: "Back-End · Node & Go", role: "backend", roleLabel: "Back-End", stacks: ["Node.js", "Go", "PostgreSQL"], score: 84 },
        { id: "rv3", name: "Platform · Electron & CLI", role: "platform", roleLabel: "Platform", stacks: ["Electron", "SQLite", "Linux"], score: 78 }
      ],
      skills: {
        "job-ranking": [
          "→ work-tracker ranking candidates --limit 5",
          "✓ 5 vagas carregadas (descrições sanitizadas)",
          "• Pontuando Stripe · Billing: Tech 92 · Exp 86 · Align 87",
          "✓ work-tracker ranking save --job-id 42 (Strong Fit · 88)"
        ],
        "resume-tailor": [
          "→ Lendo profile.json + 14 experiências verificadas",
          "• Mapeando 9 keywords obrigatórias da vaga Stripe",
          "• Compilando artifacts/applications/42/resume.tex via pdflatex",
          "✓ PDF validado: 1 página · ATS subiu de 64% para 92%"
        ],
        "portal-fill": [
          "→ Chrome DevTools MCP conectado (perfil ~/.work-tracker/browsers)",
          "• Preenchendo 14 campos de Answers (identidade, links, visto)",
          "• Upload: stripe-senior-fullstack-tailored.pdf",
          "⏸ Pausado para revisão humana — clique em Enviar no navegador"
        ],
        "interview-prep": [
          "→ work-tracker company-research get --company Stripe",
          "✓ Cache válido (4 dias · 5 fontes verificadas)",
          "• Gerando roteiro de System Design + perguntas para o painel",
          "✓ Pacote salvo em Interview prep"
        ]
      }
    },
    en: {
      pipeline: [
        {
          title: "LinkedIn discovery or direct URL import",
          desc: "Search LinkedIn roles through the built-in MCP server or log external roles manually with deadlines, compensation and full job text. Missing descriptions are fetched in the background without blocking the UI.",
          chips: ["LinkedIn MCP", "Automatic deduplication", "Deadlines (YYYY-MM-DD)"],
          cmd: "work-tracker job save --company \"Linear\" --title \"Staff Full-Stack Engineer\" --deadline 2026-12-18",
          out: "✓ Job #42 saved · ATS scored in 8ms (Strong match: 89%)"
        },
        {
          title: "Batch AI triage + zero-LLM deterministic ATS match",
          desc: "Before spending a single token, the ATS engine scores 115+ canonical tech terms weighted between must-haves (3x) and nice-to-haves (1x). Batch AI triage then scores Technical, Experience and Career Alignment while enforcing deal-breaker gates.",
          chips: ["115+ canonical terms", "Language/work-auth gates", "Batch ranking"],
          cmd: "work-tracker ranking candidates --limit 10",
          out: "✓ 8 eligible · 2 failed Deal-breakers (language/auth) · Strong Fit: 4"
        },
        {
          title: "Job-language LaTeX resume compiled & verified locally",
          desc: "Your ACP agent reads your structured profile and experience bank, adapts LaTeX truthfully, compiles via pdflatex and checks page count and extractable text with Poppler. Approved resumes become reusable variants.",
          chips: ["Local pdfLaTeX", "Base vs Tailored diff", "Stack variants"],
          cmd: "work-tracker ats score --job-id 42",
          out: "✓ Base: 64% (Partial) → Tailored PDF: 92% (Strong match · 1 page verified)"
        },
        {
          title: "Assisted Chrome portal fill — you review and submit",
          desc: "Chrome DevTools MCP opens the portal (Greenhouse, Lever, Ashby or generic), fills fields from your reusable answers catalog and attaches the chosen PDF. Nothing is ever blind-submitted: you review and click Submit.",
          chips: ["Chrome DevTools MCP", "Reusable answers", "Mandatory human review"],
          cmd: "work-tracker detect-portal --url https://boards.greenhouse.io/acme/jobs/7182",
          out: "✓ Greenhouse portal detected · 14/15 fields filled · 1 question awaits your review"
        },
        {
          title: "Kanban board, follow-up drafts, recruiters & interviews",
          desc: "Confirming submission places the application directly onto your board. Processes quiet for 10+ days surface follow-up drafts; scheduled interviews appear on your calendar with 30-day cached company research.",
          chips: ["Configurable stages", "10+ day follow-ups", "30d research cache"],
          cmd: "work-tracker company-research get --company \"Stripe\"",
          out: "✓ Fresh cache (4 days) · 4 verified sources · 6 technical prompts ready"
        }
      ],
      todayActions: [
        { id: "a1", group: "today", icon: "calendar-clock", title: "Review prep: System Design · Stripe", sub: "Interview today at 15:00 · research cached 4 days ago", cta: "Open prep" },
        { id: "a2", group: "today", icon: "clipboard-check", title: "Confirm portal submit · Vercel", sub: "14/14 Chrome fields filled · Tailored PDF 92%", cta: "Review" },
        { id: "a3", group: "week", icon: "mail", title: "Follow-up due (11 days quiet) · Datadog", sub: "84-word draft ready to copy and send", cta: "Draft" },
        { id: "a4", group: "later", icon: "users", title: "Connect with 2 recruiters · Linear", sub: "Under-300-char notes waiting for your approval", cta: "Contacts" }
      ],
      groups: { today: "Due today", week: "This week", later: "When you can" },
      doneOf: function (d, t) { return d + " of " + t + " done"; },
      funnelTitle: "Are applications turning into interviews?",
      funnelSteps: [
        { label: "Submitted", val: 24, rate: null, hint: "Last 30 days" },
        { label: "Replied", val: 10, rate: "42%", hint: "First human reply" },
        { label: "Interviewing", val: 6, rate: "60%", hint: "Technical rounds" },
        { label: "Offers", val: 2, rate: "33%", hint: "In negotiation" }
      ],
      facts: [
        { k: "Reply rate", v: "41.7%", d: "+9% vs. prior month" },
        { k: "Avg days to reply", v: "5.4 days", d: "Median across replies" },
        { k: "Active processes", v: "9", d: "3 interviews this week" }
      ],
      jobs: [
        {
          id: "j1", tab: "shortlist", company: "Stripe", initials: "ST", title: "Senior Full-Stack Engineer, Billing",
          loc: "Remote · LATAM", ats: 91, fit: 88, tone: "good", gate: "pass", deadline: "Due in 3d", deadlineTone: "warn",
          bestResume: "Full-Stack · TypeScript, React, Node",
          covered: ["TypeScript", "React", "Node.js", "PostgreSQL", "GraphQL", "CI/CD", "AWS"],
          missing: ["Ruby", "Terraform"]
        },
        {
          id: "j2", tab: "new", company: "Vercel", initials: "VC", title: "Staff Frontend Platform Engineer",
          loc: "Remote · Global", ats: 86, fit: 84, tone: "good", gate: "pass", deadline: "Due in 6d", deadlineTone: "muted",
          bestResume: "Front-End · React, Next.js, Vite",
          covered: ["TypeScript", "React", "Next.js", "Vite", "Tailwind CSS", "Edge"],
          missing: ["Rust"]
        },
        {
          id: "j3", tab: "new", company: "Datadog", initials: "DD", title: "Senior Backend Engineer, Telemetry",
          loc: "Hybrid · São Paulo", ats: 64, fit: 71, tone: "warn", gate: "pass", deadline: "", deadlineTone: "",
          bestResume: "Back-End · Node.js, Go, Postgres",
          covered: ["Go", "Docker", "Kubernetes", "PostgreSQL"],
          missing: ["Kafka", "gRPC", "ClickHouse"]
        },
        {
          id: "j4", tab: "new", company: "EuroBank AG", initials: "EB", title: "Principal Java Architect",
          loc: "Berlin · On-site", ats: 42, fit: 36, tone: "bad", gate: "fail", deadline: "", deadlineTone: "",
          gateReason: "Requires German C1 + EU residency",
          bestResume: "Base Resume",
          covered: ["SQL", "Docker", "AWS"],
          missing: ["Java", "Spring Boot", "Oracle DB", "German C1"]
        }
      ],
      applySteps: [
        { key: "description", label: "Description", sub: "Cleaned & verified", state: "done" },
        { key: "resume", label: "Resume", sub: "LaTeX PDF · 92%", state: "current" },
        { key: "fill", label: "Portal fill", sub: "Chrome MCP · 14/15", state: "upcoming" },
        { key: "submission", label: "Submission", sub: "Manual confirm", state: "upcoming" }
      ],
      boardCols: [
        { id: "applied", name: "Applied" },
        { id: "recruiter", name: "Recruiter" },
        { id: "technical", name: "Technical" },
        { id: "offer", name: "Offer" }
      ],
      boardCards: [
        { id: "c1", col: "applied", company: "Datadog", role: "Senior Backend", origin: "Agent", score: 82, quiet: true },
        { id: "c2", col: "applied", company: "Linear", role: "Product Engineer", origin: "Agent", score: 89, quiet: false },
        { id: "c3", col: "recruiter", company: "Vercel", role: "Staff Frontend", origin: "Agent", score: 92, quiet: false },
        { id: "c4", col: "technical", company: "Stripe", role: "Senior Full-Stack", origin: "Agent", score: 91, quiet: false },
        { id: "c5", col: "offer", company: "Nubank", role: "Lead Engineer", origin: "Manual", score: 85, quiet: false }
      ],
      followupDraft: "Hi Marina — I applied for the Senior Backend Engineer role on Datadog's Telemetry team 11 days ago, highlighting my distributed tracing work in Go and Kubernetes. I'm still very excited about the team and would love to hear if there are any updates on next steps. Thanks!",
      interviews: [
        { id: "i1", day: 0, dayLabel: "Mon 08", time: "11:00", company: "Vercel", stage: "Recruiter screen", cls: "ev-blue", cacheAge: "2 days", sources: 4, topics: ["Build architecture & DX", "Vite/Turbopack experience", "Staff scope alignment"] },
        { id: "i2", day: 2, dayLabel: "Wed 10", time: "15:00", company: "Stripe", stage: "System Design", cls: "ev-purple", cacheAge: "4 days", sources: 5, topics: ["Billing webhook idempotency", "Eventual consistency & ledgers", "Global latency trade-offs"] },
        { id: "i3", day: 3, dayLabel: "Thu 11", time: "10:30", company: "Stripe", stage: "Pair coding", cls: "ev-green", cacheAge: "4 days", sources: 5, topics: ["Strict TypeScript modeling", "Unit tests & edge cases", "Incremental refactoring"] },
        { id: "i4", day: 4, dayLabel: "Fri 12", time: "16:00", company: "Nubank", stage: "Offer chat", cls: "ev-orange", cacheAge: "1 day", sources: 3, topics: ["Total comp & equity", "First 90-day expectations", "Start date"] }
      ],
      recruiters: [
        { id: "r1", initials: "MC", name: "Marina Costa", role: "Staff Technical Recruiter · Stripe", mutuals: "12 mutuals", badge: "Just added", note: "Hi Marina! Saw you're hiring for Stripe Billing. I just applied for Senior Full-Stack with 7+ yrs in TypeScript, Node and payment ledgers — would love to connect." },
        { id: "r2", initials: "RL", name: "Rafael Lima", role: "Engineering Talent · Vercel", mutuals: "8 mutuals", badge: "High priority", note: "Hi Rafael! Big fan of Vercel's DX work — just applied for Staff Frontend Platform with deep Vite, Electron and web perf background. Would love to connect." }
      ],
      resumes: [
        { id: "rv0", name: "Base Resume", role: "base", roleLabel: "Generated from Profile", stacks: ["LaTeX", "Auto-sync"], score: null },
        { id: "rv1", name: "Full-Stack · TS & React", role: "fullstack", roleLabel: "Full-Stack", stacks: ["TypeScript", "React", "Node.js"], score: 91 },
        { id: "rv2", name: "Back-End · Node & Go", role: "backend", roleLabel: "Back-End", stacks: ["Node.js", "Go", "PostgreSQL"], score: 84 },
        { id: "rv3", name: "Platform · Electron & CLI", role: "platform", roleLabel: "Platform", stacks: ["Electron", "SQLite", "Linux"], score: 78 }
      ],
      skills: {
        "job-ranking": [
          "→ work-tracker ranking candidates --limit 5",
          "✓ 5 postings loaded (sanitized job text)",
          "• Scoring Stripe · Billing: Tech 92 · Exp 86 · Align 87",
          "✓ work-tracker ranking save --job-id 42 (Strong Fit · 88)"
        ],
        "resume-tailor": [
          "→ Reading profile.json + 14 verified experience items",
          "• Mapping 9 required keywords for Stripe Billing",
          "• Compiling artifacts/applications/42/resume.tex via pdflatex",
          "✓ PDF verified: 1 page · ATS jumped from 64% to 92%"
        ],
        "portal-fill": [
          "→ Chrome DevTools MCP connected (~/.work-tracker/browsers)",
          "• Filling 14 fields from Answers (identity, links, work auth)",
          "• Attaching: stripe-senior-fullstack-tailored.pdf",
          "⏸ Paused for human review — click Submit in the browser"
        ],
        "interview-prep": [
          "→ work-tracker company-research get --company Stripe",
          "✓ Cache hit (4 days old · 5 verified sources)",
          "• Assembling System Design brief + panel questions",
          "✓ Prep pack saved to Interview prep"
        ]
      }
    }
  };

  /* ================================================================ STATE */

  var state = {
    heroView: "dashboard",
    pipeIndex: 0,
    pipePaused: false,
    doneToday: {},
    jobsTab: "all",
    hideFailed: false,
    jobsSort: "ats",
    selectedJobId: "j1",
    checkedJobs: { j1: true, j2: true },
    applyStep: "resume",
    applyMode: "tailored",
    applyRunning: false,
    boardLayout: "board",
    boardStageOverrides: {},
    lastMovedCard: "",
    followupOpen: false,
    followupSent: false,
    selectedInterview: "i2",
    refreshingCache: false,
    selectedRecruiter: "r1",
    recruiterNotes: {},
    resumeFilter: "all",
    agentProvider: "opencode",
    agentSkill: "resume-tailor",
    agentStepCount: 4,
    agentPermApproved: false
  };

  function d() { return DATA[lang]; }

  function renderScoreBar(label, value, tone) {
    var filled = Math.round((value || 0) / 10);
    var segs = "";
    for (var i = 0; i < 10; i++) {
      segs += '<i class="' + (i < filled ? "on " + tone : "") + '" style="--i:' + i + '"></i>';
    }
    return '<div class="score-bar-wrap">' +
      '<div class="score-bar-top"><span>' + esc(label) + '</span><b class="' + tone + '">' + value + '%</b></div>' +
      '<div class="score-segments" aria-hidden="true">' + segs + '</div>' +
      '</div>';
  }

  function renderScoreRing(score, tone) {
    var r = 18;
    var c = 2 * Math.PI * r;
    var offset = score === null ? c : c * (1 - score / 100);
    var stroke = tone === "good" ? "#10b981" : tone === "warn" ? "#f59e0b" : tone === "bad" ? "#ef4444" : "#525252";
    return '<div class="score-ring">' +
      '<svg viewBox="0 0 44 44" aria-hidden="true">' +
      '<circle class="track" cx="22" cy="22" r="' + r + '"/>' +
      '<circle class="arc" cx="22" cy="22" r="' + r + '" stroke="' + stroke + '" stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + offset.toFixed(1) + '"/>' +
      '</svg>' +
      '<span>' + (score === null ? "—" : score) + '</span>' +
      '</div>';
  }

  /* ================================================================ HERO SHELL */

  var HERO_CRUMBS = {
    dashboard: { pt: "Dashboard", en: "Dashboard", status: "ACP Ready · OpenCode" },
    jobs: { pt: "Jobs · Triagem & ATS", en: "Jobs · Triage & ATS", status: "14 vagas · ATS cache" },
    apply: { pt: "Apply · Stripe Billing", en: "Apply · Stripe Billing", status: "pdflatex · 1 page OK" },
    applications: { pt: "Applications · Board", en: "Applications · Board", status: "9 ativos · 1 follow-up" },
    interviews: { pt: "Interviews · Calendar", en: "Interviews · Calendar", status: "3 esta semana" },
    contacts: { pt: "Contacts · Recruiters", en: "Contacts · Recruiters", status: "InMail: 4/5" },
    resumes: { pt: "Resumes · Variants", en: "Resumes · Variants", status: "4 currículos" },
    profile: { pt: "Profile · Sources", en: "Profile · Sources", status: "LinkedIn PDF synced" },
    agent: { pt: "Agent · ACP Runtime", en: "Agent · ACP Runtime", status: "OpenCode · Connected" }
  };

  function setHeroView(view) {
    if (!HERO_CRUMBS[view]) return;
    state.heroView = view;
    $all("[data-hero-view]").forEach(function (btn) {
      var match = btn.getAttribute("data-hero-view") === view;
      if (btn.getAttribute("role") === "tab") {
        btn.setAttribute("aria-selected", String(match));
      } else {
        btn.classList.toggle("is-active", match);
      }
    });
    renderHeroBody();
  }

  function renderHeroBody() {
    var body = demo("hero-body");
    if (!body) return;
    var meta = HERO_CRUMBS[state.heroView];
    var crumb = demo("hero-crumb");
    var status = demo("hero-status");
    if (crumb) crumb.textContent = meta[lang];
    if (status) status.textContent = meta.status;

    var html = "";
    if (state.heroView === "dashboard") {
      html = '<div class="wt-view-enter">' +
        '<div class="wt-page-head"><div><h4>Dashboard</h4><p>' +
        (lang === "en" ? "What needs you today, and whether your search is working." : "O que precisa de você hoje — e se a busca está dando resultado.") +
        '</p></div><span class="wt-badge good">' + icon("sparkles", "icon-xs") + (lang === "en" ? "Discover opportunities" : "Descobrir vagas") + '</span></div>' +
        buildDashboardGridHtml() + '</div>';
    } else if (state.heroView === "jobs") {
      html = '<div class="wt-view-enter">' + buildJobsHtml() + '</div>';
    } else if (state.heroView === "apply") {
      html = '<div class="wt-view-enter">' + buildApplyHtml() + '</div>';
    } else if (state.heroView === "applications") {
      html = '<div class="wt-view-enter">' + buildBoardHtml() + '</div>';
    } else if (state.heroView === "interviews") {
      html = '<div class="wt-view-enter">' + buildInterviewsHtml() + '</div>';
    } else if (state.heroView === "contacts") {
      html = '<div class="wt-view-enter">' + buildContactsHtml() + '</div>';
    } else if (state.heroView === "resumes") {
      html = '<div class="wt-view-enter">' + buildResumesHtml() + '</div>';
    } else if (state.heroView === "profile") {
      html = '<div class="wt-view-enter">' +
        '<div class="wt-page-head"><div><h4>Profile &amp; Reusable Answers</h4><p>' +
        (lang === "en" ? "Structured profile stored in SQLite, synced from your LinkedIn PDF export." : "Perfil estruturado no SQLite, importado do PDF do LinkedIn ou JSON.") +
        '</p></div><span class="wt-badge blue">From LinkedIn PDF</span></div>' +
        '<div class="fill-checklist">' +
        '<div class="fill-field"><span class="k">Name</span><span class="v">Alex Rivera</span></div>' +
        '<div class="fill-field"><span class="k">Location &amp; Work auth</span><span class="v">São Paulo, BR · Remote LATAM / US Contractor</span></div>' +
        '<div class="fill-field"><span class="k">Deal-breakers</span><span class="v">EN C1 · PT Native · Remote / Hybrid</span></div>' +
        '<div class="fill-field"><span class="k">Base Resume LaTeX</span><span class="v">~/.work-tracker/resume/resume.tex · Auto-synced</span></div>' +
        '</div></div>';
    } else if (state.heroView === "agent") {
      html = '<div class="wt-view-enter">' + buildAgentHtml() + '</div>';
    }
    body.innerHTML = html;
  }

  /* ================================================================ PIPELINE */

  function renderPipeline() {
    var box = demo("pipeline-detail");
    if (!box) return;
    var item = d().pipeline[state.pipeIndex] || d().pipeline[0];
    $all("[data-pipe]").forEach(function (btn) {
      btn.setAttribute("aria-selected", String(Number(btn.getAttribute("data-pipe")) === state.pipeIndex));
    });
    box.innerHTML =
      '<div class="pipe-detail-copy wt-view-enter">' +
        '<h4>' + esc(item.title) + '</h4>' +
        '<p>' + esc(item.desc) + '</p>' +
        '<div class="pipe-detail-meta">' +
          item.chips.map(function (c) { return '<span class="pipe-chip"><i></i>' + esc(c) + '</span>'; }).join("") +
        '</div>' +
      '</div>' +
      '<div class="pipe-terminal wt-view-enter">' +
        '<div><span class="t-muted">$ </span><span class="t-cmd">' + esc(item.cmd) + '</span></div>' +
        '<div class="t-ok">' + esc(item.out) + '</div>' +
      '</div>';
  }

  /* ================================================================ SPOTLIGHT 1: DASHBOARD */

  function buildDashboardGridHtml() {
    var data = d();
    var doneCount = 0;
    data.todayActions.forEach(function (a) { if (state.doneToday[a.id]) doneCount++; });
    var activeCount = data.todayActions.length - doneCount;

    var groupsOrder = [
      { key: "today", tone: "bad" },
      { key: "week", tone: "warn" },
      { key: "later", tone: "" }
    ];

    var todayHtml = groupsOrder.map(function (g) {
      var rows = data.todayActions.filter(function (a) { return a.group === g.key; });
      if (!rows.length) return "";
      return '<div class="today-group">' +
        '<div class="today-group-head"><span class="wt-badge ' + g.tone + '">' + esc(data.groups[g.key]) + '</span></div>' +
        '<ul class="today-list">' +
        rows.map(function (a) {
          var isDone = !!state.doneToday[a.id];
          return '<li class="today-item ' + (isDone ? "is-done" : "") + '">' +
            '<span class="today-ico">' + icon(a.icon, "icon-sm") + '</span>' +
            '<div class="today-text"><p class="today-title">' + esc(a.title) + '</p><p class="today-sub">' + esc(a.sub) + '</p></div>' +
            '<button type="button" class="today-check" data-toggle-today="' + a.id + '" aria-label="Toggle ' + esc(a.title) + '">' + icon("check", "icon-xs") + '</button>' +
          '</li>';
        }).join("") +
        '</ul></div>';
    }).join("");

    var topVal = data.funnelSteps[0].val;
    var funnelHtml = '<div class="funnel-steps">' +
      data.funnelSteps.map(function (s) {
        var pct = Math.max(8, Math.round((s.val / topVal) * 100));
        return '<div class="funnel-card">' +
          '<div class="funnel-head"><span>' + esc(s.label) + '</span>' + (s.rate ? '<b>' + esc(s.rate) + '</b>' : '') + '</div>' +
          '<div class="funnel-val">' + s.val + '</div>' +
          '<div class="funnel-bar"><span style="width:' + pct + '%"></span></div>' +
          '<span style="font-size:0.66rem;color:#8c8c8c">' + esc(s.hint) + '</span>' +
        '</div>';
      }).join("") +
    '</div>' +
    '<dl class="funnel-facts">' +
      data.facts.map(function (f) {
        return '<div><dt>' + esc(f.k) + '</dt><dd>' + esc(f.v) + '</dd><dd class="up">' + esc(f.d) + '</dd></div>';
      }).join("") +
    '</dl>';

    var weeks = [
      ["W1", 28, 12], ["W2", 42, 18], ["W3", 36, 15], ["W4", 60, 28],
      ["W5", 52, 24], ["W6", 74, 34], ["W7", 68, 38], ["W8", 88, 46]
    ];
    var trendHtml = '<div class="trend-bars" aria-hidden="true">' +
      weeks.map(function (w, idx) {
        return '<div class="trend-col">' +
          '<div class="trend-pair">' +
            '<span class="trend-b sub" style="height:' + w[1] + '%;animation-delay:' + (idx * 45) + 'ms"></span>' +
            '<span class="trend-b rep" style="height:' + w[2] + '%;animation-delay:' + (idx * 45 + 60) + 'ms"></span>' +
          '</div>' +
          '<span class="trend-lbl">' + w[0] + '</span>' +
        '</div>';
      }).join("") +
    '</div>';

    return '<div class="wt-card">' +
      '<div class="wt-card-head">' +
        '<h5 class="wt-card-title"><span class="wt-badge blue">' + activeCount + '</span><span>Today</span></h5>' +
        '<span class="tabular" style="font-size:0.72rem;color:#8c8c8c">' + esc(data.doneOf(doneCount, data.todayActions.length)) + '</span>' +
      '</div>' +
      '<div class="wt-card-body">' + todayHtml + '</div>' +
    '</div>' +
    '<div style="display:flex;flex-direction:column;gap:12px">' +
      '<div class="wt-card">' +
        '<div class="wt-card-head"><h5 class="wt-card-title">' + esc(data.funnelTitle) + '</h5><span class="wt-badge good">Funnel</span></div>' +
        '<div class="wt-card-body">' + funnelHtml + '</div>' +
      '</div>' +
      '<div class="wt-card">' +
        '<div class="wt-card-head"><h5 class="wt-card-title">' + (lang === "en" ? "Last 8 weeks" : "Últimas 8 semanas") + '</h5>' +
        '<span style="font-size:0.68rem;color:#93c5fd">■ ' + (lang === "en" ? "Submitted" : "Enviadas") + ' &nbsp; <span style="color:#60a5fa">■ ' + (lang === "en" ? "Replies" : "Respostas") + '</span></span></div>' +
        '<div class="wt-card-body" style="padding-top:6px">' + trendHtml + '</div>' +
      '</div>' +
    '</div>';
  }

  function renderDashboardSpotlight() {
    var root = demo("dashboard-spotlight");
    if (root) root.innerHTML = buildDashboardGridHtml();
  }

  /* ================================================================ SPOTLIGHT 2: JOBS & ATS */

  function buildJobsHtml() {
    var all = d().jobs.slice();
    var filtered = all.filter(function (j) {
      if (state.jobsTab === "shortlist" && j.tab !== "shortlist") return false;
      if (state.jobsTab === "new" && j.tab !== "new") return false;
      if (state.hideFailed && j.gate === "fail") return false;
      return true;
    });
    filtered.sort(function (a, b) {
      return state.jobsSort === "fit" ? b.fit - a.fit : b.ats - a.ats;
    });

    var activeJob = filtered.find(function (j) { return j.id === state.selectedJobId; }) || filtered[0] || all[0];
    var checkedCount = Object.keys(state.checkedJobs).filter(function (k) { return state.checkedJobs[k]; }).length;

    var toolbar = '<div class="jobs-toolbar">' +
      '<div class="wt-seg" role="tablist">' +
        '<button type="button" data-jobs-tab="all" aria-selected="' + (state.jobsTab === "all") + '">' + (lang === "en" ? "All" : "Todas") + ' <span class="cnt">' + all.length + '</span></button>' +
        '<button type="button" data-jobs-tab="new" aria-selected="' + (state.jobsTab === "new") + '">New <span class="cnt">3</span></button>' +
        '<button type="button" data-jobs-tab="shortlist" aria-selected="' + (state.jobsTab === "shortlist") + '">Shortlist <span class="cnt">1</span></button>' +
      '</div>' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
        '<button type="button" class="btn btn-xs ' + (state.hideFailed ? "app-btn-blue" : "app-btn-outline") + '" data-toggle-hide-failed>' + icon("filter", "icon-xs") + ' Hide failed</button>' +
        '<button type="button" class="btn btn-xs app-btn-outline" data-toggle-jobs-sort>' + icon("sliders", "icon-xs") + ' Sort: ' + (state.jobsSort === "ats" ? "ATS Match" : "AI Fit") + '</button>' +
      '</div>' +
    '</div>';

    var listHtml = '<div class="job-rows">' +
      filtered.map(function (j) {
        var isSel = activeJob && activeJob.id === j.id;
        var isChecked = !!state.checkedJobs[j.id];
        return '<div class="job-row ' + (isSel ? "is-active" : "") + '" data-select-job="' + j.id + '">' +
          '<input class="job-check" type="checkbox" data-check-job="' + j.id + '" ' + (isChecked ? "checked" : "") + ' aria-label="Select ' + esc(j.title) + '"/>' +
          '<span class="job-avatar">' + esc(j.initials) + '</span>' +
          '<div class="job-info">' +
            '<p class="job-title">' + esc(j.title) + '</p>' +
            '<p class="job-company">' + esc(j.company) + ' · ' + esc(j.loc) + '</p>' +
            '<div class="job-badges">' +
              '<span class="wt-badge ' + j.tone + '">ATS ' + j.ats + '%</span>' +
              '<span class="wt-badge">Fit ' + j.fit + '</span>' +
              (j.gate === "fail" ? '<span class="wt-badge bad">Fails requirements</span>' : '') +
              (j.deadline ? '<span class="wt-badge ' + j.deadlineTone + '">' + esc(j.deadline) + '</span>' : '') +
            '</div>' +
          '</div>' +
        '</div>';
      }).join("") +
    '</div>' +
    '<div class="selection-bar" ' + (checkedCount ? "" : "hidden") + '>' +
      '<span><b>' + checkedCount + '</b> ' + (lang === "en" ? "selected · Ready for batch queue" : "selecionadas · Prontas para fila em lote") + '</span>' +
      '<button type="button" class="btn btn-xs app-btn-primary" data-clear-job-checks>' + icon("layers", "icon-xs") + ' ' + (lang === "en" ? "Queue batch" : "Preparar lote") + '</button>' +
    '</div>';

    var drawerHtml = activeJob ? (
      '<div class="ats-drawer wt-view-enter">' +
        '<div class="ats-head">' +
          renderScoreRing(activeJob.ats, activeJob.tone) +
          '<div>' +
            '<p class="job-title">' + esc(activeJob.company) + ' · ATS Breakdown</p>' +
            '<p class="job-company">' + esc(activeJob.bestResume) + '</p>' +
          '</div>' +
        '</div>' +
        renderScoreBar(lang === "en" ? "AI Fit Score (text only)" : "Fit Score IA (texto da vaga)", activeJob.fit, activeJob.tone) +
        (activeJob.gateReason ? '<div class="wt-badge bad" style="width:fit-content">' + icon("alert-triangle", "icon-xs") + ' ' + esc(activeJob.gateReason) + '</div>' : '') +
        '<div><p class="kw-section-title">' + (lang === "en" ? "Covered keywords" : "Palavras-chave cobertas") + ' (' + activeJob.covered.length + ')</p>' +
          '<div class="kw-pills">' + activeJob.covered.map(function (k) { return '<span class="kw-pill hit">✓ ' + esc(k) + '</span>'; }).join("") + '</div></div>' +
        '<div><p class="kw-section-title">' + (lang === "en" ? "Missing required terms" : "Termos ausentes (peso 3x)") + ' (' + activeJob.missing.length + ')</p>' +
          '<div class="kw-pills">' + activeJob.missing.map(function (k) { return '<span class="kw-pill miss">+ ' + esc(k) + '</span>'; }).join("") + '</div></div>' +
      '</div>'
    ) : "";

    return toolbar + '<div class="jobs-layout"><div>' + listHtml + '</div>' + drawerHtml + '</div>';
  }

  function renderJobsSpotlight() {
    var root = demo("jobs-spotlight");
    if (root) root.innerHTML = buildJobsHtml();
  }

  /* ================================================================ SPOTLIGHT 3: APPLY STUDIO */

  function buildApplyHtml() {
    var steps = d().applySteps;
    var stepperHtml = '<div class="stepper">' +
      steps.map(function (s, idx) {
        var open = state.applyStep === s.key;
        return '<button type="button" class="step-pill ' + s.state + '" data-apply-step="' + s.key + '" aria-pressed="' + open + '">' +
          '<span class="step-num">' + (s.state === "done" ? icon("check", "icon-xs") : (idx + 1)) + '</span>' +
          '<span><span class="step-lbl">' + esc(s.label) + '</span><span class="step-sub">' + esc(s.sub) + '</span></span>' +
        '</button>';
      }).join("") +
    '</div>';

    var content = "";
    if (state.applyStep === "description") {
      content = '<div class="wt-card wt-view-enter"><div class="wt-card-head"><h5 class="wt-card-title">Stripe · Senior Full-Stack Engineer, Billing</h5><span class="wt-badge good">Posting guard OK</span></div>' +
        '<div class="wt-card-body" style="font-size:0.78rem;color:#d4d4d8;line-height:1.6">' +
        (lang === "en"
          ? 'Build reliable billing APIs and dashboards in <strong>TypeScript</strong>, <strong>React</strong>, <strong>Node.js</strong> and <strong>PostgreSQL</strong>. Collaborate across payment ledger services, <strong>GraphQL</strong> schemas and <strong>CI/CD</strong> pipelines.'
          : 'Desenvolva APIs de cobrança e painéis de alta confiabilidade em <strong>TypeScript</strong>, <strong>React</strong>, <strong>Node.js</strong> e <strong>PostgreSQL</strong>. Atue em ledgers de pagamento, schemas <strong>GraphQL</strong> e pipelines de <strong>CI/CD</strong>.') +
        '</div></div>';
    } else if (state.applyStep === "resume") {
      var tailored = state.applyMode === "tailored";
      var score = tailored ? 92 : 64;
      var tone = tailored ? "good" : "warn";
      content = '<div class="apply-split wt-view-enter">' +
        '<div class="pdf-paper">' +
          '<div class="pdf-header"><div><div class="pdf-name">Alex Rivera</div><div class="pdf-role">' + (tailored ? "Senior Full-Stack Engineer · Billing & Distributed APIs" : "Software Engineer") + '</div></div>' +
          '<span class="wt-badge ' + tone + '">ATS ' + score + '%</span></div>' +
          '<div class="pdf-bullet ' + (tailored ? "is-tailored" : "") + '">' +
            (tailored
              ? '<strong>✓ Adapted:</strong> Architected idempotent <strong>TypeScript/Node.js</strong> billing webhooks processing 1.8M invoices/mo on <strong>PostgreSQL</strong> with 99.98% SLA.'
              : '• Built backend microservices and web interfaces for financial reporting workflows.') +
          '</div>' +
          '<div class="pdf-bullet ' + (tailored ? "is-tailored" : "") + '">' +
            (tailored
              ? '<strong>✓ Adapted:</strong> Reduced dashboard p95 render time by 44% across <strong>React</strong> &amp; <strong>GraphQL</strong> workspaces; automated <strong>CI/CD</strong> checks.'
              : '• Improved frontend performance and maintained automated tests across the monorepo.') +
          '</div>' +
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;padding-top:8px;border-top:1px solid #2c2e35;font-family:var(--font-mono);font-size:0.65rem;color:#8c8c8c">' +
            '<span>pdflatex · 1 page · Roboto</span><span>SHA-256 verified</span>' +
          '</div>' +
        '</div>' +
        '<div style="display:flex;flex-direction:column;gap:10px">' +
          '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between">' +
            '<div class="wt-seg" role="group">' +
              '<button type="button" data-apply-mode="base" aria-pressed="' + (!tailored) + '">' + (lang === "en" ? "Base PDF (64%)" : "PDF Base (64%)") + '</button>' +
              '<button type="button" data-apply-mode="tailored" aria-pressed="' + tailored + '">' + (lang === "en" ? "Tailored PDF (92%)" : "Adaptado (92%)") + '</button>' +
            '</div>' +
            '<button type="button" class="btn btn-xs app-btn-blue" data-run-apply-sim>' + icon("sparkles", "icon-xs") + ' ' + (lang === "en" ? "Simulate tailor" : "Simular adaptação") + '</button>' +
          '</div>' +
          '<div class="agent-stream">' +
            '<div class="stream-line ok">✓ Snapshot profile.json · 0 fabricated facts</div>' +
            '<div class="stream-line ok">✓ Matched 7/9 required terms (+28% ATS lift)</div>' +
            '<div class="stream-line ' + (state.applyRunning ? "active" : "ok") + '">' + (state.applyRunning ? "◌ Running latexmk -pdf resume.tex…" : "✓ Compiled PDF verified via pdfinfo &amp; pdftotext") + '</div>' +
            '<div class="stream-line">' + (lang === "en" ? "→ Saved to Resumes library as reusable variant" : "→ Salvo em Resumes como variante reutilizável") + '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
    } else if (state.applyStep === "fill") {
      content = '<div class="wt-card wt-view-enter"><div class="wt-card-head"><h5 class="wt-card-title">' + icon("globe", "icon-sm") + ' Chrome DevTools MCP · Greenhouse</h5><span class="wt-badge warn">14/15 filled · Review</span></div>' +
        '<div class="wt-card-body"><div class="fill-checklist">' +
          '<div class="fill-field"><span class="k">Resume PDF</span><span class="v">stripe-billing-tailored.pdf <span class="wt-badge good">Uploaded</span></span></div>' +
          '<div class="fill-field"><span class="k">GitHub / LinkedIn</span><span class="v">From Reusable Answers <span class="wt-badge good">Filled</span></span></div>' +
          '<div class="fill-field"><span class="k">Work authorization</span><span class="v">Remote LATAM Contractor <span class="wt-badge good">Filled</span></span></div>' +
          '<div class="fill-field"><span class="k">Custom screener</span><span class="v">' + (lang === "en" ? "Waiting for your review in Chrome" : "Aguarda sua revisão no Chrome") + ' <span class="wt-badge warn">Manual</span></span></div>' +
        '</div></div></div>';
    } else {
      content = '<div class="wt-card wt-view-enter"><div class="wt-card-head"><h5 class="wt-card-title">' + icon("check-circle", "icon-sm") + ' ' + (lang === "en" ? "Human confirmation" : "Confirmação humana") + '</h5><span class="wt-badge good">No blind submit</span></div>' +
        '<div class="wt-card-body" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px">' +
          '<p style="margin:0;font-size:0.78rem;color:#d4d4d8;max-width:34rem">' + (lang === "en" ? "After submitting in your browser, click confirm to place the application on your Kanban board, attach the exact PDF version and start the 10-day follow-up clock." : "Após clicar em Enviar no navegador, confirme no app para inserir o card no Kanban, vincular o PDF exato e iniciar o relógio de follow-up de 10 dias.") + '</p>' +
          '<button type="button" class="btn btn-sm app-btn-primary" data-apply-step="resume">' + icon("check", "icon-xs") + ' ' + (lang === "en" ? "I submitted in the browser" : "Enviei no navegador") + '</button>' +
        '</div></div>';
    }

    return stepperHtml + content;
  }

  function renderApplySpotlight() {
    var root = demo("apply-spotlight");
    if (root) root.innerHTML = buildApplyHtml();
  }

  /* ================================================================ SPOTLIGHT 4: KANBAN BOARD */

  function buildBoardHtml() {
    var cols = d().boardCols;
    var cards = d().boardCards.map(function (c) {
      return {
        id: c.id,
        col: state.boardStageOverrides[c.id] || c.col,
        company: c.company,
        role: c.role,
        origin: c.origin,
        score: c.score,
        quiet: c.quiet
      };
    });

    var topBar = '<div class="jobs-toolbar">' +
      '<div class="wt-seg" role="group">' +
        '<button type="button" data-board-layout="board" aria-pressed="' + (state.boardLayout === "board") + '">' + icon("columns", "icon-xs") + ' Board</button>' +
        '<button type="button" data-board-layout="cards" aria-pressed="' + (state.boardLayout === "cards") + '">' + icon("layout-grid", "icon-xs") + ' Cards</button>' +
      '</div>' +
      '<span class="wt-badge blue">' + cards.length + ' ' + (lang === "en" ? "active applications" : "candidaturas ativas") + '</span>' +
    '</div>';

    var banner = '<div class="board-banner">' +
      '<span>' + icon("mail", "icon-xs") + ' <strong>1 ' + (lang === "en" ? "follow-up due" : "follow-up pendente") + '</strong> · Datadog (11d quiet)</span>' +
      '<button type="button" class="btn btn-xs app-btn-outline" data-toggle-followup>' +
        (state.followupSent ? (lang === "en" ? "✓ Marked as sent" : "✓ Marcado como enviado") : (state.followupOpen ? (lang === "en" ? "Hide draft" : "Ocultar rascunho") : (lang === "en" ? "View draft (84w)" : "Ver rascunho (84p)"))) +
      '</button>' +
    '</div>' +
    '<div class="followup-box" ' + (state.followupOpen ? "" : "hidden") + '>' +
      '<p>' + esc(d().followupDraft) + '</p>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
        '<button type="button" class="btn btn-xs app-btn-primary" data-mark-followup-sent>' + icon("check", "icon-xs") + ' ' + (lang === "en" ? "Mark as sent" : "Marcar como enviado") + '</button>' +
        '<span class="wt-badge">' + (lang === "en" ? "Grounded only in sent resume" : "Baseado apenas no currículo enviado") + '</span>' +
      '</div>' +
    '</div>';

    if (state.boardLayout === "cards") {
      return topBar + banner + '<div class="job-rows">' +
        cards.map(function (c) {
          return '<div class="job-row">' +
            '<div class="job-info"><p class="job-title">' + esc(c.company) + ' · ' + esc(c.role) + '</p>' +
            '<div class="job-badges"><span class="wt-badge blue">' + esc(c.col) + '</span><span class="wt-badge">' + esc(c.origin) + '</span><span class="wt-badge good">ATS ' + c.score + '%</span></div></div>' +
            '<button type="button" class="advance-btn" data-advance-card="' + c.id + '">' + (lang === "en" ? "Advance" : "Avançar") + ' →</button>' +
          '</div>';
        }).join("") +
      '</div>';
    }

    var kanbanHtml = '<div class="kanban">' +
      cols.map(function (col) {
        var list = cards.filter(function (c) { return c.col === col.id; });
        return '<div class="kanban-col">' +
          '<div class="kanban-col-head"><b>' + esc(col.name) + '</b><span>' + list.length + '</span></div>' +
          list.map(function (c) {
            return '<div class="kanban-card' + (state.lastMovedCard === c.id ? " just-moved" : "") + '">' +
              '<h5>' + esc(c.company) + '</h5>' +
              '<p>' + esc(c.role) + '</p>' +
              '<div class="kanban-card-foot">' +
                '<span class="wt-badge ' + (c.col === "offer" ? "good" : "") + '">' + esc(c.origin) + ' · ' + c.score + '%</span>' +
                '<button type="button" class="advance-btn" data-advance-card="' + c.id + '">' + (c.col === "offer" ? "↺" : "→") + '</button>' +
              '</div>' +
            '</div>';
          }).join("") +
        '</div>';
      }).join("") +
    '</div>';

    return topBar + banner + kanbanHtml;
  }

  function renderBoardSpotlight() {
    var root = demo("board-spotlight");
    if (root) root.innerHTML = buildBoardHtml();
  }

  /* ================================================================ DUO: INTERVIEWS */

  function buildInterviewsHtml() {
    var list = d().interviews;
    var sel = list.find(function (i) { return i.id === state.selectedInterview; }) || list[0];
    var dayHeaders = lang === "en" ? ["Mon", "Tue", "Wed", "Thu", "Fri"] : ["Seg", "Ter", "Qua", "Qui", "Sex"];
    var dayNums = [8, 9, 10, 11, 12];

    var grid = '<div class="cal-week">' +
      dayHeaders.map(function (lbl, idx) {
        var evs = list.filter(function (i) { return i.day === idx; });
        return '<div class="cal-day ' + (idx === 2 ? "today" : "") + '">' +
          '<div class="cal-day-hd"><span>' + lbl + '</span><b>' + dayNums[idx] + '</b></div>' +
          evs.map(function (ev) {
            return '<button type="button" class="cal-ev ' + ev.cls + ' ' + (sel.id === ev.id ? "is-sel" : "") + '" data-select-interview="' + ev.id + '">' +
              '<span>' + ev.time + '</span>' + esc(ev.company) + '<br/>' + esc(ev.stage) +
            '</button>';
          }).join("") +
        '</div>';
      }).join("") +
    '</div>';

    var prep = '<div class="prep-card wt-view-enter">' +
      '<div class="prep-card-top">' +
        '<span>' + icon("graduation-cap", "icon-sm") + ' ' + esc(sel.company) + ' · ' + esc(sel.stage) + '</span>' +
        '<button type="button" class="btn btn-xs app-btn-outline" data-refresh-cache>' + icon("refresh-cw", "icon-xs") + ' ' + (state.refreshingCache ? "Refreshing…" : (lang === "en" ? "Refresh" : "Atualizar")) + '</button>' +
      '</div>' +
      '<div class="prep-meta">' + (lang === "en" ? "Company research cached " + sel.cacheAge + " ago · " + sel.sources + " verified sources" : "Pesquisa da empresa em cache há " + sel.cacheAge + " · " + sel.sources + " fontes verificadas") + '</div>' +
      '<div class="kw-pills">' + sel.topics.map(function (t) { return '<span class="wt-badge blue">' + esc(t) + '</span>'; }).join("") + '</div>' +
    '</div>';

    return grid + prep;
  }

  function renderInterviewsDemo() {
    var root = demo("interviews-demo");
    if (root) root.innerHTML = buildInterviewsHtml();
  }

  /* ================================================================ DUO: CONTACTS */

  function buildContactsHtml() {
    var list = d().recruiters;
    var active = list.find(function (r) { return r.id === state.selectedRecruiter; }) || list[0];
    var noteVal = state.recruiterNotes[active.id] !== undefined ? state.recruiterNotes[active.id] : active.note;
    var len = noteVal.length;
    var over = len > 300;

    return '<div class="recruiter-list">' +
      list.map(function (r) {
        return '<div class="recruiter-row ' + (r.id === active.id ? "is-active" : "") + '" data-select-recruiter="' + r.id + '">' +
          '<span class="rec-avatar">' + esc(r.initials) + '</span>' +
          '<div class="job-info"><p class="job-title">' + esc(r.name) + '</p><p class="job-company">' + esc(r.role) + ' · ' + esc(r.mutuals) + '</p></div>' +
          '<span class="wt-badge ' + (r.id === "r1" ? "good" : "blue") + '">' + esc(r.badge) + '</span>' +
        '</div>';
      }).join("") +
    '</div>' +
    '<label class="sr-only" for="rec-note">Connection note</label>' +
    '<textarea id="rec-note" class="note-box" data-recruiter-note="' + active.id + '">' + esc(noteVal) + '</textarea>' +
    '<div class="note-foot">' +
      '<span class="tabular" style="color:' + (over ? "#fca5a5" : "#93c5fd") + '">' + len + ' / 300 chars</span>' +
      '<span class="wt-badge">InMail: 4/5 · Cooldown OK</span>' +
    '</div>';
  }

  function renderContactsDemo() {
    var root = demo("contacts-demo");
    if (root) root.innerHTML = buildContactsHtml();
  }

  /* ================================================================ DUO: RESUMES */

  function buildResumesHtml() {
    var list = d().resumes.filter(function (r) {
      return state.resumeFilter === "all" || r.role === state.resumeFilter || r.role === "base";
    });
    return '<div class="jobs-toolbar" style="margin-bottom:10px">' +
      '<div class="wt-seg" role="group">' +
        '<button type="button" data-resume-filter="all" aria-pressed="' + (state.resumeFilter === "all") + '">' + (lang === "en" ? "All" : "Todos") + '</button>' +
        '<button type="button" data-resume-filter="fullstack" aria-pressed="' + (state.resumeFilter === "fullstack") + '">Full-Stack</button>' +
        '<button type="button" data-resume-filter="backend" aria-pressed="' + (state.resumeFilter === "backend") + '">Back-End</button>' +
      '</div>' +
      '<span class="wt-badge good">LaTeX synced</span>' +
    '</div>' +
    '<div class="resume-grid">' +
      list.map(function (r) {
        var tone = r.score === null ? "none" : r.score >= 70 ? "good" : "warn";
        return '<div class="resume-tile">' +
          '<div class="resume-thumb-box"><div class="resume-paper">' +
            (r.score !== null ? renderScoreRing(r.score, tone) : '<span class="ln" style="width:42px;height:6px;background:#60a5fa"></span>') +
            '<span class="ln" style="width:48px"></span><span class="ln" style="width:38px"></span><span class="ln" style="width:52px"></span>' +
          '</div></div>' +
          '<h5>' + esc(r.name) + '</h5>' +
          '<p class="role">' + esc(r.roleLabel) + '</p>' +
          '<div class="stack-tags">' + r.stacks.map(function (s) { return '<span class="stack-tag">' + esc(s) + '</span>'; }).join("") + '</div>' +
        '</div>';
      }).join("") +
    '</div>';
  }

  function renderResumesDemo() {
    var root = demo("resumes-demo");
    if (root) root.innerHTML = buildResumesHtml();
  }

  /* ================================================================ DUO: ACP AGENT HUB */

  function buildAgentHtml() {
    var lines = d().skills[state.agentSkill] || [];
    var shown = lines.slice(0, state.agentStepCount);
    var skillNames = ["job-ranking", "resume-tailor", "portal-fill", "interview-prep"];

    return '<div class="agent-providers">' +
      '<button type="button" class="provider-btn" data-agent-provider="opencode" aria-pressed="' + (state.agentProvider === "opencode") + '">' +
        '<span class="pipe-ico" style="width:28px;height:28px">' + icon("cpu", "icon-sm") + '</span>' +
        '<div><strong>OpenCode</strong><span>ACP · Free &amp; BYOK</span></div>' +
      '</button>' +
      '<button type="button" class="provider-btn" data-agent-provider="claude" aria-pressed="' + (state.agentProvider === "claude") + '">' +
        '<span class="pipe-ico" style="width:28px;height:28px;color:#c4b5fd">' + icon("sparkles", "icon-sm") + '</span>' +
        '<div><strong>Claude Code</strong><span>ACP · Isolated auth</span></div>' +
      '</button>' +
    '</div>' +
    '<div class="skill-pills">' +
      skillNames.map(function (sk) {
        return '<button type="button" class="skill-pill" data-agent-skill="' + sk + '" aria-pressed="' + (state.agentSkill === sk) + '">' + sk + '</button>';
      }).join("") +
    '</div>' +
    '<div class="agent-stream">' +
      '<div class="stream-line" style="color:#737373">[' + state.agentProvider + ' · acp-session] skill: work-tracker-' + state.agentSkill + '</div>' +
      shown.map(function (l, i) {
        var cls = l.indexOf("✓") === 0 ? "ok" : (i === shown.length - 1 && shown.length < lines.length ? "active" : "");
        return '<div class="stream-line ' + cls + '">' + esc(l) + '</div>';
      }).join("") +
    '</div>' +
    '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:10px">' +
      '<span class="wt-badge ' + (state.agentPermApproved ? "good" : "warn") + '">' +
        (state.agentPermApproved
          ? (lang === "en" ? "Permission granted · Local workspace" : "Permissão aprovada · Workspace local")
          : (lang === "en" ? "Permission check: read job & compile PDF" : "Permissão: ler vaga e compilar PDF")) +
      '</span>' +
      '<button type="button" class="btn btn-xs app-btn-outline" data-approve-perm>' +
        (state.agentPermApproved ? "✓ OK" : (lang === "en" ? "Approve" : "Aprovar")) +
      '</button>' +
    '</div>';
  }

  var agentTimer = null;
  function triggerAgentStream(skill) {
    state.agentSkill = skill;
    state.agentStepCount = 1;
    renderAgentDemo();
    if (state.heroView === "agent") renderHeroBody();
    if (agentTimer) window.clearInterval(agentTimer);
    agentTimer = window.setInterval(function () {
      state.agentStepCount++;
      renderAgentDemo();
      if (state.heroView === "agent") renderHeroBody();
      if (state.agentStepCount >= 4) {
        window.clearInterval(agentTimer);
        agentTimer = null;
      }
    }, 360);
  }

  function renderAgentDemo() {
    var root = demo("agent-demo");
    if (root) root.innerHTML = buildAgentHtml();
  }

  function renderAllDemos() {
    renderHeroBody();
    renderPipeline();
    renderDashboardSpotlight();
    renderJobsSpotlight();
    renderApplySpotlight();
    renderBoardSpotlight();
    renderInterviewsDemo();
    renderContactsDemo();
    renderResumesDemo();
    renderAgentDemo();
    renderCmdList();
  }

  /* ================================================================ EVENTS */

  document.addEventListener("click", function (e) {
    var target = e.target;
    if (!(target instanceof Element)) return;

    var langBtn = target.closest("[data-set-lang]");
    if (langBtn) { applyLang(langBtn.getAttribute("data-set-lang")); return; }

    var heroBtn = target.closest("[data-hero-view]");
    if (heroBtn) { setHeroView(heroBtn.getAttribute("data-hero-view")); return; }

    var pipeBtn = target.closest("[data-pipe]");
    if (pipeBtn) {
      state.pipeIndex = Number(pipeBtn.getAttribute("data-pipe"));
      state.pipePaused = true;
      renderPipeline();
      return;
    }

    var todayBtn = target.closest("[data-toggle-today]");
    if (todayBtn) {
      var id = todayBtn.getAttribute("data-toggle-today");
      state.doneToday[id] = !state.doneToday[id];
      renderDashboardSpotlight();
      if (state.heroView === "dashboard") renderHeroBody();
      return;
    }

    var jobsTab = target.closest("[data-jobs-tab]");
    if (jobsTab) {
      state.jobsTab = jobsTab.getAttribute("data-jobs-tab");
      renderJobsSpotlight();
      if (state.heroView === "jobs") renderHeroBody();
      return;
    }

    if (target.closest("[data-toggle-hide-failed]")) {
      state.hideFailed = !state.hideFailed;
      renderJobsSpotlight();
      if (state.heroView === "jobs") renderHeroBody();
      return;
    }

    if (target.closest("[data-toggle-jobs-sort]")) {
      state.jobsSort = state.jobsSort === "ats" ? "fit" : "ats";
      renderJobsSpotlight();
      if (state.heroView === "jobs") renderHeroBody();
      return;
    }

    var checkJob = target.closest("[data-check-job]");
    if (checkJob) {
      var jid = checkJob.getAttribute("data-check-job");
      state.checkedJobs[jid] = checkJob.checked;
      renderJobsSpotlight();
      if (state.heroView === "jobs") renderHeroBody();
      return;
    }

    if (target.closest("[data-clear-job-checks]")) {
      state.checkedJobs = {};
      renderJobsSpotlight();
      if (state.heroView === "jobs") renderHeroBody();
      return;
    }

    var selectJob = target.closest("[data-select-job]");
    if (selectJob) {
      state.selectedJobId = selectJob.getAttribute("data-select-job");
      renderJobsSpotlight();
      if (state.heroView === "jobs") renderHeroBody();
      return;
    }

    var applyStep = target.closest("[data-apply-step]");
    if (applyStep) {
      state.applyStep = applyStep.getAttribute("data-apply-step");
      renderApplySpotlight();
      if (state.heroView === "apply") renderHeroBody();
      return;
    }

    var applyMode = target.closest("[data-apply-mode]");
    if (applyMode) {
      state.applyMode = applyMode.getAttribute("data-apply-mode");
      renderApplySpotlight();
      if (state.heroView === "apply") renderHeroBody();
      return;
    }

    if (target.closest("[data-run-apply-sim]")) {
      state.applyMode = "base";
      state.applyRunning = true;
      renderApplySpotlight();
      if (state.heroView === "apply") renderHeroBody();
      window.setTimeout(function () {
        state.applyMode = "tailored";
        state.applyRunning = false;
        renderApplySpotlight();
        if (state.heroView === "apply") renderHeroBody();
      }, 650);
      return;
    }

    var boardLayout = target.closest("[data-board-layout]");
    if (boardLayout) {
      state.boardLayout = boardLayout.getAttribute("data-board-layout");
      renderBoardSpotlight();
      if (state.heroView === "applications") renderHeroBody();
      return;
    }

    var advanceBtn = target.closest("[data-advance-card]");
    if (advanceBtn) {
      var cid = advanceBtn.getAttribute("data-advance-card");
      var order = ["applied", "recruiter", "technical", "offer"];
      var base = d().boardCards.find(function (c) { return c.id === cid; });
      var current = state.boardStageOverrides[cid] || (base ? base.col : "applied");
      var nextIdx = (order.indexOf(current) + 1) % order.length;
      state.boardStageOverrides[cid] = order[nextIdx];
      state.lastMovedCard = cid;
      renderBoardSpotlight();
      if (state.heroView === "applications") renderHeroBody();
      return;
    }

    if (target.closest("[data-toggle-followup]")) {
      state.followupOpen = !state.followupOpen;
      renderBoardSpotlight();
      if (state.heroView === "applications") renderHeroBody();
      return;
    }

    if (target.closest("[data-mark-followup-sent]")) {
      state.followupSent = true;
      state.followupOpen = false;
      renderBoardSpotlight();
      if (state.heroView === "applications") renderHeroBody();
      return;
    }

    var intBtn = target.closest("[data-select-interview]");
    if (intBtn) {
      state.selectedInterview = intBtn.getAttribute("data-select-interview");
      renderInterviewsDemo();
      if (state.heroView === "interviews") renderHeroBody();
      return;
    }

    if (target.closest("[data-refresh-cache]")) {
      state.refreshingCache = true;
      renderInterviewsDemo();
      window.setTimeout(function () {
        state.refreshingCache = false;
        renderInterviewsDemo();
      }, 550);
      return;
    }

    var recBtn = target.closest("[data-select-recruiter]");
    if (recBtn) {
      state.selectedRecruiter = recBtn.getAttribute("data-select-recruiter");
      renderContactsDemo();
      if (state.heroView === "contacts") renderHeroBody();
      return;
    }

    var resFilter = target.closest("[data-resume-filter]");
    if (resFilter) {
      state.resumeFilter = resFilter.getAttribute("data-resume-filter");
      renderResumesDemo();
      if (state.heroView === "resumes") renderHeroBody();
      return;
    }

    var provBtn = target.closest("[data-agent-provider]");
    if (provBtn) {
      state.agentProvider = provBtn.getAttribute("data-agent-provider");
      renderAgentDemo();
      if (state.heroView === "agent") renderHeroBody();
      return;
    }

    var skillBtn = target.closest("[data-agent-skill]");
    if (skillBtn) {
      triggerAgentStream(skillBtn.getAttribute("data-agent-skill"));
      return;
    }

    if (target.closest("[data-approve-perm]")) {
      state.agentPermApproved = !state.agentPermApproved;
      renderAgentDemo();
      if (state.heroView === "agent") renderHeroBody();
      return;
    }

    var instTab = target.closest("[data-tab]");
    if (instTab) {
      var tabName = instTab.getAttribute("data-tab");
      $all("[data-tab]").forEach(function (t) {
        var sel = t.getAttribute("data-tab") === tabName;
        t.setAttribute("aria-selected", String(sel));
        t.tabIndex = sel ? 0 : -1;
        var panel = document.getElementById(t.getAttribute("aria-controls"));
        if (panel) panel.hidden = !sel;
      });
      return;
    }

    var copyBtn = target.closest(".copy-btn");
    if (copyBtn) {
      var codeBox = copyBtn.closest(".code");
      var src = codeBox && $("[data-copy-src]", codeBox);
      if (src) copyText(src.textContent.trim(), copyBtn);
      return;
    }

    if (target.closest("[data-open-cmd]")) { openCmd(); return; }

    var cmdAction = target.closest("[data-cmd-action]");
    if (cmdAction) {
      runCmdAction(cmdAction.getAttribute("data-cmd-action"));
      closeCmd();
      return;
    }

    var modal = $("[data-cmd-modal]");
    if (modal && target === modal) closeCmd();
  });

  document.addEventListener("input", function (e) {
    var target = e.target;
    if (!(target instanceof Element)) return;
    if (target.hasAttribute("data-recruiter-note")) {
      var rid = target.getAttribute("data-recruiter-note");
      state.recruiterNotes[rid] = target.value;
      var foot = target.parentElement && $(".note-foot span", target.parentElement);
      if (foot) {
        var len = target.value.length;
        foot.textContent = len + " / 300 chars";
        foot.style.color = len > 300 ? "#fca5a5" : "#93c5fd";
      }
    }
    if (target.hasAttribute("data-cmd-input")) {
      renderCmdList(target.value);
    }
  });

  function copyText(text, btn) {
    var done = function () {
      btn.setAttribute("data-copied", "true");
      btn.innerHTML = icon("check", "icon-sm");
      window.setTimeout(function () {
        btn.removeAttribute("data-copied");
        btn.innerHTML = icon("copy", "icon-sm");
      }, 1700);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, done);
    } else {
      done();
    }
  }

  /* ================================================================ CTRL+K PALETTE */

  var CMD_ITEMS = [
    { id: "view:dashboard", icon: "home", pt: "Preview: Dashboard Today & Funil", en: "Preview: Today Dashboard & Funnel", kind: "UI" },
    { id: "view:jobs", icon: "briefcase", pt: "Preview: Vagas & Nota ATS", en: "Preview: Jobs & ATS Match", kind: "UI" },
    { id: "view:apply", icon: "file-text", pt: "Preview: Apply Studio (LaTeX PDF)", en: "Preview: Apply Studio (LaTeX PDF)", kind: "UI" },
    { id: "view:applications", icon: "columns", pt: "Preview: Quadro Kanban", en: "Preview: Kanban Board", kind: "UI" },
    { id: "view:interviews", icon: "calendar-clock", pt: "Preview: Calendário de Entrevistas", en: "Preview: Interview Calendar", kind: "UI" },
    { id: "view:agent", icon: "rocket", pt: "Preview: Agentes ACP (OpenCode/Claude)", en: "Preview: ACP Agents (OpenCode/Claude)", kind: "UI" },
    { id: "sec:#fluxo", icon: "zap", pt: "Ir para: Fluxo completo", en: "Jump to: Connected Flow", kind: "Section" },
    { id: "sec:#detalhes", icon: "sparkles", pt: "Ir para: Telas do app em detalhe", en: "Jump to: App Screens in Detail", kind: "Section" },
    { id: "sec:#instalar", icon: "download", pt: "Ir para: Instalar no Linux", en: "Jump to: Install on Linux", kind: "Section" }
  ];

  function openCmd() {
    var modal = $("[data-cmd-modal]");
    var input = $("[data-cmd-input]");
    if (!modal) return;
    modal.hidden = false;
    if (input) { input.value = ""; input.focus(); }
    renderCmdList("");
  }

  function closeCmd() {
    var modal = $("[data-cmd-modal]");
    if (modal) modal.hidden = true;
  }

  function renderCmdList(query) {
    var list = $("[data-cmd-list]");
    if (!list) return;
    var q = (query || "").toLowerCase().trim();
    var matches = CMD_ITEMS.filter(function (item) {
      return !q || item[lang].toLowerCase().indexOf(q) !== -1;
    });
    list.innerHTML = matches.map(function (item, idx) {
      return '<li class="cmd-item"><button type="button" class="' + (idx === 0 ? "is-sel" : "") + '" data-cmd-action="' + item.id + '">' +
        icon(item.icon, "icon-sm") + '<span>' + esc(item[lang]) + '</span><span class="cmd-kind">' + item.kind + '</span></button></li>';
    }).join("");
  }

  function runCmdAction(action) {
    if (action.indexOf("view:") === 0) {
      setHeroView(action.slice(5));
      var stage = $("[data-hero-stage]");
      if (stage) stage.scrollIntoView({ behavior: "smooth", block: "center" });
    } else if (action.indexOf("sec:") === 0) {
      var target = $(action.slice(4));
      if (target) target.scrollIntoView({ behavior: "smooth" });
    }
  }

  document.addEventListener("keydown", function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      var modal = $("[data-cmd-modal]");
      if (modal && !modal.hidden) closeCmd(); else openCmd();
    } else if (e.key === "Escape") {
      closeCmd();
    }
  });

  /* ================================================================ ANIMATIONS */

  function initScrollEffects() {
    var header = $("[data-header]");
    var sentinel = $("[data-nav-sentinel]");
    var bezel = $("[data-hero-bezel]");
    var navLinks = $all(".site-nav a[href^='#']");
    var sections = navLinks.map(function (a) { return $(a.getAttribute("href")); }).filter(Boolean);
    var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var ticking = false;

    if (header && sentinel && "IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        header.classList.toggle("is-scrolled", !entries[0].isIntersecting);
      }).observe(sentinel);
    }

    function update() {
      ticking = false;
      var y = window.scrollY || 0;
      var maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      document.documentElement.style.setProperty("--scroll-progress", Math.min(1, y / maxScroll).toFixed(4));

      if (bezel && !reduced) {
        var rect = bezel.getBoundingClientRect();
        var progress = Math.max(0, Math.min(1, 1 - (rect.top - 120) / 520));
        var tilt = (1 - progress) * 6.5;
        var scale = 0.975 + progress * 0.025;
        bezel.style.setProperty("--hero-tilt", tilt.toFixed(2) + "deg");
        bezel.style.setProperty("--hero-scale", scale.toFixed(4));
      }

      var currentId = "";
      sections.forEach(function (sec) {
        if (sec.getBoundingClientRect().top <= 160) currentId = "#" + sec.id;
      });
      navLinks.forEach(function (a) {
        a.setAttribute("aria-current", String(a.getAttribute("href") === currentId));
      });
    }

    window.addEventListener("scroll", function () {
      if (!ticking) { ticking = true; window.requestAnimationFrame(update); }
    }, { passive: true });
    update();
  }

  function initSpotlightHover() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    document.addEventListener("pointermove", function (e) {
      var el = e.target instanceof Element ? e.target.closest("[data-spotlight]") : null;
      if (!el) return;
      var r = el.getBoundingClientRect();
      el.style.setProperty("--mx", (e.clientX - r.left).toFixed(1) + "px");
      el.style.setProperty("--my", (e.clientY - r.top).toFixed(1) + "px");
    }, { passive: true });
  }

  function initRevealAndCounters() {
    var nodes = $all("[data-reveal]");
    var counters = $all("[data-count]");
    if (!("IntersectionObserver" in window)) {
      nodes.forEach(function (n) { n.classList.add("is-in"); });
      return;
    }

    var obs = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-in");
        obs.unobserve(entry.target);
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.06 });
    nodes.forEach(function (n) { obs.observe(n); });

    var countObs = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        animateCount(entry.target);
        countObs.unobserve(entry.target);
      });
    }, { threshold: 0.4 });
    counters.forEach(function (c) { countObs.observe(c); });
  }

  function animateCount(el) {
    var target = Number(el.getAttribute("data-count"));
    if (!target || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.textContent = String(target);
      return;
    }
    var start = performance.now();
    var duration = 900;
    function tick(now) {
      var p = Math.min(1, (now - start) / duration);
      var eased = 1 - Math.pow(1 - p, 3);
      el.textContent = String(Math.round(target * eased));
      if (p < 1) window.requestAnimationFrame(tick);
    }
    window.requestAnimationFrame(tick);
  }

  function initPipelineAutoCycle() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    window.setInterval(function () {
      if (state.pipePaused) return;
      state.pipeIndex = (state.pipeIndex + 1) % 5;
      renderPipeline();
    }, 5500);
  }

  /* ================================================================ GITHUB RELEASE */

  function applyRelease(rel) {
    if (!rel || !rel.version) return;
    $all('[data-release="version"]').forEach(function (el) { el.textContent = rel.version; });
    if (rel.appimageFile) {
      $all('[data-release="appimage-file"]').forEach(function (el) { el.textContent = rel.appimageFile; });
    }
    if (rel.appimageUrl) {
      $all('[data-release-href="appimage"]').forEach(function (el) { el.setAttribute("href", rel.appimageUrl); });
    }
    if (rel.pageUrl) {
      $all('[data-release-href="page"]').forEach(function (el) { el.setAttribute("href", rel.pageUrl); });
    }
  }

  function loadLatestRelease() {
    var cachedRaw = store(RELEASE_KEY);
    if (cachedRaw) {
      try {
        var cached = JSON.parse(cachedRaw);
        if (cached && Date.now() - cached.ts < RELEASE_TTL) {
          applyRelease(cached.data);
          return;
        }
      } catch (_) {}
    }
    if (typeof window.fetch !== "function") return;
    window.fetch("https://api.github.com/repos/" + REPO + "/releases/latest", { headers: { Accept: "application/vnd.github+json" } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (json) {
        if (!json || !json.tag_name) return;
        var assets = Array.isArray(json.assets) ? json.assets : [];
        var appimage = assets.find(function (a) { return /\.AppImage$/i.test(a.name || ""); });
        var data = {
          version: json.tag_name,
          pageUrl: json.html_url || RELEASES_URL,
          appimageFile: appimage ? appimage.name : "work-tracker-" + json.tag_name.replace(/^v/, "") + "-x86_64.AppImage",
          appimageUrl: appimage ? appimage.browser_download_url : RELEASES_URL
        };
        store(RELEASE_KEY, JSON.stringify({ ts: Date.now(), data: data }));
        applyRelease(data);
      })
      .catch(function () {});
  }

  /* ================================================================ BOOT */

  function init() {
    var yearEl = $("[data-year]");
    if (yearEl) yearEl.textContent = String(new Date().getFullYear());
    capturePortuguese();
    applyLang(lang);
    initScrollEffects();
    initSpotlightHover();
    initRevealAndCounters();
    initPipelineAutoCycle();
    loadLatestRelease();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
