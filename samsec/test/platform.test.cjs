"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { decodeUpload, MAX_FILE_BYTES } = require("../server/uploads.cjs");
const { validateEnquiry, validateTestimonial } = require("../server/validation.cjs");
const { notifyAdministrator } = require("../server/email.cjs");
const { sessionCookies } = require("../server/auth.cjs");
const { checkConfiguration, REQUIRED_ENV_VARS } = require("../server/config.cjs");

function responseMock() {
  return {
    headers: {},
    statusCode: 0,
    body: "",
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
    },
    end(body) {
      this.body = body;
    },
  };
}

function validEnquiry() {
  return {
    consent: true,
    name: "Test Client",
    email: "client@example.com",
    phone: "",
    company: "",
    service: "Website design and development",
    project: "Business website",
    description: "I need a responsive website for my business.",
    budget: "",
    timeline: "Flexible",
    website: "",
  };
}

test("valid enquiry data maps to the private database record shape", () => {
  const enquiry = validateEnquiry(validEnquiry());
  assert.equal(enquiry.full_name, "Test Client");
  assert.equal(enquiry.project_title, "Business website");
  assert.equal(enquiry.company, "");
});

test("enquiries require consent and reject a populated honeypot", () => {
  assert.throws(
    () => validateEnquiry({ ...validEnquiry(), consent: false }),
    (error) => error.status === 400,
  );
  assert.throws(
    () => validateEnquiry({ ...validEnquiry(), website: "spam" }),
    (error) => error.status === 400,
  );
});

test("published testimonials require verification and confirmed permission", () => {
  const draft = {
    customer_name: "Test Client",
    feedback: "The service was clear, careful, and helpful.",
    verified: true,
    published: true,
    permission_confirmed: true,
    received_at: "2026-03-16",
  };
  const published = validateTestimonial(draft);
  assert.equal(published.published, true);
  assert.equal(published.permission_confirmed, true);
  assert.throws(
    () => validateTestimonial({ ...draft, permission_confirmed: false }),
    (error) => error.status === 400,
  );
  assert.throws(
    () => validateTestimonial({ ...draft, verified: false }),
    (error) => error.status === 400,
  );
});

test("testimonial received date must be a real calendar date", () => {
  assert.throws(
    () => validateTestimonial({
      customer_name: "Test Client",
      feedback: "The service was clear and helpful.",
      verified: false,
      published: false,
      permission_confirmed: false,
      received_at: "2026-02-31",
    }),
    (error) => error.status === 400,
  );
});

test("upload validation checks extension, MIME, and file signature", () => {
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString("base64");
  const uploaded = decodeUpload({
    name: "image.png",
    type: "image/png",
    data: png,
  });
  assert.match(uploaded.path, /^[0-9a-f-]{36}\.png$/);

  assert.throws(
    () => decodeUpload({ name: "image.png", type: "image/jpeg", data: png }),
    (error) => error.status === 400,
  );
  assert.throws(
    () => decodeUpload({
      name: "image.png",
      type: "image/png",
      data: Buffer.from("not an image").toString("base64"),
    }),
    (error) => error.status === 400,
  );
});

test("PDF uploads are allowed only in private enquiry storage", () => {
  const pdf = Buffer.from("%PDF-test").toString("base64");
  assert.equal(
    decodeUpload({ name: "brief.pdf", type: "application/pdf", data: pdf }, {
      privateAttachment: true,
    }).mime,
    "application/pdf",
  );
  assert.throws(
    () => decodeUpload({ name: "brief.pdf", type: "application/pdf", data: pdf }),
    (error) => error.status === 400,
  );
});

test("upload size limit is enforced", () => {
  const maximum = Buffer.alloc(MAX_FILE_BYTES);
  maximum.set([137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(
    decodeUpload({
      name: "maximum.png",
      type: "image/png",
      data: maximum.toString("base64"),
    }).buffer.length,
    MAX_FILE_BYTES,
  );

  const oversized = Buffer.alloc(MAX_FILE_BYTES + 1).toString("base64");
  assert.throws(
    () => decodeUpload({ name: "large.png", type: "image/png", data: oversized }),
    (error) => error.status === 400,
  );
});

test("administrator notification is explicitly unconfigured without provider settings", async () => {
  const names = ["RESEND_API_KEY", "EMAIL_FROM", "ADMIN_NOTIFICATION_EMAIL"];
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  names.forEach((name) => delete process.env[name]);

  try {
    assert.equal(await notifyAdministrator({ reference_code: "SAM-TEST" }), "not_configured");
  } finally {
    names.forEach((name) => {
      if (previous[name] === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = previous[name];
      }
    });
  }
});

test("HTTPS admin sessions use secure, HttpOnly, SameSite cookies", () => {
  const previous = process.env.APP_ORIGIN;
  process.env.APP_ORIGIN = "https://samseclabs.example";
  try {
    const cookie = sessionCookies("access", "refresh", 3600)[0];
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Strict/);
    assert.match(cookie, /; Secure/);
    assert.match(cookie, /Path=\/api\/admin/);
  } finally {
    if (previous === undefined) {
      delete process.env.APP_ORIGIN;
    } else {
      process.env.APP_ORIGIN = previous;
    }
  }
});

test("configuration report lists required variable names without values", () => {
  const report = checkConfiguration({});
  assert.deepEqual(report.missingRequired, REQUIRED_ENV_VARS);
  assert.deepEqual(report.invalid, []);
  assert.deepEqual(report.missingEmail, []);
  assert.equal(report.emailConfigured, false);
  assert.equal(JSON.stringify(report).includes("secret-value"), false);
});

test("admin resource API rejects an anonymous request before database access", async () => {
  const handler = require("../api/admin/[resource].js");
  const res = responseMock();
  await handler({
    method: "GET",
    headers: {},
    query: { resource: "projects" },
  }, res);

  assert.equal(res.statusCode, 401);
  assert.equal(JSON.parse(res.body).error, "AUTH_REQUIRED");
});

test("admin resource API rejects an unauthenticated same-origin mutation", async () => {
  const handler = require("../api/admin/[resource].js");
  const previous = process.env.APP_ORIGIN;
  process.env.APP_ORIGIN = "https://samseclabs.example";
  try {
    const res = responseMock();
    await handler({
      method: "POST",
      headers: {
        origin: "https://samseclabs.example",
        "sec-fetch-site": "same-origin",
      },
      query: { resource: "projects" },
    }, res);

    assert.equal(res.statusCode, 401);
    assert.equal(JSON.parse(res.body).error, "AUTH_REQUIRED");
  } finally {
    if (previous === undefined) {
      delete process.env.APP_ORIGIN;
    } else {
      process.env.APP_ORIGIN = previous;
    }
  }
});

test("public content endpoint reports missing Supabase configuration", async () => {
  const handler = require("../api/public-content.js");
  const names = ["SUPABASE_URL", "SUPABASE_ANON_KEY"];
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  names.forEach((name) => delete process.env[name]);

  try {
    const res = responseMock();
    await handler({ method: "GET", headers: {} }, res);
    assert.equal(res.statusCode, 503);
    const payload = JSON.parse(res.body);
    assert.equal(payload.error, "PLATFORM_NOT_CONFIGURED");
    assert.match(payload.message, /SUPABASE_URL/);
  } finally {
    names.forEach((name) => {
      if (previous[name] === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = previous[name];
      }
    });
  }
});
