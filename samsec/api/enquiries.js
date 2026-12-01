"use strict";

const { assertSameOrigin, handleError, method, readJson, sendJson } = require("../server/http.cjs");
const { notifyAdministrator } = require("../server/email.cjs");
const { enforceRateLimit } = require("../server/security.cjs");
const { supabaseFetch } = require("../server/supabase.cjs");
const { PRIVATE_BUCKET, uploadFile } = require("../server/uploads.cjs");
const { validateEnquiry } = require("../server/validation.cjs");

module.exports = async function handler(req, res) {
  let uploadedPath = null;
  try {
    method(req, ["POST"]);
    assertSameOrigin(req);
    await enforceRateLimit(req, "enquiry", 5, 3600);

    const input = await readJson(req);
    const enquiry = validateEnquiry(input);

    if (input.attachment !== undefined && input.attachment !== null) {
      const upload = await uploadFile(PRIVATE_BUCKET, input.attachment, { privateAttachment: true });
      uploadedPath = upload.path;
      enquiry.attachment_path = upload.path;
    }

    let rows;
    try {
      const response = await supabaseFetch(
        "/rest/v1/service_enquiries?select=id,reference_code,created_at",
        {
          method: "POST",
          serviceRole: true,
          body: JSON.stringify(enquiry),
          extra: {
            "Content-Type": "application/json",
            Prefer: "return=representation",
          },
        },
      );
      rows = response.data;
    } catch (error) {
      if (uploadedPath) {
        try {
          const { deleteUnreferencedFile } = require("../server/uploads.cjs");
          await deleteUnreferencedFile(PRIVATE_BUCKET, uploadedPath);
        } catch {
          console.error("Unable to clean up an unlinked private upload.");
        }
      }
      throw error;
    }

    if (!Array.isArray(rows) || rows.length !== 1) {
      throw new Error("The database did not return the created enquiry.");
    }

    const emailNotification = await notifyAdministrator({
      ...enquiry,
      ...rows[0],
    });
    sendJson(res, 201, {
      reference_code: rows[0].reference_code,
      email_notification: emailNotification,
    });
  } catch (error) {
    handleError(res, error);
  }
};
