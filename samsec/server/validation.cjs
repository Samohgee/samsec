"use strict";

const { randomUUID } = require("node:crypto");
const { AppError } = require("./errors.cjs");

const SERVICES = new Set([
  "Cybersecurity consulting",
  "Ethical hacking",
  "Authorized penetration testing",
  "Security audits and assessments",
  "Website design and development",
  "Web application development",
  "AI solutions and automation",
  "API integration",
  "Website maintenance",
  "Technical support",
  "Not sure yet",
]);

const ENQUIRY_STATUSES = new Set([
  "NEW",
  "REVIEWING",
  "QUOTED",
  "APPROVED",
  "IN PROGRESS",
  "COMPLETED",
  "REJECTED",
  "CANCELLED",
]);

const PROJECT_CATEGORIES = new Set([
  "Web Development",
  "Cybersecurity",
  "AI and Automation",
  "Software Applications",
  "API Integrations",
  "Personal Research",
]);

function invalid(message = "Some of the supplied information is invalid.") {
  throw new AppError(400, "INVALID_INPUT", message);
}

function object(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    invalid();
  }
  return value;
}

function text(value, name, maxLength, { required = false, minLength = 0 } = {}) {
  if (value === undefined || value === null) {
    if (required) {
      invalid(`${name} is required.`);
    }
    return "";
  }
  if (typeof value !== "string") {
    invalid(`${name} is invalid.`);
  }
  const result = value.trim();
  if (
    (required && result.length < Math.max(1, minLength)) ||
    result.length > maxLength ||
    /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(result)
  ) {
    invalid(`${name} is invalid.`);
  }
  return result;
}

function email(value) {
  const result = text(value, "Email address", 254, { required: true, minLength: 3 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result)) {
    invalid("Email address is invalid.");
  }
  return result;
}

function validHttpsUrl(value, name, optional = true) {
  if (value === "" || value === null || value === undefined) {
    if (optional) {
      return null;
    }
    invalid(`${name} is required.`);
  }
  const result = text(value, name, 2048, { required: true });
  let parsed;
  try {
    parsed = new URL(result);
  } catch {
    invalid(`${name} must be a valid HTTPS URL.`);
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
    invalid(`${name} must be a valid HTTPS URL.`);
  }
  return parsed.href;
}

function stringList(value, name, maxItems, maxLength) {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value) || value.length > maxItems) {
    invalid(`${name} is invalid.`);
  }
  return value.map((entry) => text(entry, name, maxLength, { required: true, minLength: 1 }));
}

function validateEnquiry(input) {
  object(input);
  if (input.consent !== true) {
    invalid("Consent is required before submitting an enquiry.");
  }
  if (typeof input.website === "string" && input.website.trim()) {
    invalid("The enquiry could not be processed.");
  }
  const service = text(input.service, "Service", 120, { required: true });
  if (!SERVICES.has(service)) {
    invalid("Select a valid service.");
  }

  const timelines = new Set([
    "As soon as practical",
    "Within 2-4 weeks",
    "Within 1-3 months",
    "Flexible",
    "Other / to be discussed",
  ]);
  const timeline = text(input.timeline, "Preferred timeline", 80, { required: true });
  if (!timelines.has(timeline)) {
    invalid("Select a valid timeline.");
  }

  return {
    full_name: text(input.name, "Full name", 120, { required: true, minLength: 2 }),
    email: email(input.email),
    phone: text(input.phone, "Phone number", 40),
    company: text(input.company, "Company", 120),
    service,
    project_title: text(input.project, "Project title", 140, { required: true, minLength: 2 }),
    description: text(input.description, "Project description", 3000, {
      required: true,
      minLength: 10,
    }),
    budget: text(input.budget, "Budget range", 100),
    timeline,
  };
}

function slugify(value) {
  const slug = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
  return slug || `project-${randomUUID().slice(0, 8)}`;
}

