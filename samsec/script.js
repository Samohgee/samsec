"use strict";

const menuToggle = document.querySelector(".menu-toggle");
const nav = document.querySelector(".site-nav");

if (menuToggle && nav) {
  menuToggle.addEventListener("click", () => {
    const expanded = menuToggle.getAttribute("aria-expanded") === "true";
    menuToggle.setAttribute("aria-expanded", String(!expanded));
    nav.classList.toggle("is-open", !expanded);
  });

  nav.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
      menuToggle.setAttribute("aria-expanded", "false");
      nav.classList.remove("is-open");
    });
  });
}

document.querySelectorAll("[data-year]").forEach((element) => {
  element.textContent = String(new Date().getFullYear());
});

document.querySelectorAll("[data-service-link]").forEach((link) => {
  link.addEventListener("click", () => {
    const serviceField = document.querySelector("#service");
    if (serviceField) {
      serviceField.value = link.dataset.serviceLink;
    }
  });
});

const publicStatus = document.querySelector("#public-content-status");
const projectList = document.querySelector("#project-list");
const projectEmpty = document.querySelector("#project-empty");
const updateList = document.querySelector("#update-list");
const updatesEmpty = document.querySelector("#updates-empty");
const testimonialList = document.querySelector("#testimonial-list");
const testimonialsEmpty = document.querySelector("#testimonials-empty");

