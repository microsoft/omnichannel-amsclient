# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

## [1.0.0] - 2026-12-18

### Breaking changes

- `getView` and `getViewStatus` reject on an HTTP failure. Before, a failed `getView` returned the error body as the file content.
- The default iframe origin changes from `comms.omnichannelengagementhub.com` to `oc-cdn-ocprod.azureedge.net`. Add the new origin to the host CSP `frame-src` rule.
- Stable npm builds load `<baseUrl>/<version>/iframe.html`, not `latest`. The versioned iframe must exist on the CDN before you upgrade.
- Self-hosted framed consumers that pass their own `baseUrl` must publish `<baseUrl>/<exact version>/iframe.html` (prereleases included) before they upgrade. Before, only `<baseUrl>/latest/iframe.html` was needed.
- `setup()` rejects if the iframe handshake does not complete. Handle the rejection.
- A second framed client with `multiClient` disabled rejects if the default iframe ID is in use.

### Added

- Expose the AMS HTTP status code on failed operations. `createObject`, `uploadDocument`, `getViewStatus` and `getView` errors now carry `status` (for example `401`) in both framed and framedless modes, and `skypeTokenAuth` errors carry it in framedless mode, so callers can detect an expired token and retry. In framed mode `skypeTokenAuth` still resolves on failure, with `{ failed: true, status }`, and `initialize()` logs that failure as a failed `FramedClientSkypeTokenAuth` scenario. Error messages are unchanged.
- Export the `AMSError` class and `AMSOperationError` type.

### Fixed

- Preserve allow-listed `AMSViewLocationMissing` and `AMSContentExpired` reasons in operation errors and failure telemetry without exposing unknown exception messages.
- Set view failure reasons only from validated AMS response state, not from native exception messages with matching text.
- Omit raw exception messages, unrecognized request paths, malformed authorities, and backslashes or control characters in URL paths from updated iframe and frameless failure details and telemetry. Strip query and fragment values first. Older iframe telemetry still needs a CDN update.
- `getViewStatus` and `getView` now check the HTTP status. A failed `getView` no longer returns the error body as the file content.
- In framed mode, new parents opt in with `replyOnFailure: true`: failed `getViewStatus`/`getView` requests reject, and `skypeTokenAuth` failures settle without rejection. For older parents the iframe preserves view failure replies without a request id, avoiding a false success with undefined file data.
- Framed HTTP status propagation requires both the updated parent and the updated CDN iframe. Stable npm builds load `<baseUrl>/<version>/iframe.html`. Prerelease npm builds (versions with `-`) on Microsoft CDN hosts (`oc-cdn-*.azureedge.net`, the GCC host `oc-cdn-*.azureedge.us`, and the US Gov blob host) load `<baseUrl>/latest/iframe.html`, so parent and iframe versions can differ. Build metadata (`+build-1`) is ignored when the SDK decides whether a version is a prerelease, but it stays in the path, so `1.0.0+build-1` loads `<baseUrl>/1.0.0+build-1/iframe.html`. A custom `baseUrl` keeps the exact version. Until the iframe is updated, create/upload failures lack `status` and view failures can still hang.
- `instanceof AMSError` now works in the ES5 build, so the original status and request URL are no longer lost when an error is rethrown. The `RequestPath` telemetry field is now populated, with object ids and query strings redacted.
- Encode object IDs in AMS request paths.

### Changed

- Pin GitHub Actions to full-length commit SHAs.
- Load the exact AMS version from the regional CDN and fail if the iframe cannot initialize. Self-hosted framed consumers that pass their own `baseUrl` must publish `<baseUrl>/<exact version>/iframe.html` (prereleases included) before they upgrade. Before, only `<baseUrl>/latest/iframe.html` was needed. Without it, `setup()` rejects after the handshake timeout.
- The default iframe origin changes from `comms.omnichannelengagementhub.com` to `oc-cdn-ocprod.azureedge.net`. Update host CSP `frame-src` rules to allow the new origin.
- `setup()` now rejects if the iframe handshake does not complete; an iframe load event alone no longer completes setup.
- A second framed client with `multiClient` disabled now rejects if the default iframe ID is already in use.
- Update development dependencies and remove the Jest and ts-jest overrides.
- Register `window.Microsoft` without using `Reflect`.
- Add fallback messages when API calls reject with values that have no string message.
- Release builds use lockfile-only installation and local version preparation; only the separate tarball-publishing job receives OIDC permission.
- Main prereleases use npm dist-tag `next`; stable release tags use `latest`. Existing versions are not retagged.
- Main prerelease versions include the workflow run number (`X.Y.Z-main.<run>.g<sha>`), so newer builds sort higher. A main publish is skipped when `main` has moved to a newer commit or `next` already has a build from the same or a later run, so re-runs cannot move `next` backwards.
- Prerelease `v*-*` tags no longer start the npm release workflow.
- Removed the `CDN Release` GitHub workflow. GitHub pushes and tags no longer upload to the CDN; EV2 deploys the CDN bundles.
- The stable release-notes check no longer counts Setext underlines, reference-title lines, HTML entities, or empty-text links as notes.

