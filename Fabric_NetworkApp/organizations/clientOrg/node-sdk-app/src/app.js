"use strict";

import express from "express";
import cors from "cors";

const app = express();
const port = process.env.PORT;

app.use(
  cors({
    origin: process.env.CORS_ORIGIN, // to manage req origin source ex- origin: 'http://example.com'
    credentials: true, // allow cookies on cross-origin requests
  })
);

app.use(express.json());

// import new gRPC connection
import {
  initiateGRPC_Connection,
  close_GRPC_Connection,
  reload_GRPC_Identity,
} from "./utils/gRPCGatewayConnectionHandler.js";
import { ensureUserIdentity } from "./services/userIdentity.service.js";

const userId = process.env.ORG_USER_ID;
const CERT_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

const checkUserCert = async () => {
  try {
    await ensureUserIdentity(userId);
    await reload_GRPC_Identity();
  } catch (error) {
    console.error(`User certificate check failed: ${error.message}`);
  }
};

const startServer = async () => {
  try {
    await ensureUserIdentity(userId);
    console.log("Fetching gRPC Gateway instance ...");
    const instance = await initiateGRPC_Connection();
    console.log("gRPC instance connection in app: " + instance);
    console.log("** gRPC Gateway instance created successfully **");
    app.listen(port, () => {
      console.log(`Server is listening at port- ${port}`);
    });
    setInterval(checkUserCert, CERT_CHECK_INTERVAL_MS);
  } catch (error) {
    console.log(`Server Error: ${error}`);
  }
};

// import routes
import productRouter from "./routes/product.routes.js";

app.use("/products", productRouter);

startServer();