function safeExternalUrl(value) {
  if (typeof value !== "string" || !value) {
    return null;
  }

  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function setTextContent(selector, value) {
  if (typeof value !== "string" || !value.trim()) {
    return;
  }

  document.querySelectorAll(selector).forEach((element) => {
    element.textContent = value;
  });
}

function formatPhone(number) {
  if (number.startsWith("234") && number.length === 13) {
    return `+234 ${number.slice(3, 6)} ${number.slice(6, 9)} ${number.slice(9)}`;
  }
  return `+${number}`;
}

function applySettings(settings) {
  if (!settings || typeof settings !== "object") {
    return;
  }

  Object.entries(settings).forEach(([key, value]) => {
    setTextContent(`[data-setting="${key}"]`, value);
  });

  const email = settings.contact_email;
  if (typeof email === "string" && email.includes("@")) {
    document.querySelectorAll("[data-site-email]").forEach((link) => {
      link.href = `mailto:${email}`;
    });
    document.querySelectorAll("[data-email-label]").forEach((label) => {
      label.textContent = email;
    });
  }

  ["whatsapp_primary", "whatsapp_secondary"].forEach((key) => {
    const number = settings[key];
    if (typeof number !== "string" || !/^\d{8,15}$/.test(number)) {
      return;
    }

    document.querySelectorAll(`[data-site-whatsapp="${key}"]`).forEach((link) => {
      link.href = `https://wa.me/${number}?text=${encodeURIComponent(
        "Hello SAMSEC LABS, I would like to discuss a project.",
      )}`;
    });
    document.querySelectorAll(`[data-whatsapp-label="${key}"]`).forEach((label) => {
      label.textContent = `${formatPhone(number)} ↗`;
    });
  });

  ["instagram_url", "x_url", "facebook_url"].forEach((key) => {
    const url = safeExternalUrl(settings[key]);
    if (!url) {
      return;
    }

    document.querySelectorAll(`[data-site-url="${key}"]`).forEach((link) => {
      link.href = url;
    });

    if (key !== "facebook_url") {
      const username = new URL(url).pathname.split("/").filter(Boolean).pop();
      if (username) {
        document.querySelectorAll(`[data-social-label="${key}"]`).forEach((label) => {
          label.textContent = `@${username}`;
        });
      }
    }
  });
}

function textElement(tagName, className, value) {
  const element = document.createElement(tagName);
  if (className) {
    element.className = className;
  }
  element.textContent = value || "";
  return element;
}

function renderProjects(projects) {
  projectList.replaceChildren();
  projectEmpty.hidden = projects.length > 0;
  projectList.hidden = projects.length === 0;

  projects.forEach((project) => {
    const card = document.createElement("article");
    card.className = "project-card";

    const imageUrl = safeExternalUrl(project.cover_image_url);
    if (imageUrl) {
      const image = document.createElement("img");
      image.className = "project-card-image";
      image.src = imageUrl;
      image.alt = `${project.title || "Project"} cover`;
      image.loading = "lazy";
      card.append(image);
    }

    const body = document.createElement("div");
    body.className = "project-card-body";
    if (project.category) {
      body.append(textElement("p", "project-card-category", project.category));
    }
    body.append(textElement("h3", "", project.title));
    if (project.description) {
      body.append(textElement("p", "project-card-description", project.description));
    }

    if (Array.isArray(project.technologies) && project.technologies.length) {
      const technologies = document.createElement("div");
      technologies.className = "project-technologies";
      project.technologies.forEach((technology) => {
        technologies.append(textElement("span", "", technology));
      });
      body.append(technologies);
    }

    const links = document.createElement("div");
    links.className = "project-card-links";
    [
      ["live_url", "View project"],
      ["repository_url", "Source code"],
    ].forEach(([key, label]) => {
      const url = safeExternalUrl(project[key]);
      if (!url) {
        return;
      }
      const link = document.createElement("a");
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = `${label} ↗`;
      links.append(link);
    });
    if (links.childElementCount) {
      body.append(links);
    }

    if (Array.isArray(project.gallery_image_urls) && project.gallery_image_urls.length) {
      const gallery = document.createElement("div");
      gallery.className = "project-gallery";
      project.gallery_image_urls.forEach((value) => {
        const url = safeExternalUrl(value);
        if (!url) {
          return;
        }
        const image = document.createElement("img");
        image.src = url;
        image.alt = `${project.title || "Project"} gallery image`;
        image.loading = "lazy";
        gallery.append(image);
      });
      if (gallery.childElementCount) {
        body.append(gallery);
      }
    }

    card.append(body);
    projectList.append(card);
  });
}

function renderUpdates(updates) {
  updateList.replaceChildren();
  updatesEmpty.hidden = updates.length > 0;
  updateList.hidden = updates.length === 0;

  updates.forEach((update) => {
    const card = document.createElement("article");
    card.className = "update-card";
    if (update.published_at) {
      const date = new Date(update.published_at);
      if (!Number.isNaN(date.getTime())) {
        card.append(textElement("p", "update-card-date", date.toLocaleDateString()));
      }
    }
    card.append(textElement("h3", "", update.title));
    if (update.description) {
      card.append(textElement("p", "update-card-description", update.description));
    }
    if (update.project && update.project.title) {
      card.append(textElement("p", "update-card-project", update.project.title));
    }
    if (update.milestone) {
      card.append(textElement("p", "update-card-milestone", update.milestone));
    }
    if (Array.isArray(update.image_urls)) {
      update.image_urls.forEach((value) => {
        const url = safeExternalUrl(value);
        if (!url) {
          return;
        }
        const image = document.createElement("img");
        image.className = "update-card-image";
        image.src = url;
        image.alt = `${update.title || "Progress update"} image`;
        image.loading = "lazy";
        card.append(image);
      });
    }
    if (Number.isInteger(update.completion_percentage)) {
      const progress = document.createElement("progress");
      progress.className = "update-card-progress";
      progress.max = 100;
      progress.value = update.completion_percentage;
      progress.setAttribute(
        "aria-label",
        `Project ${update.completion_percentage}% complete`,
      );
      card.append(progress);
    }
    updateList.append(card);
  });
}

function renderTestimonials(testimonials) {
  testimonialList.replaceChildren();
  testimonialsEmpty.hidden = testimonials.length > 0;
  testimonialList.hidden = testimonials.length === 0;

  testimonials.forEach((testimonial) => {
    const card = document.createElement("article");
    card.className = "testimonial-card";
    card.append(textElement("blockquote", "", `“${testimonial.feedback || ""}”`));
    const attribution = [testimonial.customer_name, testimonial.company]
      .filter(Boolean)
      .join(" · ");
    if (attribution) {
      card.append(textElement("p", "testimonial-card-meta", attribution));
    }
    testimonialList.append(card);
  });
}

async function loadPublicContent() {
  [projectList, updateList, testimonialList, projectEmpty, updatesEmpty, testimonialsEmpty]
    .filter(Boolean)
    .forEach((element) => {
      element.hidden = true;
    });
  publicStatus.textContent = "Loading published work and updates...";
  publicStatus.hidden = false;

  try {
    const response = await fetch("/api/public-content", {
      headers: { Accept: "application/json" },
    });
    const result = await response.json();
    if (!response.ok || !result || !Array.isArray(result.projects)
      || !Array.isArray(result.updates) || !Array.isArray(result.testimonials)) {
      throw new Error("Published content could not be loaded.");
    }

    applySettings(result.settings);
    renderProjects(result.projects);
    renderUpdates(result.updates);
    renderTestimonials(result.testimonials);
    publicStatus.hidden = true;
  } catch {
    publicStatus.textContent =
      "Published work, progress updates, and testimonials could not be loaded right now. Please try again later or contact SAMSEC LABS directly.";
    publicStatus.hidden = false;
  }
}

loadPublicContent();

const enquiryForm = document.querySelector("#enquiry-form");
const formStatus = document.querySelector("#form-status");

const allowedAttachmentTypes = new Map([
  ["application/pdf", ".pdf"],
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"],
]);

function encodeAttachment(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.name) {
      resolve(null);
      return;
    }

    if (file.size > 3 * 1024 * 1024) {
      reject(new Error("The attachment exceeds the 3 MB limit."));
      return;
    }

    const extension = file.name.toLowerCase().slice(file.name.lastIndexOf("."));
    const allowedExtension = allowedAttachmentTypes.get(file.type);
    if (!allowedExtension || (extension !== allowedExtension
      && !(file.type === "image/jpeg" && extension === ".jpeg"))) {
      reject(new Error("Choose a PDF, PNG, JPEG, or WebP attachment."));
      return;
    }

    const reader = new FileReader();
    reader.addEventListener("load", () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      const comma = dataUrl.indexOf(",");
      if (comma < 0) {
        reject(new Error("The attachment could not be read."));
        return;
      }
      resolve({
        name: file.name,
        mime_type: file.type,
        data: dataUrl.slice(comma + 1),
      });
    });
    reader.addEventListener("error", () => {
      reject(new Error("The attachment could not be read."));
    });
    reader.readAsDataURL(file);
  });
}

