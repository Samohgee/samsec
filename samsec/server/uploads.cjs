"use strict";

const { randomUUID } = require("node:crypto");
const { AppError } = require("./errors.cjs");
const { getServiceRoleKey, getSupabaseConfig } = require("./config.cjs");
const { supabaseFetch } = require("./supabase.cjs");

const PORTFOLIO_BUCKET = "portfolio-public";
const PRIVATE_BUCKET = "enquiry-private";
const MAX_FILE_BYTES = 3 * 1024 * 1024;
const FILE_TYPES = {
  ".jpg": { mime: "image/jpeg", signature: (buffer) => buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff },
  ".jpeg": { mime: "image/jpeg", signature: (buffer) => buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff },
  ".png": { mime: "image/png", signature: (buffer) => buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) },
  ".webp": { mime: "image/webp", signature: (buffer) => buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP" },
  ".pdf": { mime: "application/pdf", signature: (buffer) => buffer.toString("ascii", 0, 5) === "%PDF-" },
};

function decodeUpload(file, { privateAttachment = false } = {}) {
  if (!file || typeof file !== "object" || Array.isArray(file)) {
    throw new AppError(400, "INVALID_FILE", "Choose a valid file.");
  }
  if (
    typeof file.name !== "string" ||
    file.name.length > 255 ||
    /[\u0000-\u001f\u007f]/.test(file.name) ||
    typeof file.type !== "string" ||
    typeof file.data !== "string" ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(file.data)
  ) {
    throw new AppError(400, "INVALID_FILE", "Choose a valid file.");
  }

  const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
  const type = FILE_TYPES[extension];
  if (!type || type.mime !== file.type || (extension === ".pdf" && !privateAttachment)) {
    throw new AppError(400, "INVALID_FILE_TYPE", "Use a supported file type.");
  }

  const buffer = Buffer.from(file.data, "base64");
  if (
    buffer.length === 0 ||
    buffer.length > MAX_FILE_BYTES ||
    buffer.toString("base64") !== file.data ||
    !type.signature(buffer)
  ) {
    throw new AppError(400, "INVALID_FILE_CONTENT", "The file content or size is invalid.");
  }

  return {
    buffer,
    extension,
    mime: type.mime,
    path: `${randomUUID()}${extension}`,
  };
}

function validateStoragePath(path) {
  if (typeof path !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:png|jpe?g|webp|pdf)$/i.test(path)) {
    throw new AppError(400, "INVALID_FILE_PATH", "The file reference is invalid.");
  }
  return path;
}

async function storageFetch(bucket, path, options = {}) {
  const { url } = getSupabaseConfig();
  const key = getServiceRoleKey();
  const safePath = path ? `/${path.split("/").map(encodeURIComponent).join("/")}` : "";
  const response = await fetch(`${url}/storage/v1${options.endpoint || "/object"}/${bucket}${safePath}`, {
    method: options.method || "GET",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      ...(options.headers || {}),
    },
    body: options.body,
    cache: "no-store",
  });

  const text = await response.text();
  if (!response.ok) {
    console.error("Supabase Storage request failed:", response.status);
    if (response.status === 404) {
      throw new AppError(404, "FILE_NOT_FOUND", "The requested file was not found.");
    }
    if (response.status === 409) {
      throw new AppError(409, "FILE_ALREADY_EXISTS", "The file could not be uploaded.");
    }
    throw new AppError(502, "STORAGE_REQUEST_FAILED", "The file request could not be completed.");
  }

  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function uploadFile(bucket, file, { privateAttachment = false } = {}) {
  if (bucket !== PORTFOLIO_BUCKET && !(privateAttachment && bucket === PRIVATE_BUCKET)) {
    throw new AppError(400, "INVALID_BUCKET", "The requested storage location is not allowed.");
  }
  const decoded = decodeUpload(file, { privateAttachment });
  await storageFetch(bucket, decoded.path, {
    method: "POST",
    headers: {
      "Content-Type": decoded.mime,
      "Cache-Control": privateAttachment ? "no-store" : "max-age=3600",
      "x-upsert": "false",
    },
    body: decoded.buffer,
  });
  return { path: decoded.path, mime: decoded.mime, size: decoded.buffer.length };
}

async function removeFile(bucket, path) {
  if (bucket !== PORTFOLIO_BUCKET && bucket !== PRIVATE_BUCKET) {
    throw new AppError(400, "INVALID_BUCKET", "The requested storage location is not allowed.");
  }
  validateStoragePath(path);
  const { data: referenced } = await supabaseFetch("/rest/v1/rpc/is_storage_path_referenced", {
    method: "POST",
    serviceRole: true,
    body: JSON.stringify({ p_path: path }),
    extra: { "Content-Type": "application/json" },
  });
  if (referenced === true) {
    throw new AppError(409, "FILE_IN_USE", "This file is still used by a published or retained record.");
  }
  await storageFetch(bucket, path, { method: "DELETE" });
}

async function listFiles(bucket) {
  if (bucket !== PORTFOLIO_BUCKET && bucket !== PRIVATE_BUCKET) {
    throw new AppError(400, "INVALID_BUCKET", "The requested storage location is not allowed.");
  }
  return storageFetch(bucket, "", {
    endpoint: "/object/list",
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prefix: "",
      limit: 100,
      offset: 0,
      sortBy: { column: "created_at", order: "desc" },
    }),
  });
}

async function signedUrl(path, expiresIn = 60) {
  validateStoragePath(path);
  const result = await storageFetch(PRIVATE_BUCKET, path, {
    endpoint: "/object/sign",
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ expiresIn }),
  });
  if (!result || typeof result.signedURL !== "string") {
    throw new AppError(502, "SIGNED_URL_FAILED", "A temporary file link could not be created.");
  }
  const { url } = getSupabaseConfig();
  return `${url}/storage/v1${result.signedURL}`;
}

function publicUrl(path) {
  if (!path) {
    return null;
  }
  validateStoragePath(path);
  const { url } = getSupabaseConfig();
  return `${url}/storage/v1/object/public/${PORTFOLIO_BUCKET}/${encodeURIComponent(path)}`;
}

async function deleteUnreferencedFile(bucket, path) {
  return removeFile(bucket, path);
}

module.exports = {
  MAX_FILE_BYTES,
  PORTFOLIO_BUCKET,
  PRIVATE_BUCKET,
  decodeUpload,
  deleteUnreferencedFile,
  listFiles,
  publicUrl,
  signedUrl,
  uploadFile,
  validateStoragePath,
};
