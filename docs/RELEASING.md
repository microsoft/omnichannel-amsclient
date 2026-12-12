# Releasing @microsoft/omnichannel-amsclient

## How npm Publishing Works

This package uses **GitHub Actions OIDC trusted publishing** — no npm tokens or secrets are needed. The `npm-release.yml` workflow handles everything.

The build job validates release metadata, installs with `npm ci --ignore-scripts`, and builds and packs the package. The publish job receives OIDC permission and publishes only that tarball.

### Dev Versions (Automatic)

Every push to `main` automatically publishes a dev version to npm:

```
0.2.0-main.42.gabc1234
      ^^^^^^^^^^^^^^^
      branch + workflow run number + short commit SHA (prepared locally)
```

- **npm dist-tag**: `next`
- **Install**: Use `npm install @microsoft/omnichannel-amsclient@next` for the current beta. Pin an exact version for reproducible builds.
- **Triggered by**: Any merge/push to the `main` branch

Main publishes do not change `latest`. A stable version tag publishes `latest`.

Earlier main builds used `latest`, so `latest` can still point to a `-main` prerelease. This workflow does not repair that. A maintainer must move `latest` back to the last stable version once, as a separately approved step:

```bash
npm dist-tag add @microsoft/omnichannel-amsclient@<last-stable-version> latest
```

After each main publish, the workflow creates a GitHub prerelease `vVERSION-main.RUN.gSHA` on that commit. The workflow run number comes first, so a newer main build always has a higher SemVer precedence than an older one. The `g` before the 7-character commit SHA keeps the identifier valid SemVer when the SHA has only digits. If `main` moved to a newer commit, or `next` already has a build from the same or a later run, the publish job skips the `next` publish and the GitHub prerelease. As a result, a re-run of an old build cannot move `next` backwards. It uses GitHub-generated notes and attaches no tarball. This workflow does not retag an existing version.

### Official Releases (Release PR and Tag)

Use an approved semantic version. In the examples below, replace `0.2.1` and `81` with the new version and pull-request number.

```bash
VERSION=0.2.1
PR_NUMBER=81
```

1. **Create a release branch from current `upstream/main`.**

   ```bash
   git fetch upstream
   git checkout -b "release/v$VERSION" upstream/main
   ```

2. **Set the version in `package.json` and `package-lock.json`.**

   ```bash
   npm version "$VERSION" --no-git-tag-version
   ```

3. **Finalize `docs/CHANGELOG.md`.**

   Move all release entries below `## [$VERSION] - YYYY-MM-DD`. Keep a new `## [Unreleased]` section above that heading.

4. **Open a pull request.**

   Include `package.json`, `package-lock.json`, and `docs/CHANGELOG.md`. Merge the pull request only after all required checks pass.

   The merge to `main` publishes a `VERSION-main.RUN.gSHA` prerelease with the npm `next` dist-tag. It does not publish to `latest`.

5. **Get the pull-request merge commit.**

   ```bash
   MERGE_SHA=$(gh pr view "$PR_NUMBER" --repo microsoft/omnichannel-amsclient --json mergeCommit --jq '.mergeCommit.oid')
   test -n "$MERGE_SHA"
   ```