function validateProject(input, partial = false) {
  object(input);
  const result = {};
  const include = (key) => !partial || Object.prototype.hasOwnProperty.call(input, key);

  if (include("title")) {
    result.title = text(input.title, "Project title", 140, { required: true, minLength: 2 });
  }
  if (include("slug")) {
    result.slug = slugify(text(input.slug || result.title, "Project slug", 120, { required: true }));
  } else if (include("title")) {
    result.slug = slugify(result.title);
  }
  if (include("category")) {
    result.category = text(input.category, "Project category", 60, { required: true });
    if (!PROJECT_CATEGORIES.has(result.category)) {
      invalid("Select a valid project category.");
    }
  }
  if (include("description")) {
    result.description = text(input.description, "Project description", 5000, {
      required: true,
      minLength: 10,
    });
  }
  if (include("objectives")) {
    result.objectives = text(input.objectives, "Project objectives", 3000);
  }
  if (include("technologies")) {
    result.technologies = stringList(input.technologies, "Technologies", 30, 60);
  }
  if (include("features")) {
    result.features = stringList(input.features, "Project features", 30, 240);
  }
  if (include("development_stages")) {
    if (!Array.isArray(input.development_stages) || input.development_stages.length > 20) {
      invalid("Project stages are invalid.");
    }
    result.development_stages = input.development_stages.map((stage) => {
      object(stage);
      return {
        title: text(stage.title, "Stage title", 120, { required: true, minLength: 2 }),
        status: text(stage.status, "Stage status", 40, { required: true }),
      };
    });
  }
  if (include("project_status")) {
    result.project_status = text(input.project_status, "Project status", 30, { required: true });
    if (!new Set(["PLANNING", "IN_PROGRESS", "ON_HOLD", "COMPLETED"]).has(result.project_status)) {
      invalid("Select a valid project status.");
    }
  }
  if (include("cover_image_path")) {
    result.cover_image_path = validateImagePath(input.cover_image_path, true);
  }
  if (include("gallery_paths")) {
    if (!Array.isArray(input.gallery_paths) || input.gallery_paths.length > 12) {
      invalid("Project gallery is invalid.");
    }
    result.gallery_paths = input.gallery_paths.map((path) => validateImagePath(path, false));
  }
  if (include("live_url")) {
    result.live_url = validHttpsUrl(input.live_url, "Live demonstration URL");
  }
  if (include("repository_url")) {
    result.repository_url = validHttpsUrl(input.repository_url, "Repository URL");
  }
  if (include("completion_date")) {
    const date = input.completion_date;
    if (date === "" || date === null) {
      result.completion_date = null;
    } else if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date))) {
      result.completion_date = date;
    } else {
      invalid("Completion date is invalid.");
    }
  }
  for (const key of ["featured", "published", "archived"]) {
    if (include(key)) {
      if (typeof input[key] !== "boolean") {
        invalid(`${key} must be true or false.`);
      }
      result[key] = input[key];
    }
  }

  return result;
}

function validateImagePath(value, optional) {
  if ((value === null || value === "") && optional) {
    return null;
  }
  if (typeof value !== "string" || !/^[0-9a-f-]{36}\.(?:png|jpe?g|webp)$/.test(value)) {
    invalid("Image reference is invalid.");
  }
  return value;
}

function validateUpdate(input) {
  object(input);
  const projectId = input.project_id === "" || input.project_id === null ? null : input.project_id;
  if (projectId !== null && (typeof projectId !== "string" || !/^[0-9a-f-]{36}$/i.test(projectId))) {
    invalid("Project selection is invalid.");
  }
  const completion = input.completion_percentage;
  if (completion !== "" && completion !== null && completion !== undefined) {
    if (!Number.isInteger(Number(completion)) || Number(completion) < 0 || Number(completion) > 100) {
      invalid("Completion percentage must be between 0 and 100.");
    }
  }
  const status = input.status || "DRAFT";
  if (!new Set(["DRAFT", "PUBLISHED"]).has(status)) {
    invalid("Update status is invalid.");
  }
  const publishedAt = input.published_at || (status === "PUBLISHED" ? new Date().toISOString() : null);
  if (publishedAt !== null && (typeof publishedAt !== "string" || Number.isNaN(Date.parse(publishedAt)))) {
    invalid("Publication date is invalid.");
  }
  if (!Array.isArray(input.image_paths || []) || (input.image_paths || []).length > 8) {
    invalid("Update images are invalid.");
  }
  return {
    project_id: projectId,
    title: text(input.title, "Update title", 160, { required: true, minLength: 2 }),
    description: text(input.description, "Update description", 5000, {
      required: true,
      minLength: 5,
    }),
    milestone: text(input.milestone, "Milestone", 200),
    completion_percentage:
      completion === "" || completion === null || completion === undefined ? null : Number(completion),
    image_paths: (input.image_paths || []).map((path) => validateImagePath(path, false)),
    status,
    published_at: status === "PUBLISHED" ? publishedAt : null,
  };
}

