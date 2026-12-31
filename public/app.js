const authForm = document.querySelector("#authForm");
const passwordInput = document.querySelector("#password");
const loginButton = document.querySelector("#loginButton");
const logoutButton = document.querySelector("#logoutButton");
const signedInPanel = document.querySelector("#signedInPanel");
const signedInAs = document.querySelector("#signedInAs");
const deviceSessionsPanel = document.querySelector("#deviceSessionsPanel");
const deviceSessionsList = document.querySelector("#deviceSessionsList");
const deviceSessionsStatus = document.querySelector("#deviceSessionsStatus");
const refreshSessionsButton = document.querySelector("#refreshSessionsButton");
const revokeAllSessionsButton = document.querySelector("#revokeAllSessionsButton");
const authStatus = document.querySelector("#authStatus");
const workspace = document.querySelector("#workspace");
const form = document.querySelector("#projectForm");
const titleInput = document.querySelector("#projectTitle");
const durationInput = document.querySelector("#duration");
const createButton = document.querySelector("#createButton");
const refreshButton = document.querySelector("#refreshButton");
const formStatus = document.querySelector("#formStatus");
const projectList = document.querySelector("#projectList");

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
    credentials: "same-origin",
    ...options,
    headers: {
      ...(options.body ? { "content-type": "application/json" } : {}),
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
  loadDeviceSessions();
}

function showSignedOut(message = "Sign in to access your private projects.") {
  userId = null;
  authForm.hidden = false;
  signedInPanel.hidden = true;
  deviceSessionsPanel.hidden = true;
  workspace.hidden = true;
  authStatus.textContent = message;
  projectList.replaceChildren(element("p", "muted", "Sign in to load your projects."));
}

