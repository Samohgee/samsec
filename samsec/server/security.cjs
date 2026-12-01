"use strict";

const { createHmac } = require("node:crypto");
const { isIP } = require("node:net");
const { AppError } = require("./errors.cjs");
const { getRateLimitSecret } = require("./config.cjs");
const { supabaseFetch } = require("./supabase.cjs");

function clientAddress(req) {
  const forwarded = req.headers["x-forwarded-for"];
  const forwardedAddresses = typeof forwarded === "string"
    ? forwarded.split(",").map((address) => address.trim()).reverse()
    : [];
  const candidate = forwardedAddresses.find((address) => isIP(address))
    || (req.socket && req.socket.remoteAddress)
    || "";
  if (!isIP(candidate)) {
    throw new AppError(503, "RATE_LIMIT_UNAVAILABLE", "This service is temporarily unavailable.");
  }
  return candidate;
}

async function enforceRateLimit(req, scope, limit, windowSeconds) {
  const key = createHmac("sha256", getRateLimitSecret())
    .update(`${scope}:${clientAddress(req)}`)
    .digest("hex");

  const { data } = await supabaseFetch("/rest/v1/rpc/consume_rate_limit", {
    method: "POST",
    serviceRole: true,
    body: JSON.stringify({
      p_scope: scope,
      p_key_hash: key,
      p_max_requests: limit,
      p_window_seconds: windowSeconds,
    }),
    extra: { "Content-Type": "application/json" },
  });

  if (data !== true) {
    throw new AppError(429, "RATE_LIMITED", "Too many requests. Please try again later.", {
      "Retry-After": String(windowSeconds),
    });
  }
}

module.exports = { enforceRateLimit };
