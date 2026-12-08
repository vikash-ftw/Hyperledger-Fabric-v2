"use strict";

import { randomUUID } from "crypto";
import { initiateConnection, closeConnection } from "../utils/connectionHandler.js";
import { createCommitListener } from "../utils/commitListener.js";
import { ApiError } from "../utils/ApiError.js";

const CLIENT_ERROR_MARKERS = [
  "already exist!",
  "does not exist!",
  "not matching",
  "not authorized",
  "Invalid selector",
  "Result set exceeds",
  "not a valid",
];

// fabric-network 2.2 never reconnects peer clients after an outage, so a dead gateway must be replaced
const CONNECTION_ERROR = /is not connected|UNAVAILABLE|No connection established|status=grpc|DiscoveryService/i;

const resetGatewayIfDisconnected = async (error) => {
  if (CONNECTION_ERROR.test(error?.message ?? "")) {
    console.warn("-- Peer connection lost; gateway will be recreated on next request --");
    await closeConnection().catch(() => {});
  }
};

const getContract = async () => {
  const gateway = await initiateConnection();
  const network = await gateway.getNetwork(process.env.CHANNEL_NAME);
  return { network, contract: network.getContract(process.env.CHAINCODE_NAME) };
};

const submit = async (fnName, args) => {
  let network;
  let listener;
  try {
    let contract;
    ({ network, contract } = await getContract());
    const transaction = contract.createTransaction(fnName);
    const txId = transaction.getTransactionId();
    console.log(`-- Submitting ${fnName} | DLT Txn Id - ${txId} --`);

    // listening on one endorsing peer only, purely for commit logging
    const peers = network.getChannel().getEndorsers(process.env.ORG_MSP);
    listener = createCommitListener(txId);
    await network.addCommitListener(listener, peers.slice(0, 1), txId);

    const result = await transaction.submit(...args);
    console.log(`** ${fnName} Committed | DLT Txn Id - ${txId} **`);
    return { txId, result };
  } catch (error) {
    await resetGatewayIfDisconnected(error);
    throw toApiError(error);
  } finally {
    if (network && listener) network.removeCommitListener(listener);
  }
};

const evaluate = async (fnName, args) => {
  try {
    const { contract } = await getContract();
    const result = await contract.evaluateTransaction(fnName, ...args);
    return JSON.parse(result.toString());
  } catch (error) {
    await resetGatewayIfDisconnected(error);
    throw toApiError(error);
  }
};

// Fabric errors carry peer hosts, MSP ids and stack traces; only known chaincode messages go back to the client
const toApiError = (error) => {
  const message = extractMessage(error?.message ?? "");
  if (CLIENT_ERROR_MARKERS.some((marker) => message.includes(marker))) {
    return new ApiError(400, message);
  }
  const ref = randomUUID();
  console.error(`!! [ref ${ref}] Transaction failure:`, error);
  return new ApiError(500, `Internal error (ref ${ref})`);
};

// Submit errors end in "...message=<text>", evaluate errors in "...failure: Error: <text>"
function extractMessage(errorString) {
  const messageKey = "message=";
  const messageStart = errorString.indexOf(messageKey);
  if (messageStart === -1) {
    const lastError = errorString.lastIndexOf("Error: ");
    return lastError === -1 ? errorString : errorString.slice(lastError + 7).trim();
  }
  const startIndex = messageStart + messageKey.length;
  const endIndex = errorString.indexOf("\n", startIndex);
  return (endIndex === -1
    ? errorString.slice(startIndex)
    : errorString.slice(startIndex, endIndex)
  ).trim();
}

export { submit, evaluate };
