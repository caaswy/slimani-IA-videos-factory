import { useEffect, useState } from "react";

type Language = "ar" | "en" | "fr";

const content = {
  ar: {
    nav: ["المميزات", "كيف يعمل", "عن المصنع"],
    login: "تسجيل الدخول قريباً",
    eyebrow: "استوديو صناعة الفيديو بالذكاء الاصطناعي",
    title: "حوّل أفكارك إلى",
    accent: "قصص مرئية مميزة",
    desc: "من الفكرة والسيناريو إلى المشاهد والصوت والفيديو النهائي — مساحة عمل إبداعية تمنحك التحكم في كل خطوة.",
    start: "ابدأ رحلتك",
    explore: "اكتشف طريقة العمل",
    badge: "إبداعك يبدأ من هنا",
    trust: ["فكرتك", "السيناريو", "المشاهد", "الصوت", "الفيديو النهائي"],
    section: "كل ما تحتاجه لصناعة فيديو متكامل",
    sub: "أدوات مترابطة تساعدك على الانتقال من الفكرة إلى فيديو جاهز للمراجعة.",
    featureLabel: "مساحة العمل الإبداعية",
    features: [
      ["✦", "تحويل الأفكار إلى فيديو", "ابدأ بفكرة أو قصة، ونظّمها في مشروع فيديو واضح الخطوات."],
      ["▤", "تحليل المحتوى وبناء المشاهد", "حلّل النصوص والمصادر، ثم أنشئ سيناريو ومشاهد ولوحات قصصية قابلة للمراجعة."],
      ["◉", "مصادر مرئية متعددة", "استخدم الصور والفيديوهات التي ترفعها أو أنشئ وسائط جديدة بمساعدة أدوات الذكاء الاصطناعي."],
      ["♫", "الصوت والحوار", "خطط للتعليق الصوتي والحوار والشخصيات واللغات، مع إبقاء القرار النهائي بيدك."]
    ],
    processLabel: "سير عمل إبداعي بسيط",
    process: "رحلة الإنتاج، خطوة بخطوة",
    processSub: "أنت صاحب القرار في كل مرحلة، من التخطيط إلى اعتماد النتيجة.",
    steps: [
      ["01", "أنشئ مشروعك", "ابدأ بفكرة أو أضف النصوص والمواد التي تريد تحليلها."],
      ["02", "خطط واكتب", "راجع التحليل والسيناريو والمشاهد قبل بدء الإنتاج."],
      ["03", "أنشئ وراجع", "تابع مراحل العمل وراجع الفيديو النهائي قبل اعتماده."]
    ],
    closingTitle: "قصتك تستحق أن تُروى",
    closingText: "ابدأ بتشكيل فكرتك، واحتفظ بالتحكم في كل قرار إبداعي.",
    closingButton: "اكتشف طريقة العمل",
    footer: "منصة إبداعية لصناعة الفيديوهات — تحكم كامل وقرارك دائماً أولاً.",
    languageLabel: "لغة الواجهة",
    menuLabel: "فتح أو إغلاق قائمة التنقل",
    artLabel: "رسم توضيحي تجريدي لصناعة الفيديو"
  },
  en: {
    nav: ["Features", "How it works", "About"],
    login: "Sign-in coming soon",
    eyebrow: "AI video creation studio",
    title: "Turn your ideas into",
    accent: "remarkable visual stories",
    desc: "From idea and script to scenes, sound and final video — a creative workspace that keeps you in control at every step.",
    start: "Get started",
    explore: "Explore the workflow",
    badge: "Your creativity starts here",
    trust: ["Your idea", "The script", "The scenes", "The sound", "Final video"],
    section: "Everything you need to create a complete video",
    sub: "Connected tools that help move your project from an idea to a video ready for review.",
    featureLabel: "The creative workspace",
    features: [
      ["✦", "Turn ideas into videos", "Start with an idea or story and shape it into a clear video project."],
      ["▤", "Content analysis and scene building", "Analyse scripts and source material, then create scripts, scenes and storyboards for review."],
      ["◉", "Flexible visual sources", "Use uploaded images and videos or create new media with AI-assisted tools."],
      ["♫", "Voice and dialogue", "Plan narration, dialogue, characters and languages while keeping the final say."]
    ],
    processLabel: "A simple creative flow",
    process: "Your production journey, step by step",
    processSub: "You stay in control from planning through final approval.",
    steps: [
      ["01", "Create your project", "Start with an idea or add the text and materials you want to analyse."],
      ["02", "Plan and write", "Review the analysis, script and scenes before production begins."],
      ["03", "Create and review", "Follow production progress and review the final video before approval."]
    ],
    closingTitle: "Your story deserves to be told",
    closingText: "Shape your idea and stay in control of every creative decision.",
    closingButton: "Explore the workflow",
    footer: "A creative video production platform — your work, your decisions.",
    languageLabel: "Interface language",
    menuLabel: "Open or close navigation",
    artLabel: "Abstract illustration of video creation"
  },
  fr: {
    nav: ["Fonctionnalités", "Comment ça marche", "À propos"],
    login: "Connexion bientôt",
    eyebrow: "Studio de création vidéo IA",
    title: "Transformez vos idées en",
    accent: "histoires visuelles remarquables",
    desc: "De l'idée au scénario, aux scènes, au son et à la vidéo finale — un espace créatif qui vous laisse le contrôle à chaque étape.",
    start: "Commencer",
    explore: "Découvrir le processus",
    badge: "Votre créativité commence ici",
    trust: ["Votre idée", "Le scénario", "Les scènes", "Le son", "La vidéo finale"],
    section: "Tout pour créer une vidéo complète",
    sub: "Des outils connectés pour faire évoluer votre projet de l'idée à la vidéo prête à être examinée.",
    featureLabel: "L'espace de création",
    features: [
      ["✦", "Transformez vos idées en vidéos", "Partez d'une idée ou d'une histoire et structurez votre projet vidéo."],
      ["▤", "Analyse et création des scènes", "Analysez les textes et les sources, puis préparez scénario, scènes et storyboard à valider."],
      ["◉", "Des sources visuelles variées", "Utilisez vos images et vidéos ou créez de nouveaux médias avec des outils IA."],
      ["♫", "Voix et dialogues", "Préparez narration, dialogues, personnages et langues tout en gardant la décision finale."]
    ],
    processLabel: "Un processus créatif simple",
    process: "Votre parcours de production, étape par étape",
    processSub: "Vous gardez le contrôle de la planification à la validation finale.",
    steps: [
      ["01", "Créez votre projet", "Partez d'une idée ou ajoutez les textes et ressources à analyser."],
      ["02", "Planifiez et rédigez", "Examinez l'analyse, le scénario et les scènes avant la production."],
      ["03", "Créez et vérifiez", "Suivez la production et examinez la vidéo finale avant validation."]
    ],
    closingTitle: "Votre histoire mérite d'être racontée",
    closingText: "Donnez forme à votre idée et gardez la maîtrise de chaque choix créatif.",
    closingButton: "Découvrir le processus",
    footer: "Une plateforme créative de production vidéo — vos choix restent prioritaires.",
    languageLabel: "Langue de l'interface",
    menuLabel: "Ouvrir ou fermer la navigation",
    artLabel: "Illustration abstraite de création vidéo"
  }
} as const;

