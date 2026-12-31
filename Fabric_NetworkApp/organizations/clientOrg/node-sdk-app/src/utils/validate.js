"use strict";

import { ApiError } from "./ApiError.js";

// Rejects non-strings so objects like {"$gt": ""} never reach a CouchDB selector
const requireStrings = (obj, fields, maxLen = 256) =>
  fields.map((field) => {
    const value = obj?.[field];
    if (typeof value !== "string" || value.trim() === "" || value.length > maxLen) {
      throw new ApiError(400, `Invalid '${field}' parameter!`);
    }
    return value.trim();
  });

export { requireStrings };
