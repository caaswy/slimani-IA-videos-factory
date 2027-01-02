import { useMemo, useState } from "react";

type Lang = "en" | "ar";
type Page = "home" | "login" | "sections" | "projects" | "maintenance" | "owner" | "factory";
const centers = [
  { id: "dashboard", title: "Main Dashboard", desc: "A single overview of your studio." },
  { id: "factory-projects", title: "Factory & Projects", desc: "Manage the core factory and project workflow." },
  { id: "sections", title: "My Sections", desc: "Create and manage independent studio sections." },
  { id: "ai", title: "AI Agents & Tools", desc: "Manage shared agents, models and tools." },
  { id: "media", title: "Media & Storage", desc: "Review media resources and storage." },
  { id: "security", title: "Security", desc: "Password, active sessions and security activity." },
  { id: "settings", title: "Site Settings", desc: "Interface, preferences and development settings." }
];
const stages = [
  ["01","Project Foundation","Project inputs, original and translated text, source video and project settings."],
  ["02","Script & Storyboard","Approved source text, scenario, dynamic scenes and storyboard."],
  ["03","Media Planning","Scene-by-scene media requirements, sources and production plan."],
  ["04","Media Production","Upload or generate images and short clips for each scene."],
  ["05","Voice & Audio","Dialogue, narrator, dubbing, subtitles and original clip audio controls."],
  ["06","Final Assembly","Timeline, scene order, transitions, music, dialogue and narration."],
  ["07","Quality Control","Technical, visual, audio, story, subtitle and rights checks."],
  ["08","Final Approval","Review the locked version and approve or return it for correction."],
  ["09","Export","Export presets, file integrity and playback verification."]
] as const;
const adminPages: Record<string,string[]> = {
  dashboard:["Overview","Recent Activity","System Status"],
  "factory-projects":["Factory Overview","Projects","Production Queue","Workflow Settings"],
  sections:["All Sections","Section Builder","Section Dependencies"],
  ai:["AI Agents","AI Models","Tools & Integrations","Usage & Limits"],
  media:["Media Library","Storage Overview","Media Sources","Resource Usage"],
  security:["Password & Access","Active Sessions","Security Activity","Login Protection","System Logs"],
  settings:["General Settings","Interface & Languages","Navigation Settings","Site Development","Backup & Recovery"]
};
const sectionSamples = [
  ["Core Factory","Protected","Core video production workflow"],
  ["Video to Cartoon","Draft","Convert a source video into a cartoon-style project"],
  ["Written Story to Video","Draft","Turn a written story into a visual production"],
  ["Story to Cartoon","Draft","Create a cartoon story from written material"]
];
export default function App() {
  const [page,setPage] = useState<Page>("home");
  const [lang,setLang] = useState<Lang>("en");
  const [admin,setAdmin] = useState("dashboard");
  const [factoryStage,setFactoryStage] = useState(0);
  const [expanded,setExpanded] = useState(true);
  const [sectionFilter,setSectionFilter] = useState("All");
  const [search,setSearch] = useState("");
  const [notice,setNotice] = useState("");
  const rtl = lang === "ar";
  const title = page === "home" ? (rtl ? "مرحباً بك في SLIMANI AI STUDIO" : "Welcome to SLIMANI AI STUDIO")
    : page === "owner" ? "Personal Owner Center" : page === "factory" ? "AI Video Factory" :
      ({login:"Owner Login",sections:"My Sections",projects:"Projects",maintenance:"Maintenance"} as Record<string,string>)[page];
  const filteredSections = useMemo(()=>sectionSamples.filter(s=>(sectionFilter==="All" || s[1]===sectionFilter) && s[0].toLowerCase().includes(search.toLowerCase())),[sectionFilter,search]);
  const go = (p:Page)=>{setPage(p);setNotice("");window.scrollTo({top:0,behavior:"smooth"});};
  const msg = (s:string)=>setNotice(s);
  const card = (heading:string,desc:string,action?:()=>void,tag?:string)=><button className="tile" onClick={action || (()=>msg("This preview shows the approved page structure. Backend actions will be connected in the integration phase."))}><span className="tile-tag">{tag || "STUDIO"}</span><strong>{heading}</strong><span>{desc}</span><i>↗</i></button>;
  const adminCenter = centers.find(c=>c.id===admin) || centers[0];
  return <div className="app" dir={rtl?"rtl":"ltr"}>
    <header className="top"><button className="brand" onClick={()=>go("home")}><span className="mark">S<span>✦</span></span><span><b>SLIMANI AI STUDIO</b><small>PERSONAL CREATIVE WORKSPACE</small></span></button>
      <div className="top-actions"><span className="preview-pill"><i/> PREVIEW STRUCTURE</span><button className="lang" onClick={()=>setLang(rtl?"en":"ar")}>{rtl?"English":"العربية"}</button><button className="owner-shortcut" onClick={()=>go("owner")}>Owner Center</button></div>
    </header>
    <div className="layout">
      <aside className="sidebar">
        <div className="side-label">WORKSPACE</div>
        <button className={page==="home"?"active":""} onClick={()=>go("home")}>⌂ <span>Home</span></button>
        <button className={page==="sections"?"active":""} onClick={()=>go("sections")}>▦ <span>My Sections</span></button>
        <button className={page==="projects"?"active":""} onClick={()=>go("projects")}>▤ <span>Projects</span></button>
        <button className={page==="factory"?"active":""} onClick={()=>go("factory")}>✧ <span>AI Video Factory</span></button>
        <button className={page==="maintenance"?"active":""} onClick={()=>go("maintenance")}>◷ <span>Maintenance</span></button>
        <div className="side-label side-gap">OWNER ACCESS</div>
        <button className={page==="owner"?"active":""} onClick={()=>go("owner")}>⚙ <span>Owner Center</span></button>
        <button onClick={()=>go("login")}>⌑ <span>Owner Login</span></button>
        <div className="side-foot"><span className="status-dot"/> Personal owner workspace<br/><small>Single protected owner account</small></div>
      </aside>
      <main className="content">
        <div className="crumb">SLIMANI AI STUDIO <span>/</span> {page==="owner"? "OWNER CENTER":page==="factory"?"AI VIDEO FACTORY":page.toUpperCase()}</div>
        <div className="page-head"><div><span className="eyebrow">PERSONAL CREATIVE WORKSPACE</span><h1>{title}</h1><p>{page==="home"?"One workspace for planning, producing and managing your creative projects.":"Explore the complete page structure. Controls are presented as a preview until connected to the existing services."}</p></div>
          {page!=="login" && <button className="gold-btn" onClick={()=>page==="factory"?setFactoryStage(0):go("factory")}>{page==="factory"?"Factory Overview":"+ Create New Project"} <b>←</b></button>}
        </div>
        {notice && <div className="notice"><span>i</span>{notice}<button onClick={()=>setNotice("")}>×</button></div>}
        {page==="home" && <>
          <div className="welcome-panel"><div><span className="eyebrow">YOUR STUDIO, YOUR DECISIONS</span><h2>Turn your ideas into complete visual stories.</h2><p>Move from project foundation to script, scenes, media, audio, quality review and export — with owner approval at important checkpoints.</p><button className="gold-btn" onClick={()=>go("factory")}>Start a New Project <b>←</b></button></div><div className="hero-visual"><div className="sun"/><div className="peak p1"/><div className="peak p2"/><div className="land"/></div></div>
          <div className="stats"><div><small>PROJECTS</small><b>—</b><span>Connect existing project data</span></div><div><small>ACTIVE PRODUCTION</small><b>—</b><span>Live status not connected</span></div><div><small>MY SECTIONS</small><b>Core + optional</b><span>Section overview</span></div></div>
          <div className="section-title"><div><span className="eyebrow">YOUR WORKSPACE</span><h2>Quick Access</h2></div><button className="text-btn" onClick={()=>go("sections")}>View all sections ↗</button></div>
          <div className="tiles">{card("My Sections","Open independent studio sections.",()=>go("sections"))}{card("Projects","Review and manage your projects.",()=>go("projects"))}{card("AI Video Factory","Open the nine-stage production workflow.",()=>go("factory"))}{card("Owner Center","Manage studio settings and resources.",()=>go("owner"))}</div>
          <div className="section-title"><div><span className="eyebrow">PRODUCTION WORKFLOW</span><h2>AI Video Factory</h2></div><button className="text-btn" onClick={()=>go("factory")}>Open factory ↗</button></div>
          <div className="stage-strip">{stages.map((s,i)=><button onClick={()=>{setFactoryStage(i);go("factory")}} key={s[0]}><b>{s[0]}</b><span>{s[1]}</span></button>)}</div>
        </>}
        {page==="sections" && <>
          <div className="filter-row"><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search sections…"/><div>{["All","Active","Draft","Testing","Disabled","Protected"].map(f=><button className={sectionFilter===f?"chosen":""} onClick={()=>setSectionFilter(f)} key={f}>{f}</button>)}</div></div>
          <div className="tiles">{filteredSections.map(s=>card(s[0],s[2],()=>s[0]==="Core Factory"?go("factory"):msg("This optional section is shown in the approved structure. Its builder and workflow will be connected in the next implementation phase."),s[1]))}</div>
          <div className="info-panel"><b>Section management</b><p>Optional sections are independent features and may share agents, tools and services. Removing a section must never remove shared resources. Core Factory remains protected and cannot be deleted.</p><button className="outline-btn" onClick={()=>{setAdmin("sections");go("owner")}}>Open Section Builder in Owner Center</button></div>
        </>}
        {page==="projects" && <><div className="filter-row"><input placeholder="Search projects…" onChange={e=>setSearch(e.target.value)}/><button className="outline-btn" onClick={()=>msg("Project records will appear here after reconnecting the existing database.")}>Refresh project list</button></div><div className="empty-state"><span>▤</span><h2>Project workspace</h2><p>Existing projects will be loaded from your current database after API reconnection. No sample project records are being presented as real data.</p><button className="gold-btn" onClick={()=>go("factory")}>Create New Project <b>←</b></button></div></>}
        {page==="maintenance" && <div className="info-panel maintenance"><span className="status-dot"/> <b>Maintenance status</b><p>Live maintenance status is not connected in this visual preview. When connected, this page will show maintenance state, reason and estimated return time when available.</p><ul><li>Pause new production jobs safely.</li><li>Do not interrupt jobs already running.</li><li>Allow protected owner access when configured.</li></ul></div>}
        {page==="login" && <div className="login-panel"><span className="mark large">S✦</span><h2>Owner Access</h2><p>Protected access for the studio owner only.</p><label>Owner password</label><input type="password" placeholder="Enter your password" autoComplete="current-password"/><button className="gold-btn" onClick={()=>msg("Authentication is not connected in this preview. Your existing owner account and password have not been changed.")}>Continue <b>←</b></button><small>Single owner account · No public registration</small></div>}
        {page==="owner" && <><div className="owner-layout"><div className="owner-nav"><span className="eyebrow">OWNER CENTER</span>{centers.map(c=><button className={admin===c.id?"selected":""} onClick={()=>setAdmin(c.id)} key={c.id}><b>{c.title}</b><small>{c.desc}</small></button>)}</div><section className="owner-detail"><span className="eyebrow">PERSONAL OWNER ADMINISTRATION</span><h2>{adminCenter.title}</h2><p>{adminCenter.desc}</p><div className="admin-pages">{(adminPages[admin]||[]).map((p,i)=>card(p,adminPageDesc(admin,p),()=>msg(p+" page selected. This is the page structure preview; live controls will be connected after API verification."), "OWNER TOOL"))}</div></section></div><div className="info-panel"><b>Owner-only controls</b><p>There is one protected owner account. No public registration, additional users, roles, subscriptions or multi-customer administration.</p></div></>}
        {page==="factory" && <><div className="factory-layout"><div className="stage-nav"><span className="eyebrow">PRODUCTION STAGES</span>{stages.map((s,i)=><button className={factoryStage===i?"selected":""} onClick={()=>setFactoryStage(i)} key={s[0]}><b>{s[0]}</b><span>{s[1]}</span><i>{i<factoryStage?"✓":"›"}</i></button>)}</div><section className="stage-detail"><div className="stage-top"><span className="eyebrow">STAGE {stages[factoryStage][0]} OF 09</span><span className="locked">OWNER APPROVAL FLOW</span></div><h2>{stages[factoryStage][1]}</h2><p>{stages[factoryStage][2]}</p><div className="work-area"><h3>Stage workspace</h3><p>This area contains the tools, inputs, review panels and outputs for this production stage.</p><div className="placeholder-grid"><div><small>INPUTS</small><b>Source materials & approved previous outputs</b></div><div><small>WORKSPACE</small><b>AI assistance + owner controls</b></div><div><small>OUTPUT</small><b>Reviewable stage result</b></div></div><div className="approval-note">Next stage remains locked until this stage is checked and approved by the owner.</div></div><div className="stage-actions"><button className="outline-btn" disabled={factoryStage===0} onClick={()=>setFactoryStage(v=>Math.max(0,v-1))}>Previous stage</button><button className="gold-btn" onClick={()=>msg("Approval and production actions will be connected to the existing API. No job has been started.")}>Review stage <b>←</b></button><button className="outline-btn" disabled={factoryStage===8} onClick={()=>setFactoryStage(v=>Math.min(8,v+1))}>Next stage</button></div></section></div></>}
        <footer className="footer"><span>SLIMANI AI STUDIO</span><span>Personal workspace · Owner controlled · Preview build</span><button onClick={()=>go("owner")}>Owner Center ↗</button></footer>
      </main>
    </div>
  </div>;
}
function adminPageDesc(center:string,page:string):string {
  const descriptions:Record<string,string> = {
    "Overview":"Key studio indicators and status.",
    "Recent Activity":"Recent owner and system activity.",
    "System Status":"Availability and health of connected services.",
    "Factory Overview":"Core Factory status and production settings.",
    "Projects":"Project list, archive and safe deletion controls.",
    "Production Queue":"Pending and active production jobs.",
    "Workflow Settings":"Production stages, approvals and limits.",
    "All Sections":"Active, draft, testing and disabled sections.",
    "Section Builder":"Create and configure independent sections.",
    "Section Dependencies":"Review shared resources before removing a section.",
    "AI Agents":"Shared agents and their responsibilities.",
    "AI Models":"Available model configuration.",
    "Tools & Integrations":"Connected tools and providers.",
    "Usage & Limits":"Usage visibility and execution limits.",
    "Media Library":"Uploaded and generated media.",
    "Storage Overview":"Current storage buckets and usage.",
    "Media Sources":"Permitted source providers and uploads.",
    "Resource Usage":"Storage and media resource overview.",
    "Password & Access":"Existing owner access settings.",
    "Active Sessions":"Review and revoke a specific device session or other sessions.",
    "Security Activity":"Owner login and security events.",
    "Login Protection":"Login protection controls.",
    "System Logs":"System events without recording passwords or secrets.",
    "General Settings":"Studio identity and general preferences.",
    "Interface & Languages":"English and Arabic interface settings.",
    "Navigation Settings":"Page navigation and layout preferences.",
    "Site Development":"Create, edit, disable and safely remove optional sections.",
    "Backup & Recovery":"Review available backup and recovery options."
  };
  return descriptions[page] || center+" settings and management.";
}