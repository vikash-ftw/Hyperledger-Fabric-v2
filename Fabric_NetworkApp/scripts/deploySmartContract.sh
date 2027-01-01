#!/bin/bash
# deploy smart contract

# Default values for channelname and version
CHANNEL_NAME="${1:-mychannel}"
VERSION="${2:-1}"
# Set the default value of SKIP_PKG_INSTALL as 0 if no third argument is provided
SKIP_PKG_INSTALL="${3:-0}"

# Validate the SKIP_PKG_INSTALL variable to ensure it's either 0 or 1
if [[ "$SKIP_PKG_INSTALL" != "0" && "$SKIP_PKG_INSTALL" != "1" ]]; then
  echo "Invalid value for 3rd positional arg i.e SKIP_PKG_INSTALL: $SKIP_PKG_INSTALL"
  echo "Please provide 0 or 1."
  exit 1
fi

MAX_RETRY="3"
VERBOSE="false"

source "${PWD}/scripts/chaincode_env.sh"
selectChaincode "$(configuredLanguage)"

echo
echo " ____    _____      _      ____    _____ "
echo "/ ___|  |_   _|    / \    |  _ \  |_   _|"
echo "\___ \    | |     / _ \   | |_) |   | |  "
echo " ___) |   | |    / ___ \  |  _ <    | |  "
echo "|____/    |_|   /_/   \_\ |_| \_\   |_|  "
echo
echo "Deploy Fabric SmartContract on Channel - $CHANNEL_NAME"
echo
echo "Chaincode Name - $CHAINCODE_NAME with version - $VERSION"
echo

# Adding fabric bin to path
export PATH=${PWD}/../bin:$PATH
# Adding fabric config 
export FABRIC_CFG_PATH=$PWD/../config/

export CORE_PEER_TLS_ENABLED=true
export ORDERER_CA=${PWD}/organizations/ordererOrganizations/example.com/orderers/orderer.example.com/msp/tlscacerts/tlsca.example.com-cert.pem

# Org related Global varibles that will be set in setGlobalVars() method
export CORE_PEER_LOCALMSPID=""
export CORE_PEER_TLS_ROOTCERT_FILE=""
export CORE_PEER_MSPCONFIGPATH=""
export CORE_PEER_ADDRESS=""

# Define an array of organization names
# ORG_NAMES=("Org1" "Org2" "Org3")
ORG_NAMES=("Org1")
TOTAL_PEERS_PER_ORG=2
ORG1_PEERS_PORTS=(7051 8051)

# Org1 Peers
PEER0_ORG1_CA=${PWD}/organizations/peerOrganizations/org1.example.com/peers/peer0.org1.example.com/tls/ca.crt
PEER1_ORG1_CA=${PWD}/organizations/peerOrganizations/org1.example.com/peers/peer1.org1.example.com/tls/ca.crt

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

setGlobalVarsForOrg1() {
  export CORE_PEER_LOCALMSPID="Org1MSP"
  export CORE_PEER_MSPCONFIGPATH=${PWD}/organizations/peerOrganizations/org1.example.com/users/Admin@org1.example.com/msp
  # using peer0 of Org1
  export CORE_PEER_TLS_ROOTCERT_FILE=$PEER0_ORG1_CA
  export CORE_PEER_ADDRESS=localhost:${ORG1_PEERS_PORTS[0]}
}

