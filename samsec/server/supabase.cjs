"use strict";

const { AppError } = require("./errors.cjs");
const { getServiceRoleKey, getSupabaseConfig } = require("./config.cjs");

function supabaseHeaders({ token, serviceRole = false, extra = {} } = {}) {
  const { anonKey } = getSupabaseConfig();
  const key = serviceRole ? getServiceRoleKey() : anonKey;
  return {
    apikey: key,
    Authorization: `Bearer ${token || key}`,
    ...extra,
  };
}

async function supabaseFetch(path, options = {}) {
  if (typeof path !== "string" || !path.startsWith("/")) {
    throw new AppError(500, "INVALID_UPSTREAM_PATH", "The request could not be completed.");
  }

  const { url } = getSupabaseConfig();
  const response = await fetch(`${url}${path}`, {
    method: options.method || "GET",
    headers: supabaseHeaders(options),
    body: options.body,
    cache: "no-store",
  });

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const upstreamCode = data && typeof data.code === "string" ? data.code : "";
    if (response.status === 401 || response.status === 403) {
      throw new AppError(response.status, "UPSTREAM_ACCESS_DENIED", "The request was not authorized.");
    }
    if (upstreamCode === "23505") {
      throw new AppError(409, "ALREADY_EXISTS", "A record with these details already exists.");
    }
    if (upstreamCode === "23503" || upstreamCode === "23514" || upstreamCode === "22P02") {
      throw new AppError(400, "INVALID_INPUT", "Some of the supplied information is invalid.");
    }
    console.error("Supabase request failed:", response.status, upstreamCode || "UPSTREAM_ERROR");
    throw new AppError(502, "DATABASE_REQUEST_FAILED", "The request could not be completed.");
  }

  return { data, status: response.status };
}

async function supabaseAuthUser(accessToken) {
  const { url } = getSupabaseConfig();
  const response = await fetch(`${url}/auth/v1/user`, {
    headers: supabaseHeaders({ token: accessToken }),
    cache: "no-store",
  });

  if (response.status === 401 || response.status === 403) {
    return null;
  }
  if (!response.ok) {
    console.error("Supabase Auth user lookup failed:", response.status);
    throw new AppError(503, "AUTH_UNAVAILABLE", "Authentication is temporarily unavailable.");
  }
  return response.json();
}

module.exports = { supabaseAuthUser, supabaseFetch, supabaseHeaders };
