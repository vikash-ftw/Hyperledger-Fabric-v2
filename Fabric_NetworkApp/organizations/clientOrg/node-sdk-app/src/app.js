"use strict";

import express from "express";
import cors from "cors";
import helmet from "helmet";
import fs from "fs";
import swaggerUi from "swagger-ui-express";
import {
  initiateGRPC_Connection,
  close_GRPC_Connection,
  reload_GRPC_Identity,
} from "./utils/gRPCGatewayConnectionHandler.js";
import { ensureUserIdentity, userId } from "./services/userIdentity.service.js";
import { ApiError } from "./utils/ApiError.js";
import productRouter from "./routes/product.routes.js";

const app = express();
const port = process.env.PORT;
// No API auth yet, so default to loopback only
const host = process.env.HOST ?? "127.0.0.1";

app.use(helmet());
app.use(
  cors({
    origin: (process.env.CORS_ORIGIN ?? "").split(",").map((o) => o.trim()).filter(Boolean),
  })
);
app.use(express.json({ limit: "100kb" }));

app.use("/products", productRouter);

// Mount the Swagger UI only when explicitly enabled; it publishes the whole API surface
const docsEnabled = process.env.ENABLE_API_DOCS === "true";
if (docsEnabled) {
  const swaggerFile = new URL("./swagger-output.json", import.meta.url);
  const swaggerDocument = JSON.parse(fs.readFileSync(swaggerFile, "utf8"));
  app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerDocument));
}

app.use((req, res) => {
  res.status(404).json({ statusCode: 404, success: false, message: "Route not found" });
});

app.use((err, req, res, next) => {
  if (err instanceof ApiError) {
    res.status(err.statusCode).json({
      statusCode: err.statusCode,
      success: err.success,
      message: err.message,
    });
    return;
  }
  // body-parser errors (bad JSON, oversized body) carry their own 4xx status
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) console.error(err);
  res.status(status).json({
    statusCode: status,
    success: false,
    message: status === 500 ? "Internal server error" : "Invalid request",
  });
});

const CERT_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

const checkUserCert = async () => {
  try {
    await ensureUserIdentity(userId);
    await reload_GRPC_Identity();
  } catch (error) {
    console.error(`User certificate check failed: ${error.message}`);
  }
};

let server;

const shutdown = async (signal) => {
  console.log(`${signal} received, shutting down...`);
  // lets requests in progress finish; a second signal stops the app at once
  if (server) await new Promise((resolve) => server.close(resolve));
  await close_GRPC_Connection();
  process.exit(0);
};
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);

const startServer = async () => {
  try {
    await ensureUserIdentity(userId);
    await initiateGRPC_Connection();
    console.log("** gRPC Gateway instance created successfully **");
    server = app.listen(port, host, () => {
      console.log(`Server is listening at ${host}:${port}`);
      if (docsEnabled) console.log("Swagger docs available at '/api-docs'");
    });
    server.on("error", (error) => {
      console.error(`Server Error: ${error.message}`);
      process.exit(1);
    });
    setInterval(checkUserCert, CERT_CHECK_INTERVAL_MS);
  } catch (error) {
    console.error(`Server Error: ${error.message}`);
    process.exit(1);
  }
};

startServer();
