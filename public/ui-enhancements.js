(() => {
  "use strict";
  const translations = {
    ar: {
      brandSubtitle:"استوديو صناعة الفيديوهات الذكي", privateWorkspace:"مساحة خاصة وآمنة", development:"نسخة تطويرية",
      heroKicker:"من الفكرة إلى المشهد", heroTitle:"اصنع فيديوهات استثنائية<br>بخطوات واضحة وتحكم كامل.",
      heroDescription:"مساحة إنتاج موحدة لتحليل المدخلات، مراجعة خطة المشاهد، إنشاء اللقطات الجديدة، الدبلجة، ثم مشاهدة الفيديو النهائي وتنزيله.",
      noAutoPublish:"لا نشر تلقائي", userApproval:"موافقتك قبل الإنتاج", cloudWorkflow:"سير عمل سحابي",
      accountTitle:"حسابك ومساحتك الخاصة", accountAccess:"الدخول", emailLabel:"البريد الإلكتروني", passwordLabel:"كلمة المرور",
      signIn:"تسجيل الدخول", createAccount:"إنشاء حساب", signOut:"تسجيل الخروج", workspaceLabel:"مساحة العمل",
      workspaceTitle:"مرحباً بعودتك إلى الاستوديو", workspaceText:"كل مشروع ومراحله وملفاته في مكان واحد.",
      createProject:"إنشاء مشروع جديد", newProject:"مشروع جديد", projectTitle:"عنوان المشروع", targetLength:"مدة الفيديو المستهدفة",
      createProjectButton:"إنشاء المشروع", yourProjects:"مشاريعك", refresh:"تحديث", productionJourney:"رحلة الإنتاج", workflowMap:"خريطة العمل",
      stepInput:"المدخلات الأساسية", stepInputText:"رفع الفيديو الأصلي وملفي TXT وتحديد لغة كل نص.",
      stepAnalysis:"التحليل والفهم", stepAnalysisText:"فهم الموضوع والمشاهد والسياق دون نسخ لقطات الفيديو الأصلي.",
      stepPlan:"خطة المشاهد", stepPlanText:"إعداد خطة إنتاج مبنية على النص المترجم ومراجعتها.",
      stepApproval:"موافقتك", stepApprovalText:"لا يبدأ الإنتاج قبل مراجعتك وموافقتك على الخطة.",
      stepScenes:"المشاهد الجديدة", stepScenesText:"اختيار الوسائط المناسبة وإنشاء مشاهد أصلية.",
      stepVoice:"الصوت والدبلجة", stepVoiceText:"إنتاج صوت باللغة المختارة دون ترجمة مكتوبة على الفيديو.",
      stepRender:"المونتاج والرندر", stepRenderText:"دمج المشاهد والصوت في الفيديو النهائي.",
      stepQuality:"فحص الجودة", stepQualityText:"التحقق من الصورة والصوت وسلامة ملف الفيديو.",
      stepFinal:"المشاهدة والتنزيل", stepFinalText:"مشاهدة الناتج داخل المصنع وتنزيله إلى الهاتف.",
      workflowNotice:"هذه خريطة تجربة الإنتاج المستهدفة. بعض مراحل الإنتاج لا تزال قيد التطوير ولم تُفعّل بالكامل.",
      footerText:"مساحة خاصة · لا نشر تلقائي · نسخة تطويرية"
    },
    en: {
      brandSubtitle:"Intelligent video production studio", privateWorkspace:"Private secure workspace", development:"DEVELOPMENT BUILD",
      heroKicker:"FROM IDEA TO SCENE", heroTitle:"Create remarkable videos<br>with clarity and control.",
      heroDescription:"One production workspace to analyse inputs, review scene plans, create original visuals, dub, and preview and download the final video.",
      noAutoPublish:"No auto-publishing", userApproval:"Your approval before production", cloudWorkflow:"Cloud workflow",
      accountTitle:"Your secure account", accountAccess:"ACCOUNT", emailLabel:"Email address", passwordLabel:"Password",
      signIn:"Sign in", createAccount:"Create account", signOut:"Sign out", workspaceLabel:"WORKSPACE",
      workspaceTitle:"Welcome back to your studio", workspaceText:"Every project, stage and file in one place.",
      createProject:"Create a new project", newProject:"NEW PROJECT", projectTitle:"Project title", targetLength:"Target video length",
      createProjectButton:"Create project", yourProjects:"Your projects", refresh:"Refresh", productionJourney:"Production journey", workflowMap:"WORKFLOW MAP",
      stepInput:"Project inputs", stepInputText:"Upload the source video and both TXT files, and choose each text language.",
      stepAnalysis:"Analysis and understanding", stepAnalysisText:"Understand the topic, scenes and context without copying source footage.",
      stepPlan:"Scene plan", stepPlanText:"Prepare and review a production plan based on your translated text.",
      stepApproval:"Your approval", stepApprovalText:"Production does not begin until you review and approve the plan.",
      stepScenes:"Original scenes", stepScenesText:"Select suitable media and create original scenes.",
      stepVoice:"Voice and dubbing", stepVoiceText:"Create the selected-language audio without written subtitles.",
      stepRender:"Editing and rendering", stepRenderText:"Combine scenes and audio into the final video.",
      stepQuality:"Quality assurance", stepQualityText:"Check picture, sound and video-file integrity.",
      stepFinal:"Preview and download", stepFinalText:"Watch the result in the factory and download it to your phone.",
      workflowNotice:"This is the target production experience map. Some production stages remain under development and are not fully enabled.",
      footerText:"Private workspace · No automatic publishing · Development build"
    }
  };
  const storageKey = "slimani-ui-preferences-v1";
  let preferences = {};
  try { preferences = JSON.parse(localStorage.getItem(storageKey) || "{}"); } catch {}
  let language = preferences.language === "en" ? "en" : "ar";

  function applyLanguage() {
    const dict = translations[language];
    document.documentElement.lang = language;
    document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
    document.querySelectorAll("[data-i18n]").forEach(node => {
      const value = dict[node.dataset.i18n];
      if (value !== undefined) node.innerHTML = value;
    });
    const toggle = document.querySelector("#languageToggle");
    if (toggle) { toggle.textContent = language === "ar" ? "EN" : "ع"; toggle.setAttribute("aria-label", language === "ar" ? "Switch to English" : "التبديل إلى العربية"); }
    const toolsLabel = document.querySelector(".panel-tools-label");
    if (toolsLabel) toolsLabel.textContent = language === "ar" ? "ترتيب مساحة العمل" : "Workspace layout";
    const compactButton = document.querySelector('[data-panel-action="compact"]');
    const expandButton = document.querySelector('[data-panel-action="expand"]');
    if (compactButton) compactButton.textContent = language === "ar" ? "طي الكل" : "Collapse all";
    if (expandButton) expandButton.textContent = language === "ar" ? "فتح الكل" : "Expand all";
    const modeLabels = language === "ar" ? ["مختصر", "عادي", "موسع"] : ["Compact", "Standard", "Expanded"];
    toolsLabel?.parentElement?.querySelectorAll("[data-view-mode]").forEach((button, index) => { button.textContent = modeLabels[index]; });
    document.title = "Slimani AI Videos Factory";
    savePreferences();
  }
  function savePreferences() {
    try { localStorage.setItem(storageKey, JSON.stringify({ ...preferences, language })); } catch {}
  }
  function panelNodes() {
    return [...document.querySelectorAll(".collapsible-panel, .project-card, .input-stage-panel, .analysis-stage-panel, .script-stage-panel, .production-stage-panel, .text-review-panel, .stage-panel")];
  }
  function ensurePanelControls() {
    panelNodes().forEach((panel, index) => {
      if (panel.dataset.collapseReady === "true") return;
      panel.dataset.collapseReady = "true";
      const key = panel.dataset.panelKey || panel.dataset.projectId || panel.id || panel.classList[0] || "panel-" + index;
      panel.dataset.collapseKey = key;
      const heading = panel.querySelector(":scope > .section-heading, :scope > .project-card-heading, :scope > h4, :scope > h3") || panel.firstElementChild;
      if (!heading) return;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "collapse-toggle";
      button.setAttribute("aria-label", "Collapse section");
      button.innerHTML = '<span aria-hidden="true">−</span>';
      button.addEventListener("click", () => setCollapsed(panel, !panel.classList.contains("is-collapsed")));
      heading.append(button);
      const collapsed = preferences.collapsed && preferences.collapsed[key] === true;
      setCollapsed(panel, collapsed, false);
    });
  }
  function setCollapsed(panel, collapsed, persist = true) {
    panel.classList.toggle("is-collapsed", collapsed);
    const button = panel.querySelector(":scope > .section-heading .collapse-toggle, :scope > .project-card-heading .collapse-toggle, :scope > h4 .collapse-toggle, :scope > h3 .collapse-toggle, :scope > :first-child .collapse-toggle");
    if (button) {
      button.innerHTML = collapsed ? '<span aria-hidden="true">＋</span>' : '<span aria-hidden="true">−</span>';
      button.setAttribute("aria-label", collapsed ? "Expand section" : "Collapse section");
      button.setAttribute("aria-expanded", String(!collapsed));
    }
    if (persist) {
      preferences.collapsed = preferences.collapsed || {};
      preferences.collapsed[panel.dataset.collapseKey] = collapsed;
      savePreferences();
    }
  }
  function addGlobalControls() {
    const workspace = document.querySelector("#workspace");
    if (!workspace || document.querySelector("#panelTools")) return;
    const tools = document.createElement("div");
    tools.id = "panelTools";
    tools.className = "panel-tools";
    tools.innerHTML = '<span class="panel-tools-label">ترتيب مساحة العمل</span><div class="panel-tools-actions"><button type="button" data-panel-action="compact">طي الكل</button><button type="button" data-panel-action="expand">فتح الكل</button></div><div class="view-mode-control" role="group" aria-label="Display density"><button type="button" data-view-mode="compact">مختصر</button><button type="button" data-view-mode="normal">عادي</button><button type="button" data-view-mode="expanded">موسع</button></div>';
    tools.addEventListener("click", event => {
      const mode = event.target.closest("[data-view-mode]")?.dataset.viewMode;
      if (mode) {
        document.body.classList.remove("view-compact", "view-normal", "view-expanded");
        document.body.classList.add("view-" + mode);
        preferences.viewMode = mode;
        savePreferences();
        tools.querySelectorAll("[data-view-mode]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.viewMode === mode)));
        return;
      }
      const action = event.target.closest("[data-panel-action]")?.dataset.panelAction;
      if (!action) return;
      panelNodes().forEach(panel => setCollapsed(panel, action === "compact"));
    });
    workspace.insertBefore(tools, workspace.firstElementChild);
    const mode = ["compact", "normal", "expanded"].includes(preferences.viewMode) ? preferences.viewMode : "normal";
    document.body.classList.add("view-" + mode);
    tools.querySelectorAll("[data-view-mode]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.viewMode === mode)));
    applyLanguage();
  }
  document.addEventListener("DOMContentLoaded", () => {
    document.querySelector("#languageToggle")?.addEventListener("click", () => { language = language === "ar" ? "en" : "ar"; applyLanguage(); });
    applyLanguage();
    ensurePanelControls();
    addGlobalControls();
    const observer = new MutationObserver(() => { ensurePanelControls(); });
    const target = document.querySelector("#projectList");
    if (target) observer.observe(target, { childList: true, subtree: true });
    const workspace = document.querySelector("#workspace");
    if (workspace) {
      const workspaceObserver = new MutationObserver(() => { ensurePanelControls(); addGlobalControls(); });
      workspaceObserver.observe(workspace, { childList: true, subtree: true });
    }
  });
})();