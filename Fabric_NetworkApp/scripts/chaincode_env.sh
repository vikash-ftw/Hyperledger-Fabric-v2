#!/bin/bash
# Sourced by the chaincode and network scripts; run from Fabric_NetworkApp.

CC_LABEL="fabric-compose.chaincode"
CC_SERVER_PORT=9999

# A value already exported in the calling shell wins over .env
configuredLanguage() {
    echo "${CHAINCODE_LANGUAGE:-$(sed -n 's/^CHAINCODE_LANGUAGE=//p' "${PWD}/.env")}"
}

# selectChaincode <node|go>
selectChaincode() {
    if [ "$1" != "node" ] && [ "$1" != "go" ]; then
        echo "ERROR !!!! CHAINCODE_LANGUAGE must be 'node' or 'go' (got '$1')"
        exit 1
    fi
    CHAINCODE_NAME="smartcontract-$1"
    CC_SRC_PATH="organizations/clientOrg/contract-$1"
    # holds the committed version and package ID, so that start_network.sh can start the same containers again
    CC_STATE_FILE="${PWD}/temp/.chaincode-$1"
}

# chaincodeCompose <version> <package id> <compose args>
chaincodeCompose() {
    local version=$1 package_id=$2
    shift 2
    CHAINCODE_NAME=${CHAINCODE_NAME} CC_SRC_PATH=${CC_SRC_PATH} CC_SERVER_PORT=${CC_SERVER_PORT} \
        CC_VERSION=${version} CC_PACKAGE_ID=${package_id} \
        docker compose -p "${CHAINCODE_NAME}-v${version}" -f "${PWD}/docker/docker-compose-chaincode.yaml" "$@"
}

startCommittedChaincodes() {
    local language version package_id
    for language in node go; do
        selectChaincode ${language}
        [ -f "${CC_STATE_FILE}" ] || continue
        read -r version package_id < "${CC_STATE_FILE}"
        chaincodeCompose ${version} ${package_id} up -d --wait || return 1
    done
}

# chaincodeContainers <docker command>, for example: chaincodeContainers stop
chaincodeContainers() {
    docker ps -aq --filter "label=${CC_LABEL}" | xargs -r docker "$@"
}
