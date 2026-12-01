"use strict";

const { requireAdmin } = require("../../server/auth.cjs");
const { AppError } = require("../../server/errors.cjs");
const { assertSameOrigin, handleError, method, readJson, sendJson } = require("../../server/http.cjs");
const { enforceRateLimit } = require("../../server/security.cjs");
const {
  PORTFOLIO_BUCKET,
  PRIVATE_BUCKET,
  deleteUnreferencedFile,
  listFiles,
  publicUrl,
  signedUrl,
  uploadFile,
  validateStoragePath,
} = require("../../server/uploads.cjs");

module.exports = async function handler(req, res) {
  try {
    method(req, ["GET", "POST", "DELETE"]);
    if (req.method !== "GET") {
      assertSameOrigin(req);
    }
    await requireAdmin(req);

    if (req.method === "GET") {
      const bucket = req.query && req.query.bucket;
      const path = req.query && req.query.path;
      if (bucket && path) {
        validateStoragePath(path);
        if (bucket === PRIVATE_BUCKET) {
          sendJson(res, 200, { url: await signedUrl(path, 60), expires_in: 60 });
          return;
        }
        if (bucket === PORTFOLIO_BUCKET) {
          sendJson(res, 200, { url: publicUrl(path) });
          return;
        }
        throw new AppError(400, "INVALID_BUCKET", "The requested storage location is not allowed.");
      }

      const [portfolio, enquiries] = await Promise.all([
        listFiles(PORTFOLIO_BUCKET),
        listFiles(PRIVATE_BUCKET),
      ]);
      sendJson(res, 200, {
        portfolio: (portfolio || []).map((file) => ({
          path: file.name,
          url: publicUrl(file.name),
          created_at: file.created_at || null,
        })),
        private_enquiries: (enquiries || []).map((file) => ({
          path: file.name,
          created_at: file.created_at || null,
        })),
      });
      return;
    }

    await enforceRateLimit(req, "admin_media", 40, 3600);

    if (req.method === "POST") {
      const input = await readJson(req);
      if (input.bucket !== PORTFOLIO_BUCKET) {
        throw new AppError(400, "INVALID_BUCKET", "Only portfolio images can be uploaded here.");
      }
      const uploaded = await uploadFile(PORTFOLIO_BUCKET, input.file);
      sendJson(res, 201, { ...uploaded, url: publicUrl(uploaded.path) });
      return;
    }

    const input = await readJson(req, 12000);
    if (![PORTFOLIO_BUCKET, PRIVATE_BUCKET].includes(input.bucket)) {
      throw new AppError(400, "INVALID_BUCKET", "The requested storage location is not allowed.");
    }
    await deleteUnreferencedFile(input.bucket, input.path);
    sendJson(res, 200, { deleted: true });
  } catch (error) {
    handleError(res, error);
  }
};
