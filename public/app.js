const authForm = document.querySelector("#authForm");
const emailInput = document.querySelector("#email");
const passwordInput = document.querySelector("#password");
const loginButton = document.querySelector("#loginButton");
const signupButton = document.querySelector("#signupButton");
const logoutButton = document.querySelector("#logoutButton");
const signedInPanel = document.querySelector("#signedInPanel");
const signedInAs = document.querySelector("#signedInAs");
const authStatus = document.querySelector("#authStatus");
const workspace = document.querySelector("#workspace");
const form = document.querySelector("#projectForm");
const titleInput = document.querySelector("#projectTitle");
const durationInput = document.querySelector("#duration");
const sourceVideoInput = document.querySelector("#sourceVideoInput");
const sourceTxtInput = document.querySelector("#sourceTxtInput");
const sourceTextInput = document.querySelector("#sourceText");
const translatedTxtInput = document.querySelector("#translatedTxtInput");
const translatedTextInput = document.querySelector("#translatedText");
const translatedLanguageInput = document.querySelector("#translatedLanguage");
const customTranslatedLanguageInput = document.querySelector("#customTranslatedLanguage");
const txtDialectInput = document.querySelector("#txtDialect");
const sourceLanguageInput = document.querySelector("#sourceLanguage");
const customSourceLanguageInput = document.querySelector("#customSourceLanguage");
const voiceLanguageInput = document.querySelector("#voiceLanguage");
const customVoiceLanguageInput = document.querySelector("#customVoiceLanguage");
const createButton = document.querySelector("#createButton");
const refreshButton = document.querySelector("#refreshButton");
const formStatus = document.querySelector("#formStatus");
const projectList = document.querySelector("#projectList");

let accessToken = null;
let userId = null;
let uploadConfig = null;

function statusLabel(status) {
  const labels = {
    queued: "في قائمة الانتظار",
    processing: "قيد المعالجة",
    preparing: "جارٍ التحضير",
    completed: "مكتمل",
    failed: "فشل",
    pending: "قيد الانتظار",
    cancelled: "ملغى"
  };
  return labels[String(status || "").toLowerCase()] || status || "غير معروف";
}

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    cache: "no-store",
    ...options,
    headers: {
      ...(options.body ? { "content-type": "application/json" } : {}),
      ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      ...options.headers
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || data.error || `فشل الطلب (${response.status})`);
  return data;
}

async function getUploadConfig() {
  if (!uploadConfig) uploadConfig = await api("/api/config");
  return uploadConfig;
}

function setBusy(busy) {
  loginButton.disabled = busy;
  signupButton.disabled = busy;
  loginButton.textContent = busy ? "يرجى الانتظار…" : "تسجيل الدخول";
}

function showSignedIn(user) {
  userId = user.id;
  authForm.hidden = true;
  signedInPanel.hidden = false;
  workspace.hidden = false;
  signedInAs.textContent = `تم تسجيل الدخول: ${user.email || "حسابك"}`;
  authStatus.textContent = "قائمة مشاريعك خاصة بهذا الحساب.";
  passwordInput.value = "";
  loadProjects();
}

function showSignedOut(message = "سجّل الدخول للوصول إلى مشاريعك الخاصة.") {
  accessToken = null;
  userId = null;
  authForm.hidden = false;
  signedInPanel.hidden = true;
  workspace.hidden = true;
  authStatus.textContent = message;
  projectList.replaceChildren(element("p", "muted", "سجّل الدخول لعرض مشاريعك."));
}

async function authenticate(mode) {
  const email = emailInput.value.trim();
  const password = passwordInput.value;
  if (!email || !password || password.length < 8) {
    authStatus.textContent = "أدخل بريداً إلكترونياً صحيحاً وكلمة مرور من 8 أحرف على الأقل.";
    return;
  }

  setBusy(true);
  authStatus.textContent = mode === "signup" ? "جارٍ إنشاء حسابك…" : "جارٍ تسجيل الدخول…";
  try {
    const result = await api(mode === "signup" ? "/api/auth/signup" : "/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password })
    });
    if (!result.accessToken) {
      authStatus.textContent = "تم استلام طلب إنشاء الحساب. تحقق من بريدك لتأكيد العنوان، ثم سجّل الدخول.";
      return;
    }
    accessToken = result.accessToken;
    showSignedIn(result.user || { email });
  } catch (error) {
    authStatus.textContent = mode === "signup"
      ? `تعذّر إنشاء الحساب: ${error.message}`
      : `تعذّر تسجيل الدخول: ${error.message}`;
  } finally {
    setBusy(false);
  }
}

