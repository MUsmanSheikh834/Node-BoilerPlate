#!/bin/bash
# Runs inside the postgres container; credentials come from the compose environment.
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
  CREATE USER ${REPLICATION_USER:-replicator} WITH REPLICATION ENCRYPTED PASSWORD '${REPLICATION_PASSWORD:?REPLICATION_PASSWORD not set}';
  SELECT pg_create_physical_replication_slot('replica_slot');
EOSQL
