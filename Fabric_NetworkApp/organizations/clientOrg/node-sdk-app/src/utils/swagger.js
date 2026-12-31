"use strict";

import swaggerAutogen from 'swagger-autogen';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename); 

const autogen = swaggerAutogen({ openapi: '3.0.0' });

const doc = {
  info: {
    title: 'Fabric Blockchain Application API',
    description: 'API documentation for the Fabric Gateway backend application',
    version: '1.0',
  },
  host: `localhost:${process.env.PORT}`,
  schemes: ['http'],
};

// Step up one directory to 'src/' and generate the file there
const outputFile = path.join(__dirname, '..', 'swagger-output.json');

// Step up one directory to 'src/', then look for app.js
const endpointsFiles = [path.join(__dirname, '..', 'app.js')];

// swagger-autogen cannot see the fields read by validate.js, so the example bodies are listed here
const product = {
  productNumber: "P-001",
  productManufacturer: "INTEL",
  productName: "intel-i5",
  productOwnerName: "Alan",
};
const requestBodies = {
  "post /products/addProduct": product,
  "post /products/getProduct": { productNumber: "P-001" },
  "patch /products/{productNumber}": { oldOwnerName: "Alan", newOwnerName: "Bob" },
  "post /products/queryByProductOwner": { productOwnerName: "Alan" },
  "post /products/queryByProductName": { productName: "intel-i5" },
  "post /products/queryByProductOwnerWithPagination": { productOwnerName: "Alan", pageSize: 10, bookmark: "" },
  "post /products/getTxnHistory": { productNumber: "P-001" },
  "post /products/addProductCompositeKey": product,
  "post /products/queryByPartialCompositeKey": { keyName: "ProductOwnership", attributes: ["P-001"] },
  "post /products/queryProductByKeyRange": { startKey: "P-001", endKey: "P-100" },
  "post /products/queryProductByKeyRangeWithPagination": { startKey: "", endKey: "", pageSize: 10, bookmark: "" },
};

const { data } = await autogen(outputFile, endpointsFiles, doc);
for (const [endpoint, example] of Object.entries(requestBodies)) {
  const [method, route] = endpoint.split(" ");
  data.paths[route][method].requestBody = {
    required: true,
    content: { "application/json": { example } },
  };
}
fs.writeFileSync(outputFile, JSON.stringify(data, null, 2));
