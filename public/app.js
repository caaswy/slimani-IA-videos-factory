const form = document.querySelector("#projectForm");
const titleInput = document.querySelector("#projectTitle");
const durationInput = document.querySelector("#duration");
const createButton = document.querySelector("#createButton");
const refreshButton = document.querySelector("#refreshButton");
const formStatus = document.querySelector("#formStatus");
const projectList = document.querySelector("#projectList");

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
      ...options.headers
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || data.error || `Request failed (${response.status})`);
  }
  return data;
}

function renderProjects(projects) {
  projectList.replaceChildren();
  if (!projects.length) {
    projectList.append(element("p", "muted", "No projects yet. Create your first project above."));
    return;
  }

  for (const project of [...projects].reverse()) {
    const card = element("article", "project-card");
    const heading = element("div", "project-card-heading");
    heading.append(element("h3", "", project.title));
    heading.append(element("span", "status-tag", project.status));
    const meta = element("p", "project-meta",
      `${Math.round(project.durationSeconds / 60 * 10) / 10} min · English narration · Created ${new Date(project.createdAt).toLocaleString()}`);
    const note = element("p", "project-note", "Project record saved. Upload, analysis, AI generation and rendering are not available in this build.");
    card.append(heading, meta, note);
    projectList.append(card);
  }
}

async function loadProjects() {
  refreshButton.disabled = true;
  try {
    const data = await api("/api/projects");
    renderProjects(data.projects || []);
  } catch (error) {
    projectList.replaceChildren(element("p", "error", `Could not load projects: ${error.message}`));
  } finally {
    refreshButton.disabled = false;
  }
}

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
  formStatus.textContent = "Saving your project…";
  try {
    const data = await api("/api/projects", {
      method: "POST",
      body: JSON.stringify({
        title,
        language: "en",
        durationSeconds: Number(durationInput.value)
      })
    });
    formStatus.textContent = `Project created successfully. ID: ${data.project.id}`;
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

refreshButton.addEventListener("click", loadProjects);
loadProjects();
