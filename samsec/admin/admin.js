"use strict";

const loginView = document.querySelector("#login-view");
const dashboardView = document.querySelector("#dashboard-view");
const loginForm = document.querySelector("#login-form");
const loginMessage = document.querySelector("#login-message");
const dashboardMessage = document.querySelector("#dashboard-message");
const identity = document.querySelector("#admin-identity");
const logoutButton = document.querySelector("#logout-button");

const state = {
  user: null,
  projects: [],
  updates: [],
  enquiries: [],
  testimonials: [],
  settings: null,
  media: null,
  selectedEnquiry: null,
};

function showMessage(target, message) {
  target.textContent = message || "";
}

async function readResponse(response) {
  let data = {};
  try {
    data = await response.json();
  } catch {
    data = {};
  }
  if (!response.ok) {
    const error = new Error(data.message || "The request could not be completed.");
    error.status = response.status;
    throw error;
  }
  return data;
}

async function rawRequest(path, options = {}) {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(path, {
    ...options,
    headers,
    credentials: "same-origin",
    cache: "no-store",
  });
  return { response, data: await readResponse(response) };
}

async function api(path, options = {}, retried = false) {
  try {
    const result = await rawRequest(path, options);
    return result.data;
  } catch (error) {
    if (error.status === 401 && !retried && path !== "/api/admin/session") {
      try {
        await rawRequest("/api/admin/session", {
          method: "POST",
          body: JSON.stringify({ action: "refresh" }),
        });
        return api(path, options, true);
      } catch {
        setAuthenticated(false);
      }
    }
    throw error;
  }
}

function setAuthenticated(authenticated) {
  loginView.hidden = authenticated;
  dashboardView.hidden = !authenticated;
  logoutButton.hidden = !authenticated;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function actionButton(label, action, className = "button button-outline") {
  const button = element("button", className, label);
  button.type = "button";
  button.addEventListener("click", action);
  return button;
}

function recordCard(title, metadata, actions = []) {
  const card = element("article", "record-card");
  const details = element("div");
  details.append(element("h3", "", title));
  details.append(element("p", "", metadata));
  card.append(details);
  if (actions.length) {
    const controls = element("div", "record-actions");
    actions.forEach((action) => controls.append(action));
    card.append(controls);
  }
  return card;
}

function formValue(form, name) {
  return form.elements.namedItem(name).value.trim();
}

function setFormValue(form, name, value) {
  const field = form.elements.namedItem(name);
  if (field.type === "checkbox") {
    field.checked = Boolean(value);
  } else {
    field.value = value === null || value === undefined ? "" : value;
  }
}

function renderExistingMedia(containerId, paths, coverPath = null) {
  const container = document.querySelector(`#${containerId}`);
  container.replaceChildren();
  if (coverPath) {
    const coverLabel = element("label", "existing-media-item");
    const removeCover = document.createElement("input");
    removeCover.type = "checkbox";
    removeCover.name = "remove_cover";
    coverLabel.append(removeCover, element("span", "", `Remove current cover image (${coverPath})`));
    container.append(coverLabel);
  }
  (paths || []).forEach((path) => {
    const label = element("label", "existing-media-item");
    const keepImage = document.createElement("input");
    keepImage.type = "checkbox";
    keepImage.name = "keep_existing_image";
    keepImage.value = path;
    keepImage.checked = true;
    label.append(keepImage, element("span", "", `Keep gallery image (${path})`));
    container.append(label);
  });
}

function existingImagePaths(containerId) {
  return Array.from(
    document.querySelectorAll(`#${containerId} input[name="keep_existing_image"]:checked`),
    (input) => input.value,
  );
}

function localDateTime(value) {
  if (!value) {
    return "";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}

function splitCommaList(value) {
  return value.split(",").map((item) => item.trim()).filter(Boolean);
}

function splitLineList(value) {
  return value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
}

async function encodeFile(file) {
  if (file.size < 1 || file.size > 3 * 1024 * 1024) {
    throw new Error("Each file must be at most 3 MB.");
  }
  const allowedTypes = new Set(["image/png", "image/jpeg", "image/webp"]);
  if (!allowedTypes.has(file.type)) {
    throw new Error("Choose a PNG, JPEG, or WebP image.");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index]);
  }
  return { name: file.name, type: file.type, data: btoa(binary) };
}

async function uploadImage(file) {
  const result = await api("/api/admin/media", {
    method: "POST",
    body: JSON.stringify({
      bucket: "portfolio-public",
      file: await encodeFile(file),
    }),
  });
  return result.path;
}