# The package only holds the address of the chaincode service and the CouchDB indexes, not the code
packageChaincode() {
  displayMsg "--- Packaging Chaincode with name ${CHAINCODE_NAME} v${VERSION} ---"
  local PKG_DIR=$(mktemp -d)
  # fixed order, owner and time, so that the same version always gets the same package ID
  local TAR="tar --sort=name --owner=0 --group=0 --numeric-owner --mode=a+rX,u+w,go-w --mtime=@0"

  mkdir ${PKG_DIR}/src ${PKG_DIR}/pkg
  cp -r ${CC_SRC_PATH}/META-INF ${PKG_DIR}/src/
  cat > ${PKG_DIR}/src/connection.json <<EOF
{ "address": "${CHAINCODE_NAME}-v${VERSION}.{{.peername}}:${CC_SERVER_PORT}", "dial_timeout": "3s", "tls_required": false }
EOF
  cat > ${PKG_DIR}/pkg/metadata.json <<EOF
{ "type": "ccaas", "label": "${CHAINCODE_NAME}_v${VERSION}" }
EOF

  set -x
  $TAR -C ${PKG_DIR}/src -c META-INF connection.json | gzip -n > ${PKG_DIR}/pkg/code.tar.gz &&
    $TAR -C ${PKG_DIR}/pkg -c metadata.json code.tar.gz | gzip -n > ${CHAINCODE_NAME}.tar.gz
  res=$?
  set +x
  rm -rf ${PKG_DIR}
  verifyResult $res "Chaincode is Packaged" "Failed to package chaincode!"
}

# The package ID does not depend on the code, so the image is built on every deploy
buildChaincodeImage() {
  displayMsg "--- Building the image ${CHAINCODE_NAME}:${VERSION} ---"
  set -x
  docker build -t ${CHAINCODE_NAME}:${VERSION} ${CC_SRC_PATH} >&./logs/build_chaincode_log.txt
  res=$?
  set +x
  cat ./logs/build_chaincode_log.txt
  verifyResult $res "Chaincode image is built" "Failed to build the chaincode image!"
}

getPackageId() {
  PACKAGE_ID=$(peer lifecycle chaincode calculatepackageid ${CHAINCODE_NAME}.tar.gz)
  verifyResult $? "Package ID is ${PACKAGE_ID}" "Failed to get the package ID, is ${CHAINCODE_NAME}.tar.gz present?"
  [[ "${PACKAGE_ID}" == "${CHAINCODE_NAME}_v${VERSION}:"* ]]
  verifyResult $? "Package is for version ${VERSION}" "${CHAINCODE_NAME}.tar.gz is not for version ${VERSION}, run without the skip argument!"
}

startChaincode() {
  displayMsg "--- Starting the Chaincode containers ---"
  chaincodeCompose ${VERSION} ${PACKAGE_ID} up -d --wait
  verifyResult $? "Chaincode containers are started" "The chaincode containers did not start, check their logs with 'docker logs'!"
}

# Only after the commit, so that a failed deploy leaves the old version running
switchChaincode() {
  displayMsg "--- Removing the containers of older versions ---"
  echo "${VERSION} ${PACKAGE_ID}" > ${CC_STATE_FILE}
  docker ps -a --filter "label=${CC_LABEL}=${CHAINCODE_NAME}" --format '{{.Names}}' | grep -v "^${CHAINCODE_NAME}-v${VERSION}\." | xargs -r docker rm -f
}

# installChaincode PEER ORG
installChaincode() {
  displayMsg "--- Installing Chaincode on Orgs peers ---"
  ## install chaincode in every peer
	# org loop
	for org in "${ORG_NAMES[@]}"; do
		echo "-- Using organization ${org} --"
		if [ "$org" = "Org1" ]; then
			export CORE_PEER_LOCALMSPID="Org1MSP"
			export CORE_PEER_MSPCONFIGPATH=${PWD}/organizations/peerOrganizations/org1.example.com/users/Admin@org1.example.com/msp
			# peer loop
			for i in $(seq 0 $(($TOTAL_PEERS_PER_ORG - 1))); do
				if [ $i -eq 0 ]; then
					export CORE_PEER_TLS_ROOTCERT_FILE=$PEER0_ORG1_CA
					export CORE_PEER_ADDRESS=localhost:${ORG1_PEERS_PORTS[$i]}
				elif [ $i -eq 1 ]; then
					export CORE_PEER_TLS_ROOTCERT_FILE=$PEER1_ORG1_CA
					export CORE_PEER_ADDRESS=localhost:${ORG1_PEERS_PORTS[$i]}
				fi

				# install chaincode on peer
				echo "-- InProcess installing chaincode on peer${i} of ${org} --"
        local rc=1
	      local COUNTER=0
        while [ $rc -ne 0 -a $COUNTER -lt $MAX_RETRY ] ; do
          sleep 1
          if [ $COUNTER -gt 0 ]; then
            echo "Command Failed - Retrying ..."
            echo "-- Retry Attempt $COUNTER --"
            sleep 2
          fi
          set -x
          peer lifecycle chaincode install ${CHAINCODE_NAME}.tar.gz >&./logs/install_chaincode_log.txt
          res=$?
          set +x
          # the package ID stays the same when a failed deploy is repeated with fixed code
          grep -qF "already successfully installed (package ID '${PACKAGE_ID}')" ./logs/install_chaincode_log.txt && res=0
          rc=$res 	
		      COUNTER=$((COUNTER + 1))
          cat ./logs/install_chaincode_log.txt
        done
				verifyResult $res "Chaincode Installed on peer${i}" "Failed to install Chaincode on peer${i}!"
				sleep 2
			done
		else
			echo "================== ERROR !!! ORG Unknown =================="
		fi
	done
}

