#!/bin/bash

source "${PWD}/scripts/compose_files.sh" --use-ledger-db
source "${PWD}/scripts/chaincode_env.sh"

chaincodeContainers rm -f

docker compose --env-file $ENV_FILE ${COMPOSE_FILES} down --volumes --remove-orphans || exit 1
rm -f "${STATEDB_MARKER}"