async function uploadSourceVideo(project, file, status) {
  if (!accessToken || !userId) throw new Error("يرجى تسجيل الدخول مجدداً.");
  const config = await getUploadConfig();
  const extension = file.name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] || "";
  const supportedTypes = {
    mp4: "video/mp4",
    webm: "video/webm",
    mov: "video/quicktime",
    "3gp": "video/3gpp"
  };
  const mimeType = supportedTypes[extension];
  if (!mimeType) {
    throw new Error("الصيغ المدعومة: MP4 وWebM وMOV و3GP.");
  }
  if (!file.size || file.size > config.maxSourceVideoBytes) {
    throw new Error("يجب ألا يتجاوز حجم الفيديو 50 ميغابايت ضمن مساحة التخزين المجانية.");
  }

  const objectName = `${crypto.randomUUID()}.${extension}`;
  const storagePath = `${userId}/${project.id}/${objectName}`;
  const objectUrl = `${config.supabaseUrl}/storage/v1/object/${config.sourceVideoBucket}/${storagePath.split("/").map(encodeURIComponent).join("/")}`;

  status.textContent = "جارٍ رفع الفيديو بأمان إلى التخزين الخاص…";
  const uploaded = await fetch(objectUrl, {
    method: "POST",
    headers: {
      apikey: config.supabaseAnonKey,
      authorization: `Bearer ${accessToken}`,
      "content-type": mimeType,
      "x-upsert": "false"
    },
    body: file
  });
  if (!uploaded.ok) {
    const failure = await uploaded.json().catch(() => ({}));
    throw new Error(failure.message || failure.error || `فشل رفع الملف إلى التخزين (${uploaded.status}).`);
  }

  status.textContent = "اكتمل الرفع. جارٍ حفظ بيانات الفيديو…";
  const result = await api(`/api/projects/${project.id}/source-video`, {
    method: "POST",
    body: JSON.stringify({ storagePath, fileName: file.name, mimeType, sizeBytes: file.size })
  });
  status.textContent = "تم رفع الفيديو وربطه بالمشروع. سيُستخدم مدخلاً للتحليل فقط.";
  return result.sourceVideo;
}

