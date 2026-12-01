"use strict";

const { checkConfiguration, EMAIL_ENV_VARS } = require("../server/config.cjs");

const report = checkConfiguration();
let hasErrors = false;

if (report.missingRequired.length) {
  console.error(`Missing required server variables: ${report.missingRequired.join(", ")}.`);
  hasErrors = true;
}

if (report.invalid.length) {
  console.error(`Invalid configuration for: ${report.invalid.join(", ")}.`);
  hasErrors = true;
}

if (report.missingEmail.length) {
  console.error(`Email configuration is partial; missing: ${report.missingEmail.join(", ")}.`);
  hasErrors = true;
} else if (report.emailConfigured) {
  console.log("All optional email variables are present; provider connectivity was not tested.");
} else {
  console.log(`Optional email is not configured. Set all of: ${EMAIL_ENV_VARS.join(", ")}.`);
}

if (!hasErrors) {
  console.log("Required environment variables are present; external service connectivity was not tested.");
} else {
  process.exitCode = 1;
}
