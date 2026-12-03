# Physiolize — clinic (local) edition

Runs the whole system on the clinic's own computer: database, API, web app and daily
backups in one program. Every device on the clinic Wi-Fi reaches it. The same migrations
and row-level-security rules as the cloud edition, so behaviour is identical; the
differences live in `sql/99_local.sql` (no subscriptions — the clinic owns its licence).

## Build the Windows package
```
cd local && ./build.sh
```
Produces `local/dist/` (the folder a clinic runs) — zip it and hand it over.

## Licences (keep the signing key off every clinic machine)
The server refuses to run until it holds a licence signed by us and bound to that computer.

- Make the signing key once (store it safely; it is the only thing that makes licences unforgeable):
  ```
  go run ./tools/licence -new-key -key physiolize-licence-signing.key
  ```
  Put the printed public key into `licence.go` (`licencePublicKey`) and rebuild.
- Issue a licence for a clinic (ask them to run `رقم الجهاز.bat` and send the number):
  ```
  go run ./tools/licence -key physiolize-licence-signing.key \
      -clinic "Clinic name" -fingerprint ABCD123456
  ```
  For a lifetime licence leave `-expires` out; add `-expires 2027-12-31` for a fixed term.
  Send the clinic the printed line; they paste it on first run.
- They changed computer? Issue a new licence for the new fingerprint.

## Automatic updates
The clinic computer checks `UpdateURL` (default `…/local/latest.json`) and, in the quiet
hours, backs up and installs a newer version. Publish an update by building a new `dist`,
zipping it, and writing `latest.json`:
```json
{ "version": "1.7.0", "url": "https://…/physiolize-clinic-1.7.0.zip",
  "sha256": "<sha256 of the zip>", "notes": "ما الجديد" }
```
The data is never part of an update.

## Restore a backup
```
physiolize-server.exe -restore "path\to\file.physiobak"
```
Takes a copy of the current state first, then puts the backup back.
