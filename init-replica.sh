#!/bin/bash
# Runs inside the postgres container; credentials come from the compose environment.
REPL_USER="${REPLICATION_USER:-replicator}"
: "${REPLICATION_PASSWORD:?REPLICATION_PASSWORD not set}"
until pg_isready -h postgres-primary -p 5432 -U "$POSTGRES_USER"; do
  echo "Waiting for primary to be ready..."
  sleep 2
done
PGPASSWORD="$REPLICATION_PASSWORD" pg_basebackup -h postgres-primary -D /var/lib/postgresql/data -U "$REPL_USER" -P --wal-method=stream
echo "host replication $REPL_USER postgres-primary/32 trust" >> /var/lib/postgresql/data/pg_hba.conf
echo "primary_conninfo = 'host=postgres-primary port=5432 user=$REPL_USER password=$REPLICATION_PASSWORD'" >> /var/lib/postgresql/data/postgresql.conf
echo "primary_slot_name = 'replica_slot'" >> /var/lib/postgresql/data/postgresql.conf
