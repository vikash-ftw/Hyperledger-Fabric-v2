#!/bin/bash
# Sourced by the network scripts; run from Fabric_NetworkApp.

ENV_FILE=${PWD}/.env
COMPOSE_FILE_BASE=${PWD}/docker/docker-compose-net.yaml
COMPOSE_FILE_CA=${PWD}/docker/docker-compose-ca.yaml
COMPOSE_FILE_COUCH=${PWD}/docker/docker-compose-couch.yaml
LEDGER_DATA_DIR=/var/fabric-data
STATEDB_MARKER=${PWD}/temp/.statedb

# A value already exported in the calling shell wins over .env
_cli_state_db="${STATE_DATABASE:-}"
set -a
source "${ENV_FILE}"
set +a
STATE_DATABASE="${_cli_state_db:-${STATE_DATABASE:-couchdb}}"
unset _cli_state_db
STATE_DATABASE="$(echo "${STATE_DATABASE}" | tr '[:upper:]' '[:lower:]')"

if [ "${STATE_DATABASE}" != "couchdb" ] && [ "${STATE_DATABASE}" != "leveldb" ]; then
    echo "ERROR !!!! STATE_DATABASE must be 'couchdb' or 'leveldb' (got '${STATE_DATABASE}')"
    exit 1
fi

# remove_network.sh clears the marker but keeps the ledger, so fall back to the data on disk
LEDGER_STATE_DB=""
if [ -f "${STATEDB_MARKER}" ]; then
    LEDGER_STATE_DB=$(cat "${STATEDB_MARKER}")
elif [ -d "${LEDGER_DATA_DIR}/couchdb0" ]; then
    LEDGER_STATE_DB="couchdb"
elif [ -d "${LEDGER_DATA_DIR}/peer0.org1.example.com/ledgersData" ]; then
    LEDGER_STATE_DB="leveldb"
fi

# stop/restart/remove pass --use-ledger-db so they act on the DB the ledger was created with
if [ "${1:-}" == "--use-ledger-db" ] && [ -n "${LEDGER_STATE_DB}" ]; then
    STATE_DATABASE="${LEDGER_STATE_DB}"
fi

COMPOSE_FILES="-f ${COMPOSE_FILE_CA} -f ${COMPOSE_FILE_BASE}"
if [ "${STATE_DATABASE}" == "couchdb" ]; then
    COMPOSE_FILES="${COMPOSE_FILES} -f ${COMPOSE_FILE_COUCH}"
fi
