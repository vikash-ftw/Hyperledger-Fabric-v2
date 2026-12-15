#!/bin/bash

source "${PWD}/scripts/compose_files.sh"

# The state DB is fixed when the ledger is created, so refuse to start with a different one
if [ -f "${STATEDB_MARKER}" ]; then
    LEDGER_STATE_DB=$(cat "${STATEDB_MARKER}")
    if [ "${LEDGER_STATE_DB}" != "${STATE_DATABASE}" ]; then
        echo "ERROR !!!! Ledger was created with '${LEDGER_STATE_DB}' but STATE_DATABASE is '${STATE_DATABASE}'."
        echo "Run remove_network.sh and wipe /var/fabric-data plus the generated dirs, or set STATE_DATABASE=${LEDGER_STATE_DB}."
        exit 1
    fi
fi

echo "State DB: ${STATE_DATABASE}"

docker compose --env-file $ENV_FILE ${COMPOSE_FILES} up -d 2>&1

if [ $? -ne 0 ]; then
    echo "ERROR !!!! Unable to start network"
    exit 1
fi
echo "${STATE_DATABASE}" > "${STATEDB_MARKER}"
docker ps