if (enquiryForm && formStatus) {
  enquiryForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!enquiryForm.reportValidity()) {
      return;
    }

    const submitButton = enquiryForm.querySelector('button[type="submit"]');
    const originalButtonText = submitButton ? submitButton.textContent : "";
    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = "Submitting...";
    }
    formStatus.textContent = "Submitting your enquiry securely...";
    formStatus.classList.remove("is-error");

    let requestAttempted = false;
    try {
      const formData = new FormData(enquiryForm);
      const attachment = await encodeAttachment(formData.get("attachment"));
      requestAttempted = true;
      const response = await fetch("/api/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          name: formData.get("name"),
          email: formData.get("email"),
          phone: formData.get("phone"),
          company: formData.get("company"),
          service: formData.get("service"),
          budget: formData.get("budget"),
          timeline: formData.get("timeline"),
          project: formData.get("project"),
          description: formData.get("description"),
          consent: formData.get("consent") === "on",
          website: formData.get("website"),
          attachment,
        }),
      });
      const result = await response.json();
      if (!response.ok || typeof result.reference_code !== "string") {
        throw new Error(
          result.error && typeof result.error.message === "string"
            ? result.error.message
            : "Your enquiry could not be confirmed.",
        );
      }

      const notificationNote = result.email_notification === "not_configured"
        ? " Administrator email notifications are not configured yet."
        : result.email_notification === "failed"
          ? " Your enquiry was saved, but the administrator email notification failed."
          : "";
      formStatus.textContent =
        `Enquiry received. Your reference number is ${result.reference_code}.${notificationNote}`;
      enquiryForm.reset();
    } catch (error) {
      formStatus.textContent = requestAttempted
        ? `${error.message || "Your enquiry could not be confirmed."} We could not confirm whether it was received; please contact SAMSEC LABS directly before resubmitting.`
        : error.message || "The enquiry could not be submitted.";
      formStatus.classList.add("is-error");
    } finally {
      if (submitButton) {
        submitButton.disabled = !consentCheckbox.checked;
        submitButton.textContent = originalButtonText;
      }
    }
  });
}

const consentCheckbox = document.querySelector("#privacy-consent");
const submitButton = enquiryForm && enquiryForm.querySelector('button[type="submit"]');

if (consentCheckbox && submitButton) {
  consentCheckbox.addEventListener("change", () => {
    submitButton.disabled = !consentCheckbox.checked;
  });
  submitButton.disabled = !consentCheckbox.checked;
}