function renderProjects(projects) {
  projectList.replaceChildren();
  if (!projects.length) {
    projectList.append(element("p", "muted", "لا توجد مشاريع بعد. أنشئ مشروعك الأول من الأعلى."));
    return;
  }

  for (const project of projects) {
    const card = element("article", "project-card");
    const heading = element("div", "project-card-heading");
    heading.append(element("h3", "", project.title));
    heading.append(element("span", "status-tag", statusLabel(project.status)));
    const deleteProjectButton = element("button", "danger-button", "حذف المشروع");
    deleteProjectButton.type = "button";
    deleteProjectButton.setAttribute("aria-label", `حذف المشروع ${project.title} وجميع ملفاته نهائياً`);
    deleteProjectButton.addEventListener("click", async () => {
      const confirmed = window.confirm(`هل تريد حذف "${project.title}" نهائياً مع جميع ملفاته وخططه ومهامه وفيديوهاته الناتجة والمرجعية من السحابة؟ لا يمكن التراجع عن هذا الإجراء.`);
      if (!confirmed) return;
      deleteProjectButton.disabled = true;
      deleteProjectButton.textContent = "جارٍ الحذف…";
      try {
        await api(`/api/projects/${project.id}`, { method: "DELETE" });
        await loadProjects();
      } catch (error) {
        deleteProjectButton.disabled = false;
        deleteProjectButton.textContent = "حذف المشروع";
        uploadStatus.textContent = `تعذّر حذف المشروع: ${error.message}. لم يُحذف سجل المشروع عمداً قبل اكتمال تنظيف ملفات السحابة.`;
        uploadStatus.classList.add("error");
      }
    });
    heading.append(deleteProjectButton);
    const meta = element("p", "project-meta",
      `${Math.round(project.durationSeconds / 60 * 10) / 10} دقيقة · تعليق صوتي إنجليزي · تاريخ الإنشاء ${new Date(project.createdAt).toLocaleString("ar")}`);
    const note = element("p", "project-note", "يُستخدم الفيديو المرجعي لفهم موضوعه فقط، ولن تُستخدم لقطاته في الفيديو النهائي.");
    const uploadLabel = element("label", "upload-label", "اختر الفيديو المرجعي (MP4 أو WebM أو MOV أو 3GP · بحد أقصى 50 ميغابايت)");
    const fileInput = element("input", "source-video-input");
    fileInput.type = "file";
    fileInput.accept = "video/mp4,video/webm,video/quicktime,video/3gpp,.mp4,.webm,.mov,.3gp";
    fileInput.setAttribute("aria-label", `اختر الفيديو المرجعي للمشروع ${project.title}`);
    const uploadButton = element("button", "secondary upload-button", "رفع الفيديو المرجعي");
    uploadButton.type = "button";
    uploadButton.disabled = true;
    const uploadStatus = element("p", "status upload-status", "الخطوة 1: اختر الفيديو المرجعي ثم ارفعه.");
    const sourcePanel = element("section", "source-panel");
    sourcePanel.setAttribute("aria-label", "الخطوة 1: رفع الفيديو المرجعي");
    sourcePanel.append(element("span", "eyebrow", "ابدأ من هنا"), element("h4", "", "1. ارفع الفيديو المرجعي"),
      element("p", "source-help", "اختر ملف فيديو. سنستخدمه لفهم الموضوع وتسلسل المشاهد فقط، ولن نستخدمه ضمن الفيديو النهائي."));
    const deleteButton = element("button", "secondary upload-button", "حذف الفيديو المرجعي");
    deleteButton.type = "button";
    deleteButton.hidden = true;
    const analysisButton = element("button", "secondary upload-button", "تحليل الفيديو المرجعي");
    analysisButton.type = "button";
    analysisButton.hidden = true;
    const analysisStatus = element("p", "status", "ارفع فيديو مرجعياً قبل بدء التحليل.");
    const analysisRunLink = element("a", "secondary upload-button", "تشغيل أداة التحليل المجانية عبر GitHub Actions");
    analysisRunLink.href = "https://github.com/caaswy/slimani-IA-videos-factory/actions/workflows/run-free-video-worker.yml";
    analysisRunLink.target = "_blank";
    analysisRunLink.rel = "noopener noreferrer";
    analysisRunLink.hidden = true;
    const analysisRefreshButton = element("button", "secondary upload-button", "تحديث حالة التحليل");
    analysisRefreshButton.type = "button";
    analysisRefreshButton.hidden = true;
    analysisRefreshButton.addEventListener("click", async () => {
      analysisRefreshButton.disabled = true;
      try { await refreshAnalysis(); }
      catch (error) { analysisStatus.textContent = "تعذّر تحديث حالة التحليل: " + error.message; }
      finally { analysisRefreshButton.disabled = false; }
    });
    const analysisOutput = element("div", "plan-preview");
    const translationButton = element("button", "secondary upload-button", "ترجمة النص العربي إلى الإنجليزية");
    translationButton.type = "button";
    translationButton.hidden = true;
    const translationStatus = element("p", "status", "ستتوفر الترجمة بعد اكتمال تحليل الكلام العربي.");
    const translationRunLink = element("a", "secondary upload-button", "تشغيل أداة الترجمة المجانية عبر GitHub Actions");
    translationRunLink.href = "https://github.com/caaswy/slimani-IA-videos-factory/actions/workflows/run-free-video-worker.yml";
    translationRunLink.target = "_blank";
    translationRunLink.rel = "noopener noreferrer";
    translationRunLink.hidden = true;
    const translationRefreshButton = element("button", "secondary upload-button", "تحديث حالة الترجمة");
    translationRefreshButton.type = "button";
    translationRefreshButton.hidden = true;
    const translationOutput = element("div", "plan-preview");
    const refreshTranslation = async () => {
      const result = await api(`/api/projects/${project.id}/source-video/translation`);
      const translation = result.translation;
      if (!translation) return;
      translationStatus.textContent = `حالة الترجمة: ${statusLabel(translation.status)}${translation.errorCode ? " · " + translation.errorCode : ""}`;
      if (translation.status === "queued" || translation.status === "processing") {
        translationRunLink.hidden = false;
        translationRefreshButton.hidden = false;
        translationButton.hidden = true;
        updateStage("translation", "الترجمة الإنجليزية: " + statusLabel(translation.status), false, "قيد التنفيذ");
      }
      if (translation.status === "failed") {
        translationButton.disabled = false;
        translationButton.hidden = false;
        translationRunLink.hidden = true;
        translationRefreshButton.hidden = true;
        updateStage("translation", "فشلت الترجمة — يمكنك إعادة المحاولة", true, "إعادة الترجمة", () => translationButton.click());
      }
      if (translation.status === "completed") {
        translationButton.hidden = true;
        translationRunLink.hidden = true;
        translationRefreshButton.hidden = true;
        updateStage("translation", "تمت ترجمة النص العربي إلى الإنجليزية", false, "مكتمل");
        translationOutput.replaceChildren(element("h4", "", "الترجمة الإنجليزية"));
        translationOutput.append(element("p", "plan-narration", translation.translatedText || ""));
        translationStatus.textContent = "أصبحت الترجمة الإنجليزية جاهزة. يمكنك الآن إنشاء مخطط مشاهد يستند إلى الفيديو المرجعي.";
        planButton.disabled = false;
        planButton.textContent = "إنشاء مخطط تفصيلي للمشاهد";
      }
    };
    translationRefreshButton.addEventListener("click", async () => {
      translationRefreshButton.disabled = true;
      try { await refreshTranslation(); }
      catch (error) { translationStatus.textContent = "تعذّر تحديث حالة الترجمة: " + error.message; }
      finally { translationRefreshButton.disabled = false; }
    });
    translationButton.addEventListener("click", async () => {
      translationButton.disabled = true;
      translationStatus.textContent = "جارٍ إرسال طلب الترجمة من العربية إلى الإنجليزية…";
      try {
        const result = await api(`/api/projects/${project.id}/source-video/translation`, { method: "POST" });
        translationStatus.textContent = `تم وضع طلب الترجمة ${result.translation.id} في قائمة الانتظار. افتح أداة التنفيذ المجانية أدناه.`;
        translationButton.hidden = true;
        translationRunLink.hidden = false;
        translationRefreshButton.hidden = false;
        updateStage("translation", "الترجمة في قائمة الانتظار", false, "قيد التنفيذ");
      } catch (error) {
        translationStatus.textContent = "تعذّر إرسال طلب الترجمة: " + error.message;
        translationButton.disabled = false;
      }
    });
    const refreshAnalysis = async () => {
      const result = await api(`/api/projects/${project.id}/source-video/analysis`);
      const analysis = result.analysis;
      if (!analysis) return;
      analysisStatus.textContent = `حالة تحليل المصدر: ${statusLabel(analysis.status)}${analysis.errorCode ? " · " + analysis.errorCode : ""}`;
      if (analysis.status === "queued" || analysis.status === "processing") { analysisRunLink.hidden = false; analysisRefreshButton.hidden = false; analysisButton.hidden = true; }
      if (analysis.status === "failed") { analysisButton.hidden = true; analysisRefreshButton.hidden = true; analysisRunLink.hidden = true; }
      if (analysis.status === "queued" || analysis.status === "processing") { updateStage("analysis", "التحليل: " + statusLabel(analysis.status), false, "قيد التنفيذ"); }
      if (analysis.status === "failed") { updateStage("analysis", "فشل التحليل — يمكنك إعادة المحاولة", true, "إعادة التحليل", () => analysisButton.click()); }
      if (analysis.status === "completed") {
        updateStage("analysis", "اكتمل التحليل بنجاح", false, "مكتمل");
        const detectedLanguage = (analysis.detectedLanguage || "").toLowerCase();
        if (detectedLanguage.startsWith("ar")) {
          updateStage("translation", "النص العربي جاهز للترجمة", true, "ترجمة إلى الإنجليزية", () => translationButton.click());
          translationButton.hidden = false;
          refreshTranslation().catch(error => { translationStatus.textContent = "تعذّر تحميل حالة الترجمة: " + error.message; });
        } else {
          updateStage("translation", "اللغة المكتشفة ليست العربية (" + (analysis.detectedLanguage || "غير معروفة") + ")", false, "غير مطلوب");
          translationButton.hidden = true;
          translationStatus.textContent = "تقبل هذه المرحلة حالياً النصوص المستخرجة من الكلام العربي فقط.";
        }
        analysisRunLink.hidden = true;
        analysisRefreshButton.hidden = true;
        analysisButton.hidden = true;
        analysisOutput.replaceChildren(element("h4", "", "النص المستخرج من الكلام"));
        analysisOutput.append(element("p", "plan-narration", analysis.transcript || ""));
        analysisOutput.append(element("h4", "", "وصف ما يظهر في الفيديو"));
        analysisOutput.append(element("p", "", analysis.visualSummary || ""));
        for (const frame of analysis.frames || []) {
          const sceneNumber = frame.sceneIndex || (analysis.frames.indexOf(frame) + 1);
          analysisOutput.append(element("p", "muted",
            `المشهد المرجعي ${sceneNumber} · ${frame.timestampSeconds} ثانية: ${frame.caption}. يجب أن يحافظ المشهد الجديد على الموضوع والفعل والمكان نفسيهما مع استخدام صور جديدة.`));
        }
        planStatus.textContent = "اكتمل تحليل الكلام والصورة. يمكن الآن تحويل مراجع المشاهد إلى مخطط مشاهد مترابط.";
        if (detectedLanguage.startsWith("en")) {
          planButton.disabled = false;
          planButton.textContent = "إنشاء مخطط تفصيلي للمشاهد";
        } else if (!detectedLanguage.startsWith("ar")) {
          planButton.disabled = true;
          planStatus.textContent += " تتطلب هذه المرحلة كلاماً إنجليزياً أو كلاماً عربياً اكتملت ترجمته إلى الإنجليزية.";
        }
      }
    };
    analysisButton.addEventListener("click", async () => {
      const sourceVideoId = analysisButton.dataset.sourceVideoId;
      if (!sourceVideoId) return;
      analysisButton.disabled = true;
      analysisStatus.textContent = "جارٍ إرسال طلب تحليل الكلام والمشاهد واحداً تلو الآخر…";
      try {
        const result = await api(`/api/projects/${project.id}/source-video/analysis`, {
          method: "POST", body: JSON.stringify({ sourceVideoId })
        });
        analysisStatus.textContent = `تم وضع طلب التحليل ${result.analysis.id} في قائمة الانتظار. افتح أداة التنفيذ أدناه.`;
        analysisRunLink.hidden = false;
      } catch (error) {
        analysisStatus.textContent = `تعذّر إرسال طلب التحليل: ${error.message}`;
      } finally { analysisButton.disabled = false; }
    });

    deleteButton.addEventListener("click", async () => {
      const sourceVideoId = deleteButton.dataset.sourceVideoId;
      if (!sourceVideoId || !window.confirm("هل تريد حذف الفيديو المرجعي الأصلي من التخزين السحابي؟ لا يمكن التراجع عن ذلك.")) return;
      deleteButton.disabled = true;
      uploadStatus.classList.remove("error");
      uploadStatus.textContent = "جارٍ حذف الفيديو المرجعي من التخزين السحابي…";
      try {
        await api(`/api/projects/${project.id}/source-video/${sourceVideoId}`, { method: "DELETE" });
        deleteButton.hidden = true;
        deleteButton.dataset.sourceVideoId = "";
        uploadStatus.textContent = "تم حذف الفيديو المرجعي من التخزين السحابي. سيبقى مشروعك محفوظاً.";
        fileInput.value = "";
        uploadButton.disabled = true;
      } catch (error) {
        uploadStatus.textContent = `تعذّر حذف الفيديو المرجعي: ${error.message}`;
        uploadStatus.classList.add("error");
      } finally { deleteButton.disabled = false; }
    });
    fileInput.addEventListener("change", () => {
      uploadButton.disabled = !fileInput.files?.[0];
      uploadStatus.textContent = fileInput.files?.[0]?.name || "اختر فيديو لتفعيل زر الرفع.";
    });
    uploadButton.addEventListener("click", async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      uploadButton.disabled = true;
      fileInput.disabled = true;
      try {
        const sourceVideo = await uploadSourceVideo(project, file, uploadStatus);
        if (sourceVideo?.id) { deleteButton.dataset.sourceVideoId = sourceVideo.id; deleteButton.hidden = false; analysisButton.dataset.sourceVideoId = sourceVideo.id; analysisButton.hidden = true; updateStage("analysis", "جاهز للتحليل", true, "تحليل الفيديو", () => analysisButton.click()); }
      } catch (error) {
        uploadStatus.textContent = `فشل رفع الفيديو: ${error.message}`;
        uploadStatus.classList.add("error");
      } finally {
        fileInput.disabled = false;
        uploadButton.disabled = !fileInput.files?.[0];
      }
    });
    const planButton = element("button", "secondary upload-button", "إنشاء مخطط تفصيلي للمشاهد");
    planButton.type = "button";
    planButton.disabled = true;
    const planStatus = element("p", "status", "أكمل تحليل الفيديو أولاً. وإذا كان الكلام عربياً، فيجب إكمال ترجمته إلى الإنجليزية أيضاً.");
    const planOutput = element("div", "plan-preview");
    const approvePlanButton = element("button", "primary upload-button", "اعتماد خطة الإنتاج");
    approvePlanButton.type = "button";
    approvePlanButton.hidden = true;
    approvePlanButton.disabled = true;
    approvePlanButton.addEventListener("click", async () => {
      const planId = approvePlanButton.dataset.planId;
      if (!planId || !window.confirm("هل توافق على اعتماد النص ومخطط المشاهد للانتقال إلى المرحلة التالية؟")) return;
      approvePlanButton.disabled = true;
      planStatus.textContent = "جارٍ حفظ موافقتك…";
      try {
        await api(`/api/projects/${project.id}/plan/${planId}/approve`, { method: "POST" });
        approvePlanButton.textContent = "تم اعتماد الخطة";
        approvePlanButton.hidden = false;
        planStatus.textContent = "تم اعتماد خطتك. يمكن لأداة الإنتاج المجانية إنشاء صور أصلية للمشاهد والتعليق الصوتي الإنجليزي وإخراج MP4. لم يتم تفعيل أي خدمة مدفوعة.";
        updateStage("approval", "تم اعتماد النص", false, "معتمد");
        updateStage("production", "النص المعتمد جاهز", true, "بدء الإنتاج", () => queueProductionButton.click());
        queueProductionButton.dataset.planId = planId;
        queueProductionButton.disabled = false;
        queueProductionButton.hidden = false;
        jobStatus.textContent = "أصبحت خطتك المعتمدة جاهزة للإرسال إلى قائمة الإنتاج.";
      } catch (error) {
        planStatus.textContent = `تعذّر حفظ الموافقة: ${error.message}`;
        approvePlanButton.disabled = false;
      }
    });
    const queueProductionButton = element("button", "primary upload-button", "بدء الإنتاج");
    queueProductionButton.type = "button";
    queueProductionButton.hidden = true;
    queueProductionButton.disabled = true;
    const jobStatus = element("p", "status", "");
    const productionRunLink = element("a", "secondary upload-button", "تشغيل أداة الإنتاج المجانية عبر GitHub Actions");
    productionRunLink.href = "https://github.com/caaswy/slimani-IA-videos-factory/actions/workflows/run-free-video-worker.yml";
    productionRunLink.target = "_blank";
    productionRunLink.rel = "noopener noreferrer";
    productionRunLink.hidden = true;
    const productionRefreshButton = element("button", "secondary upload-button", "تحديث حالة الإنتاج");
    productionRefreshButton.type = "button";
    productionRefreshButton.hidden = true;
    const stagePanel = element("section", "stage-panel");
    stagePanel.append(element("h4", "", "الخطوات التالية"));
    const stageList = element("ol", "stage-list");
    const stageRows = {};
    const addStage = (key, label, detail, action, disabled = true) => {
      const row = element("li", "stage-row");
      const copy = element("div", "stage-copy");
      copy.append(element("strong", "", label));
      const state = element("span", "stage-state", detail);
      copy.append(state);
      const button = element("button", "secondary stage-button", action || "غير جاهز");
      button.type = "button";
      button.disabled = disabled;
      row.append(copy, button);
      stageList.append(row);
      stageRows[key] = { state, button };
    };
    addStage("analysis", "2. تحليل الفيديو المرجعي", "متاح بعد رفع الفيديو", "تحليل الفيديو");
    addStage("translation", "3. ترجمة الكلام العربي", "عند اكتشاف كلام باللغة العربية فقط", "ترجمة");
    addStage("script", "4. إعداد النص ومخطط المشاهد", "يتطلب اكتمال التحليل", "إنشاء مخطط المشاهد");
    addStage("approval", "5. مراجعة الخطة واعتمادها", "يتطلب إنشاء النص", "مراجعة الخطة");
    addStage("production", "6. إنشاء المشاهد والفيديو الأصلي", "يتطلب اعتماد مخطط المشاهد", "بدء الإنتاج");
    addStage("watch", "7. مشاهدة وتنزيل فيديو MP4", "بانتظار الفيديو النهائي", "مشاهدة الفيديو");
    stagePanel.append(stageList);
    const updateStage = (key, detail, enabled, action, handler) => {
      const item = stageRows[key];
      item.state.textContent = detail;
      item.button.textContent = action;
      item.button.disabled = !enabled;
      item.button.onclick = handler || null;
    };
    const outputPanel = element("section", "production-output");
    outputPanel.hidden = true;
    const outputVideo = element("video", "production-output-video");
    outputVideo.controls = true;
    outputVideo.playsInline = true;
    outputVideo.preload = "metadata";
    const downloadOutput = element("a", "secondary upload-button", "تنزيل الفيديو النهائي MP4");
    downloadOutput.textContent = "تنزيل الفيديو النهائي MP4";
    downloadOutput.setAttribute("download", `${project.title.replace(/[^a-z0-9-_]+/gi, "-").slice(0, 60) || "slimani-video"}.mp4`);
    outputPanel.append(outputVideo, downloadOutput);
    updateStage("analysis", "بانتظار رفع الفيديو المرجعي", false, "تحليل الفيديو");
    updateStage("translation", "يصبح متاحاً بعد تحليل الكلام العربي", false, "بانتظار المرحلة السابقة");
    updateStage("script", "بانتظار اكتمال تحليل الكلام والصورة", false, "بانتظار المرحلة السابقة");
    updateStage("approval", "بانتظار النص", false, "مراجعة النص");
    updateStage("production", "بانتظار اعتماد مخطط المشاهد", false, "بدء الإنتاج");
    updateStage("watch", "بانتظار إخراج ملف MP4", false, "مشاهدة الفيديو");

    productionRefreshButton.addEventListener("click", async () => {
      productionRefreshButton.disabled = true;
      try { await loadJobs(); }
      catch (error) { jobStatus.textContent = "تعذّر تحديث حالة الإنتاج: " + error.message; }
      finally { productionRefreshButton.disabled = false; }
    });
    queueProductionButton.addEventListener("click", async () => {
      const planId = queueProductionButton.dataset.planId;
      if (!planId || !window.confirm("هل تريد إرسال الخطة المعتمدة إلى قائمة الإنتاج؟")) return;
      queueProductionButton.disabled = true;
      jobStatus.textContent = "جارٍ إضافة مهمة الإنتاج إلى قائمة الانتظار…";
      try {
        const result = await api(`/api/projects/${project.id}/production-jobs`, {
          method: "POST", body: JSON.stringify({ planId })
        });
        jobStatus.textContent = "أُضيفت مهمة الإنتاج إلى قائمة الانتظار. افتح أداة التنفيذ المجانية أدناه، واختر مهمة الإنتاج ثم اضغط تشغيل سير العمل.";
        productionRunLink.hidden = false;
        productionRefreshButton.hidden = false;
        queueProductionButton.textContent = "تم إدراج الإنتاج";
        updateStage("production", "في قائمة الانتظار — بانتظار أداة التنفيذ المجانية", true, "فتح أداة الإنتاج", () => productionRunLink.click());
      } catch (error) {
        jobStatus.textContent = `تعذّر إرسال مهمة الإنتاج: ${error.message}`;
        queueProductionButton.disabled = false;
      }
    });
    const loadJobs = async () => {
      try {
        const data = await api(`/api/projects/${project.id}/production-jobs`);
        const job = data.jobs?.[0];
        if (job) {
          jobStatus.textContent = `آخر مهمة إنتاج: ${statusLabel(job.status)} · ${job.progress}% · ${job.currentStep || ""}`;
          if (job.status === "queued") {
            queueProductionButton.textContent = "تم إدراج الإنتاج";
            productionRunLink.hidden = false;
            productionRefreshButton.hidden = false;
            updateStage("production", "في قائمة الانتظار — شغّل الأداة المجانية", true, "فتح أداة الإنتاج", () => productionRunLink.click());
          }
          if (job.status === "preparing") {
            productionRunLink.hidden = true;
            productionRefreshButton.hidden = false;
            updateStage("production", `جارٍ إنشاء المشاهد والفيديو · ${job.progress}%`, false, "قيد التنفيذ");
          }
          if (job.status === "completed" && job.outputUrl) {
            productionRunLink.hidden = true;
            productionRefreshButton.hidden = true;
            updateStage("production", "اكتمل إخراج الفيديو بنجاح", false, "مكتمل");
            updateStage("watch", "ملف MP4 جاهز", true, "مشاهدة الفيديو", () => outputPanel.scrollIntoView({ behavior: "smooth", block: "center" }));
            outputVideo.src = job.outputUrl;
            downloadOutput.href = job.outputUrl;
            outputPanel.hidden = false;
            jobStatus.textContent += " · MP4 ready to watch or download";
          } else {
            if (job.status === "failed") {
              productionRunLink.hidden = true;
              productionRefreshButton.hidden = false;
              updateStage("production", "فشل الإنتاج: " + (job.errorCode || "خطأ في أداة التنفيذ"), false, "فشل");
            }
            outputVideo.removeAttribute("src");
            outputVideo.load();
            outputPanel.hidden = true;
          }
        }
      } catch (error) {
        if (error.message !== "INVALID_OR_EXPIRED_TOKEN" && error.message !== "AUTHENTICATION_REQUIRED") {
          jobStatus.textContent = `تعذّر تحميل حالة الإنتاج: ${error.message}`;
        }
      }
    };
    planButton.addEventListener("click", async () => {
      planButton.disabled = true;
      planStatus.textContent = "جارٍ إعداد مسودة الخطة…";
      planOutput.replaceChildren();
      try {
        const result = await api(`/api/projects/${project.id}/plan`, { method: "POST" });
        const plan = result.plan;
        updateStage("script", "مسودة النص جاهزة للمراجعة", false, "المسودة جاهزة");
        updateStage("approval", "راجع المسودة واعتمدها", true, "اعتماد النص", () => approvePlanButton.click());
        approvePlanButton.dataset.planId = plan.id;
        approvePlanButton.textContent = "اعتماد خطة الإنتاج";
        approvePlanButton.disabled = false;
        approvePlanButton.hidden = false;
        planStatus.textContent = "تم إعداد مسودة النص ومخطط المشاهد. راجع المحتوى قبل اعتماد الخطة.";
        if (plan.generationMode) planStatus.textContent += " This stage uses the source transcript and visual captions; it does not generate images or video yet.";
        planOutput.append(element("h4", "", "مسودة التعليق الصوتي الإنجليزي"));
        planOutput.append(element("p", "plan-narration", plan.narration));
        planOutput.append(element("h4", "", "مخطط المشاهد الأصلية"));
        for (const scene of plan.scenes) {
          const sceneCard = element("section", "plan-scene");
          sceneCard.append(element("strong", "", `المشهد ${scene.number}: ${scene.title} (${scene.startSeconds}–${scene.endSeconds} ثانية)`));
          sceneCard.append(element("p", "", scene.narrationPurpose));
          sceneCard.append(element("p", "muted", scene.visualPrompt));
          planOutput.append(sceneCard);
        }
      } catch (error) {
        planStatus.textContent = `تعذّر إنشاء مسودة الخطة: ${error.message}`;
      } finally {
        planButton.disabled = false;
      }
    });
    sourcePanel.append(uploadLabel, fileInput, uploadButton, uploadStatus, deleteButton);
    card.append(heading, meta, note, sourcePanel, stagePanel, analysisButton, analysisStatus, analysisRunLink, analysisRefreshButton, analysisOutput, translationButton, translationStatus, translationRunLink, translationRefreshButton, translationOutput, planButton, planStatus, planOutput, approvePlanButton, queueProductionButton, productionRunLink, productionRefreshButton, jobStatus, outputPanel);
    projectList.append(card);
    loadJobs();
    api(`/api/projects/${project.id}/source-videos`).then(data => {
      const sourceVideo = data.sourceVideos?.[0];
      if (sourceVideo?.id) {
        deleteButton.dataset.sourceVideoId = sourceVideo.id;
        deleteButton.hidden = false;
        analysisButton.dataset.sourceVideoId = sourceVideo.id;
        analysisButton.hidden = true;
        uploadStatus.textContent = `الفيديو المرجعي المرفوع: ${sourceVideo.fileName}`;
        updateStage("analysis", "جاهز للتحليل", true, "تحليل الفيديو", () => analysisButton.click());
        refreshAnalysis().catch(error => { analysisStatus.textContent = `تعذّر تحميل حالة التحليل: ${error.message}`; });
      }
    }).catch(error => {
      if (error.message !== "INVALID_OR_EXPIRED_TOKEN" && error.message !== "AUTHENTICATION_REQUIRED") {
        uploadStatus.textContent = `تعذّر التحقق من الفيديو المرجعي: ${error.message}`;
      }
    });
  }
}