async function authenticate() {
  const password = passwordInput.value;
  if (!password || password.length > 128) { authStatus.textContent = "Enter your owner password."; return; }
  setBusy(true);
  authStatus.textContent = "Signing in securely…";
  try {
    const result = await api("/api/auth/login", { method: "POST", body: JSON.stringify({ password }) });
    showSignedIn(result.user);
  } catch (error) {
    authStatus.textContent = error.message === "INVALID_CREDENTIALS" ? "The owner password is incorrect." : `Could not sign in: ${error.message}`;
  } finally { setBusy(false); }
}
async function uploadSourceVideo(project, file, status) {
  if (!userId) throw new Error("Please sign in again.");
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

  const ticket = await api(`/api/projects/${project.id}/source-video/upload-url`, {
    method: "POST", body: JSON.stringify({ fileName: file.name, mimeType, sizeBytes: file.size })
  });
  const storagePath = ticket.storagePath;
  status.textContent = "Uploading video securely to private storage…";
  const uploaded = await fetch(ticket.uploadUrl, {
    method: "PUT", headers: { "content-type": mimeType }, body: file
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
    const uploadLabel = element("label", "upload-label", "Choose source video (MP4, WebM, MOV or 3GP · max 50 MB)");
    const fileInput = element("input", "source-video-input");
    fileInput.type = "file";
    fileInput.accept = "video/mp4,video/webm,video/quicktime,video/3gpp,.mp4,.webm,.mov,.3gp";
    fileInput.setAttribute("aria-label", `Choose source video for ${project.title}`);
    const uploadButton = element("button", "secondary upload-button", "Upload source video");
    uploadButton.type = "button";
    uploadButton.disabled = true;
    const uploadStatus = element("p", "status upload-status", "Step 1: choose your reference video, then upload it.");
    const sourcePanel = element("section", "source-panel");
    sourcePanel.setAttribute("aria-label", "Step 1: Upload source video");
    sourcePanel.append(element("span", "eyebrow", "START HERE"), element("h4", "", "1. Upload your source video"),
      element("p", "source-help", "Choose a video file. We use it to understand the topic and scene sequence only; it will not be used in your final video."));
    const deleteButton = element("button", "secondary upload-button", "Delete source video");
    deleteButton.type = "button";
    deleteButton.hidden = true;    const analysisButton = element("button", "secondary upload-button", "Analyse original video");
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
    const translationButton = element("button", "secondary upload-button", "Translate Arabic transcript to English");
    translationButton.type = "button";
    translationButton.hidden = true;
    const translationStatus = element("p", "status", "Translation will be available after Arabic speech analysis is complete.");
    const translationRunLink = element("a", "secondary upload-button", "Run free translation worker in GitHub Actions");
    translationRunLink.href = "https://github.com/caaswy/slimani-IA-videos-factory/actions/workflows/run-free-video-worker.yml";
    translationRunLink.target = "_blank";
    translationRunLink.rel = "noopener noreferrer";
    translationRunLink.hidden = true;
    const translationRefreshButton = element("button", "secondary upload-button", "Refresh translation status");
    translationRefreshButton.type = "button";
    translationRefreshButton.hidden = true;
    const translationOutput = element("div", "plan-preview");
    const refreshTranslation = async () => {
      const result = await api(`/api/projects/${project.id}/source-video/translation`);
      const translation = result.translation;
      if (!translation) return;
      translationStatus.textContent = `Translation: ${translation.status}${translation.errorCode ? " · " + translation.errorCode : ""}`;
      if (translation.status === "queued" || translation.status === "processing") {
        translationRunLink.hidden = false;
        translationRefreshButton.hidden = false;
        translationButton.hidden = true;
        updateStage("translation", "English translation " + translation.status, false, "In progress");
      }
      if (translation.status === "failed") {
        translationButton.disabled = false;
        translationButton.hidden = false;
        translationRunLink.hidden = true;
        translationRefreshButton.hidden = true;
        updateStage("translation", "Translation failed — retry available", true, "Retry translation", () => translationButton.click());
      }
      if (translation.status === "completed") {
        translationButton.hidden = true;
        translationRunLink.hidden = true;
        translationRefreshButton.hidden = true;
        updateStage("translation", "Arabic transcript translated into English", false, "Completed");
        translationOutput.replaceChildren(element("h4", "", "English translation"));
        translationOutput.append(element("p", "plan-narration", translation.translatedText || ""));
        translationStatus.textContent = "English translation is ready. You can now create the source-grounded storyboard.";
        planButton.disabled = false;
        planButton.textContent = "Create scene-by-scene storyboard";
      }
    };
    translationRefreshButton.addEventListener("click", async () => {
      translationRefreshButton.disabled = true;
      try { await refreshTranslation(); }
      catch (error) { translationStatus.textContent = "Could not refresh translation: " + error.message; }
      finally { translationRefreshButton.disabled = false; }
    });
    translationButton.addEventListener("click", async () => {
      translationButton.disabled = true;
      translationStatus.textContent = "Queueing Arabic-to-English translation…";
      try {
        const result = await api(`/api/projects/${project.id}/source-video/translation`, { method: "POST" });
        translationStatus.textContent = `Translation request ${result.translation.id} queued. Open the free worker below.`;
        translationButton.hidden = true;
        translationRunLink.hidden = false;
        translationRefreshButton.hidden = false;
        updateStage("translation", "Translation queued", false, "In progress");
      } catch (error) {
        translationStatus.textContent = "Could not queue translation: " + error.message;
        translationButton.disabled = false;
      }
    });
    const refreshAnalysis = async () => {
      const result = await api(`/api/projects/${project.id}/source-video/analysis`);
      const analysis = result.analysis;
      if (!analysis) return;
      analysisStatus.textContent = `Source analysis: ${analysis.status}${analysis.errorCode ? " · " + analysis.errorCode : ""}`;
      if (analysis.status === "queued" || analysis.status === "processing") { analysisRunLink.hidden = false; analysisRefreshButton.hidden = false; analysisButton.hidden = true; }
      if (analysis.status === "failed") { analysisButton.hidden = true; analysisRefreshButton.hidden = true; analysisRunLink.hidden = true; }
      if (analysis.status === "queued" || analysis.status === "processing") { updateStage("analysis", "Analysis " + analysis.status, false, "In progress"); }
      if (analysis.status === "failed") { updateStage("analysis", "Analysis failed — retry available", true, "Retry analysis", () => analysisButton.click()); }
      if (analysis.status === "completed") {
        updateStage("analysis", "Analysis completed successfully", false, "Completed");
        const detectedLanguage = (analysis.detectedLanguage || "").toLowerCase();
        if (detectedLanguage.startsWith("ar")) {
          updateStage("translation", "Arabic transcript ready to translate", true, "Translate to English", () => translationButton.click());
          translationButton.hidden = false;
          refreshTranslation().catch(error => { translationStatus.textContent = "Could not load translation status: " + error.message; });
        } else {
          updateStage("translation", "Detected language is not Arabic (" + (analysis.detectedLanguage || "unknown") + ")", false, "Not applicable");
          translationButton.hidden = true;
          translationStatus.textContent = "This stage currently accepts Arabic speech transcripts only.";
        }
        analysisRunLink.hidden = true;
        analysisRefreshButton.hidden = true;
        analysisButton.hidden = true;
        analysisOutput.replaceChildren(element("h4", "", "Detected speech transcript"));
        analysisOutput.append(element("p", "plan-narration", analysis.transcript || ""));
        analysisOutput.append(element("h4", "", "What appears in the video"));
        analysisOutput.append(element("p", "", analysis.visualSummary || ""));
        for (const frame of analysis.frames || []) {
          const sceneNumber = frame.sceneIndex || (analysis.frames.indexOf(frame) + 1);
          analysisOutput.append(element("p", "muted",
            `Reference scene ${sceneNumber} · ${frame.timestampSeconds}s: ${frame.caption}. New scene must keep the same subject, action and setting, while using newly generated visuals.`));
        }
        planStatus.textContent = "Speech and visual analysis are ready. The scene references can now be turned into a grounded storyboard.";
        if (detectedLanguage.startsWith("en")) {
          planButton.disabled = false;
          planButton.textContent = "Create scene-by-scene storyboard";
        } else if (!detectedLanguage.startsWith("ar")) {
          planButton.disabled = true;
          planStatus.textContent += " English speech or Arabic speech with completed English translation is required for this stage.";
        }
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
        if (sourceVideo?.id) { deleteButton.dataset.sourceVideoId = sourceVideo.id; deleteButton.hidden = false; analysisButton.dataset.sourceVideoId = sourceVideo.id; analysisButton.hidden = true; updateStage("analysis", "Ready to analyse", true, "Analyse video", () => analysisButton.click()); }
      } catch (error) {
        uploadStatus.textContent = `Upload failed: ${error.message}`;
        uploadStatus.classList.add("error");
      } finally {
        fileInput.disabled = false;
        uploadButton.disabled = !fileInput.files?.[0];
      }
    });    const planButton = element("button", "secondary upload-button", "Create scene-by-scene storyboard");
    planButton.type = "button";
    planButton.disabled = true;
    const planStatus = element("p", "status", "Complete source analysis first. Arabic speech also needs a completed English translation.");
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
    stagePanel.append(element("h4", "", "What happens next"));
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
    addStage("analysis", "2. Analyse the source video", "Available after upload", "Analyse video");
    addStage("translation", "3. Translate Arabic speech", "Only when Arabic speech is detected", "Translate");
    addStage("script", "4. Create script and scene plan", "Requires completed analysis", "Create storyboard");
    addStage("approval", "5. Review and approve the plan", "Requires a generated script", "Review plan");
    addStage("production", "6. Generate original scenes and video", "Requires approved storyboard", "Start production");
    addStage("watch", "7. Watch and download your MP4", "Waiting for finished video", "Watch video");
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
    updateStage("analysis", "Waiting for source video upload", false, "Analyse video");
    updateStage("translation", "Ready after Arabic speech analysis", false, "Waiting");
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
        if (plan.generationMode) planStatus.textContent += " This stage uses the source transcript and visual captions; it does not generate images or video yet.";
        planOutput.append(element("h4", "", "English narration draft"));
        planOutput.append(element("p", "plan-narration", plan.narration));
        planOutput.append(element("h4", "", "Original scene outline"));
        for (const scene of plan.scenes) {
          const sceneCard = element("section", "plan-scene");
          sceneCard.append(element("strong", "", `Scene ${scene.number}: ${scene.title} (${scene.startSeconds}–${scene.endSeconds}s)`));          sceneCard.append(element("p", "", scene.narrationPurpose));
          sceneCard.append(element("p", "muted", scene.visualPrompt));
          planOutput.append(sceneCard);
        }
      } catch (error) {
        planStatus.textContent = `Could not create a draft plan: ${error.message}`;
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
        uploadStatus.textContent = `Uploaded source video: ${sourceVideo.fileName}`;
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
  if (!userId) return;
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


function formatSessionDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unknown" : date.toLocaleString();
}

async function loadDeviceSessions() {
  if (!userId) return;
  deviceSessionsPanel.hidden = false;
  refreshSessionsButton.disabled = true;
  deviceSessionsList.replaceChildren(element("p", "muted", "Loading your devices…"));
  try {
    const data = await api("/api/sessions");
    const sessions = Array.isArray(data.sessions) ? data.sessions : [];
    deviceSessionsList.replaceChildren();
    if (!sessions.length) {
      deviceSessionsList.append(element("p", "muted", "No active device sessions were found."));
      return;
    }
    for (const session of sessions) {
      const card = element("article", "device-session-card");
      const heading = element("div", "device-session-heading");
      heading.append(element("strong", "", session.device_label || "Unknown device"));
      if (session.is_current) heading.append(element("span", "current-session-tag", "This device"));
      card.append(heading);
      const details = element("p", "device-session-meta",
        `Signed in: ${formatSessionDate(session.created_at)} · Last activity: ${formatSessionDate(session.last_activity_at)}`);
      card.append(details);
      if (session.user_agent) {
        const agent = element("p", "device-session-agent", session.user_agent);
        card.append(agent);
      }
      if (!session.is_current) {
        const revokeButton = element("button", "danger-button device-revoke-button", "Sign out this device");
        revokeButton.type = "button";
        revokeButton.addEventListener("click", async () => {
          if (!window.confirm("Sign out this device now? Its next request will be rejected. Other devices will stay signed in.")) return;
          revokeButton.disabled = true;
          revokeButton.textContent = "Signing out…";
          try {
            await api(`/api/sessions/${encodeURIComponent(session.id)}`, { method: "DELETE" });
            deviceSessionsStatus.textContent = "That device has been signed out.";
            await loadDeviceSessions();
          } catch (error) {
            deviceSessionsStatus.textContent = `Could not sign out this device: ${error.message}`;
            revokeButton.disabled = false;
            revokeButton.textContent = "Sign out this device";
          }
        });
        card.append(revokeButton);
      }
      deviceSessionsList.append(card);
    }
  } catch (error) {
    deviceSessionsList.replaceChildren(element("p", "error", `Could not load signed-in devices: ${error.message}`));
  } finally {
    refreshSessionsButton.disabled = false;
  }
}

refreshSessionsButton.addEventListener("click", loadDeviceSessions);
revokeAllSessionsButton.addEventListener("click", async () => {
  if (!window.confirm("Sign out every device, including this one? You will need to enter your owner password again.")) return;
  revokeAllSessionsButton.disabled = true;
  deviceSessionsStatus.textContent = "Signing out all devices…";
  try {
    await api("/api/sessions/revoke-all", { method: "POST" });
    showSignedOut("All device sessions have been signed out. Sign in again to continue.");
  } catch (error) {
    deviceSessionsStatus.textContent = `Could not sign out all devices: ${error.message}`;
  } finally {
    revokeAllSessionsButton.disabled = false;
  }
});

loginButton.addEventListener("click", () => authenticate());
logoutButton.addEventListener("click", async () => {
  logoutButton.disabled = true;
  try { await api("/api/auth/logout", { method: "POST" }); showSignedOut("You have signed out from this device."); }
  catch (error) { authStatus.textContent = `Could not complete sign out: ${error.message}`; }
  finally { logoutButton.disabled = false; }
});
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

async function restoreSession() {
  try { const result = await api("/api/session"); showSignedIn(result.user); }
  catch { showSignedOut(); }
}
restoreSession();

// Owner-only, read-only Storage Integrity report.
const storageIntegrityButton = document.querySelector("#runStorageIntegrityScan");
const storageIntegrityStatus = document.querySelector("#storageIntegrityStatus");
const storageIntegritySummary = document.querySelector("#storageIntegritySummary");
const storageIntegrityIssues = document.querySelector("#storageIntegrityIssues");

function addIntegrityMetric(label, value) {
  const metric = element("div", "integrity-metric");
  metric.append(element("span", "integrity-metric-label", label));
  metric.append(element("strong", "integrity-metric-value", String(value ?? 0)));
  storageIntegritySummary.append(metric);
}

function renderStorageIntegrityReport(report) {
  storageIntegritySummary.replaceChildren();
  storageIntegrityIssues.replaceChildren();
  const counts = report.counts || {};
  addIntegrityMetric("Source metadata", counts.sourceMetadata);
  addIntegrityMetric("Source objects", counts.sourceObjects);
  addIntegrityMetric("Production jobs", counts.productionJobs);
  addIntegrityMetric("Output objects", counts.outputObjects);
  addIntegrityMetric("Issues found", counts.issues ?? report.issues?.length ?? 0);

  const state = report.complete ? "Complete" : "Incomplete";
  storageIntegrityStatus.textContent =
    `Last scan: ${report.scannedAt ? new Date(report.scannedAt).toLocaleString() : "Unknown"} · ${state} · Read-only scan`;
  storageIntegrityStatus.classList.toggle("error", !report.complete);

  if (!report.complete) {
    const explanation = element("p", "integrity-incomplete-note",
      "The scan could not read every required data source. Missing/orphan findings are not reliable until a complete scan succeeds.");
    storageIntegrityIssues.append(explanation);
    if (report.error) {
      storageIntegrityIssues.append(element("p", "muted", `Diagnostic code: ${String(report.error).replace(/[^A-Z0-9_]/gi, "").slice(0, 100)}`));
    }
  }

  const issues = Array.isArray(report.issues) ? report.issues : [];
  if (report.complete && issues.length === 0) {
    storageIntegrityIssues.append(element("p", "integrity-clear", "No inconsistencies were found in the records and objects visible to this scan."));
    return;
  }
  const categoryFor = type => {
    if (type.startsWith("source_") || type.includes("source_object")) return "Source videos";
    if (type.includes("output")) return "Generated outputs";
    if (type.includes("job")) return "Production jobs";
    return "Paths and metadata";
  };
  const groups = new Map();
  for (const issue of issues) {
    const category = categoryFor(String(issue.type || ""));
    if (!groups.has(category)) groups.set(category, []);
    groups.get(category).push(issue);
  }
  let shown = 0;
  for (const [category, entries] of groups) {
    const group = element("section", "integrity-issue-group");
    group.append(element("h4", "", `${category} · ${entries.length}`));
    for (const issue of entries.slice(0, 250 - shown)) {
      const item = element("article", "integrity-issue");
      item.append(element("strong", "", String(issue.type || "unknown_issue").replaceAll("_", " ")));
      if (issue.recordId) item.append(element("p", "integrity-issue-detail", `Record ID: ${issue.recordId}`));
      if (issue.storagePath) item.append(element("p", "integrity-issue-path", issue.storagePath));
      if (issue.metadataSize !== undefined || issue.objectSize !== undefined) {
        item.append(element("p", "integrity-issue-detail", `Database size: ${issue.metadataSize ?? "unknown"} bytes · Storage size: ${issue.objectSize ?? "unknown"} bytes`));
      }
      if (issue.metadataMimeType || issue.objectMimeType) {
        item.append(element("p", "integrity-issue-detail", `Database type: ${issue.metadataMimeType || "unknown"} · Storage type: ${issue.objectMimeType || "unknown"}`));
      }
      group.append(item);
      shown += 1;
    }
    storageIntegrityIssues.append(group);
    if (shown >= 250) break;
  }
  if (issues.length > shown) {
    storageIntegrityIssues.append(element("p", "muted", `Showing ${shown} of ${issues.length} findings. The full report remains available from the API response.`));
  }
}

storageIntegrityButton?.addEventListener("click", async () => {
  if (!userId) {
    storageIntegrityStatus.textContent = "Sign in as the owner to run this scan.";
    return;
  }
  storageIntegrityButton.disabled = true;
  storageIntegrityButton.textContent = "Scanning…";
  storageIntegrityStatus.textContent = "Reading database metadata and private Storage listings. No data will be changed.";
  storageIntegritySummary.replaceChildren();
  storageIntegrityIssues.replaceChildren();
  try {
    const response = await fetch("/api/admin/storage-integrity", {
      method: "GET", cache: "no-store", credentials: "same-origin",
      headers: { "accept": "application/json" }
    });
    const data = await response.json().catch(() => ({}));
    if (data.report) {
      renderStorageIntegrityReport(data.report);
    } else {
      const code = String(data.error || `HTTP_${response.status}`).replace(/[^A-Z0-9_]/gi, "").slice(0, 100);
      storageIntegrityStatus.textContent = `Scan unavailable: ${code}. Check owner session and storage configuration.`;
      storageIntegrityStatus.classList.add("error");
    }
  } catch {
    storageIntegrityStatus.textContent = "Could not reach the scan endpoint. Check your connection and try again.";
    storageIntegrityStatus.classList.add("error");
  } finally {
    storageIntegrityButton.disabled = false;
    storageIntegrityButton.textContent = "Run Storage Integrity Scan";
  }
});
