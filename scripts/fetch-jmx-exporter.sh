#!/usr/bin/env bash
# Downloads the Prometheus JMX exporter java agent (0.20.0) from Maven Central into jmx-exporter/
# and verifies its sha256 against the jar committed in this repo. Lets new projects drop the binary.
set -euo pipefail

VERSION="0.20.0"
SHA256="8b67ed40485d475648c36d11d21464b484406f85faf912b3363f71a6a7861320"
URL="https://repo1.maven.org/maven2/io/prometheus/jmx/jmx_prometheus_javaagent/${VERSION}/jmx_prometheus_javaagent-${VERSION}.jar"
DEST_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/jmx-exporter"
DEST="${DEST_DIR}/jmx_prometheus_javaagent-${VERSION}.jar"
TMP="$(mktemp)"
trap 'rm -f "${TMP}"' EXIT

mkdir -p "${DEST_DIR}"
echo "Downloading ${URL}"
curl -fsSL --retry 3 -o "${TMP}" "${URL}"

ACTUAL="$(sha256sum "${TMP}" | awk '{print $1}')"
if [ "${ACTUAL}" != "${SHA256}" ]; then
  echo "sha256 mismatch: expected ${SHA256}, got ${ACTUAL}" >&2
  exit 1
fi

mv "${TMP}" "${DEST}"
trap - EXIT
echo "OK: ${DEST} (sha256 verified)"