### Security

- `getView` sends the AMS token only to the AMS endpoint origin or to HTTPS AMS hosts (`*.asm.skype.com`, `*.asyncgw.teams.microsoft.com`, `api.ams.gcc.teams.microsoft.com`, `api.ams.gov.teams.microsoft.us`) on the default port. It rejects other view locations with an `AMSError` and does not send the request (CWE-918). The `AMSError` for a rejected view location carries only the origin, not the path or query.

## [0.2.0] - 2026-08-12

### Changed

- Added automatic GitHub Releases with changelog notes and the npm tarball for `v*` tags.
- Documented that automatic `main` prereleases and official releases both use the npm `latest` dist-tag.
- Refreshed Babel 7 and Lodash development-toolchain pins to clear dev-only audit findings; published `lib/` output is unchanged.
- Scoped the development overrides to Jest and ts-jest and removed the unused `@babel/runtime-corejs3` override.
- Standardized local, pull-request, and release builds on Node.js 22 and declared Node.js `>=22.12.0` as the supported runtime.
- Add `github.repository` guard to release workflows to prevent them from running on forks

### Fixed

- Fix npm publish failing for prerelease versions by adding `--tag latest` to publish command
- Use `npx npm@11.12.1` for publish step to fix OIDC trusted publishing (npm 10.9.7 can't do OIDC, and `npm install -g` crashes during self-upgrade)

## [0.1.14] - 2026-03-03

### Changed

- Switch npm publishing to GitHub Actions OIDC trusted publishing (no NPM_TOKEN needed)
- Split release CI into separate CDN and npm workflows
- Dev versions now auto-publish on push to main (e.g. `0.1.14-main.abc1234`)
- Reorganized documentation into `docs/` folder
- Rewrote README with accurate API reference and client mode docs
- Rewrote CLAUDE.md with source-of-truth architecture

## [0.1.12] - 2026-01-22

### Changed

- Updated lodash and babel packages for component governance security
- Updated package-lock lockfileVersion to 3
- Fixed all package vulnerabilities

### Fixed

- Suppressed console noise in FramedlessClient tests by mocking console.error and console.log
- Tests now run cleanly without displaying expected warning messages (FramedMode browser environment warning and fetch blob errors in test environment)

## [0.1.11] - 2025-08-06

### Changes

- Add `RequestPath` to telemetry
- Use `AMSError` in `FramedlessClient`

## [0.1.10] - 2025-05-28

### Changed

- Removal usage of `document.referrer` in `IframeCommunicator`

## [0.1.9] - 2025-05-22

### Added

- Add ability for `FramedClient` to pass custom `baseUrl`
- Add `FramedClient` telemetry events `FramedClientSetup`, `FramedClientInitialize` &  `FramedClientLoadIframe`

### Changes

- Remove multiple calls to iframe load, and enhancement for iframe load logic.

## [0.1.8] - 2025-02-18

### Changed

- Update `IframeCommunicator`'s `targetOrigin` to post cross-origin messages

## [0.1.7] - 2025-01-30

### Added

- Add `image/heic` & `image/webp` as part of `supportedImagesMimeTypes`

### Changed

- Update `FramedClient`'s `targetOrigin` to post cross-origin messages

## [0.1.6] - 2023-11-17

### Added

- Added error handling for createObject and uploadDocument

## [0.1.5] - 2023-11-17

### Fixed

- Fix `FramedClient` not retrieving custom supported image MIME types

## [0.1.4] - 2023-02-09

### Added

- Update `AMSLogData` to include `MimeType` & `FileExtension`

## [0.1.3] - 2023-01-13

### Changed

- Update `AMSLogData` to include `AMSClientRuntimeId`, `DocumentId` & `ElapsedTimeInMilliseconds`

## [0.1.2] - 2022-09-23

### Fixed

- Update logic to use MIME types to decide whether image or document endpoint to be used

## [0.1.1] - 2022-08-31

### Fixed

- Add `webp` as valid image type on `AMSClient.getViewStatus()`

## [0.1.0] - 2021-10-01

### Added

- Prevent multiple iframes being loaded
- Add `dispose()` on `FramedClient`
- Use `amsEndpoint` property by default
- Add `silentError` option
