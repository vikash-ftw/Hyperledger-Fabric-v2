#!/bin/bash

source "${PWD}/scripts/compose_files.sh" --use-ledger-db

docker compose --env-file $ENV_FILE ${COMPOSE_FILES} down --volumes --remove-orphans