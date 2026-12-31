"use strict";

import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { submit, evaluate } from "../services/transaction.service.js";
import { requireStrings } from "../utils/validate.js";

const PRODUCT_FIELDS = [
  "productNumber",
  "productManufacturer",
  "productName",
  "productOwnerName",
];

const send = (res, statusCode, data, message) =>
  res.status(statusCode).json(new ApiResponse(statusCode, data, message));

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
  const [productOwnerName] = requireStrings(req.body, ["productOwnerName"]);
  const result = await evaluate("queryProductData", [
    JSON.stringify({ productOwnerName }),
  ]);
  send(res, 200, result, "Product Query Data Fetched Successfully");
});

// requires CouchDB state database to support rich queries
const queryOnProductName = asyncHandler(async (req, res) => {
  const [productName] = requireStrings(req.body, ["productName"]);
  const result = await evaluate("queryProductData", [
    JSON.stringify({ productName }),
  ]);
  send(res, 200, result, "Product Query Data Fetched Successfully");
});

// getHistoryForKey takes a world-state key, not a transaction id
const getTransactionHistory = asyncHandler(async (req, res) => {
  const [productNumber] = requireStrings(req.body, ["productNumber"]);
  const result = await evaluate("getHistoryForKey", [productNumber]);
  send(res, 200, result, "Transaction History Fetched Successfully");
});

export {
  addProduct,
  getProductById,
  deleteProductById,
  updateProductOwner,
  queryOnProductOwner,
  queryOnProductName,
  getTransactionHistory,
};