function setPanel(panelName) {
  document.querySelectorAll(".admin-panel").forEach((panel) => {
    panel.hidden = panel.id !== `panel-${panelName}`;
  });
  document.querySelectorAll(".admin-nav button").forEach((button) => {
    if (button.dataset.panel === panelName) {
      button.setAttribute("aria-current", "page");
    } else {
      button.removeAttribute("aria-current");
    }
  });
  showMessage(dashboardMessage, "");
}

async function refreshDashboard() {
  showMessage(dashboardMessage, "Loading private workspace data...");
  const [projects, updates, enquiries, testimonials, settings, media, email] = await Promise.all([
    api("/api/admin/projects"),
    api("/api/admin/updates"),
    api("/api/admin/enquiries"),
    api("/api/admin/testimonials"),
    api("/api/admin/settings"),
    api("/api/admin/media"),
    api("/api/admin/email"),
  ]);
  state.projects = projects.items;
  state.updates = updates.items;
  state.enquiries = enquiries.items;
  state.testimonials = testimonials.items;
  state.settings = settings.items;
  state.media = media;
  renderAll();
  document.querySelector("#email-configuration-status").textContent = email.configured
    ? "Transactional email variables are present. Provider acceptance is confirmed per message; actual delivery is not guaranteed."
    : email.missing.length
      ? `Transactional email is incomplete. Missing server variables: ${email.missing.join(", ")}.`
      : "Transactional email is not configured. Enquiry records still save; no email is claimed as sent.";
  showMessage(dashboardMessage, "");
}

function renderAll() {
  document.querySelector("#stat-projects").textContent = String(state.projects.length);
  document.querySelector("#stat-updates").textContent = String(
    state.updates.filter((item) => item.status === "PUBLISHED").length,
  );
  document.querySelector("#stat-enquiries").textContent = String(
    state.enquiries.filter((item) => item.status === "NEW").length,
  );
  document.querySelector("#stat-testimonials").textContent = String(
    state.testimonials.filter((item) => item.verified && item.published).length,
  );
  renderProjects();
  renderUpdates();
  renderEnquiries();
  renderTestimonials();
  renderMedia();
  renderSettings();
  populateProjectSelect();
}

function renderProjects() {
  const list = document.querySelector("#projects-list");
  list.replaceChildren();
  if (!state.projects.length) {
    list.append(element("p", "muted", "No projects are stored yet."));
    return;
  }
  state.projects.forEach((project) => {
    const actions = [
      actionButton("Edit", () => editProject(project)),
      actionButton(project.archived ? "Restore" : "Archive", () => archiveProject(project)),
    ];
    list.append(recordCard(
      project.title,
      `${project.category} · ${project.project_status.replaceAll("_", " ")} · ${project.published ? "Published" : "Draft"}${project.archived ? " · Archived" : ""}`,
      actions,
    ));
  });
}

