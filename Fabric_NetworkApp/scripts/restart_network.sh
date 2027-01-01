#!/bin/bash

source "${PWD}/scripts/compose_files.sh" --use-ledger-db
source "${PWD}/scripts/chaincode_env.sh"

docker compose --env-file $ENV_FILE ${COMPOSE_FILES} restart

if [ $? -ne 0 ]; then
    echo "ERROR !!!! Unable to restart network"
    exit 1
fi
chaincodeContainers restart
docker ps
