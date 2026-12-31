#!/bin/bash

source "${PWD}/scripts/compose_files.sh"

# The state DB is fixed when the ledger is created, so refuse to start with a different one
if [ -n "${LEDGER_STATE_DB}" ] && [ "${LEDGER_STATE_DB}" != "${STATE_DATABASE}" ]; then
    echo "ERROR !!!! Ledger was created with '${LEDGER_STATE_DB}' but STATE_DATABASE is '${STATE_DATABASE}'."
    echo "Set STATE_DATABASE=${LEDGER_STATE_DB}, or run remove_network.sh and delete ${LEDGER_DATA_DIR} to start a new ledger."
    exit 1
fi

echo "State DB: ${STATE_DATABASE}"

docker compose --env-file $ENV_FILE ${COMPOSE_FILES} up -d 2>&1

if [ $? -ne 0 ]; then
    echo "ERROR !!!! Unable to start network"
    exit 1
fi
echo "${STATE_DATABASE}" > "${STATEDB_MARKER}"
docker ps
