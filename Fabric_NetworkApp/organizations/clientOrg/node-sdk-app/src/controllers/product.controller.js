"use strict";

import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { submit, evaluate } from "../services/transaction.service.js";
import {
  requireStrings,
  requireRangeKeys,
  parsePageSize,
  requireBookmark,
  requireStringArray,
} from "../utils/validate.js";

const PRODUCT_FIELDS = [
  "productNumber",
  "productManufacturer",
  "productName",
  "productOwnerName",
];

const send = (res, statusCode, data, message) =>
  res.status(statusCode).json(new ApiResponse(statusCode, data, message));

const requireCouchDB = () => {
  if (process.env.STATE_DATABASE?.toLowerCase() === "leveldb") {
    throw new ApiError(501, "Rich queries are unavailable on LevelDB state database");
  }
};

const addProduct = asyncHandler(async (req, res) => {
  const payload = requireStrings(req.body, PRODUCT_FIELDS);
  const { txId } = await submit("addProductData", payload);
  send(res, 201, { DLT_txnId: txId }, "Product Added Successfully");
});

const getProductById = asyncHandler(async (req, res) => {
  const [productNumber] = requireStrings(req.body, ["productNumber"]);
  const result = await evaluate("getProductData", [productNumber]);
  send(res, 200, result, "Product Fetched Successfully");
});

const deleteProductById = asyncHandler(async (req, res) => {
  const [productNumber] = requireStrings(req.params, ["productNumber"]);
  const { txId } = await submit("deleteProduct", [productNumber]);
  send(res, 200, { DLT_txnId: txId }, "Product Deleted Successfully");
});

const updateProductOwner = asyncHandler(async (req, res) => {
  const [productNumber] = requireStrings(req.params, ["productNumber"]);
  const [oldOwnerName, newOwnerName] = requireStrings(req.body, [
    "oldOwnerName",
    "newOwnerName",
  ]);
  const { txId } = await submit("updateProductOwner", [
    productNumber,
    oldOwnerName,
    newOwnerName,
  ]);
  send(res, 200, { DLT_txnId: txId }, "Product's Owner Updated Successfully");
});

// requires CouchDB state database to support rich queries
const queryOnProductOwner = asyncHandler(async (req, res) => {
  requireCouchDB();
  const [productOwnerName] = requireStrings(req.body, ["productOwnerName"]);
  const result = await evaluate("queryProductData", [
    JSON.stringify({ productOwnerName }),
  ]);
  send(res, 200, result, "Product Query Data Fetched Successfully");
});

// requires CouchDB state database to support rich queries
const queryOnProductName = asyncHandler(async (req, res) => {
  requireCouchDB();
  const [productName] = requireStrings(req.body, ["productName"]);
  const result = await evaluate("queryProductData", [
    JSON.stringify({ productName }),
  ]);
  send(res, 200, result, "Product Query Data Fetched Successfully");
});

// requires CouchDB state database to support rich queries
const queryOnProductOwnerWithPagination = asyncHandler(async (req, res) => {
  requireCouchDB();
  const [productOwnerName] = requireStrings(req.body, ["productOwnerName"]);
  const pageSize = parsePageSize(req.body?.pageSize);
  const bookmark = requireBookmark(req.body?.bookmark);
  const result = await evaluate("queryProductDataByPagination", [
    JSON.stringify({ productOwnerName }),
    String(pageSize),
    bookmark,
  ]);
  send(res, 200, result, "Product Paginated Query Data Fetched Successfully");
});

// getHistoryForKey takes a world-state key, not a transaction id
const getTransactionHistory = asyncHandler(async (req, res) => {
  const [productNumber] = requireStrings(req.body, ["productNumber"]);
  const result = await evaluate("getHistoryForKey", [productNumber]);
  send(res, 200, result, "Transaction History Fetched Successfully");
});

const addProductWithCompositeKey = asyncHandler(async (req, res) => {
  const payload = requireStrings(req.body, PRODUCT_FIELDS);
  const { txId } = await submit("addProductDataWithCompositeKey", payload);
  send(res, 201, { DLT_txnId: txId }, "Product with Composite Key Added Successfully");
});

const queryOnProductWithPartialCompositeKey = asyncHandler(async (req, res) => {
  const [keyName] = requireStrings(req.body, ["keyName"]);
  const attributes = requireStringArray(req.body?.attributes, "attributes");
  const result = await evaluate("getProductDataByPartialCompositeKey", [
    keyName,
    JSON.stringify(attributes),
  ]);
  send(res, 200, result, "Product Query Data on Partial Composite Key is Fetched Successfully");
});

const queryOnProductByKeyRange = asyncHandler(async (req, res) => {
  const [startKey, endKey] = requireStrings(req.body, ["startKey", "endKey"]);
  const result = await evaluate("getProductDataByRange", [startKey, endKey]);
  send(res, 200, result, "Product Query Data on Key Range is Fetched Successfully");
});

const queryOnProductByKeyRangeWithPagination = asyncHandler(async (req, res) => {
  const [startKey, endKey] = requireRangeKeys(req.body, ["startKey", "endKey"]);
  const pageSize = parsePageSize(req.body?.pageSize);
  const bookmark = requireBookmark(req.body?.bookmark);
  const result = await evaluate("getProductDataByRangeWithPagination", [
    startKey,
    endKey,
    String(pageSize),
    bookmark,
  ]);
  send(res, 200, result, "Product Paginated Query Data on Key Range is Fetched Successfully");
});

export {
  addProduct,
  getProductById,
  deleteProductById,
  updateProductOwner,
  queryOnProductOwner,
  queryOnProductName,
  queryOnProductOwnerWithPagination,
  getTransactionHistory,
  addProductWithCompositeKey,
  queryOnProductWithPartialCompositeKey,
  queryOnProductByKeyRange,
  queryOnProductByKeyRangeWithPagination,
};
