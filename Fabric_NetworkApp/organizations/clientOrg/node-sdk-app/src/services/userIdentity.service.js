"use strict";

import { execFile } from "child_process";
import { X509Certificate, randomBytes } from "crypto";
import * as fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { promisify } from "util";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DAY_MS = 24 * 60 * 60 * 1000;
const networkAppPath = path.resolve(__dirname, "../../../../..");
const identityPath = path.resolve(__dirname, "../../identity");

const userId = process.env.ORG_USER_ID || "fabricUser";
const caClientBin =
  process.env.FABRIC_CA_CLIENT_BIN || path.resolve(networkAppPath, "../bin/fabric-ca-client");
const caEndpoint = process.env.CA_ENDPOINT || "localhost:7054";
const caName = process.env.CA_NAME || "ca-org1";
const caCertPath =
  process.env.CA_CERT_PATH || path.resolve(networkAppPath, "organizations/fabric-ca/org1/ca-cert.pem");
const affiliation = "org1.department1";
const renewBeforeMs = Number(process.env.CERT_RENEW_BEFORE_DAYS || 30) * DAY_MS;

const userMspPath = (userId) => path.join(identityPath, userId, "msp");
const userCertPath = (userId) => path.join(userMspPath(userId), "signcerts/cert.pem");

// Secrets go through env variables so that they do not show up in the process list
const runCaClient = async (args, { id, secret, env } = {}) => {
  const credentials = id ? `${encodeURIComponent(id)}:${encodeURIComponent(secret)}@` : "";
  try {
    await promisify(execFile)(caClientBin, args, {
      timeout: 30000,
      env: {
        FABRIC_CA_CLIENT_HOME: identityPath,
        FABRIC_CA_CLIENT_URL: `https://${credentials}${caEndpoint}`,
        FABRIC_CA_CLIENT_CANAME: caName,
        FABRIC_CA_CLIENT_TLS_CERTFILES: caCertPath,
        ...env,
      },
    });
  } catch (error) {
    if (error.code === "ENOENT") {
      throw new Error(
        `fabric-ca-client not found at ${caClientBin}; run loadFabricDependencies.sh or set FABRIC_CA_CLIENT_BIN`
      );
    }
    // error.message holds the full command line, so only the CA client's own error is passed on
    const reason = error.stderr?.match(/^Error: .*$/m)?.[0] ?? `exit code ${error.code}`;
    throw new Error(`fabric-ca-client ${args[0]} failed: ${reason}`);
  }
};

const registerUser = async (userId, secret, adminMspPath) => {
  await runCaClient(["enroll", "-M", adminMspPath], {
    id: process.env.CA_ADMIN_USERID,
    secret: process.env.CA_ADMIN_USER_PASSWORD,
  });
  try {
    await runCaClient(
      ["register", "-M", adminMspPath, "--id.name", userId, "--id.type", "client", "--id.affiliation", affiliation],
      { env: { FABRIC_CA_CLIENT_ID_SECRET: secret } }
    );
  } catch (error) {
    if (!error.message.includes("is already registered")) throw error;
    // The local key is lost and the old secret was never stored, so set a new one
    await runCaClient(["identity", "modify", userId, "--secret", secret, "-M", adminMspPath]);
  }
};

const enrollUser = async (userId) => {
  await fs.mkdir(identityPath, { recursive: true, mode: 0o700 });
  const tempPath = await fs.mkdtemp(path.join(identityPath, ".enroll-"));
  try {
    const secret = randomBytes(24).toString("hex");
    await registerUser(userId, secret, path.join(tempPath, "admin"));
    await runCaClient(["enroll", "-M", path.join(tempPath, "user/msp")], { id: userId, secret });

    const userPath = path.join(identityPath, userId);
    await fs.rm(userPath, { recursive: true, force: true });
    await fs.rename(path.join(tempPath, "user"), userPath);
  } finally {
    await fs.rm(tempPath, { recursive: true, force: true });
  }
};

const readUserCert = async (userId) => {
  try {
    return new X509Certificate(await fs.readFile(userCertPath(userId)));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
};

const ensureUserIdentity = async (userId) => {
  const cert = await readUserCert(userId);
  const caCert = new X509Certificate(await fs.readFile(caCertPath));

  // A certificate of another CA is left over from a network that was removed
  if (!cert || !cert.verify(caCert.publicKey)) {
    console.log(`Enrolling user '${userId}' ...`);
    await enrollUser(userId);
    console.log(`User '${userId}' is enrolled`);
    return;
  }

  const expiresAt = Date.parse(cert.validTo);
  if (expiresAt - Date.now() > renewBeforeMs) return;

  console.log(`Certificate of user '${userId}' expires on ${cert.validTo}, renewing ...`);
  try {
    await runCaClient(["reenroll", "-M", userMspPath(userId), "--csr.keyrequest.reusekey"]);
  } catch (error) {
    if (expiresAt <= Date.now()) throw error;
    console.error(`Renewal failed, the current certificate still works: ${error.message}`);
    return;
  }
  console.log(`Certificate of user '${userId}' is renewed`);
};

export { ensureUserIdentity, userMspPath, userId };
