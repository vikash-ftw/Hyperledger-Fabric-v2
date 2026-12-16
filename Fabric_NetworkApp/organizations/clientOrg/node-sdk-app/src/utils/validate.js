"use strict";

import { ApiError } from "./ApiError.js";

const MAX_PAGE_SIZE = 100;
const MAX_ATTRIBUTES = 10;

// Rejects non-strings so objects like {"$gt": ""} never reach a CouchDB selector
const requireStrings = (obj, fields, maxLen = 256) =>
  fields.map((field) => {
    const value = obj?.[field];
    if (typeof value !== "string" || value.trim() === "" || value.length > maxLen) {
      throw new ApiError(400, `Invalid '${field}' parameter!`);
    }
    return value.trim();
  });

// An empty key means that side of the range is unbounded
const requireRangeKeys = (obj, fields) =>
  fields.map((field) => (obj?.[field] === "" ? "" : requireStrings(obj, [field])[0]));

const parsePageSize = (value) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > MAX_PAGE_SIZE) {
    throw new ApiError(400, `Invalid 'pageSize' parameter! (1-${MAX_PAGE_SIZE})`);
  }
  return n;
};

const requireBookmark = (value) => {
  if (typeof value !== "string" || value.length > 1024) {
    throw new ApiError(400, "Invalid 'bookmark' parameter!");
  }
  return value;
};

const requireStringArray = (value, field) => {
  if (
    !Array.isArray(value) ||
    value.length > MAX_ATTRIBUTES ||
    !value.every((v) => typeof v === "string" && v.trim() !== "" && v.length <= 256)
  ) {
    throw new ApiError(400, `Invalid '${field}' parameter!`);
  }
  return value;
};

export { requireStrings, requireRangeKeys, parsePageSize, requireBookmark, requireStringArray };
