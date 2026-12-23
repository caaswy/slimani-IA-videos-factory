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

function setBusy(busy) {
  loginButton.disabled = busy;
  signupButton.disabled = busy;
  loginButton.textContent = busy ? "Please wait…" : "Sign in";
}

function showSignedIn(user) {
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
    const meta = element("p", "project-meta",
      `${Math.round(project.durationSeconds / 60 * 10) / 10} min · English narration · Created ${new Date(project.createdAt).toLocaleString()}`);
    const note = element("p", "project-note", "Project record saved. Upload, analysis, AI generation and rendering are not available in this build.");
    card.append(heading, meta, note);
    projectList.append(card);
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
