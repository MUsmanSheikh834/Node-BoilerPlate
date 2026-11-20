#!/usr/bin/env bash
# Generates a dev CA plus server and client certs for the gRPC server (mTLS).
# Usage: scripts/gen-grpc-certs.sh [output-dir]   (default: src/edge/grpc/certs)
# Output: ca.crt ca.key server.crt server.key client.crt client.key
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CNF="$ROOT/src/edge/grpc/certs/openssl-san.cnf"
OUT="${1:-$ROOT/src/edge/grpc/certs}"
DAYS="${CERT_DAYS:-365}"

mkdir -p "$OUT"
cd "$OUT"

# CA
openssl req -x509 -newkey rsa:2048 -nodes -days "$DAYS" -sha256 \
  -keyout ca.key -out ca.crt -subj "/CN=grpc-dev-ca/O=YourOrg/C=US"

# server and client, both signed by the CA with the SAN extension from the cnf
for name in server client; do
  openssl req -new -newkey rsa:2048 -nodes -keyout "$name.key" -out "$name.csr" -config "$CNF"
  openssl x509 -req -in "$name.csr" -CA ca.crt -CAkey ca.key -CAcreateserial \
    -out "$name.crt" -days "$DAYS" -sha256 -extfile "$CNF" -extensions req_ext
done

rm -f ./*.csr ./*.srl
chmod 600 ./*.key
echo "Certificates written to $OUT"
