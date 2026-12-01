"use strict";

const { requireAdmin } = require("../../server/auth.cjs");
const { AppError } = require("../../server/errors.cjs");
const { assertSameOrigin, handleError, method, readJson, sendJson } = require("../../server/http.cjs");
const { emailConfigStatus, enquiryEmail, sendEmail } = require("../../server/email.cjs");
const { enforceRateLimit } = require("../../server/security.cjs");
const { supabaseFetch } = require("../../server/supabase.cjs");
const { uuid } = require("../../server/validation.cjs");

module.exports = async function handler(req, res) {
  try {
    method(req, ["GET", "POST"]);
    if (req.method === "POST") {
      assertSameOrigin(req);
    }
    const admin = await requireAdmin(req);

    if (req.method === "GET") {
      sendJson(res, 200, emailConfigStatus());
      return;
    }

    await enforceRateLimit(req, "admin_email", 20, 3600);
    const input = await readJson(req, 12000);
    const id = uuid(input.enquiry_id, "Enquiry id");
    const query = new URLSearchParams({
      select: "id,reference_code,full_name,email,service,status,quotation_details,quotation_amount,quotation_currency",
      id: `eq.${id}`,
      limit: "1",
    });
    const { data } = await supabaseFetch(`/rest/v1/service_enquiries?${query}`, {
      token: admin.accessToken,
    });
    const enquiry = Array.isArray(data) ? data[0] : null;
    if (!enquiry) {
      throw new AppError(404, "RECORD_NOT_FOUND", "The requested enquiry was not found.");
    }

    const message = enquiryEmail(enquiry, input.kind);
    await sendEmail(message);
    sendJson(res, 200, { sent: true, kind: input.kind });
  } catch (error) {
    handleError(res, error);
  }
};
