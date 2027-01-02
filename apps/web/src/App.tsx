import { useMemo, useState } from "react";

type Page = "home" | "sections" | "projects" | "owner" | "login";
type Lang = "en" | "ar";
const centers = [
  {id:"factory",n:"01",title:"Factory & Projects",ar:"المصنع والمشاريع",desc:"Manage Core Factory, projects, production workflow and tasks.",arDesc:"إدارة المصنع الأساسي والمشاريع وسير الإنتاج والمهام.",icon:"▣",pages:["Factory Settings","Projects","Production Workflow","Production Tasks"]},
  {id:"sections",n:"02",title:"My Sections",ar:"أقسامي",desc:"Create and manage independent sections without affecting shared resources.",arDesc:"إنشاء وإدارة الأقسام المستقلة دون التأثير على الموارد المشتركة.",icon:"▦",pages:["All Sections","Section Builder","Section Testing","Dependencies & Resources"]},
  {id:"ai",n:"03",title:"AI Agents & Tools",ar:"وكلاء وأدوات الذكاء الاصطناعي",desc:"Manage shared AI agents, models, tools and their configurations.",arDesc:"إدارة وكلاء الذكاء الاصطناعي والنماذج والأدوات وإعداداتها.",icon:"✧",pages:["AI Agents","AI Models","Tools & Integrations","Agent Configuration"]},
  {id:"media",n:"04",title:"Media & Storage",ar:"الوسائط والتخزين",desc:"Review media resources, storage and shared assets.",arDesc:"مراجعة الوسائط ومساحات التخزين والموارد المشتركة.",icon:"▧",pages:["Media Library","Storage Overview","Media Sources","Shared Resources"]},
  {id:"security",n:"05",title:"Security",ar:"الأمان",desc:"Manage owner access, active sessions and security records.",arDesc:"إدارة دخول المالك والجلسات النشطة وسجلات الأمان.",icon:"◇",pages:["Password & Access","Active Sessions","Security Activity","Login Protection","System Logs"]},
  {id:"settings",n:"06",title:"Site Settings",ar:"إعدادات الموقع",desc:"Control general settings, language, appearance and maintenance.",arDesc:"التحكم بالإعدادات العامة واللغة والمظهر والصيانة.",icon:"⚙",pages:["General Settings","Language","Appearance","Maintenance"]}
] as const;
const subDescriptions:Record<string,string> = {
 "Factory Settings":"Core Factory status and production-wide settings. Core Factory is protected and cannot be deleted.",
 "Projects":"Open and manage existing projects. Archive or delete only after checking related files and dependencies.",
 "Production Workflow":"Configure the nine production stages, their order and owner-approval gates.",
 "Production Tasks":"Review task status, failures, reasons and safe retry actions.",
 "All Sections":"Core Factory is always protected. Optional sections appear here according to their real status.",
 "Section Builder":"Create an independent section with its name, description, icon, pages and workflow.",
 "Section Testing":"Test a section before activation. Draft and Testing sections are not shown as active on Home.",
 "Dependencies & Resources":"Review shared agents, tools and services before disabling or deleting an optional section.",
 "AI Agents":"Manage shared AI agents and their responsibilities.",
 "AI Models":"Review available model connections and configurations.",
 "Tools & Integrations":"Manage connected tools and service integrations.",
 "Agent Configuration":"Configure agent instructions, capabilities and permitted workflows.",
 "Media Library":"Browse project media and generated assets.",
 "Storage Overview":"Review existing storage locations and usage.",
 "Media Sources":"Manage permitted upload and media-source options.",
 "Shared Resources":"Review shared assets without removing resources used by other sections.",
 "Password & Access":"Owner-only access settings. Existing credentials remain unchanged in this preview.",
 "Active Sessions":"Review active device sessions and revoke a selected session or other sessions.",
 "Security Activity":"Review owner access and security activity.",
 "Login Protection":"Review existing login protection settings.",
 "System Logs":"Review system events without recording passwords, tokens or secret keys.",
 "General Settings":"Studio identity and general behaviour.",
 "Language":"Choose English or Arabic for the interface. Production content languages are configured separately.",
 "Appearance":"Studio colours, layout and responsive display preferences.",
 "Maintenance":"Show maintenance state and reason; pause new jobs safely without corrupting running jobs."
};
const navItems = [
 {id:"home" as Page,label:"Home",ar:"الرئيسية",icon:"⌂"},
 {id:"sections" as Page,label:"My Sections",ar:"أقسامي",icon:"▦"},
 {id:"projects" as Page,label:"Projects",ar:"المشاريع",icon:"▤"},
 {id:"owner" as Page,label:"Owner Center",ar:"مركز المالك",icon:"⚙"}
];
export default function App(){
 const [page,setPage]=useState<Page>("home");
 const [lang,setLang]=useState<Lang>("en");
 const [center,setCenter]=useState("factory");
 const [sub,setSub]=useState("");
 const [expanded,setExpanded]=useState(true);
 const [sectionFilter,setSectionFilter]=useState("All");
 const [query,setQuery]=useState("");
 const rtl=lang==="ar";
 const current=centers.find(c=>c.id===center)||centers[0];
 const go=(p:Page)=>{setPage(p);setSub("");window.scrollTo({top:0,behavior:"smooth"});};
 const openCenter=(id:string)=>{setCenter(id);setSub("");setPage("owner");window.scrollTo({top:0,behavior:"smooth"});};
 const filtered=useMemo(()=>["Core Factory"].filter(x=>x.toLowerCase().includes(query.toLowerCase())),[query]);
 const label=(en:string,ar:string)=>rtl?ar:en;
 return <div className="studio" dir={rtl?"rtl":"ltr"}>
  <header className="header">
   <button className="brand" onClick={()=>go("home")}><span className="brand-mark">S<span>✦</span></span><span className="brand-copy"><b>SLIMANI AI STUDIO</b><small>YOUR PERSONAL CREATIVE WORKSPACE</small></span></button>
   <div className="header-right"><span className="owner-chip"><i/> PERSONAL · OWNER</span><button className="language" onClick={()=>setLang(rtl?"en":"ar")}>{rtl?"English":"العربية"}</button><button className="owner-button" onClick={()=>go("owner")}>{label("Owner Center","مركز المالك")} <span>↗</span></button></div>
  </header>
  <div className="shell">
   <aside className="sidebar">
    <div className="nav-caption">{label("WORKSPACE","مساحة العمل")}</div>
    {navItems.map(item=><button key={item.id} className={"nav-item "+(page===item.id?"active":"")} onClick={()=>go(item.id)}><span className="nav-icon">{item.icon}</span><span>{label(item.label,item.ar)}</span></button>)}
    <div className="sidebar-bottom"><span className="tiny-lock">◇</span><b>{label("Private workspace","مساحة خاصة")}</b><small>{label("Single protected owner account","حساب مالك واحد محمي")}</small></div>
   </aside>
   <main className="main">
    {page==="home"&&<Home lang={lang} onSections={()=>go("sections")} onProjects={()=>go("projects")} onOwner={()=>go("owner")} onCreate={()=>go("projects")}/>}
    {page==="sections"&&<section className="page">
      <PageHeading eyebrow={label("YOUR WORKSPACE","مساحة العمل")} title={label("My Sections","أقسامي")} desc={label("Your core factory and independent studio sections.","المصنع الأساسي والأقسام المستقلة الخاصة بك.")}/>
      <div className="toolbar"><input value={query} onChange={e=>setQuery(e.target.value)} placeholder={label("Search sections…","ابحث عن قسم…")}/><div className="filters">{["All","Active","Draft","Testing","Disabled"].map(f=><button key={f} className={sectionFilter===f?"selected":""} onClick={()=>setSectionFilter(f)}>{label(f,({All:"الكل",Active:"نشط",Draft:"مسودة",Testing:"قيد الاختبار",Disabled:"معطل"} as Record<string,string>)[f])}</button>)}</div></div>
      <div className="section-card protected"><div className="section-symbol">▣</div><div className="section-info"><div className="title-line"><h3>Core Factory</h3><span className="protected-label">{label("PROTECTED","محمي")}</span></div><p>{label("Main AI Video Factory production system. This section cannot be deleted or disabled.","نظام إنتاج الفيديو الأساسي. لا يمكن حذف هذا القسم أو تعطيله.")}</p></div><button className="small-gold" onClick={()=>go("projects")}>{label("Open Factory","فتح المصنع")} ↗</button></div>
      <div className="empty-sections"><span className="empty-icon">＋</span><h3>{label("No additional sections yet","لا توجد أقسام إضافية حالياً")}</h3><p>{label("Independent sections you create and activate will appear here. Draft and Testing sections stay hidden from your active workspace.","ستظهر هنا الأقسام المستقلة بعد إنشائها وتفعيلها. تبقى أقسام المسودة والاختبار خارج مساحة العمل النشطة.")}</p><button className="gold-action" onClick={()=>{openCenter("sections");setSub("Section Builder")}}>{label("Create New Section","إنشاء قسم جديد")} <b>←</b></button></div>
    </section>}
    {page==="projects"&&<section className="page"><PageHeading eyebrow={label("YOUR WORKSPACE","مساحة العمل")} title={label("Projects","المشاريع")} desc={label("Your projects stay in the existing workspace.","تبقى مشاريعك ضمن مساحة العمل الحالية.")}/><div className="empty-sections"><span className="empty-icon">▤</span><h3>{label("Your project workspace","مساحة مشاريعك")}</h3><p>{label("Project records will appear here when the existing data connection is restored. No sample projects or invented counts are displayed.","ستظهر المشاريع عند إعادة ربط البيانات الحالية. لا نعرض مشاريع تجريبية أو أرقاماً غير حقيقية.")}</p><button className="gold-action" onClick={()=>go("owner")}>{label("Open Owner Center","فتح مركز المالك")} <b>←</b></button></div></section>}
    {page==="login"&&<section className="page"><div className="login-card"><span className="brand-mark big">S✦</span><h2>{label("Owner Login","دخول المالك")}</h2><p>{label("Private access to your personal studio.","دخول خاص إلى الاستوديو الشخصي.")}</p><label>{label("Password","كلمة المرور")}</label><input type="password" placeholder={label("Enter your password","أدخل كلمة المرور")}/><button className="gold-action">{label("Continue","متابعة")} ←</button><small>{label("Single owner account · No public registration","حساب مالك واحد · لا يوجد تسجيل عام")}</small></div></section>}
    {page==="owner"&&<section className="page owner-page">
      <div className="owner-intro"><div><span className="eyebrow">{label("PERSONAL · PRIVATE · OWNER ONLY","شخصي · خاص · للمالك فقط")}</span><h1>{label("SLIMANI AI STUDIO","SLIMANI AI STUDIO")}<br/><em>{label("Owner Center","مركز المالك")}</em></h1><p>{label("Manage your studio, tools and resources from one place.","إدارة موقعك وأدواتك ومواردك من مكان واحد.")}</p></div><div className="owner-seal"><span>✦</span><b>OWNER</b><small>CONTROL CENTER</small></div></div>
      {!sub?<><div className="center-heading"><div><span className="eyebrow">{label("OWNER CONTROL","إدارة المالك")}</span><h2>{label("Management Centers","مراكز الإدارة")}</h2><p>{label("Choose a center to manage its settings and tools.","اختر المركز لإدارة إعداداته وأدواته.")}</p></div></div>
       <div className="center-grid">{centers.map(c=><button className="center-card" key={c.id} onClick={()=>setCenter(c.id)}><div className="center-card-top"><span className="center-number">{c.n}</span><span className="center-icon">{c.icon}</span></div><h3>{label(c.title,c.ar)}</h3><p>{label(c.desc,c.arDesc)}</p><span className="open-center">{label("OPEN CENTER","فتح المركز")} <b>↗</b></span></button>)}</div>
       <div className="owner-footnote"><span>◇</span>{label("One owner account · No additional users · No subscriptions · Shared resources are protected","حساب مالك واحد · دون مستخدمين إضافيين · دون اشتراكات · حماية الموارد المشتركة")}</div>
      </>:<><button className="back-link" onClick={()=>setSub("")}>← {label("All Owner Centers","جميع مراكز المالك")}</button><div className="detail-head"><div className="detail-icon">{current.icon}</div><div><span className="eyebrow">{label("OWNER CENTER","مركز المالك")} / {current.n}</span><h2>{label(current.title,current.ar)}</h2><p>{label(current.desc,current.arDesc)}</p></div></div>
       <div className="sub-layout"><div className="sub-nav">{current.pages.map(p=><button key={p} className={sub===p?"chosen":""} onClick={()=>setSub(p)}>{label(p,subArabic(p))}<span>›</span></button>)}</div><div className="sub-content"><span className="eyebrow">{label("MANAGEMENT PAGE","صفحة الإدارة")}</span><h3>{label(sub,subArabic(sub))}</h3><p>{subDescriptions[sub]}</p>{sub==="Factory Settings"&&<div className="protected-note">◇ {label("Core Factory is protected and cannot be deleted or disabled.","المصنع الأساسي محمي ولا يمكن حذفه أو تعطيله.")}</div>}{sub==="All Sections"&&<div className="section-card protected compact"><div className="section-symbol">▣</div><div className="section-info"><h3>Core Factory</h3><p>{label("Protected core production system","نظام الإنتاج الأساسي المحمي")}</p></div><span className="protected-label">{label("PROTECTED","محمي")}</span></div>}{sub==="Section Builder"&&<div className="builder-fields"><label>{label("Section Name","اسم القسم")}<input placeholder={label("Enter section name","أدخل اسم القسم")}/></label><label>{label("Description","الوصف")}<textarea placeholder={label("Describe what this section does","اشرح وظيفة هذا القسم")}/></label><label>{label("Icon","الأيقونة")}<select><option>✦</option><option>▣</option><option>◈</option></select></label><div className="protected-note">{label("A new section remains Draft until it has been configured, tested and activated.","يبقى القسم الجديد مسودة حتى إعداده واختباره وتفعيله.")}</div></div>}{sub==="Active Sessions"&&<div className="protected-note">{label("Session list will be loaded from the existing owner security service. You can revoke a selected device session or all other sessions when connected.","سيتم تحميل الجلسات من خدمة أمان المالك الحالية. يمكنك إلغاء جلسة جهاز محدد أو جميع الجلسات الأخرى بعد الربط.")}</div>}{sub==="Maintenance"&&<div className="protected-note">{label("Maintenance must stop new jobs safely and must not interrupt running jobs.","يجب أن توقف الصيانة المهام الجديدة بأمان دون مقاطعة المهام الجارية.")}</div>}<div className="page-status">{label("DESIGN STRUCTURE · CONNECTION PENDING","هيكل التصميم · الربط قيد التنفيذ")}</div></div></div></>}
    </section>}
    <footer className="footer"><b>SLIMANI AI STUDIO</b><span>{label("Personal · Private · Owner Only","شخصي · خاص · للمالك فقط")}</span></footer>
   </main>
  </div>
 </div>;
}
function Home({lang,onSections,onProjects,onOwner,onCreate}:{lang:Lang;onSections:()=>void;onProjects:()=>void;onOwner:()=>void;onCreate:()=>void}){
 const ar=lang==="ar",t=(en:string,arText:string)=>ar?arText:en;
 return <section className="page home-page">
  <div className="home-topline"><span className="eyebrow">{t("YOUR PERSONAL AI STUDIO (OWNER)","استوديو الذكاء الاصطناعي الشخصي (المالك)")}</span><span className="home-date">{t("PRIVATE WORKSPACE","مساحة خاصة")}</span></div>
  <div className="welcome"><div><span className="eyebrow">{t("WELCOME BACK","مرحباً بعودتك")}</span><h1>{t("Welcome Back!","مرحباً بعودتك!")}</h1><p>{t("Your creative workspace is ready.","مساحة عملك الإبداعية جاهزة.")}</p></div><div className="welcome-orbit"><span className="orbit-star">✦</span><span className="orbit-ring"/></div></div>
  <div className="overview-head"><div><span className="eyebrow">{t("WORKSPACE OVERVIEW","نظرة عامة على مساحة العمل")}</span><h2>{t("Your Studio at a Glance","استوديوك في لمحة")}</h2></div><button className="gold-action" onClick={onCreate}>{t("Create New Project","إنشاء مشروع جديد")} <b>←</b></button></div>
  <div className="overview-grid"><div className="overview-card"><span className="overview-icon">▤</span><div><small>{t("TOTAL PROJECTS","إجمالي المشاريع")}</small><strong>—</strong><p>{t("Your saved projects","مشاريعك المحفوظة")}</p></div></div><div className="overview-card"><span className="overview-icon">▦</span><div><small>{t("ACTIVE SECTIONS","الأقسام النشطة")}</small><strong>—</strong><p>{t("Core and activated sections","المصنع والأقسام المفعّلة")}</p></div></div></div>
  <div className="home-section-head"><div><span className="eyebrow">{t("YOUR WORKSPACE","مساحة عملك")}</span><h2>{t("My Sections","أقسامي")}</h2></div><button className="view-link" onClick={onSections}>{t("View All","عرض الكل")} ↗</button></div>
  <div className="home-section-card"><span className="section-symbol">▣</span><div className="section-info"><div className="title-line"><h3>Core Factory</h3><span className="protected-label">{t("PROTECTED","محمي")}</span></div><p>{t("Your main AI video production workspace.","مساحة إنتاج الفيديو الرئيسية.")}</p></div><button className="arrow-button" onClick={onProjects}>↗</button></div>
  <div className="home-section-head recent-head"><div><span className="eyebrow">{t("CONTINUE YOUR WORK","تابع عملك")}</span><h2>{t("Recent Projects","المشاريع الأخيرة")}</h2></div><button className="view-link" onClick={onProjects}>{t("View All","عرض الكل")} ↗</button></div>
  <div className="recent-empty"><span>▤</span><div><b>{t("Your recent projects will appear here","ستظهر مشاريعك الأخيرة هنا")}</b><p>{t("Project information will be shown from your existing workspace.","ستُعرض معلومات المشاريع من مساحة العمل الحالية.")}</p></div></div>
  <button className="owner-home-card" onClick={onOwner}><span className="owner-home-icon">⚙</span><span><small>{t("PERSONAL · PRIVATE · OWNER ONLY","شخصي · خاص · للمالك فقط")}</small><b>{t("Owner Center","مركز المالك")}</b><em>{t("Manage your studio settings and resources.","إدارة إعدادات الاستوديو وموارده.")}</em></span><strong>↗</strong></button>
 </section>;
}
function PageHeading({eyebrow,title,desc}:{eyebrow:string;title:string;desc:string}){return <div className="page-heading"><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{desc}</p></div>}
function subArabic(s:string):string{return ({"Factory Settings":"إعدادات المصنع","Projects":"المشاريع","Production Workflow":"سير الإنتاج","Production Tasks":"مهام الإنتاج","All Sections":"جميع الأقسام","Section Builder":"منشئ الأقسام","Section Testing":"اختبار الأقسام","Dependencies & Resources":"التبعيات والموارد","AI Agents":"وكلاء الذكاء الاصطناعي","AI Models":"نماذج الذكاء الاصطناعي","Tools & Integrations":"الأدوات والتكاملات","Agent Configuration":"إعداد الوكلاء","Media Library":"مكتبة الوسائط","Storage Overview":"نظرة عامة على التخزين","Media Sources":"مصادر الوسائط","Shared Resources":"الموارد المشتركة","Password & Access":"كلمة المرور والدخول","Active Sessions":"الجلسات النشطة","Security Activity":"نشاط الأمان","Login Protection":"حماية الدخول","System Logs":"سجلات النظام","General Settings":"الإعدادات العامة","Language":"اللغة","Appearance":"المظهر","Maintenance":"الصيانة"} as Record<string,string>)[s]||s}
