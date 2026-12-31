import { useState } from "react";

const features = [
  { icon: "✦", title: "تحويل الأفكار إلى فيديو", text: "ابدأ بفكرة أو قصة، ودع مساحة العمل تساعدك على تحويلها إلى مشروع فيديو منظم." },
  { icon: "▤", title: "تحليل المحتوى وبناء المشاهد", text: "حلّل النصوص والمصادر، ثم أنشئ سيناريو ومشاهد ولوحات قصصية قابلة للمراجعة." },
  { icon: "◉", title: "مصادر مرئية متعددة", text: "استخدم الصور والفيديوهات المرفوعة أو أنشئ وسائط جديدة بمساعدة أدوات الذكاء الاصطناعي." },
  { icon: "♫", title: "الصوت والحوار", text: "خطط للتعليق الصوتي والحوار والشخصيات واللغات، مع إبقاء القرار النهائي بيدك." },
];

const workflow = [
  ["01", "أنشئ مشروعك", "ابدأ بفكرة أو أضف النصوص والمواد التي تريد تحليلها."],
  ["02", "خطط واكتب", "راجع التحليل والسيناريو والمشاهد قبل بدء الإنتاج."],
  ["03", "أنشئ وراجع", "تابع مراحل العمل وراجع الفيديو النهائي قبل اعتماده."],
];

