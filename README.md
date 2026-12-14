# Omnichannel AMSClient

[![npm version](https://badge.fury.io/js/%40microsoft%2Fomnichannel-amsclient.svg)](https://badge.fury.io/js/%40microsoft%2Fomnichannel-amsclient)
[![npm Release](https://github.com/microsoft/omnichannel-amsclient/actions/workflows/npm-release.yml/badge.svg)](https://github.com/microsoft/omnichannel-amsclient/actions/workflows/npm-release.yml)

TypeScript client for Microsoft Azure Messaging Services (AMS) APIs. Handles file uploads and downloads in Omnichannel conversations. Compatible with Web (browser), Node.js, and React Native.

**Zero runtime dependencies.**

## Table of Contents

- [Installation](#installation)
- [Quick Start](#quick-start)
- [Client Modes](#client-modes)
- [Configuration](#configuration)
- [API Reference](#api-reference)
- [File Upload Flow](#file-upload-flow)
- [File Download Flow](#file-download-flow)
- [Telemetry](#telemetry)
- [Development](#development)
- [Releasing](#releasing)
- [Contributing](#contributing)

## Installation

```bash
npm install @microsoft/omnichannel-amsclient --save
```

### CDN

The CDN bundle exposes the SDK on the global namespace:

```ts
const { createAMSClient, FramedClient, FramedlessClient } = window.Microsoft.CRM.Omnichannel.AMS.SDK;
```

## Quick Start

```ts
import createAMSClient from '@microsoft/omnichannel-amsclient';

// Create client (browser — uses iframe isolation)
const client = await createAMSClient({
    framedMode: true,
    debug: false
});

// Initialize with chat token
await client.initialize({ chatToken });

// Upload a file
const objectResponse = await client.createObject(chatToken.chatId, file);
const fileMetadata = await client.uploadDocument(objectResponse.id, file);

// Download a file
const viewStatus = await client.getViewStatus(fileMetadata);
const blob = await client.getView(fileMetadata, viewStatus.view_location);
```

## Client Modes

The library provides two client implementations selected via the `framedMode` config flag:

### FramedClient (`framedMode: true`)

For **browser** environments. Loads a hidden iframe from a CDN blob that contains the `IframeCommunicator`. All AMS API calls execute inside the iframe for cross-origin isolation. Communication between the host page and iframe uses `postMessage`.

- Requires a CDN-hosted iframe bundle (configured via `baseUrl`)
- Supports multiple concurrent instances via `multiClient: true`
- Call `dispose()` to remove the iframe when done

### FramedlessClient (`framedMode: false`)

For **Node.js** and **React Native** environments. Calls AMS APIs directly via `fetch`. Logs a warning if used in a browser (use FramedClient instead for proper CORS handling).

## Configuration

```ts
interface AMSConfig {
    framedMode: boolean;      // true = FramedClient (browser), false = FramedlessClient (Node/RN)
    debug?: boolean;          // Enable console.log/console.time debug output (default: false)
    logger?: PluggableLogger; // Custom telemetry logger
    silentError?: boolean;    // Suppress console.error on failures (default: true)
    multiClient?: boolean;    // Allow multiple FramedClient iframe instances (default: false)
    baseUrl?: string;         // CDN base URL for iframe (FramedClient only)
}
```

## API Reference

Both `FramedClient` and `FramedlessClient` expose the same public API:

### `initialize(initConfig)`

Authenticates with AMS using the provided chat token.

```ts
await client.initialize({
    chatToken: {
        chatId: string;
        token: string;
        regionGTMS?: Record<string, string>;
        amsEndpoint?: string;
        // ...other fields
    }
});
```

### `createObject(chatId, file, chatToken?, supportedImagesMimeTypes?)`

Creates an AMS object for the file. Returns `{ id: string }` (the document ID).

- `chatId` — Conversation ID
- `file` — `File` object
- `chatToken` — Optional override (uses token from `initialize()` by default)
- `supportedImagesMimeTypes` — Optional custom list of image MIME types

### `uploadDocument(documentId, file, chatToken?, supportedImagesMimeTypes?)`

Uploads file content to the AMS object. Returns `FileMetadata`.

- `documentId` — ID from `createObject()` response
- `file` — `File` or `AMSFileInfo` (with `data: ArrayBuffer` for non-browser)

### `getViewStatus(fileMetadata, chatToken?, supportedImagesMimeTypes?)`

Checks the processing status of an uploaded file. Returns `AMSViewStatusResponse` including `view_location`, `content_state`, and `view_state`.

### `getView(fileMetadata, viewLocation, chatToken?, supportedImagesMimeTypes?)`

Downloads the file content. Returns a `Blob`.

- `viewLocation` — URL from `getViewStatus()` response

`getViewStatus` and `getView` reject non-success HTTP responses. A failed download does not return the error body as a `Blob`.
Operation errors preserve their existing message and expose the HTTP `status` when available.
Their `requestUrl` excludes object IDs and query strings. Unrecognized request URLs are omitted.
The updated iframe and frameless client use a fixed failure message with the available HTTP status, not the raw exception message.
Missing view locations and expired content expose `reason` codes `AMSViewLocationMissing` and `AMSContentExpired` in operation errors and failure telemetry.
Only AMS response validation sets these codes. Native failures remain generic, even when their messages match a known AMS failure.

In framed mode, these changes require both the updated parent and the updated CDN iframe.
New parents send `replyOnFailure: true`. Updated iframes return correlated view failures only for these parents.
Older parents retain uncorrelated view failures to prevent false success with undefined file data.
An older iframe can still return an HTTP error body as a successful `Blob` or leave a failed view request pending.
An older iframe can also send raw failure telemetry. The updated parent still forwards that telemetry without sanitizing it.
Framed `skypeTokenAuth` still resolves on failure. Frameless authentication rejects with the available HTTP status.

### `fetchBlob(contentUrl)`

Direct blob download helper. Fetches any URL and returns the response as a `Blob`.

### `dispose()` (FramedClient only)

Removes the iframe element and cleans up internal state. Call when the client is no longer needed.

### Supported Image MIME Types

By default, the following types are treated as images (affecting which AMS API path is used):

- `image/jpeg`
- `image/png`
- `image/gif`
- `image/heic`
- `image/webp`

Override by passing `supportedImagesMimeTypes` to any API method.

## File Upload Flow

```
1. createObject(chatId, file)     → { id: documentId }
2. uploadDocument(documentId, file) → FileMetadata { name, size, type, id, url }
```

Images use the `pish/image` → `imgpsh` API path. Documents use `sharing/file` → `original`.

## File Download Flow

```
1. getViewStatus(fileMetadata)                    → { view_location, content_state, view_state }
2. getView(fileMetadata, response.view_location)  → Blob
```

The `content_state` must not be `expired`. The `view_state` should be `ready`.

## Telemetry

Integrate custom telemetry by providing a `PluggableLogger`:

```ts
interface PluggableLogger {
    logClientSdkTelemetryEvent(logLevel: LogLevel, event: AMSLogData): void;
}
```

The client uses a `ScenarioMarker` internally that emits `Started`, `Completed`, and `Failed` events with elapsed time tracking for each API operation.

`LogLevel` values: `INFO`, `DEBUG`, `WARN`, `ERROR`, `LOG`.

## Development

### Prerequisites

- Node.js 22.x
- npm

### Build

```bash
npm install
npm run build:tsc          # Compile TypeScript → lib/
```

### Build CDN Package

```bash
npm run build:tsc
BASE_URL=https://[blob-url] SDK_VERSION=[version] node ./esbuild.config.js
```

This produces `dist/SDK.js`, `dist/SDK.min.js`, `dist/iframe.js`, `dist/iframe.min.js`, and `dist/iframe.html`.

### Test

```bash
npm test                   # Jest unit tests
npm run lint               # ESLint
```

### CI

- **Pull Request**: Build + test + lint (GitHub Actions, Node 22)
- **npm Release**: Publish main builds and official releases to npm with provenance
- **GitHub Release**: Create release notes and attach the published npm tarball for official `v*` tags
- **Azure Pipelines**: Component Governance scan

## Releasing

See [docs/RELEASING.md](docs/RELEASING.md) for development builds, official npm and GitHub releases, and hotfixes. CDN bundles are deployed through EV2, not from this repository.

The npm framed client loads `<baseUrl>/<version>/iframe.html` for a stable release and `<baseUrl>/latest/iframe.html` for a prerelease version (a version with `-`) on Microsoft CDN hosts (`oc-cdn-*.azureedge.net`, the GCC host `oc-cdn-*.azureedge.us`, and the US Gov blob host). Build metadata (`+build-1`) is ignored when the SDK decides whether a version is a prerelease, but it stays in the path: `1.0.0+build-1` loads `<baseUrl>/1.0.0+build-1/iframe.html`. A custom `baseUrl` keeps the exact version, prerelease included, so a self-hosted iframe must exist at `<baseUrl>/<version>/iframe.html` before you upgrade. Updating the npm package alone does not update that iframe.
Framed HTTP failure handling requires successful CDN publication as well as the npm release.
Local transport tests do not establish deployed CDN behavior, live HTTP 401 handling, or browser CORS behavior.

## Contributing

This project welcomes contributions and suggestions. Most contributions require you to agree to a
Contributor License Agreement (CLA) declaring that you have the right to, and actually do, grant us
the rights to use your contribution. For details, visit https://cla.opensource.microsoft.com.

When you submit a pull request, a CLA bot will automatically determine whether you need to provide
a CLA and decorate the PR appropriately (e.g., status check, comment). Simply follow the instructions
provided by the bot. You will only need to do this once across all repos using our CLA.

This project has adopted the [Microsoft Open Source Code of Conduct](https://opensource.microsoft.com/codeofconduct/).
For more information see the [Code of Conduct FAQ](https://opensource.microsoft.com/codeofconduct/faq/) or
contact [opencode@microsoft.com](mailto:opencode@microsoft.com) with any additional questions or comments.

See also: [Releasing](docs/RELEASING.md) | [Code of Conduct](docs/CODE_OF_CONDUCT.md) | [Security](docs/SECURITY.md) | [Support](docs/SUPPORT.md) | [Changelog](docs/CHANGELOG.md)

## Trademarks

This project may contain trademarks or logos for projects, products, or services. Authorized use of Microsoft
trademarks or logos is subject to and must follow
[Microsoft's Trademark & Brand Guidelines](https://www.microsoft.com/en-us/legal/intellectualproperty/trademarks/usage/general).
Use of Microsoft trademarks or logos in modified versions of this project must not cause confusion or imply Microsoft sponsorship.
Any use of third-party trademarks or logos are subject to those third-party's policies.
