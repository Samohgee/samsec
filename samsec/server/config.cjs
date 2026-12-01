"use strict";

const { AppError } = require("./errors.cjs");

const REQUIRED_ENV_VARS = [
  "SUPABASE_URL",
  "SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "APP_ORIGIN",
  "RATE_LIMIT_SECRET",
];
const EMAIL_ENV_VARS = ["RESEND_API_KEY", "EMAIL_FROM", "ADMIN_NOTIFICATION_EMAIL"];

function required(name) {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new AppError(
      503,
      "PLATFORM_NOT_CONFIGURED",
      `Missing required environment variable: ${name}.`,
    );
  }
  return value.trim();
}

function validSupabaseUrl(value, env) {
  try {
    const parsed = new URL(value);
    const localDevelopment =
      env.NODE_ENV !== "production" &&
      ["localhost", "127.0.0.1"].includes(parsed.hostname);
    return (
      (parsed.protocol === "https:" || localDevelopment) &&
      parsed.pathname === "/" &&
      !parsed.search &&
      !parsed.hash
    );
  } catch {
    return false;
  }
}

function validAppOrigin(value, env) {
  try {
    const parsed = new URL(value);
    const localDevelopment =
      env.NODE_ENV !== "production" &&
      ["localhost", "127.0.0.1"].includes(parsed.hostname);
    return (
      (parsed.protocol === "https:" || localDevelopment) &&
      parsed.origin === value.replace(/\/+$/, "")
    );
  } catch {
    return false;
  }
}

function checkConfiguration(env = process.env) {
  const missingRequired = REQUIRED_ENV_VARS.filter(
    (name) => typeof env[name] !== "string" || !env[name].trim(),
  );
  const invalid = [];

  if (env.SUPABASE_URL && !validSupabaseUrl(env.SUPABASE_URL.trim(), env)) {
    invalid.push("SUPABASE_URL");
  }
  if (env.APP_ORIGIN && !validAppOrigin(env.APP_ORIGIN.trim(), env)) {
    invalid.push("APP_ORIGIN");
  }
  if (env.RATE_LIMIT_SECRET && env.RATE_LIMIT_SECRET.trim().length < 32) {
    invalid.push("RATE_LIMIT_SECRET");
  }

  const configuredEmailVars = EMAIL_ENV_VARS.filter(
    (name) => typeof env[name] === "string" && env[name].trim(),
  );
  const missingEmail = configuredEmailVars.length
    ? EMAIL_ENV_VARS.filter((name) => !env[name] || !env[name].trim())
    : [];

  return {
    missingRequired,
    invalid,
    missingEmail,
    emailConfigured: configuredEmailVars.length === EMAIL_ENV_VARS.length,
  };
}

function getSupabaseConfig() {
  const url = required("SUPABASE_URL").replace(/\/+$/, "");
  if (!validSupabaseUrl(url, process.env)) {
    throw new AppError(
      503,
      "PLATFORM_NOT_CONFIGURED",
      "SUPABASE_URL must be an HTTPS project URL without a path.",
    );
  }

  return {
    url,
    anonKey: required("SUPABASE_ANON_KEY"),
  };
}

function getServiceRoleKey() {
  return required("SUPABASE_SERVICE_ROLE_KEY");
}

function getAppOrigin() {
  const value = required("APP_ORIGIN");
  let parsed;

  try {
    parsed = new URL(value);
  } catch {
    throw new AppError(503, "PLATFORM_NOT_CONFIGURED", "APP_ORIGIN must be a valid site origin.");
  }

  if (!validAppOrigin(value, process.env)) {
    throw new AppError(
      503,
      "PLATFORM_NOT_CONFIGURED",
      "APP_ORIGIN must be an HTTPS origin without a path.",
    );
  }

  return parsed.origin;
}

function getRateLimitSecret() {
  const value = required("RATE_LIMIT_SECRET");
  if (value.length < 32) {
    throw new AppError(
      503,
      "PLATFORM_NOT_CONFIGURED",
      "RATE_LIMIT_SECRET must contain at least 32 characters.",
    );
  }
  return value;
}

function getEmailConfig() {
  const values = EMAIL_ENV_VARS.map((name) => process.env[name] && process.env[name].trim());
  if (values.every((value) => !value)) {
    return null;
  }
  if (values.some((value) => !value)) {
    return null;
  }
  return {
    apiKey: values[0],
    from: values[1],
    adminEmail: values[2],
  };
}

function getEmailConfigStatus() {
  const present = EMAIL_ENV_VARS.some(
    (name) => typeof process.env[name] === "string" && process.env[name].trim(),
  );
  const missing = present
    ? EMAIL_ENV_VARS.filter((name) => !process.env[name] || !process.env[name].trim())
    : [];
  return {
    configured: Boolean(getEmailConfig()),
    missing,
  };
}

module.exports = {
  EMAIL_ENV_VARS,
  REQUIRED_ENV_VARS,
  checkConfiguration,
  getAppOrigin,
  getEmailConfig,
  getEmailConfigStatus,
  getRateLimitSecret,
  getServiceRoleKey,
  getSupabaseConfig,
};
