#!/bin/bash
# Sourced by the chaincode scripts; run from Fabric_NetworkApp.

# A value already exported in the calling shell wins over .env
_cli_cc_language="${CHAINCODE_LANGUAGE:-}"
source "${PWD}/.env"
CHAINCODE_LANGUAGE="${_cli_cc_language:-${CHAINCODE_LANGUAGE:-node}}"
unset _cli_cc_language

case "${CHAINCODE_LANGUAGE}" in
    node) CC_RUNTIME_LANGUAGE="node" ;;
    go) CC_RUNTIME_LANGUAGE="golang" ;;
    *)
        echo "ERROR !!!! CHAINCODE_LANGUAGE must be 'node' or 'go' (got '${CHAINCODE_LANGUAGE}')"
        exit 1
        ;;
esac

CHAINCODE_NAME="smartcontract-${CHAINCODE_LANGUAGE}"
CC_SRC_PATH="organizations/clientOrg/contract-${CHAINCODE_LANGUAGE}/"
