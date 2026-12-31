#!/bin/bash
# Renews all peer, orderer, admin and user certs, then restarts the network; run from Fabric_NetworkApp.

echo
echo " ____    _____      _      ____    _____ "
echo "/ ___|  |_   _|    / \    |  _ \  |_   _|"
echo "\___ \    | |     / _ \   | |_) |   | |  "
echo " ___) |   | |    / ___ \  |  _ <    | |  "
echo "|____/    |_|   /_/   \_\ |_| \_\   |_|  "
echo
echo "====== Renewing the certs of peers and orderers ======"
echo

export PATH=${PWD}/../bin:$PATH
export FABRIC_CFG_PATH=$PWD/../config/

displayMsg() {
    msg=$1
    echo "====== ${msg} ====="
}

verifyResult() {
  if [ $1 -eq 0 ]; then
    echo "SUCCESS: $2"
  else
    echo "ERROR: $3"
    exit 1
  fi
  echo
}

# setCA <port> <ca name> <container> <ca dir under organizations/fabric-ca>
setCA() {
  CA_PORT=$1
  CA_NAME=$2
  CA_CONTAINER=$3
  CA_DIR=${PWD}/organizations/fabric-ca/$4
}

# The CA creates a new TLS cert on startup only when the old one is missing
renewCaTlsCert() {
  displayMsg "Renewing the TLS cert of ${CA_CONTAINER}"
  docker exec ${CA_CONTAINER} rm -f /etc/hyperledger/fabric-ca-server/tls-cert.pem && docker restart ${CA_CONTAINER}
  verifyResult $? "Restarted ${CA_CONTAINER}" "Failed to restart ${CA_CONTAINER}, is the network running?"

  local COUNTER=0
  until curl -sf --cacert ${CA_DIR}/tls-cert.pem https://localhost:${CA_PORT}/cainfo > /dev/null; do
    COUNTER=$((COUNTER + 1))
    [ $COUNTER -lt 30 ] || verifyResult 1 "" "${CA_CONTAINER} did not come back!"
    sleep 1
  done
}

# reenroll <id:secret> <msp dir> [extra args]; keys are reused because the channel config pins the orderer keys
reenroll() {
  local ID=$1
  local MSP_DIR=$2
  shift 2
  set -x
  fabric-ca-client reenroll -u https://${ID}@localhost:${CA_PORT} --caname ${CA_NAME} -M ${MSP_DIR} --tls.certfiles ${CA_DIR}/tls-cert.pem --csr.keyrequest.reusekey "$@"
  res=$?
  set +x
  verifyResult $res "Re-enrolled ${ID%%:*} in ${MSP_DIR#${PWD}/}" "Failed to re-enroll ${ID%%:*} in ${MSP_DIR#${PWD}/}!"
}

# renewNode <id:secret> <node dir> <host name>
renewNode() {
  reenroll $1 $2/msp --csr.hosts $3 --csr.hosts localhost
  reenroll $1 $2/tls --enrollment.profile tls --csr.hosts $3 --csr.hosts localhost
  # server.key stays as it is because the key is reused
  cp $2/tls/signcerts/* $2/tls/server.crt
}

renewOrderer() {
  local ORG_DIR=${PWD}/organizations/ordererOrganizations/example.com
  export FABRIC_CA_CLIENT_HOME=${ORG_DIR}

  setCA 9054 ca-orderer ca_orderer ordererOrg
  renewCaTlsCert
  reenroll admin:adminpw ${ORG_DIR}/msp
  for name in orderer orderer2 orderer3; do
    renewNode ${name}:${name}pw ${ORG_DIR}/orderers/${name}.example.com ${name}.example.com
  done
  reenroll ordererAdmin:ordererAdminpw ${ORG_DIR}/users/Admin@example.com/msp
}

renewOrg1() {
  local ORG_DIR=${PWD}/organizations/peerOrganizations/org1.example.com
  export FABRIC_CA_CLIENT_HOME=${ORG_DIR}

  setCA 7054 ca-org1 ca_org1 org1
  renewCaTlsCert
  reenroll admin:adminpw ${ORG_DIR}/msp
  for name in peer0 peer1; do
    renewNode ${name}:${name}pw ${ORG_DIR}/peers/${name}.org1.example.com ${name}.org1.example.com
  done
  reenroll user1:user1pw ${ORG_DIR}/users/User1@org1.example.com/msp
  reenroll org1admin:org1adminpw ${ORG_DIR}/users/Admin@org1.example.com/msp
}

renewOrderer
renewOrg1

echo "Restarting network ..."
${PWD}/scripts/restart_network.sh
verifyResult $? "Network restarted with the new certs" "Failed to restart the network!"

echo
echo "========= Renewed the certs for peers and orderers =========== "
echo "Restart the client app also, so that it loads the new user cert"

echo
echo " _____   _   _   ____   "
echo "| ____| | \ | | |  _ \  "
echo "|  _|   |  \| | | | | | "
echo "| |___  | |\  | | |_| | "
echo "|_____| |_| \_| |____/  "
echo

exit 0