6. **Get explicit approval for the stable release.**

   A stable build loads `<version>/iframe.html` from the CDN. EV2 builds that file from the npm package, so publish to npm first, then deploy it with EV2. Hosts must not upgrade until `<version>/iframe.html` returns HTTP 200 on every CDN host. See [CDN Release](#cdn-release).

7. **Create an annotated tag on that merge commit.**

   ```bash
   git fetch upstream --tags
   git tag -a "v$VERSION" "$MERGE_SHA" -m "Release v$VERSION"
   git push upstream "v$VERSION"
   ```

   The tag must equal `v` plus the version in `package.json`. The workflow rejects mismatched tags, prerelease tags, and versions with build metadata (`+`).

8. **Wait for the tag workflows.**

Do not use **Run workflow** for an official release. The pushed tag starts the npm workflow.

The npm workflow publishes the package with `--tag latest`. It then creates GitHub Release `v$VERSION` with notes and the published npm tarball.

### GitHub Release Notes

The workflow removes `v` from the tag. For example, it converts `v0.2.1` to `0.2.1`.

It finds `## [0.2.1]` in `docs/CHANGELOG.md`. It copies that section until the next `## [` version heading.

The npm build requires a non-empty matching changelog section for each stable tag. The workflow uses that section as the GitHub Release body.

The workflow packs the package once. It publishes that `.tgz` file to npm and attaches the same file to the GitHub Release.

### CDN Release

This repository does not deploy the CDN. No GitHub workflow uploads bundles to `https://oc-cdn-ocprod.azureedge.net/livechatwidget/amsclient`. The CDN bundles are deployed outside this repository through EV2. This repository does not define the EV2 host, version mapping, or `latest` behavior.

The npm package loads the iframe from the CDN. `FramedClient` uses the `package.json` version, so a stable build loads `<baseUrl>/<version>/iframe.html`. A prerelease on Microsoft CDN hosts loads `<baseUrl>/latest/iframe.html`. EV2 builds the CDN files from the npm package, so publish to npm first. Then run the EV2 stages until `<version>/iframe.html` returns HTTP 200 on every CDN host. Until then, a framed client on the new version fails in `setup()`, so hosts must not upgrade before that check passes. Because of that fallback, EV2 must also upload `livechatwidget/amsclient/latest/` to every host, and `latest/iframe.html` must return HTTP 200 on each host before release.

### Verifying a Publish

```bash
# Read the version selected by latest
npm view @microsoft/omnichannel-amsclient version

# Read all dist-tags
npm view @microsoft/omnichannel-amsclient dist-tags

# Check the official version
npm view "@microsoft/omnichannel-amsclient@$VERSION" version

# Check a specific dev version
npm view @microsoft/omnichannel-amsclient@0.2.0-main.42.gabc1234 version

# Check the GitHub Release and its asset
gh release view "v$VERSION" --repo microsoft/omnichannel-amsclient

# Check the versioned CDN bundle
curl -I "https://oc-cdn-ocprod.azureedge.net/livechatwidget/amsclient/$VERSION/iframe.html"

# Check that the prerelease fallback exists on the 3 default host names (expect HTTP 200); see the P4 host list for all 17
for HOST in oc-cdn-ocprod.azureedge.net oc-cdn-public.azureedge.net oc-cdn-ocprod.azureedge.us; do
  curl -sI -o /dev/null -w "%{http_code} $HOST\n" "https://$HOST/livechatwidget/amsclient/latest/iframe.html"
done
```

### Tag Format

| Tag pattern | What publishes | npm dist-tag |
|-------------|---------------|--------------|
| `v*` (e.g. `v0.2.1`) | Release version from `package.json` | `latest` |
| Push to `main` | Beta version `X.Y.Z-main.<run>.g<sha>` | `next` |
| Push to `hotfix/*` | Hotfix version from `package.json` | `hotfix` |

Manual runs on other refs fail before dependency installation. Stable tags must match a stable semantic version in `package.json`.

### Hotfix Versions

For urgent fixes that need to ship against an older release (not `main`), use a hotfix branch:

1. **Create a hotfix branch** from the target commit:
   ```bash
   git checkout -b hotfix/<name> <base-commit-sha>
   ```

2. **Set the version** in `package.json` using prerelease format:
   ```
   "version": "0.1.12-hotfix.<name>.1"
   ```

3. **Apply the fix**.

4. **Commit and push** the hotfix branch to the upstream repo:
   ```bash
   git push upstream hotfix/<name>
   ```

5. The `npm-release.yml` workflow triggers on `hotfix/**` branches. On hotfix branches, main prerelease version preparation is **skipped** — the version in `package.json` is used as-is. The npm dist-tag is `hotfix` (not `latest`).

6. **Verify the publish**:
   ```bash
   npm view @microsoft/omnichannel-amsclient@0.1.12-hotfix.<name>.1
   ```

Do not create a `v*` tag for a hotfix prerelease. Tags that contain `-` (for example `v1.2.3-main.42.gabc1234`) do not start the npm release workflow, and the npm workflow also rejects prerelease versions, so they cannot move `latest`.

#### Hotfix Version Naming Convention

```
<base-version>-hotfix.<descriptor>.<iteration>
```

- `base-version`: The version the hotfix is based on (e.g., `0.1.12`)
- `descriptor`: Short kebab-case name for the fix (e.g., `enau`)
- `iteration`: Increment if multiple attempts are needed (start at `1`)

Example: `0.1.12-hotfix.enau.1`

### Important Notes

- **Published versions**: npm does not permit a second publish of the same version. Use a new version after npm accepts a bad publish.
- **Trusted publisher**: Configured on npmjs.com to trust `microsoft/omnichannel-amsclient` → `npm-release.yml`. No npm tokens needed.
- **Provenance**: All publishes include a signed provenance statement verifiable on npmjs.com.
- **Release notes**: Stable tags require a non-empty matching changelog section. Main prereleases use GitHub-generated notes.
- **Release asset**: Stable GitHub Releases contain the exact published npm tarball. Main prereleases do not attach a tarball.
