#!/usr/bin/env bash
set -euo pipefail

work=$(mktemp -d "$RUNNER_TEMP/signing.XXXXXX")
trap 'rm -rf "$work"' EXIT
openssl=/usr/bin/openssl
if [[ $1 == --test && $MACOS_RELEASE == false ]]; then
  cat > "$work/cert.conf" <<'CONF'
[req]
prompt = no
distinguished_name = name
x509_extensions = extensions
[name]
CN = Flightsim Things CI
[extensions]
basicConstraints = critical,CA:FALSE
keyUsage = critical,digitalSignature
extendedKeyUsage = critical,codeSigning
CONF
  "$openssl" req -x509 -newkey rsa:2048 -nodes -days 1 -sha256 -config "$work/cert.conf" \
    -keyout "$work/key.pem" -out "$work/cert.pem"
  CSC_KEY_PASSWORD=$("$openssl" rand -hex 24)
  export CSC_KEY_PASSWORD
  "$openssl" pkcs12 -export -inkey "$work/key.pem" -in "$work/cert.pem" \
    -passout env:CSC_KEY_PASSWORD -out "$work/test.p12"
  CSC_LINK=$(/usr/bin/base64 -i "$work/test.p12")
  MACOS_CERT_SHA1=$("$openssl" x509 -in "$work/cert.pem" -outform der | shasum -a 1 | cut -d ' ' -f 1)
  export CSC_LINK MACOS_CERT_SHA1 CSC_FOR_PULL_REQUEST=true
elif [[ $1 != --release || $MACOS_RELEASE != true ]]; then
  echo 'Unexpected macOS signing mode' >&2
  exit 1
fi

: "${CSC_LINK:?Set the base64-encoded signing certificate and private key}"
: "${CSC_KEY_PASSWORD:?Set the certificate password}"
printf '%s' "$CSC_LINK" | /usr/bin/base64 -D |
  "$openssl" pkcs12 -clcerts -nokeys -passin env:CSC_KEY_PASSWORD |
  "$openssl" x509 -outform der -out "$work/signing.cer"
actual=$(shasum -a 1 "$work/signing.cer" | cut -d ' ' -f 1)
if [[ $actual != "$(printf '%s' "$MACOS_CERT_SHA1" | tr '[:upper:]' '[:lower:]')" ]]; then
  echo 'Signing certificate does not match MACOS_CERT_SHA1' >&2
  exit 1
fi
sudo security add-trusted-cert -d -r trustRoot -p codeSign -k /Library/Keychains/System.keychain "$work/signing.cer"

if [[ $1 == --test ]]; then
  BUILD_NUMBER=1 pnpm package:desktop
  previous="$RUNNER_TEMP/Flightsim Things.app"
  mv "release/mac-arm64/Flightsim Things.app" "$previous"
  echo "previous_app=$previous" >> "$GITHUB_OUTPUT"
  echo "fingerprint=$actual" >> "$GITHUB_OUTPUT"
  export BUILD_NUMBER=2
fi
pnpm package:desktop