# queryInstalled PEER ORG
queryInstalled() {
  displayMsg "--- Querying Chaincode to check if installed ---"
  ## query installed chaincode status only one peer
  local ORG=""
  ORG=${ORG_NAMES[0]} # usign Org1 from Org array
  setGlobalVarsForOrg1
  set -x
  peer lifecycle chaincode queryinstalled >&./logs/query_install_chaincode_log.txt
  res=$?
  set +x
  cat ./logs/query_install_chaincode_log.txt
  verifyResult $res "Chaincode Query executed successfully for peer of ${ORG}" "Chaincode Query Failed for peer of ${ORG}!"
}

# approveForMyOrg VERSION PEER ORG (include Channel specs)
approveForMyOrg() {
  displayMsg "--- Approving Chaincode for every Org ---"
  ## approve chaincode by org - only one peer of approving Org
  local ORG=""
  ORG=${ORG_NAMES[0]} # usign Org1 from Org array
  setGlobalVarsForOrg1
  sleep 2
  set -x
  peer lifecycle chaincode approveformyorg -o localhost:7050 --ordererTLSHostnameOverride orderer.example.com --tls $CORE_PEER_TLS_ENABLED --cafile $ORDERER_CA --channelID $CHANNEL_NAME --name ${CHAINCODE_NAME} --version ${VERSION}  --package-id ${PACKAGE_ID} --sequence ${VERSION} >&./logs/approve_org_log.txt
  res=$?
  set +x
  cat ./logs/approve_org_log.txt
  verifyResult $res "Chaincode definition approved on peer0 of ${ORG} on channel '$CHANNEL_NAME' SUCCESSFULL" "Chaincode definition approval Failed on peer0 of ${ORG} on channel '$CHANNEL_NAME'!"
}

# checkCommitReadiness VERSION PEER ORG (include Channel specs)
checkCommitReadiness() {
  displayMsg "--- Checking Commit readiness of every Org ---"
  ## check commit readiness - only one peer of approving Org
  local ORG=""
  ORG=${ORG_NAMES[0]} # usign Org1 from Org array
  setGlobalVarsForOrg1
  echo "Attempting to check the commit readiness of the chaincode definition on peer0 of ${ORG}"
  sleep 2
  set -x
  peer lifecycle chaincode checkcommitreadiness --channelID $CHANNEL_NAME --name ${CHAINCODE_NAME} --version ${VERSION} --sequence ${VERSION} --output json >&./logs/commitReadiness_chaincode_log.txt
  res=$?
  set +x
  cat ./logs/commitReadiness_chaincode_log.txt
  verifyResult $res "Chaincode commit readiness done on peer0 of ${ORG} for channel '$CHANNEL_NAME'" "Chaincode commit readiness FAILED! on peer0 of ${ORG} for channel '$CHANNEL_NAME'"
}

