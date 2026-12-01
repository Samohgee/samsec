"use strict";

const { AppError } = require("./errors.cjs");
const { parseCookies } = require("./http.cjs");
const { supabaseAuthUser } = require("./supabase.cjs");

const ACCESS_COOKIE = "samsec_admin_access";
const REFRESH_COOKIE = "samsec_admin_refresh";

function sessionCookies(accessToken, refreshToken, maxAge) {
  const secure = process.env.APP_ORIGIN && process.env.APP_ORIGIN.startsWith("https://")
    ? "; Secure"
    : "";
  const base = `HttpOnly; SameSite=Strict; Path=/api/admin${secure}`;
  return [
    `${ACCESS_COOKIE}=${encodeURIComponent(accessToken)}; ${base}; Max-Age=${maxAge}`,
    `${REFRESH_COOKIE}=${encodeURIComponent(refreshToken)}; ${base}; Max-Age=2592000`,
  ];
}

function clearSessionCookies() {
  const secure = process.env.APP_ORIGIN && process.env.APP_ORIGIN.startsWith("https://")
    ? "; Secure"
    : "";
  const base = `HttpOnly; SameSite=Strict; Path=/api/admin; Max-Age=0${secure}`;
  return [`${ACCESS_COOKIE}=; ${base}`, `${REFRESH_COOKIE}=; ${base}`];
}

async function requireAdmin(req) {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[ACCESS_COOKIE];
  if (!token || token.length > 8192) {
    throw new AppError(401, "AUTH_REQUIRED", "Sign in to continue.");
  }

  const user = await supabaseAuthUser(token);
  if (!user) {
    throw new AppError(401, "SESSION_EXPIRED", "Your session has expired. Sign in again.");
  }

  if (!user.app_metadata || user.app_metadata.role !== "super_admin") {
    throw new AppError(403, "ADMIN_REQUIRED", "Administrator access is required.");
  }

  return {
    id: user.id,
    email: user.email || "",
    accessToken: token,
    refreshToken: cookies[REFRESH_COOKIE] || "",
  };
}

module.exports = {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  clearSessionCookies,
  requireAdmin,
  sessionCookies,
};
