"use strict";

const { requireAdmin } = require("../../../server/auth.cjs");
const { AppError } = require("../../../server/errors.cjs");
const { assertSameOrigin, handleError, method, readJson, sendJson } = require("../../../server/http.cjs");
const { supabaseFetch } = require("../../../server/supabase.cjs");
const {
  uuid,
  validateEnquiryUpdate,
  validateProject,
  validateSettings,
  validateTestimonial,
  validateUpdate,
} = require("../../../server/validation.cjs");

const RESOURCES = {
  projects: { table: "projects", validate: (input) => validateProject(input, true) },
  updates: { table: "project_updates", validate: validateUpdate },
  enquiries: { table: "service_enquiries", validate: validateEnquiryUpdate },
  testimonials: { table: "testimonials", validate: validateTestimonial },
  settings: { table: "site_settings", validate: (input) => validateSettings(input, true) },
};

module.exports = async function handler(req, res) {
  try {
    method(req, ["PATCH"]);
    assertSameOrigin(req);

    const name = req.query && req.query.resource;
    const definition = typeof name === "string" ? RESOURCES[name] : null;
    if (!definition) {
      throw new AppError(404, "RESOURCE_NOT_FOUND", "The requested resource was not found.");
    }

    const rawId = req.query && req.query.id;
    const id = name === "settings" && rawId === "default" ? "default" : uuid(rawId);
    const admin = await requireAdmin(req);
    const input = await readJson(req);
    const payload = definition.validate(input);
    if (!Object.keys(payload).length) {
      throw new AppError(400, "INVALID_INPUT", "Provide at least one valid change.");
    }

    const query = new URLSearchParams({ id: `eq.${id}`, select: "*" });
    const { data } = await supabaseFetch(`/rest/v1/${definition.table}?${query.toString()}`, {
      method: "PATCH",
      token: admin.accessToken,
      body: JSON.stringify(payload),
      extra: {
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
    });

    if (!Array.isArray(data) || data.length !== 1) {
      throw new AppError(404, "RECORD_NOT_FOUND", "The requested record was not found.");
    }
    sendJson(res, 200, { item: data[0] });
  } catch (error) {
    handleError(res, error);
  }
};
