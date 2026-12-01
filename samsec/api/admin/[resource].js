"use strict";

const { requireAdmin } = require("../../server/auth.cjs");
const { AppError } = require("../../server/errors.cjs");
const { assertSameOrigin, handleError, method, readJson, sendJson } = require("../../server/http.cjs");
const { supabaseFetch } = require("../../server/supabase.cjs");
const {
  validateProject,
  validateTestimonial,
  validateUpdate,
} = require("../../server/validation.cjs");

const RESOURCES = {
  projects: { table: "projects", order: "updated_at.desc" },
  updates: { table: "project_updates", order: "updated_at.desc" },
  enquiries: { table: "service_enquiries", order: "created_at.desc" },
  testimonials: { table: "testimonials", order: "updated_at.desc" },
  settings: { table: "site_settings", order: "id.asc" },
};

function getResource(req) {
  const name = req.query && req.query.resource;
  if (typeof name !== "string" || !Object.prototype.hasOwnProperty.call(RESOURCES, name)) {
    throw new AppError(404, "RESOURCE_NOT_FOUND", "The requested resource was not found.");
  }
  return { name, ...RESOURCES[name] };
}

function tablePath(resource, query = "") {
  return `/rest/v1/${resource.table}?${query}`;
}

module.exports = async function handler(req, res) {
  try {
    method(req, ["GET", "POST"]);
    const resource = getResource(req);
    if (req.method === "POST") {
      assertSameOrigin(req);
    }
    const admin = await requireAdmin(req);

    if (req.method === "GET") {
      const filter = resource.name === "settings" ? "&id=eq.default" : "";
      const { data } = await supabaseFetch(
        tablePath(resource, `select=*&order=${resource.order}&limit=100${filter}`),
        { token: admin.accessToken },
      );
      sendJson(res, 200, { items: resource.name === "settings" ? (data || [])[0] || null : data || [] });
      return;
    }

    if (resource.name === "enquiries" || resource.name === "settings") {
      throw new AppError(405, "METHOD_NOT_ALLOWED", "This request method is not supported.", {
        Allow: "GET",
      });
    }

    const input = await readJson(req);
    const payload =
      resource.name === "projects"
        ? validateProject(input)
        : resource.name === "updates"
          ? validateUpdate(input)
          : validateTestimonial(input);
    const { data } = await supabaseFetch(tablePath(resource, "select=*"), {
      method: "POST",
      token: admin.accessToken,
      body: JSON.stringify(payload),
      extra: {
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
    });

    if (!Array.isArray(data) || data.length !== 1) {
      throw new AppError(502, "DATABASE_REQUEST_FAILED", "The record could not be created.");
    }
    sendJson(res, 201, { item: data[0] });
  } catch (error) {
    handleError(res, error);
  }
};
