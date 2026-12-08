"use strict";

import express from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import swaggerUi from 'swagger-ui-express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(helmet());
app.use(express.json({ limit: "100kb" }));

const port = process.env.PORT;
// No API auth yet, so default to loopback only
const host = process.env.HOST ?? "127.0.0.1";

app.use(
  cors({
    origin: (process.env.CORS_ORIGIN ?? "").split(",").map((o) => o.trim()).filter(Boolean),
  })
);

app.use(rateLimit({ windowMs: 60_000, limit: 100, standardHeaders: true, legacyHeaders: false }));

const WRITE_PATHS = new Set(["/addProduct", "/addProductCompositeKey"]);
const writeLimiter = rateLimit({
  windowMs: 60_000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => !(WRITE_PATHS.has(req.path) || ["DELETE", "PATCH"].includes(req.method)),
});

const org = process.env.ORG_MSP;
const userId = process.env.ORG_USER_ID;
const allowOffchain = (process.env.ALLOW_OFFCHAIN_SYNC ?? "false").toLowerCase() === "true";

import { registerUser } from "./services/userRegister.service.js";
import {
  initiateConnection,
  closeConnection,
} from "./utils/connectionHandler.js";
import { closeMongoDBConnection } from "./utils/mongodbutil.js";

// import utility functions for OffChain Sync Purpose
import { initiateNextBlockDocument, handleTxnBlockEvent } from "./utils/offChainTxnBlockHandler.js";

let server;

const shutdown = async (signal) => {
  console.log(`${signal} received, shutting down...`);
  server?.close();
  await closeConnection().catch((error) => console.error(error));
  await closeMongoDBConnection().catch((error) => console.error(error));
  process.exit(0);
};
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);

const startServer = async () => {
  try {
    console.log("Registering user if not registered");
    await registerUser({ OrgMSP: org, userId: userId });
    console.log(`User '${userId}' is enrolled`);

    console.log("Checking Gateway Connection...");
    const instance = await initiateConnection();
    console.log("** Gateway Connection Established **");

    console.log(`***---- Allow OffChain Data Sync: ${allowOffchain} ----***`);
    if (allowOffchain) {
      await initiateNextBlockDocument();
    }

    server = app.listen(port, host, () => {
      console.log(`Server is listening at ${host}:${port}`);
      if (docsEnabled) console.log(`Swagger docs available at '/api-docs'`);
    });

    // for Offchain attaching block listener on channel network
    if (allowOffchain) {
      const network = await instance.getNetwork(process.env.CHANNEL_NAME);
      await handleTxnBlockEvent(network);
    }
  } catch (error) {
    console.error(`Server startup failed:`, error);
    process.exit(1);
  }
};

// import routes
import productRouter from "./routes/product.routes.js";

// Mount application routes
app.use("/products", writeLimiter, productRouter);

// Mount the Swagger UI only when explicitly enabled; it publishes the whole API surface
const docsEnabled = process.env.ENABLE_API_DOCS === "true";
if (docsEnabled) {
  const swaggerFilePath = path.join(__dirname, 'swagger-output.json');
  const swaggerDocument = JSON.parse(fs.readFileSync(swaggerFilePath, 'utf8'));
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));
}

app.use((req, res) => {
  res.status(404).json({ statusCode: 404, success: false, message: "Route not found" });
});

// middleware to handle errors
import { ApiError } from "./utils/ApiError.js";
app.use((err, req, res, next) => {
  if (err instanceof ApiError) {
    res.status(err.statusCode).json({
      statusCode: err.statusCode,
      success: err.success,
      message: err.message,
    });
  } else {
    // body-parser errors (bad JSON, oversized body) carry their own 4xx status
    const status = err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) console.error(err);
    res.status(status).json({
      statusCode: status,
      success: false,
      message: status === 500 ? "Internal server error" : "Invalid request",
    });
  }
});

startServer();