function editProject(project) {
  const form = document.querySelector("#project-form");
  form.hidden = false;
  document.querySelector("#project-form-title").textContent = `Edit: ${project.title}`;
  for (const [name, value] of Object.entries({
    id: project.id,
    title: project.title,
    category: project.category,
    description: project.description,
    objectives: project.objectives,
    technologies: (project.technologies || []).join(", "),
    features: (project.features || []).join("\n"),
    project_status: project.project_status,
    completion_date: project.completion_date,
    live_url: project.live_url,
    repository_url: project.repository_url,
    featured: project.featured,
    published: project.published,
  })) {
    setFormValue(form, name, value);
  }
  renderExistingMedia(
    "project-existing-media",
    project.gallery_paths || [],
    project.cover_image_path,
  );
  form.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function archiveProject(project) {
  const archived = !project.archived;
  try {
    await api(`/api/admin/projects/${encodeURIComponent(project.id)}`, {
      method: "PATCH",
      body: JSON.stringify({ archived }),
    });
    await refreshDashboard();
    showMessage(dashboardMessage, archived ? "Project archived." : "Project restored.");
  } catch (error) {
    showMessage(dashboardMessage, error.message);
  }
}

function renderUpdates() {
  const list = document.querySelector("#updates-list");
  list.replaceChildren();
  if (!state.updates.length) {
    list.append(element("p", "muted", "No progress updates are stored yet."));
    return;
  }
  state.updates.forEach((update) => {
    const project = state.projects.find((item) => item.id === update.project_id);
    const actions = [actionButton("Edit", () => editUpdate(update))];
    list.append(recordCard(
      update.title,
      `${update.status}${project ? ` · ${project.title}` : ""}${update.completion_percentage === null ? "" : ` · ${update.completion_percentage}%`}`,
      actions,
    ));
  });
}

function editUpdate(update) {
  const form = document.querySelector("#update-form");
  form.hidden = false;
  document.querySelector("#update-form-title").textContent = `Edit: ${update.title}`;
  for (const [name, value] of Object.entries({
    id: update.id,
    title: update.title,
    project_id: update.project_id,
    milestone: update.milestone,
    description: update.description,
    completion_percentage: update.completion_percentage,
    published_at: localDateTime(update.published_at),
    published: update.status === "PUBLISHED",
  })) {
    setFormValue(form, name, value);
  }
  renderExistingMedia("update-existing-media", update.image_paths || []);
  form.scrollIntoView({ behavior: "smooth", block: "start" });
}

function populateProjectSelect() {
  const select = document.querySelector("#update-project");
  if (!select) {
    return;
  }
  const selected = select.value;
  select.replaceChildren(new Option("Independent update", ""));
  state.projects.filter((project) => !project.archived).forEach((project) => {
    select.add(new Option(project.title, project.id));
  });
  if (state.projects.some((project) => project.id === selected)) {
    select.value = selected;
  }
}

function renderEnquiries() {
  const list = document.querySelector("#enquiries-list");
  list.replaceChildren();
  if (!state.enquiries.length) {
    list.append(element("p", "muted", "No service enquiries have been received."));
    return;
  }
  state.enquiries.forEach((enquiry) => {
    const actions = [actionButton("Review", () => selectEnquiry(enquiry))];
    list.append(recordCard(
      `${enquiry.reference_code} · ${enquiry.project_title}`,
      `${enquiry.full_name} · ${enquiry.service} · ${enquiry.status} · ${new Date(enquiry.created_at).toLocaleDateString()}`,
      actions,
    ));
  });
}

async function selectEnquiry(enquiry) {
  state.selectedEnquiry = enquiry;
  const form = document.querySelector("#enquiry-form");
  form.hidden = false;
  document.querySelector("#selected-enquiry-title").textContent = `${enquiry.reference_code} · ${enquiry.project_title}`;
  document.querySelector("#enquiry-client-details").textContent =
    `${enquiry.full_name} · ${enquiry.email}${enquiry.phone ? ` · ${enquiry.phone}` : ""}${enquiry.company ? ` · ${enquiry.company}` : ""}`;
  document.querySelector("#enquiry-service-details").textContent =
    `${enquiry.service} · ${enquiry.timeline}${enquiry.budget ? ` · Budget: ${enquiry.budget}` : ""}\n${enquiry.description}`;
  for (const [name, value] of Object.entries({
    id: enquiry.id,
    status: enquiry.status,
    quotation_amount: enquiry.quotation_amount,
    quotation_currency: enquiry.quotation_currency,
    quotation_details: enquiry.quotation_details,
    internal_notes: enquiry.internal_notes,
  })) {
    setFormValue(form, name, value);
  }

  const attachment = document.querySelector("#enquiry-attachment");
  attachment.hidden = !enquiry.attachment_path;
  attachment.removeAttribute("href");
  if (enquiry.attachment_path) {
    try {
      const signed = await api(
        `/api/admin/media?bucket=enquiry-private&path=${encodeURIComponent(enquiry.attachment_path)}`,
      );
      attachment.href = signed.url;
    } catch (error) {
      showMessage(dashboardMessage, `Attachment link unavailable: ${error.message}`);
    }
  }
  form.scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderTestimonials() {
  const list = document.querySelector("#testimonials-list");
  list.replaceChildren();
  if (!state.testimonials.length) {
    list.append(element("p", "muted", "No testimonials are stored yet."));
    return;
  }
  state.testimonials.forEach((testimonial) => {
    list.append(recordCard(
      testimonial.customer_name,
      `${testimonial.company || "Individual"} · ${testimonial.verified ? "Verified" : "Unverified"} · ${testimonial.published ? "Published" : "Draft"}`,
      [actionButton("Edit", () => editTestimonial(testimonial))],
    ));
  });
}

function editTestimonial(testimonial) {
  const form = document.querySelector("#testimonial-form");
  form.hidden = false;
  document.querySelector("#testimonial-form-title").textContent = `Edit: ${testimonial.customer_name}`;
  for (const [name, value] of Object.entries({
    id: testimonial.id,
    customer_name: testimonial.customer_name,
    company: testimonial.company,
    feedback: testimonial.feedback,
    received_at: testimonial.received_at,
    verified: testimonial.verified,
    published: testimonial.published,
    permission_confirmed: false,
  })) {
    setFormValue(form, name, value);
  }
  form.scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderMedia() {
  const portfolioList = document.querySelector("#portfolio-media-list");
  portfolioList.replaceChildren();
  const portfolio = state.media && state.media.portfolio ? state.media.portfolio : [];
  if (!portfolio.length) {
    portfolioList.append(element("p", "muted", "No portfolio media uploaded."));
  }
  portfolio.forEach((file) => {
    const item = element("article", "media-item");
    const image = document.createElement("img");
    image.src = file.url;
    image.alt = "Portfolio media";
    image.loading = "lazy";
    item.append(image);
    item.append(element("p", "", file.path));
    item.append(actionButton("Delete if unused", () => deleteMedia("portfolio-public", file.path)));
    portfolioList.append(item);
  });

  const privateList = document.querySelector("#private-media-list");
  privateList.replaceChildren();
  const privateFiles = state.media && state.media.private_enquiries ? state.media.private_enquiries : [];
  if (!privateFiles.length) {
    privateList.append(element("p", "muted", "No private enquiry attachments."));
  }
  privateFiles.forEach((file) => {
    privateList.append(recordCard(
      file.path,
      "Private attachment · access is controlled by its enquiry record",
    ));
  });
}

async function deleteMedia(bucket, path) {
  try {
    await api("/api/admin/media", {
      method: "DELETE",
      body: JSON.stringify({ bucket, path }),
    });
    state.media = await api("/api/admin/media");
    renderMedia();
    showMessage(dashboardMessage, "Unused media deleted.");
  } catch (error) {
    showMessage(dashboardMessage, error.message);
  }
}

function renderSettings() {
  if (!state.settings) {
    return;
  }
  const form = document.querySelector("#settings-form");
  for (const [name, value] of Object.entries(state.settings)) {
    const field = form.elements.namedItem(name);
    if (field) {
      field.value = value || "";
    }
  }
}

async function handleProjectSubmit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const id = formValue(form, "id");
  const oldProject = state.projects.find((project) => project.id === id);
  const gallery = id ? existingImagePaths("project-existing-media") : [];
  const coverFile = form.elements.namedItem("cover").files[0];
  const galleryFiles = Array.from(form.elements.namedItem("gallery").files);
  if (gallery.length + galleryFiles.length > 12) {
    throw new Error("A project gallery can contain at most 12 images.");
  }
  let coverPath = oldProject ? oldProject.cover_image_path : null;
  const removeCover = document.querySelector(
    '#project-existing-media input[name="remove_cover"]',
  );
  if (removeCover && removeCover.checked) {
    coverPath = null;
  }
  if (coverFile) {
    coverPath = await uploadImage(coverFile);
  }
  for (const file of galleryFiles) {
    gallery.push(await uploadImage(file));
  }

  const payload = {
    title: formValue(form, "title"),
    category: formValue(form, "category"),
    description: formValue(form, "description"),
    objectives: formValue(form, "objectives"),
    technologies: splitCommaList(formValue(form, "technologies")),
    features: splitLineList(formValue(form, "features")),
    project_status: formValue(form, "project_status"),
    completion_date: formValue(form, "completion_date") || null,
    live_url: formValue(form, "live_url") || null,
    repository_url: formValue(form, "repository_url") || null,
    cover_image_path: coverPath,
    gallery_paths: gallery,
    featured: form.elements.namedItem("featured").checked,
    published: form.elements.namedItem("published").checked,
  };
  if (id) {
    await api(`/api/admin/projects/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  } else {
    await api("/api/admin/projects", { method: "POST", body: JSON.stringify(payload) });
  }
  form.reset();
  form.elements.namedItem("id").value = "";
  document.querySelector("#project-existing-media").replaceChildren();
  form.hidden = true;
  await refreshDashboard();
  showMessage(dashboardMessage, id ? "Project updated." : "Project created.");
}

async function handleUpdateSubmit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const id = formValue(form, "id");
  const oldUpdate = state.updates.find((item) => item.id === id);
  const imagePaths = id ? existingImagePaths("update-existing-media") : [];
  const imageFiles = Array.from(form.elements.namedItem("images").files);
  if (imagePaths.length + imageFiles.length > 8) {
    throw new Error("An update can include at most 8 images.");
  }
  for (const file of imageFiles) {
    imagePaths.push(await uploadImage(file));
  }
  const published = form.elements.namedItem("published").checked;
  const publicationInput = formValue(form, "published_at");
  let publishedAt = null;
  if (published) {
    if (publicationInput) {
      const publicationDate = new Date(publicationInput);
      if (Number.isNaN(publicationDate.getTime())) {
        throw new Error("Publication date and time is invalid.");
      }
      publishedAt = publicationDate.toISOString();
    } else {
      publishedAt = oldUpdate && oldUpdate.published_at
        ? oldUpdate.published_at
        : new Date().toISOString();
    }
  }
  const payload = {
    title: formValue(form, "title"),
    project_id: formValue(form, "project_id") || null,
    milestone: formValue(form, "milestone"),
    description: formValue(form, "description"),
    completion_percentage: formValue(form, "completion_percentage") || null,
    image_paths: imagePaths,
    status: published ? "PUBLISHED" : "DRAFT",
    published_at: publishedAt,
  };
  if (id) {
    await api(`/api/admin/updates/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  } else {
    await api("/api/admin/updates", { method: "POST", body: JSON.stringify(payload) });
  }
  form.reset();
  form.elements.namedItem("id").value = "";
  document.querySelector("#update-existing-media").replaceChildren();
  form.hidden = true;
  await refreshDashboard();
  showMessage(dashboardMessage, id ? "Progress update saved." : "Progress update created.");
}

async function handleEnquirySubmit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const id = formValue(form, "id");
  const amount = formValue(form, "quotation_amount");
  const payload = {
    status: formValue(form, "status"),
    internal_notes: formValue(form, "internal_notes"),
    quotation_details: formValue(form, "quotation_details"),
    quotation_amount: amount ? Number(amount) : null,
    quotation_currency: formValue(form, "quotation_currency").toUpperCase() || null,
  };
  await api(`/api/admin/enquiries/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
  await refreshDashboard();
  const updated = state.enquiries.find((enquiry) => enquiry.id === id);
  if (updated) {
    await selectEnquiry(updated);
  }
  showMessage(dashboardMessage, "Enquiry updated. No email was sent by this save action.");
}

async function sendEnquiryEmail(kind) {
  if (!state.selectedEnquiry) {
    throw new Error("Select an enquiry first.");
  }
  await api("/api/admin/email", {
    method: "POST",
    body: JSON.stringify({ enquiry_id: state.selectedEnquiry.id, kind }),
  });
  showMessage(dashboardMessage, `${kind === "quotation" ? "Quotation" : "Acknowledgement"} email accepted by the configured provider.`);
}

async function handleTestimonialSubmit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const id = formValue(form, "id");
  const payload = {
    customer_name: formValue(form, "customer_name"),
    company: formValue(form, "company"),
    feedback: formValue(form, "feedback"),
    received_at: formValue(form, "received_at") || null,
    verified: form.elements.namedItem("verified").checked,
    published: form.elements.namedItem("published").checked,
    permission_confirmed: form.elements.namedItem("permission_confirmed").checked,
  };
  if (id) {
    await api(`/api/admin/testimonials/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  } else {
    await api("/api/admin/testimonials", { method: "POST", body: JSON.stringify(payload) });
  }
  form.reset();
  form.elements.namedItem("id").value = "";
  form.hidden = true;
  await refreshDashboard();
  showMessage(dashboardMessage, "Testimonial record saved.");
}

async function handleSettingsSubmit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const payload = {};
  for (const field of form.elements) {
    if (field.name) {
      payload[field.name] = field.value.trim();
    }
  }
  await api("/api/admin/settings/default", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
  await refreshDashboard();
  showMessage(dashboardMessage, "Website settings saved.");
}

async function handleMediaUpload(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const file = form.elements.namedItem("file").files[0];
  if (!file) {
    throw new Error("Choose an image to upload.");
  }
  await uploadImage(file);
  form.reset();
  await refreshDashboard();
  setPanel("media");
  showMessage(dashboardMessage, "Portfolio image uploaded.");
}

async function submitForm(form, handler) {
  try {
    showMessage(dashboardMessage, "Saving...");
    await handler({ currentTarget: form, preventDefault() {} });
  } catch (error) {
    showMessage(dashboardMessage, error.message);
  }
}

function attachForm(formId, handler) {
  const form = document.querySelector(`#${formId}`);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    submitForm(form, handler);
  });
}

