"use strict";

const { AppError } = require("./errors.cjs");
const { getAppOrigin } = require("./config.cjs");

const MAX_JSON_BYTES = 5 * 1024 * 1024;

function method(req, allowed) {
  if (!allowed.includes(req.method)) {
    throw new AppError(405, "METHOD_NOT_ALLOWED", "This request method is not supported.", {
      Allow: allowed.join(", "),
    });
  }
}

async function readJson(req, maxBytes = MAX_JSON_BYTES) {
  let raw;

  if (req.body !== undefined) {
    raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from(
      typeof req.body === "string" ? req.body : JSON.stringify(req.body),
    );
  } else {
    const chunks = [];
    let total = 0;
    for await (const chunk of req) {
      const buffer = Buffer.from(chunk);
      total += buffer.length;
      if (total > maxBytes) {
        throw new AppError(413, "BODY_TOO_LARGE", "The request is too large.");
      }
      chunks.push(buffer);
    }
    raw = Buffer.concat(chunks);
  }

  if (raw.length > maxBytes) {
    throw new AppError(413, "BODY_TOO_LARGE", "The request is too large.");
  }

  let parsed;
  try {
    parsed = JSON.parse(raw.toString("utf8"));
  } catch {
    throw new AppError(400, "INVALID_JSON", "Provide a valid JSON request.");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new AppError(400, "INVALID_INPUT", "Provide a JSON object.");
  }
  return parsed;
}

function assertSameOrigin(req) {
  const expected = getAppOrigin();
  const origin = req.headers.origin;
  if (typeof origin !== "string" || origin !== expected) {
    throw new AppError(403, "ORIGIN_NOT_ALLOWED", "This request origin is not allowed.");
  }

  const fetchSite = req.headers["sec-fetch-site"];
  if (fetchSite && fetchSite !== "same-origin") {
    throw new AppError(403, "ORIGIN_NOT_ALLOWED", "This request origin is not allowed.");
  }
}

function parseCookies(header) {
  const cookies = Object.create(null);
  if (typeof header !== "string") {
    return cookies;
  }
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator <= 0) {
      continue;
    }
    const name = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (name && value) {
      cookies[name] = value;
    }
  }
  return cookies;
}

function sendJson(res, status, payload, headers = {}) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  for (const [name, value] of Object.entries(headers)) {
    res.setHeader(name, value);
  }
  res.end(JSON.stringify(payload));
}

function handleError(res, error) {
  if (error instanceof AppError) {
    sendJson(res, error.status, { error: error.code, message: error.message }, error.headers);
    return;
  }

  console.error("API request failed:", error && error.name ? error.name : "Error");
  sendJson(res, 500, {
    error: "INTERNAL_ERROR",
    message: "The request could not be completed. Please try again.",
  });
}

module.exports = {
  assertSameOrigin,
  handleError,
  method,
  parseCookies,
  readJson,
  sendJson,
};
