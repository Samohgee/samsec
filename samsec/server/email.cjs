"use strict";

const { AppError } = require("./errors.cjs");
const { getEmailConfig, getEmailConfigStatus } = require("./config.cjs");

function emailConfigStatus() {
  return getEmailConfigStatus();
}

async function sendEmail({ to, subject, text }) {
  const config = getEmailConfig();
  if (!config) {
    throw new AppError(503, "EMAIL_NOT_CONFIGURED", "Email sending is not configured.");
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(10000),
    body: JSON.stringify({
      from: config.from,
      to: [to],
      subject,
      text,
    }),
  });

  if (!response.ok) {
    console.error("Transactional email provider returned:", response.status);
    throw new AppError(502, "EMAIL_SEND_FAILED", "The email provider did not accept the message.");
  }
  return response.json();
}

async function notifyAdministrator(enquiry) {
  const config = getEmailConfig();
  if (!config) {
    return "not_configured";
  }

  try {
    await sendEmail({
      to: config.adminEmail,
      subject: `New SAMSEC LABS enquiry ${enquiry.reference_code}`,
      text: [
        `Reference: ${enquiry.reference_code}`,
        `Name: ${enquiry.full_name}`,
        `Email: ${enquiry.email}`,
        `Service: ${enquiry.service}`,
        `Project: ${enquiry.project_title}`,
        "",
        "Sign in to the SAMSEC LABS admin dashboard to review the private enquiry.",
      ].join("\n"),
    });
    return "sent";
  } catch {
    return "failed";
  }
}

function enquiryEmail(enquiry, kind) {
  if (kind === "acknowledgement") {
    return {
      to: enquiry.email,
      subject: `We received your SAMSEC LABS enquiry ${enquiry.reference_code}`,
      text: [
        `Hello ${enquiry.full_name},`,
        "",
        `We received your enquiry (${enquiry.reference_code}) about ${enquiry.service}.`,
        "A member of SAMSEC LABS will review the details and follow up.",
        "",
        "SAMSEC LABS",
      ].join("\n"),
    };
  }

  if (kind === "quotation") {
    if (enquiry.status !== "QUOTED" || !enquiry.quotation_details) {
      throw new AppError(409, "QUOTATION_NOT_READY", "Add quotation details and set the enquiry status to QUOTED first.");
    }
    const amount =
      enquiry.quotation_amount === null
        ? ""
        : `\nQuoted amount: ${enquiry.quotation_currency || ""} ${enquiry.quotation_amount}`;
    return {
      to: enquiry.email,
      subject: `SAMSEC LABS quotation ${enquiry.reference_code}`,
      text: [
        `Hello ${enquiry.full_name},`,
        "",
        `Regarding your enquiry (${enquiry.reference_code}):`,
        "",
        enquiry.quotation_details,
        amount,
        "",
        "Please reply to this email if you have questions.",
        "",
        "SAMSEC LABS",
      ].join("\n"),
    };
  }

  throw new AppError(400, "INVALID_EMAIL_TYPE", "Select an acknowledgement or quotation email.");
}

module.exports = { emailConfigStatus, enquiryEmail, notifyAdministrator, sendEmail };