function initializeDashboard() {
  document.querySelectorAll(".admin-nav button").forEach((button) => {
    button.addEventListener("click", () => setPanel(button.dataset.panel));
  });
  document.querySelectorAll("[data-cancel]").forEach((button) => {
    button.addEventListener("click", () => {
      const form = document.querySelector(`#${button.dataset.cancel}`);
      form.reset();
      form.hidden = true;
      document.querySelector("#project-existing-media").replaceChildren();
      document.querySelector("#update-existing-media").replaceChildren();
    });
  });
  document.querySelector("#new-project-button").addEventListener("click", () => {
    const form = document.querySelector("#project-form");
    form.reset();
    form.elements.namedItem("id").value = "";
    document.querySelector("#project-existing-media").replaceChildren();
    document.querySelector("#project-form-title").textContent = "Create project";
    form.hidden = false;
    form.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  document.querySelector("#new-update-button").addEventListener("click", () => {
    const form = document.querySelector("#update-form");
    form.reset();
    form.elements.namedItem("id").value = "";
    document.querySelector("#update-existing-media").replaceChildren();
    document.querySelector("#update-form-title").textContent = "Create progress update";
    populateProjectSelect();
    form.hidden = false;
    form.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  document.querySelector("#new-testimonial-button").addEventListener("click", () => {
    const form = document.querySelector("#testimonial-form");
    form.reset();
    form.elements.namedItem("id").value = "";
    document.querySelector("#testimonial-form-title").textContent = "Add a testimonial";
    form.hidden = false;
    form.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  document.querySelector("#refresh-media-button").addEventListener("click", async () => {
    try {
      state.media = await api("/api/admin/media");
      renderMedia();
      showMessage(dashboardMessage, "Media library refreshed.");
    } catch (error) {
      showMessage(dashboardMessage, error.message);
    }
  });
  document.querySelector("#send-acknowledgement").addEventListener("click", () =>
    sendEnquiryEmail("acknowledgement").catch((error) => showMessage(dashboardMessage, error.message)),
  );
  document.querySelector("#send-quotation").addEventListener("click", () =>
    sendEnquiryEmail("quotation").catch((error) => showMessage(dashboardMessage, error.message)),
  );

  attachForm("project-form", handleProjectSubmit);
  attachForm("update-form", handleUpdateSubmit);
  attachForm("enquiry-form", handleEnquirySubmit);
  attachForm("testimonial-form", handleTestimonialSubmit);
  attachForm("settings-form", handleSettingsSubmit);
  attachForm("media-upload-form", handleMediaUpload);
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  showMessage(loginMessage, "Signing in...");
  const submit = loginForm.querySelector('button[type="submit"]');
  submit.disabled = true;
  try {
    const body = JSON.stringify({
      email: formValue(loginForm, "email"),
      password: loginForm.elements.namedItem("password").value,
    });
    const result = await rawRequest("/api/admin/session", { method: "POST", body });
    state.user = result.data.user;
    identity.textContent = state.user.email;
    setAuthenticated(true);
    await refreshDashboard();
  } catch (error) {
    showMessage(loginMessage, error.message);
  } finally {
    submit.disabled = false;
  }
});

logoutButton.addEventListener("click", async () => {
  try {
    await rawRequest("/api/admin/session", { method: "DELETE" });
  } catch (error) {
    showMessage(dashboardMessage, `Sign-out could not be confirmed: ${error.message}`);
  }
  state.user = null;
  identity.textContent = "";
  setAuthenticated(false);
  loginForm.elements.namedItem("password").value = "";
  showMessage(loginMessage, "You have signed out.");
});

initializeDashboard();

(async function initializeSession() {
  try {
    let session;
    try {
      session = await rawRequest("/api/admin/session");
    } catch (error) {
      if (error.status !== 401) {
        throw error;
      }
      session = await rawRequest("/api/admin/session", {
        method: "POST",
        body: JSON.stringify({ action: "refresh" }),
      });
    }
    state.user = session.data.user;
    identity.textContent = state.user.email;
    setAuthenticated(true);
    await refreshDashboard();
  } catch (error) {
    setAuthenticated(false);
    if (error.status !== 401) {
      showMessage(loginMessage, error.message);
    }
  }
})();