function validateTestimonial(input) {
  object(input);
  if (
    typeof input.verified !== "boolean" ||
    typeof input.published !== "boolean" ||
    typeof input.permission_confirmed !== "boolean"
  ) {
    invalid("Testimonial publication settings are invalid.");
  }
  const receivedAt = input.received_at || null;
  if (
    receivedAt !== null &&
    (typeof receivedAt !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(receivedAt) ||
      Number.isNaN(Date.parse(`${receivedAt}T00:00:00Z`)) ||
      new Date(`${receivedAt}T00:00:00Z`).toISOString().slice(0, 10) !== receivedAt)
  ) {
    invalid("Date received is invalid.");
  }
  if (input.published === true && input.verified !== true) {
    invalid("Verify a testimonial before publishing it.");
  }
  if (input.published === true && input.permission_confirmed !== true) {
    invalid("Confirm permission before publishing a testimonial.");
  }
  return {
    customer_name: text(input.customer_name, "Customer name", 120, {
      required: true,
      minLength: 2,
    }),
    company: text(input.company, "Company", 120),
    feedback: text(input.feedback, "Feedback", 2000, { required: true, minLength: 10 }),
    received_at: receivedAt,
    permission_confirmed: input.permission_confirmed,
    verified: input.verified === true,
    published: input.published === true,
  };
}

function validateSettings(input, partial = false) {
  object(input);
  const fields = [
    "contact_email",
    "whatsapp_primary",
    "whatsapp_secondary",
    "instagram_url",
    "x_url",
    "facebook_url",
    "hero_eyebrow",
    "hero_headline_primary",
    "hero_headline_secondary",
    "hero_description",
  ];
  const result = {};
  for (const field of fields) {
    if (partial && !Object.prototype.hasOwnProperty.call(input, field)) {
      continue;
    }
    if (field === "contact_email") {
      result[field] = email(input[field]);
    } else if (field.startsWith("whatsapp_")) {
      const number = text(input[field], field, 15, { required: true });
      if (!/^[0-9]{10,15}$/.test(number)) {
        invalid(`${field} must use country code and digits only.`);
      }
      result[field] = number;
    } else if (field.endsWith("_url")) {
      result[field] = validHttpsUrl(input[field], field, false);
    } else {
      const max = field === "hero_description" ? 500 : 160;
      result[field] = text(input[field], field, max, { required: true, minLength: 1 });
    }
  }
  return result;
}

function validateEnquiryUpdate(input) {
  object(input);
  const allowed = ["status", "internal_notes", "quotation_details", "quotation_amount", "quotation_currency"];
  if (Object.keys(input).some((key) => !allowed.includes(key)) || !Object.keys(input).length) {
    invalid("Enquiry changes are invalid.");
  }

  const result = {};
  if (Object.prototype.hasOwnProperty.call(input, "status")) {
    if (!ENQUIRY_STATUSES.has(input.status)) {
      invalid("Select a valid enquiry status.");
    }
    result.status = input.status;
  }
  if (Object.prototype.hasOwnProperty.call(input, "internal_notes")) {
    result.internal_notes = text(input.internal_notes, "Internal notes", 10000);
  }
  if (Object.prototype.hasOwnProperty.call(input, "quotation_details")) {
    result.quotation_details = text(input.quotation_details, "Quotation details", 10000);
  }
  if (Object.prototype.hasOwnProperty.call(input, "quotation_amount")) {
    const amount = input.quotation_amount;
    if (amount === "" || amount === null) {
      result.quotation_amount = null;
    } else if (typeof amount === "number" && Number.isFinite(amount) && amount >= 0) {
      result.quotation_amount = amount;
    } else {
      invalid("Quotation amount is invalid.");
    }
  }
  if (Object.prototype.hasOwnProperty.call(input, "quotation_currency")) {
    const currency = text(input.quotation_currency, "Quotation currency", 3);
    if (currency && !/^[A-Z]{3}$/.test(currency)) {
      invalid("Use a three-letter currency code.");
    }
    result.quotation_currency = currency || null;
  }
  return result;
}

function uuid(value, name = "Record id") {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    invalid(`${name} is invalid.`);
  }
  return value;
}

module.exports = {
  ENQUIRY_STATUSES,
  PROJECT_CATEGORIES,
  email,
  object,
  slugify,
  text,
  uuid,
  validHttpsUrl,
  validateEnquiry,
  validateEnquiryUpdate,
  validateProject,
  validateSettings,
  validateTestimonial,
  validateUpdate,
};