# commitChaincodeDefinition VERSION PEER ORG (PEER ORG) (include Channel specs)
commitChaincodeDefinition() {
  displayMsg "--- Commiting the Chaincode on every Org ---"
  ## commit chaincode definition - Only one peer of approved Org
  local ORG=""
  ORG=${ORG_NAMES[0]} # usign Org1 from Org array
  setGlobalVarsForOrg1
  # while 'peer chaincode' command can get the orderer endpoint from the
  # peer (if join was successful), let's supply it directly as we know
  # it using the "-o" option
  local rc=1
	local COUNTER=0
  while [ $rc -ne 0 -a $COUNTER -lt $MAX_RETRY ] ; do
    sleep 1
    if [ $COUNTER -gt 0 ]; then
			echo "Command Failed - Retrying ..."
			echo "-- Retry Attempt $COUNTER --"
			sleep 2
		fi
    set -x
    peer lifecycle chaincode commit -o localhost:7050 --ordererTLSHostnameOverride orderer.example.com --tls $CORE_PEER_TLS_ENABLED --cafile $ORDERER_CA --channelID $CHANNEL_NAME --name ${CHAINCODE_NAME} --version ${VERSION} --sequence ${VERSION} >&./logs/chaincode_peer_commit_log.txt
    res=$?
    set +x
    rc=$res 	
		COUNTER=$((COUNTER + 1))
    cat ./logs/chaincode_peer_commit_log.txt
  done
  verifyResult $res "Chaincode committed on ${CHANNEL_NAME} for peers of ${ORG}" "Failed!! - Chaincode failed to commit on ${CHANNEL_NAME} for peers of ${ORG}!"
}

# queryCommitted ORG (include Channel specs)
queryCommitted() {
  displayMsg "--- Checking the committed Chaincodes on Channel - '$CHANNEL_NAME' ---"
  ## Querying All Chaincode definitions on the given channel
  local ORG=""
  ORG=${ORG_NAMES[0]} # usign Org1 from Org array
  setGlobalVarsForOrg1
  echo "Attempting to Query committed status on peers of ${ORG} "
  sleep 2
  set -x
  peer lifecycle chaincode querycommitted --channelID $CHANNEL_NAME --output json >&./logs/query_commit_chaincode_log.txt
  res=$?
  set +x
  echo
  cat ./logs/query_commit_chaincode_log.txt
  verifyResult $res "Chaincode Commit Query on ${CHANNEL_NAME} is executed successfully" "Failed!! - Chaincode Commit Query execution Failed on ${CHANNEL_NAME}!"
}

## at first we package the chaincode
# Now use SKIP_PKG_INSTALL as a boolean flag
if [[ "$SKIP_PKG_INSTALL" -eq 1 ]]; then
  echo "----** SKIPPING - as SKIP flag is set to 1 **----"
  echo " -> Package Chaincode is skipped <-"
  echo "----------****----------"
else
  buildChaincodeImage
  packageChaincode
fi
getPackageId

## Install chaincode on all org peers
# Now use SKIP_PKG_INSTALL as a boolean flag
if [[ "$SKIP_PKG_INSTALL" -eq 1 ]]; then
  echo "----** SKIPPING - as SKIP flag is set to 1 **----"
  echo " -> Install Chaincode is skipped <-"
  echo "----------****----------"
else
  installChaincode
fi
 
## query whether the chaincode is installed
queryInstalled

startChaincode

## approve Org1
approveForMyOrg 
## check whether the chaincode definition is ready to be committed, orgs one should be approved
checkCommitReadiness

## similarly approve for other orgs if you have

## now that we know for sure called orgs have approved, commit the definition
commitChaincodeDefinition

## query on all orgs to see that the definition committed successfully
queryCommitted

switchChaincode

echo
echo "========= Fabric SmartContract successfully deployed on channel $CHANNEL_NAME  =========== "

echo
echo " _____   _   _   ____   "
echo "| ____| | \ | | |  _ \  "
echo "|  _|   |  \| | | | | | "
echo "| |___  | |\  | | |_| | "
echo "|_____| |_| \_| |____/  "
echo

exit 0