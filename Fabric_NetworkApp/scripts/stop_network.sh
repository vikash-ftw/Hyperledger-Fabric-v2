#!/bin/bash

source "${PWD}/scripts/compose_files.sh" --use-ledger-db
source "${PWD}/scripts/chaincode_env.sh"

docker compose --env-file $ENV_FILE ${COMPOSE_FILES} stop
chaincodeContainers stop