async function loadProjects() {
  if (!accessToken) return;
  refreshButton.disabled = true;
  try {
    const data = await api("/api/projects");
    renderProjects(data.projects || []);
  } catch (error) {
    if (error.message === "INVALID_OR_EXPIRED_TOKEN" || error.message === "AUTHENTICATION_REQUIRED") {
      showSignedOut("انتهت صلاحية جلستك. يرجى تسجيل الدخول مجدداً.");
    } else {
      projectList.replaceChildren(element("p", "error", `تعذّر تحميل المشاريع: ${error.message}`));
    }
  } finally {
    refreshButton.disabled = false;
  }
}

loginButton.addEventListener("click", () => authenticate("login"));
signupButton.addEventListener("click", () => authenticate("signup"));
logoutButton.addEventListener("click", () => showSignedOut("تم تسجيل خروجك."));
refreshButton.addEventListener("click", loadProjects);

sourceTxtInput?.addEventListener("change", async () => {
  const file = sourceTxtInput.files?.[0];
  if (!file) return;
  if (file.size > 2 * 1024 * 1024) { sourceTxtInput.value = ""; formStatus.textContent = "ملف TXT كبير جداً. الحد الأقصى 2 ميغابايت."; return; }
  try { sourceTextInput.value = await file.text(); formStatus.textContent = "تمت قراءة ملف النص: " + file.name; }
  catch { formStatus.textContent = "تعذرت قراءة ملف TXT. يمكنك لصق النص مباشرة في الخانة."; }
});