export default function App() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [language, setLanguage] = useState<Language>("ar");
  const copy = content[language];
  const dir = language === "ar" ? "rtl" : "ltr";

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = dir;
  }, [language, dir]);

  return (
    <main dir={dir}>
      <header className="topbar">
        <a className="brand" href="#home" aria-label="SLIMANI AI VIDEOS FACTORY">
          <span className="brand-mark">S<span>✦</span></span>
          <span className="brand-name">SLIMANI <b>AI</b><small>VIDEOS FACTORY</small></span>
        </a>
        <button className="menu-toggle" onClick={() => setMenuOpen(!menuOpen)} aria-label={copy.menuLabel} aria-expanded={menuOpen}>☰</button>
        <nav className={menuOpen ? "nav-links open" : "nav-links"} aria-label="Main navigation">
          <a href="#features" onClick={() => setMenuOpen(false)}>{copy.nav[0]}</a>
          <a href="#workflow" onClick={() => setMenuOpen(false)}>{copy.nav[1]}</a>
          <a href="#about" onClick={() => setMenuOpen(false)}>{copy.nav[2]}</a>
        </nav>
        <div className="top-actions">
          <label className="language-select"><span className="sr-only">{copy.languageLabel}</span>
            <select value={language} onChange={(e) => setLanguage(e.target.value as Language)} aria-label={copy.languageLabel}>
              <option value="ar">العربية</option><option value="en">English</option><option value="fr">Français</option>
            </select>
          </label>
          <span className="login-link" aria-disabled="true">{copy.login}</span>
        </div>
      </header>

      <section className="hero" id="home">
        <div className="hero-glow glow-one" /><div className="hero-glow glow-two" />
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-dot" />{copy.eyebrow}</div>
          <h1>{copy.title}<br /><span>{copy.accent}</span></h1>
          <p className="hero-description">{copy.desc}</p>
          <div className="hero-actions">
            <a className="button button-primary" href="#workflow">{copy.start}<span>←</span></a>
            <a className="button button-quiet" href="#workflow"><span className="play-icon">▶</span>{copy.explore}</a>
          </div>
          <div className="hero-note"><span className="note-star">✧</span>{copy.badge}</div>
        </div>
        <div className="hero-art" role="img" aria-label={copy.artLabel}>
          <div className="orbit orbit-a" /><div className="orbit orbit-b" />
          <div className="visual-card card-back"><div className="tiny-bars"><i/><i/><i/><i/><i/></div><span>STORYBOARD</span></div>
          <div className="visual-card card-main">
            <div className="scene-sky"><div className="scene-sun" /><div className="scene-mountain mountain-a" /><div className="scene-mountain mountain-b" /><div className="scene-ground" /></div>
            <div className="scene-caption"><span className="live-dot" /> AI SCENE GENERATION <b>04:28</b></div>
            <div className="timeline"><i/><i/><i/><i/><i/><i/></div>
          </div>
          <div className="floating-chip chip-top"><span>✦</span> AI CREATIVE STUDIO</div>
          <div className="floating-chip chip-bottom"><span>◉</span> YOUR STORY, YOUR VISION</div>
          <div className="art-spark spark-a">✧</div><div className="art-spark spark-b">✦</div>
        </div>
      </section>

      <section className="trust-strip" aria-label="Production stages">
        {copy.trust.map((item, index) => <span className="trust-item" key={item}>{index > 0 && <i>✦</i>}{item}</span>)}
      </section>

      <section className="section features-section" id="features">
        <div className="section-heading"><span className="section-kicker">{copy.featureLabel}</span><h2>{copy.section}</h2><p>{copy.sub}</p></div>
        <div className="feature-grid">
          {copy.features.map(([icon, title, text]) => <article className="feature-card" key={title}><div className="feature-icon">{icon}</div><h3>{title}</h3><p>{text}</p><span className="card-arrow">↗</span></article>)}
        </div>
      </section>

      <section className="workflow-section" id="workflow">
        <div className="section-heading"><span className="section-kicker">{copy.processLabel}</span><h2>{copy.process}</h2><p>{copy.processSub}</p></div>
        <div className="workflow-grid">{copy.steps.map(([number, title, text]) => <article className="workflow-card" key={number}><span className="step-number">{number}</span><div><h3>{title}</h3><p>{text}</p></div></article>)}</div>
      </section>

      <section className="closing-cta" id="start"><div><span className="section-kicker">SLIMANI AI VIDEOS FACTORY</span><h2>{copy.closingTitle}</h2><p>{copy.closingText}</p></div><a className="button button-primary" href="#workflow">{copy.closingButton} <span>←</span></a></section>

      <footer id="about"><a className="brand footer-brand" href="#home"><span className="brand-mark">S<span>✦</span></span><span className="brand-name">SLIMANI <b>AI</b><small>VIDEOS FACTORY</small></span></a><p>{copy.footer}</p><span className="copyright">© 2026 SLIMANI AI VIDEOS FACTORY</span></footer>
    </main>
  );
}