export default function App() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [language, setLanguage] = useState<"ar" | "en" | "fr">("ar");

  const copy = {
    ar: { nav: ["المميزات", "كيف يعمل", "عن المصنع"], eyebrow: "استوديو صناعة الفيديو بالذكاء الاصطناعي", title: "حوّل أفكارك إلى", accent: "قصص مرئية مميزة", desc: "من الفكرة والسيناريو إلى المشاهد والصوت والفيديو النهائي — مساحة عمل إبداعية تمنحك التحكم في كل خطوة.", start: "ابدأ رحلتك", explore: "اكتشف طريقة العمل", badge: "إبداعك يبدأ من هنا", section: "كل ما تحتاجه لصناعة فيديو متكامل", sub: "أدوات مترابطة تساعدك على الانتقال من الفكرة إلى فيديو جاهز للمراجعة.", process: "رحلة الإنتاج، خطوة بخطوة", processSub: "أنت صاحب القرار في كل مرحلة، من التخطيط إلى اعتماد النتيجة.", footer: "منصة إبداعية لصناعة الفيديوهات — تحكم كامل وقرارك دائماً أولاً." },
    en: { nav: ["Features", "How it works", "About"], eyebrow: "AI video creation studio", title: "Turn your ideas into", accent: "remarkable visual stories", desc: "From idea and script to scenes, sound and final video — a creative workspace that keeps you in control at every step.", start: "Get started", explore: "Explore the workflow", badge: "Your creativity starts here", section: "Everything you need to create a complete video", sub: "Connected tools that help move your project from an idea to a video ready for review.", process: "Your production journey, step by step", processSub: "You stay in control from planning through final approval.", footer: "A creative video production platform — your work, your decisions." },
    fr: { nav: ["Fonctionnalités", "Comment ça marche", "À propos"], eyebrow: "Studio de création vidéo IA", title: "Transformez vos idées en", accent: "histoires visuelles remarquables", desc: "De l'idée au scénario, aux scènes, au son et à la vidéo finale — un espace créatif qui vous laisse le contrôle.", start: "Commencer", explore: "Découvrir le processus", badge: "Votre créativité commence ici", section: "Tout pour créer une vidéo complète", sub: "Des outils connectés pour faire évoluer votre projet de l'idée à la vidéo prête à être examinée.", process: "Votre parcours de production", processSub: "Vous gardez le contrôle à chaque étape.", footer: "Une plateforme créative de production vidéo — vos choix restent prioritaires." },
  }[language];

  const dir = language === "ar" ? "rtl" : "ltr";

  return (
    <main dir={dir}>
      <header className="topbar">
        <a className="brand" href="#home" aria-label="SLIMANI AI VIDEOS FACTORY home">
          <span className="brand-mark">S<span>✦</span></span>
          <span className="brand-name">SLIMANI <b>AI</b><small>VIDEOS FACTORY</small></span>
        </a>
        <button className="menu-toggle" onClick={() => setMenuOpen(!menuOpen)} aria-label="Toggle navigation" aria-expanded={menuOpen}>☰</button>
        <nav className={menuOpen ? "nav-links open" : "nav-links"}>
          <a href="#features" onClick={() => setMenuOpen(false)}>{copy.nav[0]}</a>
          <a href="#workflow" onClick={() => setMenuOpen(false)}>{copy.nav[1]}</a>
          <a href="#about" onClick={() => setMenuOpen(false)}>{copy.nav[2]}</a>
        </nav>
        <div className="top-actions">
          <label className="language-select"><span className="sr-only">Language</span>
            <select value={language} onChange={(e) => setLanguage(e.target.value as "ar" | "en" | "fr")} aria-label="Language">
              <option value="ar">العربية</option><option value="en">English</option><option value="fr">Français</option>
            </select>
          </label>
          <a className="login-link" href="#start">تسجيل الدخول</a>
        </div>
      </header>

      <section className="hero" id="home">
        <div className="hero-glow glow-one" /><div className="hero-glow glow-two" />
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-dot" />{copy.eyebrow}</div>
          <h1>{copy.title}<br /><span>{copy.accent}</span></h1>
          <p className="hero-description">{copy.desc}</p>
          <div className="hero-actions">
            <a className="button button-primary" href="#start">{copy.start}<span>←</span></a>
            <a className="button button-quiet" href="#workflow"><span className="play-icon">▶</span>{copy.explore}</a>
          </div>
          <div className="hero-note"><span className="note-star">✧</span>{copy.badge}</div>
        </div>
        <div className="hero-art" aria-label="Abstract cinematic video creation illustration">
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

      <section className="trust-strip">
        <span>فكرتك</span><i>✦</i><span>السيناريو</span><i>✦</i><span>المشاهد</span><i>✦</i><span>الصوت</span><i>✦</i><span>الفيديو النهائي</span>
      </section>

      <section className="section features-section" id="features">
        <div className="section-heading"><span className="section-kicker">THE CREATIVE WORKSPACE</span><h2>{copy.section}</h2><p>{copy.sub}</p></div>
        <div className="feature-grid">
          {features.map((feature) => <article className="feature-card" key={feature.title}><div className="feature-icon">{feature.icon}</div><h3>{feature.title}</h3><p>{feature.text}</p><span className="card-arrow">↗</span></article>)}
        </div>
      </section>

      <section className="workflow-section" id="workflow">
        <div className="section-heading"><span className="section-kicker">SIMPLE CREATIVE FLOW</span><h2>{copy.process}</h2><p>{copy.processSub}</p></div>
        <div className="workflow-grid">{workflow.map(([number, title, text]) => <article className="workflow-card" key={number}><span className="step-number">{number}</span><div><h3>{title}</h3><p>{text}</p></div></article>)}</div>
      </section>

      <section className="closing-cta" id="start"><div><span className="section-kicker">SLIMANI AI VIDEOS FACTORY</span><h2>قصتك تستحق أن تُروى</h2><p>ابدأ بتشكيل فكرتك، واحتفظ بالتحكم في كل قرار إبداعي.</p></div><a className="button button-primary" href="mailto:hello@example.com">ابدأ الآن <span>←</span></a></section>

      <footer id="about"><a className="brand footer-brand" href="#home"><span className="brand-mark">S<span>✦</span></span><span className="brand-name">SLIMANI <b>AI</b><small>VIDEOS FACTORY</small></span></a><p>{copy.footer}</p><span className="copyright">© 2026 SLIMANI AI VIDEOS FACTORY</span></footer>
    </main>
  );
}