translatedTxtInput?.addEventListener("change", async () => {
  const file = translatedTxtInput.files?.[0];
  if (!file) return;
  if (file.size > 2 * 1024 * 1024) { translatedTxtInput.value = ""; formStatus.textContent = "ملف النص المترجم كبير جداً. الحد الأقصى 2 ميغابايت."; return; }
  try { translatedTextInput.value = await file.text(); formStatus.textContent = "تمت قراءة ملف النص المترجم: " + file.name; }
  catch { formStatus.textContent = "تعذرت قراءة ملف النص المترجم."; }
});

form.addEventListener("submit", async event => {
  event.preventDefault();
  const title = titleInput.value.trim();
  const sourceText = sourceTextInput.value.trim();
  const translatedText = translatedTextInput.value.trim();
  const topic = document.querySelector("#topic").value.trim();
  const sourceVideo = sourceVideoInput.files?.[0] || null;
  if (!title) { formStatus.textContent = "أدخل اسم المشروع أولاً."; titleInput.focus(); return; }
  if (!sourceText && !sourceVideo && !topic) { formStatus.textContent = "أدخل فكرة المشروع أو نصاً أو ارفع فيديو مرجعياً للبدء."; document.querySelector("#topic").focus(); return; }
  if (sourceLanguageInput.value === "ar" && sourceText && !txtDialectInput.value) { formStatus.textContent = "حدد لهجة النص العربي: مغربية أو مصرية أو فصحى."; txtDialectInput.focus(); return; }
  const productionConfig = {
    topic, sourceText,
    sourceTextFileName: sourceTxtInput.files?.[0]?.name || "", txtDialect: txtDialectInput.value,
    sourceLanguage: sourceLanguageInput.value, customSourceLanguage: customSourceLanguageInput.value.trim(),
    translatedText, translatedTextFileName: translatedTxtInput.files?.[0]?.name || "",
    translatedLanguage: translatedLanguageInput.value, customTranslatedLanguage: customTranslatedLanguageInput.value.trim(),
    voiceLanguage: voiceLanguageInput.value, customVoiceLanguage: customVoiceLanguageInput.value.trim(),
    category: document.querySelector("#category").value, customCategory: document.querySelector("#customCategory").value.trim(),
    aspectRatio: document.querySelector("#aspectRatio").value, visualStyle: document.querySelector("#visualStyle").value,
    extraInstructions: document.querySelector("#extraInstructions").value.trim(), subtitles: false, autoPublish: false,
    sourceVideoPurpose: "topic-understanding-only"
  };
  createButton.disabled = true; createButton.textContent = "جارٍ الإنشاء…"; formStatus.textContent = "جارٍ حفظ إعدادات المشروع والنص…";
  try {
    const data = await api("/api/projects", { method: "POST", body: JSON.stringify({ title, language: "en", durationSeconds: Number(durationInput.value), productionConfig }) });
    if (sourceVideo && data.project) { formStatus.textContent = "تم إنشاء المشروع. جارٍ رفع الفيديو المرجعي…"; await uploadSourceVideo(data.project, sourceVideo, formStatus); }
    formStatus.textContent = "تم إنشاء المشروع وحفظ إعداداته."; form.reset(); durationInput.value = "60"; await loadProjects();
  } catch (error) { formStatus.textContent = "تعذّر إكمال إنشاء المشروع: " + error.message; }
  finally { createButton.disabled = false; createButton.textContent = "إنشاء المشروع"; }
});

showSignedOut();
