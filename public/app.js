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
const createButton = document.querySelector("#createButton");
const refreshButton = document.querySelector("#refreshButton");
const formStatus = document.querySelector("#formStatus");
const projectList = document.querySelector("#projectList");

let accessToken = null;
let userId = null;
let uploadConfig = null;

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
  if (!response.ok) throw new Error(data.message || data.error || `Request failed (${response.status})`);
  return data;
}

async function getUploadConfig() {
  if (!uploadConfig) uploadConfig = await api("/api/config");
  return uploadConfig;
}

function setBusy(busy) {
  loginButton.disabled = busy;
  signupButton.disabled = busy;
  loginButton.textContent = busy ? "Please wait…" : "Sign in";
}

function showSignedIn(user) {
  userId = user.id;
  authForm.hidden = true;
  signedInPanel.hidden = false;
  workspace.hidden = false;
  signedInAs.textContent = `Signed in as ${user.email || "your account"}`;
  authStatus.textContent = "Your project list is private to this account.";
  passwordInput.value = "";
  loadProjects();
}

function showSignedOut(message = "Sign in to access your private projects.") {
  accessToken = null;
  userId = null;
  authForm.hidden = false;
  signedInPanel.hidden = true;
  workspace.hidden = true;
  authStatus.textContent = message;
  projectList.replaceChildren(element("p", "muted", "Sign in to load your projects."));
}

async function authenticate(mode) {
  const email = emailInput.value.trim();
  const password = passwordInput.value;
  if (!email || !password || password.length < 8) {
    authStatus.textContent = "Enter a valid email address and a password of at least 8 characters.";
    return;
  }

  setBusy(true);
  authStatus.textContent = mode === "signup" ? "Creating your account…" : "Signing in…";
  try {
    const result = await api(mode === "signup" ? "/api/auth/signup" : "/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password })
    });
    if (!result.accessToken) {
      authStatus.textContent = "Account request received. Check your email to confirm the address, then sign in.";
      return;
    }
    accessToken = result.accessToken;
    showSignedIn(result.user || { email });
  } catch (error) {
    authStatus.textContent = mode === "signup"
      ? `Could not create account: ${error.message}`
      : `Could not sign in: ${error.message}`;
  } finally {
    setBusy(false);
  }
}

const TEXT_LANGUAGES = [["en","English"],["ar","Arabic (Modern Standard)"],["ary","Moroccan Darija"],["arz","Egyptian Arabic"],["fr","French"],["es","Spanish"],["de","German"],["zh","Chinese"],["ja","Japanese"],["ko","Korean"],["other","Other"]];
async function uploadProjectText(project,file,language,kind,status){
 if(!accessToken||!userId)throw new Error("Please sign in again.");
 if(!file||!file.name.toLowerCase().endsWith(".txt")||(file.type&&file.type!=="text/plain"))throw new Error("Please choose a TXT text file.");
 if(!file.size||file.size>5242880)throw new Error("Each TXT file must be 5 MB or smaller.");
 if(!language)throw new Error("Choose the language for this text.");
 const config=await getUploadConfig(), name=kind+"-"+crypto.randomUUID()+".txt", path=userId+"/"+project.id+"/"+name;
 const url=config.supabaseUrl+"/storage/v1/object/source-texts/"+path.split("/").map(encodeURIComponent).join("/");
 status.textContent="Uploading your TXT file securely…";
 const uploaded=await fetch(url,{method:"POST",headers:{apikey:config.supabaseAnonKey,authorization:"Bearer "+accessToken,"content-type":"text/plain","x-upsert":"false"},body:file});
 if(!uploaded.ok){const e=await uploaded.json().catch(()=>({}));throw new Error(e.message||e.error||"Text upload failed ("+uploaded.status+").");}
 const saved=await fetch(config.supabaseUrl+"/rest/v1/source_texts",{method:"POST",headers:{apikey:config.supabaseAnonKey,authorization:"Bearer "+accessToken,"content-type":"application/json",Prefer:"return=representation"},body:JSON.stringify({owner_id:userId,project_id:project.id,kind,language,storage_path:path,file_name:file.name,size_bytes:file.size})});
 if(!saved.ok){const e=await saved.json().catch(()=>({}));await fetch(config.supabaseUrl+"/storage/v1/object/source-texts",{method:"DELETE",headers:{apikey:config.supabaseAnonKey,authorization:"Bearer "+accessToken,"content-type":"application/json"},body:JSON.stringify({prefixes:[path]})});throw new Error(e.message||e.code||"Could not save text details ("+saved.status+").");}
 status.textContent=(kind==="original"?"Original Text":"Translated Text")+" uploaded successfully ("+(TEXT_LANGUAGES.find(x=>x[0]===language)?.[1]||language)+").";
}

