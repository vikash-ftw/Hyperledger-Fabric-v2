"use strict";

import { randomUUID } from "crypto";
import { StatusCode } from "@hyperledger/fabric-gateway";
import { initiateGRPC_Connection } from "../utils/gRPCGatewayConnectionHandler.js";
import { ApiError } from "../utils/ApiError.js";

const CLIENT_ERROR_MARKERS = [
  "already exist!",
  "does not exist!",
  "not matching",
  "not authorized",
  "Invalid selector",
  "Result set exceeds",
  "History exceeds",
  "not a valid",
];

const getContract = async () => {
  const gateway = await initiateGRPC_Connection();
  return gateway.getNetwork(process.env.CHANNEL_NAME).getContract(process.env.CHAINCODE_NAME);
};

const submit = async (fnName, args) => {
  try {
    const contract = await getContract();
    const proposal = contract.newProposal(fnName, { arguments: args });
    const txId = proposal.getTransactionId();
    console.log(`-- Submitting ${fnName} | DLT Txn Id - ${txId} --`);

    const transaction = await proposal.endorse();
    const commit = await transaction.submit();
    const status = await commit.getStatus();
    if (status.code === StatusCode.MVCC_READ_CONFLICT) {
      throw new ApiError(409, "The record was changed by another request at the same time, please try again");
    }
    if (!status.successful) {
      throw new Error(`Transaction ${txId} failed to commit with status code ${status.code}`);
    }
    console.log(`** ${fnName} Committed in block ${status.blockNumber} | DLT Txn Id - ${txId} **`);
    return { txId };
  } catch (error) {
    throw toApiError(error);
  }
};

const evaluate = async (fnName, args) => {
  try {
    const contract = await getContract();
    const result = await contract.evaluateTransaction(fnName, ...args);
    return JSON.parse(Buffer.from(result).toString("utf8"));
  } catch (error) {
    throw toApiError(error);
  }
};

// Fabric errors carry peer hosts, MSP ids and stack traces; only known chaincode messages go back to the client
const toApiError = (error) => {
  if (error instanceof ApiError) return error;

  const message = extractChaincodeMessage(error);
  if (CLIENT_ERROR_MARKERS.some((marker) => message.includes(marker))) {
    return new ApiError(400, message);
  }
  if (message.includes("require CouchDB")) {
    return new ApiError(501, message);
  }
  const ref = randomUUID();
  console.error(`!! [ref ${ref}] Transaction failure:`, error);
  return new ApiError(500, `Internal error (ref ${ref})`);
};

// Peers report chaincode errors as "chaincode response 500, <text>"; details is empty when no peer was reached
const extractChaincodeMessage = (error) => {
  for (const { message } of error?.details ?? []) {
    const match = message.match(/chaincode response \d+, (.*)/s);
    if (match) return match[1];
  }
  return "";
};

export { submit, evaluate };
