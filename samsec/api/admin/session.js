"use strict";

const { AppError } = require("../../server/errors.cjs");
const { assertSameOrigin, handleError, method, parseCookies, readJson, sendJson } = require("../../server/http.cjs");
const { ACCESS_COOKIE, REFRESH_COOKIE, clearSessionCookies, requireAdmin, sessionCookies } = require("../../server/auth.cjs");
const { enforceRateLimit } = require("../../server/security.cjs");
const { getSupabaseConfig } = require("../../server/config.cjs");
const { email } = require("../../server/validation.cjs");

async function authRequest(path, body, token) {
  const { url, anonKey } = getSupabaseConfig();
  const response = await fetch(`${url}${path}`, {
    method: "POST",
    headers: {
      apikey: anonKey,
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  return { response, data };
}

function isSuperAdmin(session) {
  return Boolean(
    session &&
    session.user &&
    session.user.app_metadata &&
    session.user.app_metadata.role === "super_admin" &&
    typeof session.access_token === "string" &&
    typeof session.refresh_token === "string",
  );
}

function setSession(res, session) {
  const maxAge = Math.max(60, Math.min(Number(session.expires_in) || 3600, 3600));
  res.setHeader("Set-Cookie", sessionCookies(session.access_token, session.refresh_token, maxAge));
}

module.exports = async function handler(req, res) {
  try {
    method(req, ["GET", "POST", "DELETE"]);

    if (req.method === "GET") {
      const admin = await requireAdmin(req);
      sendJson(res, 200, { authenticated: true, user: { id: admin.id, email: admin.email } });
      return;
    }

    assertSameOrigin(req);

    if (req.method === "DELETE") {
      const cookies = parseCookies(req.headers.cookie);
      let revoked = false;
      if (cookies[ACCESS_COOKIE]) {
        try {
          const { response } = await authRequest("/auth/v1/logout", {}, cookies[ACCESS_COOKIE]);
          revoked = response.ok || response.status === 204;
        } catch {
          revoked = false;
        }
      }
      sendJson(res, 200, { logged_out: true, provider_revoked: revoked }, { "Set-Cookie": clearSessionCookies() });
      return;
    }

    const input = await readJson(req, 12000);
    if (input.action === "refresh") {
      const refreshToken = parseCookies(req.headers.cookie)[REFRESH_COOKIE];
      if (!refreshToken || refreshToken.length > 8192) {
        throw new AppError(401, "SESSION_EXPIRED", "Your session has expired. Sign in again.");
      }
      const { response, data } = await authRequest("/auth/v1/token?grant_type=refresh_token", {
        refresh_token: refreshToken,
      });
      if (!response.ok || !isSuperAdmin(data)) {
        sendJson(
          res,
          401,
          { error: "SESSION_EXPIRED", message: "Your session has expired. Sign in again." },
          { "Set-Cookie": clearSessionCookies() },
        );
        return;
      }
      setSession(res, data);
      sendJson(res, 200, { authenticated: true, user: { id: data.user.id, email: data.user.email || "" } });
      return;
    }

    await enforceRateLimit(req, "admin_login", 8, 900);
    const loginEmail = email(input.email);
    if (typeof input.password !== "string" || input.password.length < 8 || input.password.length > 256) {
      throw new AppError(400, "INVALID_INPUT", "Password is invalid.");
    }
    const { response, data } = await authRequest("/auth/v1/token?grant_type=password", {
      email: loginEmail,
      password: input.password,
    });

    if (response.status === 400 || response.status === 401) {
      throw new AppError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
    }
    if (!response.ok) {
      console.error("Supabase Auth sign-in failed:", response.status);
      throw new AppError(503, "AUTH_UNAVAILABLE", "Authentication is temporarily unavailable.");
    }
    if (!isSuperAdmin(data)) {
      sendJson(
        res,
        403,
        { error: "ADMIN_REQUIRED", message: "Administrator access is required." },
        { "Set-Cookie": clearSessionCookies() },
      );
      return;
    }

    setSession(res, data);
    sendJson(res, 200, { authenticated: true, user: { id: data.user.id, email: data.user.email || "" } });
  } catch (error) {
    handleError(res, error);
  }
};