async function uploadSourceVideo(project, file, status) {
  if (!accessToken || !userId) throw new Error("Please sign in again.");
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
    throw new Error("Supported formats: MP4, WebM, MOV and 3GP.");
  }
  if (!file.size || file.size > config.maxSourceVideoBytes) {
    throw new Error("The video must be smaller than 50 MB on the free storage plan.");
  }

  const objectName = `${crypto.randomUUID()}.${extension}`;
  const storagePath = `${userId}/${project.id}/${objectName}`;
  const objectUrl = `${config.supabaseUrl}/storage/v1/object/${config.sourceVideoBucket}/${storagePath.split("/").map(encodeURIComponent).join("/")}`;

  status.textContent = "Uploading video securely to private storage…";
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
    throw new Error(failure.message || failure.error || `Storage upload failed (${uploaded.status}).`);
  }

  status.textContent = "Upload complete. Saving video details…";
  const result = await api(`/api/projects/${project.id}/source-video`, {
    method: "POST",
    body: JSON.stringify({ storagePath, fileName: file.name, mimeType, sizeBytes: file.size })
  });
  status.textContent = "Video uploaded and linked to this project. It is stored as analysis input only.";
  return result.sourceVideo;
}

function renderProjects(projects) {
  projectList.replaceChildren();
  if (!projects.length) {
    projectList.append(element("p", "muted", "No projects yet. Create your first project above."));
    return;
  }

  for (const project of projects) {
    const card = element("article", "project-card");
    const heading = element("div", "project-card-heading");
    heading.append(element("h3", "", project.title));
    heading.append(element("span", "status-tag", project.status));
    const deleteProjectButton = element("button", "danger-button", "Delete project");
    deleteProjectButton.type = "button";
    deleteProjectButton.setAttribute("aria-label", `Permanently delete project ${project.title} and all its files`);
    deleteProjectButton.addEventListener("click", async () => {
      const confirmed = window.confirm(`Permanently delete "${project.title}" and ALL associated cloud files, plans, jobs, generated MP4s and source videos? This cannot be undone.`);
      if (!confirmed) return;
      deleteProjectButton.disabled = true;
      deleteProjectButton.textContent = "Deleting…";
      try {
        await api(`/api/projects/${project.id}`, { method: "DELETE" });
        await loadProjects();
      } catch (error) {
        deleteProjectButton.disabled = false;
        deleteProjectButton.textContent = "Delete project";
        uploadStatus.textContent = `Project deletion failed: ${error.message}. No project record was intentionally removed before cloud cleanup completed.`;
        uploadStatus.classList.add("error");
      }
    });
    heading.append(deleteProjectButton);
    const meta = element("p", "project-meta",
      `${Math.round(project.durationSeconds / 60 * 10) / 10} min · English narration · Created ${new Date(project.createdAt).toLocaleString()}`);
    const note = element("p", "project-note", "The original video is used only to understand its topic. It will not be used as footage in the final video.");
    const textUploads = element("div", "text-upload-grid");
    function addTextUpload(kind,title){
      const group=element("section","text-upload-card");group.append(element("h4","",title));
      const languageLabel=element("label","upload-label","Text language"),language=element("select","text-language-select");
      language.setAttribute("aria-label",title+" language");
      for(const [value,label] of TEXT_LANGUAGES){const option=element("option","",label);option.value=value;language.append(option);}
      const fileLabel=element("label","upload-label","Choose TXT file"),input=element("input","text-file-input");
      input.type="file";input.accept=".txt,text/plain";input.setAttribute("aria-label",title+" TXT file");
      const button=element("button","secondary upload-button","Upload "+title);button.type="button";button.disabled=true;
      const status=element("p","status upload-status","Choose a TXT file and its language.");
      input.addEventListener("change",()=>{button.disabled=!input.files?.[0];status.textContent=input.files?.[0]?.name||"Choose a TXT file and its language.";});
      button.addEventListener("click",async()=>{const file=input.files?.[0];if(!file)return;button.disabled=true;input.disabled=true;language.disabled=true;
       try{await uploadProjectText(project,file,language.value,kind,status);}catch(error){status.textContent="Upload failed: "+error.message;status.classList.add("error");}
       finally{button.disabled=!input.files?.[0];input.disabled=false;language.disabled=false;}});
      group.append(languageLabel,language,fileLabel,input,button,status);textUploads.append(group);
    }
    addTextUpload("original","Original Text");addTextUpload("translated","Translated Text");
    const uploadLabel = element("label", "upload-label", "Choose source video (MP4, WebM, MOV or 3GP · max 50 MB)");
    const fileInput = element("input", "source-video-input");
    fileInput.type = "file";
    fileInput.accept = "*/*";
    fileInput.setAttribute("aria-label", `Choose source video for ${project.title}`);
    const uploadButton = element("button", "secondary upload-button", "Upload source video");
    uploadButton.type = "button";
    uploadButton.disabled = true;
    const uploadStatus = element("p", "status upload-status", "Select a video to enable upload.");
    const deleteButton = element("button", "secondary upload-button", "Delete source video");
    deleteButton.type = "button";
    deleteButton.hidden = true;
    const analysisButton = element("button", "secondary upload-button", "Analyse original video");
    analysisButton.type = "button";
    analysisButton.hidden = true;
    const analysisStatus = element("p", "status", "Upload a source video before starting analysis.");
    const analysisRunLink = element("a", "secondary upload-button", "Run free analysis worker in GitHub Actions");
    analysisRunLink.href = "https://github.com/caaswy/slimani-IA-videos-factory/actions/workflows/run-free-video-worker.yml";
    analysisRunLink.target = "_blank";
    analysisRunLink.rel = "noopener noreferrer";
    analysisRunLink.hidden = true;
    const analysisRefreshButton = element("button", "secondary upload-button", "Refresh analysis status");
    analysisRefreshButton.type = "button";
    analysisRefreshButton.hidden = true;
    analysisRefreshButton.addEventListener("click", async () => {
      analysisRefreshButton.disabled = true;
      try { await refreshAnalysis(); }
      catch (error) { analysisStatus.textContent = "Could not refresh analysis: " + error.message; }
      finally { analysisRefreshButton.disabled = false; }
    });
    const analysisOutput = element("div", "plan-preview");
    let uploadedTexts = null;
    let analysisReady = false;
    const textReviewStatus = element("p", "status", "Load your two uploaded TXT files to review their contents and language selections.");
    const textReviewPanel = element("section", "text-review-panel");
    const textReviewButton = element("button", "secondary upload-button", "Load and review uploaded TXT files");
    textReviewButton.type = "button";
    textReviewPanel.append(element("h4", "", "Review uploaded texts"), textReviewStatus, textReviewButton);
    const refreshUploadedTexts = async () => {
      textReviewButton.disabled = true;
      textReviewStatus.textContent = "Reading your uploaded TXT files…";
      uploadedTexts = null;
      try {
        const result = await api(`/api/projects/${project.id}/source-texts`);
        uploadedTexts = result.texts;
        const languageName = code => TEXT_LANGUAGES.find(item => item[0] === code)?.[1] || code;
        textReviewPanel.replaceChildren(element("h4", "", "Review uploaded texts"), textReviewStatus, textReviewButton);
        textReviewStatus.textContent = "Both files were read from private storage. The contents below are the files you supplied; no translation or rewriting has been performed.";
        for (const [kind, label] of [["original", "Original text"], ["translated", "Your translation"]]) {
          const file = uploadedTexts[kind];
          const section = element("section", "plan-scene");
          section.append(element("strong", "", `${label} · ${languageName(file.language)} · ${file.fileName}`));
          section.append(element("pre", "plan-narration", file.text));
          textReviewPanel.append(section);
        }
        planButton.disabled = !analysisReady;
        if (analysisReady) planStatus.textContent = "Video analysis and both user-uploaded TXT files are ready. The storyboard will use your translation as narration.";
      } catch (error) {
        textReviewPanel.replaceChildren(element("h4", "", "Review uploaded texts"), textReviewStatus, textReviewButton);
        textReviewStatus.textContent = "Could not read both uploaded TXT files: " + error.message;
        planButton.disabled = true;
      } finally {
        textReviewButton.disabled = false;
      }
    };
    textReviewButton.addEventListener("click", refreshUploadedTexts);
    const refreshAnalysis = async () => {
      const result = await api(`/api/projects/${project.id}/source-video/analysis`);
      const analysis = result.analysis;
      if (!analysis) return;
      analysisStatus.textContent = `Source analysis: ${analysis.status}${analysis.errorCode ? " · " + analysis.errorCode : ""}`;
      if (analysis.status === "queued" || analysis.status === "processing") { analysisRunLink.hidden = false; analysisRefreshButton.hidden = false; analysisButton.hidden = true; }
      if (analysis.status === "failed") { analysisButton.hidden = false; analysisRefreshButton.hidden = true; analysisRunLink.hidden = true; }
      if (analysis.status === "queued" || analysis.status === "processing") { updateStage("analysis", "Analysis " + analysis.status, false, "In progress"); }
      if (analysis.status === "failed") { updateStage("analysis", "Analysis failed — retry available", true, "Retry analysis", () => analysisButton.click()); }
      if (analysis.status === "completed") {
        updateStage("analysis", "Analysis completed successfully", false, "Completed");
        const detectedLanguage = (analysis.detectedLanguage || "").toLowerCase();
        updateStage("review", "Review the two uploaded TXT files and their selected languages", true, "Review uploaded texts", () => { textReviewPanel.scrollIntoView({ behavior: "smooth", block: "center" }); refreshUploadedTexts(); });
        analysisRunLink.hidden = true;
        analysisRefreshButton.hidden = true;
        analysisButton.hidden = true;
        analysisOutput.replaceChildren(element("h4", "", "Detected speech transcript"));
        analysisOutput.append(element("p", "plan-narration", analysis.transcript || ""));
        analysisOutput.append(element("p", "muted", "This automatic speech transcript is diagnostic only. It is not used as your script or narration; your uploaded TXT files are authoritative."));
        analysisOutput.append(element("h4", "", "Speaker review"));
        analysisOutput.append(element("p", "muted", "Confirm each speaker category. This is a human-confirmed label, not an automatic age or gender prediction. Voice assignment and dubbing are not enabled yet."));
        const speakers = Array.isArray(analysis.speakers) ? analysis.speakers : [];
        if (!speakers.length) {
          analysisOutput.append(element("p", "muted", "No speaker identities were detected. Review is unavailable for this analysis."));
        }
        for (const speaker of speakers) {
          const speakerCard = element("div", "plan-scene");
          const speakerTitle = element("strong", "", speaker.id);
          const speakerStatus = element("p", "muted", speaker.reviewRequired === false ? "Classification confirmed" : "Needs your confirmation");
          const speakerSelect = element("select");
          speakerSelect.setAttribute("aria-label", `Classification for ${speaker.id}`);
          for (const [value, label] of [["unknown", "Choose category…"], ["man", "Adult man"], ["woman", "Adult woman"], ["boy", "Boy"], ["girl", "Girl"]]) {
            const option = element("option", "", label);
            option.value = value;
            speakerSelect.append(option);
          }
          speakerSelect.value = ["man", "woman", "boy", "girl"].includes(speaker.type) ? speaker.type : "unknown";
          const saveSpeakerButton = element("button", "secondary upload-button", "Save speaker category");
          saveSpeakerButton.type = "button";
          saveSpeakerButton.disabled = speakerSelect.value === "unknown";
          speakerSelect.addEventListener("change", () => { saveSpeakerButton.disabled = speakerSelect.value === "unknown"; });
          saveSpeakerButton.addEventListener("click", async () => {
            saveSpeakerButton.disabled = true;
            speakerStatus.textContent = "Saving your confirmation…";
            try {
              const saved = await api(`/api/projects/${project.id}/source-video/speakers/${encodeURIComponent(speaker.id)}`, {
                method: "PATCH", body: JSON.stringify({ type: speakerSelect.value, sourceVideoId: analysis.sourceVideoId })
              });
              speaker.type = saved.classification.type;
              speaker.reviewRequired = false;
              speaker.classificationSource = "user-confirmed";
              for (const segment of analysis.dialogueSegments || []) {
                if (segment.speakerId === speaker.id) {
                  segment.speakerType = speaker.type;
                  segment.reviewRequired = false;
                  segment.classificationSource = "user-confirmed";
                }
              }
              speakerStatus.textContent = `Confirmed as ${speakerSelect.options[speakerSelect.selectedIndex].text}. Updated ${saved.classification.updatedSegments} dialogue segments. Voice selection remains a separate, unimplemented stage.`;
              saveSpeakerButton.textContent = "Category saved";
            } catch (error) {
              speakerStatus.textContent = "Could not save category: " + error.message;
              saveSpeakerButton.disabled = false;
            }
          });
          speakerCard.append(speakerTitle, speakerStatus, speakerSelect, saveSpeakerButton);
          analysisOutput.append(speakerCard);
        }
        analysisOutput.append(element("h4", "", "What appears in the video"));
        analysisOutput.append(element("p", "", analysis.visualSummary || ""));
        for (const frame of analysis.frames || []) {
          const sceneNumber = frame.sceneIndex || (analysis.frames.indexOf(frame) + 1);
          analysisOutput.append(element("p", "muted",
            `Reference scene ${sceneNumber} · ${frame.timestampSeconds}s: ${frame.caption}. New scene must keep the same subject, action and setting, while using newly generated visuals.`));
        }
        analysisReady = true;
        planStatus.textContent = "Visual analysis is ready. Load and review both uploaded TXT files before creating the storyboard.";
        planButton.disabled = !uploadedTexts;
        planButton.textContent = "Create scene-by-scene storyboard";
      }
    };
    analysisButton.addEventListener("click", async () => {
      const sourceVideoId = analysisButton.dataset.sourceVideoId;
      if (!sourceVideoId) return;
      analysisButton.disabled = true;
      analysisStatus.textContent = "Queueing speech and scene-by-scene visual analysis…";
      try {
        const result = await api(`/api/projects/${project.id}/source-video/analysis`, {
          method: "POST", body: JSON.stringify({ sourceVideoId })
        });
        analysisStatus.textContent = `Analysis request ${result.analysis.id} queued. Open the worker workflow below.`;
        analysisRunLink.hidden = false;
      } catch (error) {
        analysisStatus.textContent = `Could not queue analysis: ${error.message}`;
      } finally { analysisButton.disabled = false; }
    });

    deleteButton.addEventListener("click", async () => {
      const sourceVideoId = deleteButton.dataset.sourceVideoId;
      if (!sourceVideoId || !window.confirm("Delete the original source video from cloud storage? This cannot be undone.")) return;
      deleteButton.disabled = true;
      uploadStatus.classList.remove("error");
      uploadStatus.textContent = "Deleting original video from cloud storage…";
      try {
        await api(`/api/projects/${project.id}/source-video/${sourceVideoId}`, { method: "DELETE" });
        deleteButton.hidden = true;
        deleteButton.dataset.sourceVideoId = "";
        uploadStatus.textContent = "Original source video deleted from cloud storage. Your project remains.";
        fileInput.value = "";
        uploadButton.disabled = true;
      } catch (error) {
        uploadStatus.textContent = `Could not delete source video: ${error.message}`;
        uploadStatus.classList.add("error");
      } finally { deleteButton.disabled = false; }
    });
    fileInput.addEventListener("change", () => {
      uploadButton.disabled = !fileInput.files?.[0];
      uploadStatus.textContent = fileInput.files?.[0]?.name || "Select a video to enable upload.";
    });
    uploadButton.addEventListener("click", async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      uploadButton.disabled = true;
      fileInput.disabled = true;
      try {
        const sourceVideo = await uploadSourceVideo(project, file, uploadStatus);
        if (sourceVideo?.id) { deleteButton.dataset.sourceVideoId = sourceVideo.id; deleteButton.hidden = false; analysisButton.dataset.sourceVideoId = sourceVideo.id; analysisButton.hidden = false; updateStage("upload", "Source video uploaded", false, "Uploaded"); updateStage("analysis", "Ready to analyse", true, "Analyse video", () => analysisButton.click()); }
      } catch (error) {
        uploadStatus.textContent = `Upload failed: ${error.message}`;
        uploadStatus.classList.add("error");
      } finally {
        fileInput.disabled = false;
        uploadButton.disabled = !fileInput.files?.[0];
      }
    });
    const planButton = element("button", "secondary upload-button", "Create scene-by-scene storyboard");
    planButton.type = "button";
    planButton.disabled = true;
    const planStatus = element("p", "status", "Complete source video analysis and provide your original and translated TXT files first.");
    const planOutput = element("div", "plan-preview");
    const approvePlanButton = element("button", "primary upload-button", "Approve this production plan");
    approvePlanButton.type = "button";
    approvePlanButton.hidden = true;
    approvePlanButton.disabled = true;
    approvePlanButton.addEventListener("click", async () => {
      const planId = approvePlanButton.dataset.planId;
      if (!planId || !window.confirm("Approve this script and scene plan for the next production stage?")) return;
      approvePlanButton.disabled = true;
      planStatus.textContent = "Saving your approval…";
      try {
        await api(`/api/projects/${project.id}/plan/${planId}/approve`, { method: "POST" });
        approvePlanButton.textContent = "Plan approved";
        approvePlanButton.hidden = false;
        planStatus.textContent = "Your plan is approved. The free production worker can generate original scene images, create English narration audio and render the MP4. No paid provider is enabled.";
        updateStage("approval", "Script approved", false, "Approved");
        updateStage("production", "Approved script is ready", true, "Start production", () => queueProductionButton.click());
        queueProductionButton.dataset.planId = planId;
        queueProductionButton.disabled = false;
        queueProductionButton.hidden = false;
        jobStatus.textContent = "Your approved plan is ready to be queued.";
      } catch (error) {
        planStatus.textContent = `Could not save approval: ${error.message}`;
        approvePlanButton.disabled = false;
      }
    });
    const queueProductionButton = element("button", "primary upload-button", "Start production");
    queueProductionButton.type = "button";
    queueProductionButton.hidden = true;
    queueProductionButton.disabled = true;
    const jobStatus = element("p", "status", "");
    const productionRunLink = element("a", "secondary upload-button", "Run free production worker in GitHub Actions");
    productionRunLink.href = "https://github.com/caaswy/slimani-IA-videos-factory/actions/workflows/run-free-video-worker.yml";
    productionRunLink.target = "_blank";
    productionRunLink.rel = "noopener noreferrer";
    productionRunLink.hidden = true;
    const productionRefreshButton = element("button", "secondary upload-button", "Refresh production status");
    productionRefreshButton.type = "button";
    productionRefreshButton.hidden = true;
    const stagePanel = element("section", "stage-panel");
    stagePanel.append(element("h4", "", "Project stages"));
    const stageList = element("ol", "stage-list");
    const stageRows = {};
    const addStage = (key, label, detail, action, disabled = true) => {
      const row = element("li", "stage-row");
      const copy = element("div", "stage-copy");
      copy.append(element("strong", "", label));
      const state = element("span", "stage-state", detail);
      copy.append(state);
      const button = element("button", "secondary stage-button", action || "Not ready");
      button.type = "button";
      button.disabled = disabled;
      row.append(copy, button);
      stageList.append(row);
      stageRows[key] = { state, button };
    };
    addStage("upload", "1. Upload source video and both TXT files", "Waiting for your files", "Upload files", false);
    addStage("analysis", "2. Analyse the source video", "Waiting for video upload", "Analyse video");
    addStage("review", "3. Review original and translated texts", "Waiting for uploaded TXT files", "Review texts");
    addStage("script", "4. Create script and scene-by-scene storyboard", "Requires analysis and text review", "Create storyboard");
    addStage("approval", "5. Review and approve the production plan", "Requires a generated plan", "Review plan");
    addStage("production", "6. Create original scenes, voices and edit", "Requires approved plan", "Start production");
    addStage("watch", "7. Watch and download the final MP4", "Waiting for finished video", "Watch video");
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
    const downloadOutput = element("a", "secondary upload-button", "Download finished MP4");
    downloadOutput.textContent = "Download finished MP4";
    downloadOutput.setAttribute("download", `${project.title.replace(/[^a-z0-9-_]+/gi, "-").slice(0, 60) || "slimani-video"}.mp4`);
    outputPanel.append(outputVideo, downloadOutput);
    updateStage("upload", "Choose a source video to begin", true, "Choose a video", () => fileInput.click());
    updateStage("analysis", "Waiting for source video", false, "Analyse video");
    updateStage("review", "Upload both TXT files with their own language selections", true, "Review texts", () => textReviewPanel.scrollIntoView({ behavior: "smooth", block: "center" }));
    updateStage("script", "Waiting for completed speech and visual analysis", false, "Waiting");
    updateStage("approval", "Waiting for script", false, "Review script");
    updateStage("production", "Waiting for approved storyboard", false, "Start production");
    updateStage("watch", "Waiting for rendered MP4", false, "Watch video");

    productionRefreshButton.addEventListener("click", async () => {
      productionRefreshButton.disabled = true;
      try { await loadJobs(); }
      catch (error) { jobStatus.textContent = "Could not refresh production status: " + error.message; }
      finally { productionRefreshButton.disabled = false; }
    });
    queueProductionButton.addEventListener("click", async () => {
      const planId = queueProductionButton.dataset.planId;
      if (!planId || !window.confirm("Queue this approved plan for production?")) return;
      queueProductionButton.disabled = true;
      jobStatus.textContent = "Adding production job to the queue…";
      try {
        const result = await api(`/api/projects/${project.id}/production-jobs`, {
          method: "POST", body: JSON.stringify({ planId })
        });
        jobStatus.textContent = "Production job queued. Open the free worker below, choose the production task and press Run workflow.";
        productionRunLink.hidden = false;
        productionRefreshButton.hidden = false;
        queueProductionButton.textContent = "Production queued";
        updateStage("production", "Queued — waiting for the free worker", true, "Open production worker", () => productionRunLink.click());
      } catch (error) {
        jobStatus.textContent = `Could not queue production: ${error.message}`;
        queueProductionButton.disabled = false;
      }
    });
    const loadJobs = async () => {
      try {
        const data = await api(`/api/projects/${project.id}/production-jobs`);
        const job = data.jobs?.[0];
        if (job) {
          jobStatus.textContent = `Latest production job: ${job.status} · ${job.progress}% · ${job.currentStep}`;
          if (job.status === "queued") {
            queueProductionButton.textContent = "Production queued";
            productionRunLink.hidden = false;
            productionRefreshButton.hidden = false;
            updateStage("production", "Queued — run the free worker", true, "Open production worker", () => productionRunLink.click());
          }
          if (job.status === "preparing") {
            productionRunLink.hidden = true;
            productionRefreshButton.hidden = false;
            updateStage("production", `Generating scenes and video · ${job.progress}%`, false, "In progress");
          }
          if (job.status === "completed" && job.outputUrl) {
            productionRunLink.hidden = true;
            productionRefreshButton.hidden = true;
            updateStage("production", "Video rendered successfully", false, "Completed");
            updateStage("watch", "MP4 is ready", true, "Watch video", () => outputPanel.scrollIntoView({ behavior: "smooth", block: "center" }));
            outputVideo.src = job.outputUrl;
            downloadOutput.href = job.outputUrl;
            outputPanel.hidden = false;
            jobStatus.textContent += " · MP4 ready to watch or download";
          } else {
            if (job.status === "failed") {
              productionRunLink.hidden = true;
              productionRefreshButton.hidden = false;
              updateStage("production", "Production failed: " + (job.errorCode || "worker error"), false, "Failed");
            }
            outputVideo.removeAttribute("src");
            outputVideo.load();
            outputPanel.hidden = true;
          }
        }
      } catch (error) {
        if (error.message !== "INVALID_OR_EXPIRED_TOKEN" && error.message !== "AUTHENTICATION_REQUIRED") {
          jobStatus.textContent = `Could not load production status: ${error.message}`;
        }
      }
    };
    planButton.addEventListener("click", async () => {
      planButton.disabled = true;
      planStatus.textContent = "Preparing your draft plan…";
      planOutput.replaceChildren();
      try {
        const result = await api(`/api/projects/${project.id}/plan`, { method: "POST" });
        const plan = result.plan;
        updateStage("script", "Draft script is ready for review", false, "Draft ready");
        updateStage("approval", "Review the draft and approve it", true, "Approve script", () => approvePlanButton.click());
        approvePlanButton.dataset.planId = plan.id;
        approvePlanButton.textContent = "Approve this production plan";
        approvePlanButton.disabled = false;
        approvePlanButton.hidden = false;
        planStatus.textContent = result.notice || plan.notice;
        if (plan.generationMode) planStatus.textContent += " This stage uses your uploaded translation and original text with the visual references; it does not generate images or video yet.";
        planOutput.append(element("h4", "", "Narration from your uploaded translated TXT"));
        planOutput.append(element("p", "plan-narration", plan.narration));
        planOutput.append(element("h4", "", "Original scene outline"));
        for (const scene of plan.scenes) {
          const sceneCard = element("section", "plan-scene");
          sceneCard.append(element("strong", "", `Scene ${scene.number}: ${scene.title} (${scene.startSeconds}–${scene.endSeconds}s)`));
          sceneCard.append(element("p", "", scene.narrationPurpose));
          sceneCard.append(element("p", "muted", scene.visualPrompt));
          const mediaSelection = scene.mediaSelection;
          if (mediaSelection?.sourceDiscovery?.query) {
            const mediaSearchButton = element("button", "secondary upload-button", "Find real images and videos for this scene");
            mediaSearchButton.type = "button";
            const mediaSearchStatus = element("p", "muted", "Searches several real-media libraries. Compare relevance and quality, then check each item licence and attribution.");
            const mediaResults = element("div", "media-search-results");
            mediaSearchButton.addEventListener("click", async () => {
              mediaSearchButton.disabled = true;
              mediaSearchStatus.textContent = "Searching rights-labelled media…";
              mediaResults.replaceChildren();
              try {
                const query = mediaSelection.sourceDiscovery.query;
                const found = await api("/api/media/search?query=" + encodeURIComponent(query) + "&type=any&limit=8");
                const items = found.discovery?.results || [];
                if (!items.length) {
                  mediaSearchStatus.textContent = "No suitable licence-labelled results were found. Do not substitute unrelated footage.";
                } else {
                  mediaSearchStatus.textContent = items.length + " candidate(s) found across connected sources. Compare scene relevance and visual quality; review each item licence before using it.";
                  for (const item of items) {
                    const resultCard = element("div", "media-search-result");
                    resultCard.append(element("strong", "", item.title || "Untitled media"));
                    resultCard.append(element("p", "muted", (item.provider || "source") + " · " + (item.mediaType || "media") + " · relevance " + (item.relevanceScore ?? "n/a") + "% · " + (item.licenseName || "Licence unavailable")));
                    resultCard.append(element("p", "muted", "Creator: " + (item.creator || "Not identified") + (item.attributionRequired ? " · Attribution required" : "")));
                    const sourceLink = element("a", "text-link", "Open source file and licence details");
                    sourceLink.href = item.filePageUrl;
                    sourceLink.target = "_blank";
                    sourceLink.rel = "noopener noreferrer";
                    resultCard.append(sourceLink);
                    mediaResults.append(resultCard);
                  }
                }
              } catch (error) {
                mediaSearchStatus.textContent = "Media search failed: " + error.message;
              } finally {
                mediaSearchButton.disabled = false;
              }
            });
            sceneCard.append(mediaSearchButton, mediaSearchStatus, mediaResults);
          }
          planOutput.append(sceneCard);
        }
      } catch (error) {
        planStatus.textContent = `Could not create a draft plan: ${error.message}`;
      } finally {
        planButton.disabled = false;
      }
    });
    const inputPanel = element("section", "input-stage-panel");
    inputPanel.append(element("h4", "", "Stage 1 · Upload your files"));
    inputPanel.append(uploadLabel, fileInput, uploadButton, uploadStatus, deleteButton, textUploads, textReviewPanel);
    const analysisPanel = element("section", "analysis-stage-panel");
    analysisPanel.append(element("h4", "", "Stage 2 · Video analysis and text matching"));
    analysisPanel.append(analysisButton, analysisStatus, analysisRunLink, analysisRefreshButton, analysisOutput);
    const scriptPanel = element("section", "script-stage-panel");
    scriptPanel.append(element("h4", "", "Stage 4 · Script and storyboard"));
    scriptPanel.append(planButton, planStatus, planOutput, approvePlanButton);
    const productionPanel = element("section", "production-stage-panel");
    productionPanel.append(element("h4", "", "Stage 6 · Video production"));
    productionPanel.append(queueProductionButton, productionRunLink, productionRefreshButton, jobStatus, outputPanel);
    card.append(heading, meta, note, inputPanel, analysisPanel, stagePanel, scriptPanel, productionPanel);
    projectList.append(card);
    loadJobs();
    api(`/api/projects/${project.id}/source-videos`).then(data => {
      const sourceVideo = data.sourceVideos?.[0];
      if (sourceVideo?.id) {
        deleteButton.dataset.sourceVideoId = sourceVideo.id;
        deleteButton.hidden = false;
        analysisButton.dataset.sourceVideoId = sourceVideo.id;
        analysisButton.hidden = false;
        uploadStatus.textContent = `Uploaded source video: ${sourceVideo.fileName}`;
        updateStage("upload", "Source video uploaded", false, "Uploaded");
        updateStage("analysis", "Ready to analyse", true, "Analyse video", () => analysisButton.click());
        refreshAnalysis().catch(error => { analysisStatus.textContent = `Could not load analysis status: ${error.message}`; });
      }
    }).catch(error => {
      if (error.message !== "INVALID_OR_EXPIRED_TOKEN" && error.message !== "AUTHENTICATION_REQUIRED") {
        uploadStatus.textContent = `Could not check source video: ${error.message}`;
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
      showSignedOut("Your session expired. Please sign in again.");
    } else {
      projectList.replaceChildren(element("p", "error", `Could not load projects: ${error.message}`));
    }
  } finally {
    refreshButton.disabled = false;
  }
}

loginButton.addEventListener("click", () => authenticate("login"));
signupButton.addEventListener("click", () => authenticate("signup"));
logoutButton.addEventListener("click", () => showSignedOut("You have signed out."));
refreshButton.addEventListener("click", loadProjects);

form.addEventListener("submit", async event => {
  event.preventDefault();
  const title = titleInput.value.trim();
  if (!title) {
    formStatus.textContent = "Enter a project title first.";
    titleInput.focus();
    return;
  }

  createButton.disabled = true;
  createButton.textContent = "Creating…";
  formStatus.textContent = "Saving your private project…";
  try {
    const data = await api("/api/projects", {
      method: "POST",
      body: JSON.stringify({
        title,
        language: "en",
        durationSeconds: Number(durationInput.value)
      })
    });
    formStatus.textContent = "Project created successfully.";
    form.reset();
    durationInput.value = "60";
    await loadProjects();
  } catch (error) {
    formStatus.textContent = `Could not create project: ${error.message}`;
  } finally {
    createButton.disabled = false;
    createButton.textContent = "Create project";
  }
});

showSignedOut();
