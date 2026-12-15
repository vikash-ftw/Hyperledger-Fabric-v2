#!/bin/bash

source "${PWD}/scripts/compose_files.sh" --use-ledger-db

docker compose --env-file $ENV_FILE ${COMPOSE_FILES} restart

if [ $? -ne 0 ]; then
    echo "ERROR !!!! Unable to start network"
    exit 1
fi
docker ps