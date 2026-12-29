# Version History

A local Strapi plugin. Each time a page is published it stores a version of
that page. An editor can later copy an older version back into the draft.

Strapi has its own Content History, but that is a paid feature. This plugin
covers what we need from it: restorable versions of published pages, and a
record of who published them.

## What it does

- Stores a version when a tracked page is **published**. Saving a draft
  stores nothing.
- Keeps versions per page and per language, numbered 1, 2, 3, ...
- Records who published (the admin user) and when.
- Restores a version into the **draft**. Restoring never publishes.

## Configuration

In `config/plugins.ts` the plugin is only switched on. It has no options:

```ts
"version-history": {
  enabled: true,
  resolve: "./src/plugins/version-history",
},
```

Which content types get version history is chosen in the admin: see the
settings page below. **Nothing is versioned until a content type is
switched on there**, in every environment separately.

Every version is kept. There is no maximum and nothing is cleaned up, apart
from the versions of a page that is deleted.

## What a version holds

A version is a snapshot of the published page:

- the page's own fields (title, slug, metadata, ...)
- all components and all sections of the dynamic zone, at any depth
- links to other entries (hero, tags, quotes, ...) as a **reference**:
  the document id and a label. The content of the linked entry is not
  stored. Restoring a page never changes a shared entry.
- media as id, name and url

It leaves out the fields Strapi manages itself (ids, dates, `createdBy`,
`locale`, `localizations`).

## When a version is stored

The plugin registers a
[Document Service middleware](https://docs.strapi.io/cms/api/document-service/middlewares)
(`server/capture.js`). It reacts to:

- `publish`
- `create` or `update` with `status: 'published'`

Rules:

- **One version per language.** Publishing several languages at once
  stores one version for each.
- **No duplicates.** Publishing again without a change stores nothing.
- **Baseline.** A page that was already live before it had any version
  (for example: live before this plugin was installed) gets its live
  content stored as version 1 at its next publication. That version has no
  author.
- **Author.** The admin user of the request. A publication by a script or
  an API token has no author; the admin shows "System".
- **Failures do not block publishing.** If storing a version fails, the
  error is logged (`[version-history] ...`) and the page is still published.
- **Unpublishing** stores nothing. **Deleting** a page, or one language of
  it, deletes its versions.

## Restoring

`restore(id)` in `server/services/versions.js` writes the snapshot into the
draft of that page and language. Good to know:

- The published page does not change. No version is added. A new version
  appears when an editor publishes the restored draft.
- Everything in the snapshot is restored, including `slug` and
  `internal_name`.
- **Unique fields.** Strapi checks unique fields when a page is published,
  not when a draft is saved. If another page now uses the restored
  `internal_name`, the restore works, and Strapi refuses to publish the
  draft until the name is changed.
- **Fields that are not translated** (for example `publication_date`) are
  shared by all languages of a page. Strapi copies them to the drafts of
  the other languages on every save, so also on a restore.
- **Links that no longer exist.** If a linked entry or file was deleted
  since the version was made, that link is left out. The result lists these
  in `dropped`.
- **Schema changes.** Fields and section types that were removed from the
  code since are skipped. Fields that were added since are left as they are.

## Settings page

**Settings > Versioning settings** in the admin, under *Global settings*,
has two parts.

**Content types.** Two tabs, *Collection Types* and *Single Types*, laid
out like the permissions of a role. Every content type of the project that
has draft and publish has one checkbox, in the column *Versioning enabled*.
The checkbox in the column heading sets all of the tab. Save applies it at
once, without a restart or a deployment.

- Nothing is switched on at the start. The choice is stored in the
  database, so every environment (local, staging, production) has its own.
- A content type without draft and publish is not listed: a version is
  stored at publication and restored into the draft, and such a type has
  neither. The page explains this.
- Content types of Strapi itself and of plugins are not listed.
- Switching a content type off stops new versions and hides the Versions
  block. Its versions are kept, and come back when it is switched on again.
- The saved list is kept in Strapi's core store (`plugin_version-history_settings`)
  and in memory. With more than one Strapi instance, the other instances
  see a change after their next restart.

**Backfill.** The button *Create missing versions* runs the backfill
described below for the content types that are switched on, and shows what
it did.

The page and its three routes need the permission *Manage the Version
History settings*. Super admins have it. Give it to another role under
Settings > Roles > Settings > Version history.

## Backfill

Without a backfill, a page that was live before the plugin was installed
gets its first version at its next publication (the baseline rule above).
The backfill does this for all pages in one go, so every live page has a
version 1 as its base from day one.

Run it with the button on the settings page, or from the command line:

```
npm run versions:backfill -- --dry-run   # report only, stores nothing
npm run versions:backfill                # store the versions
```

- For every content type that is switched on, each live page in each language
  that has no version yet gets its live content stored as version 1, with
  all its components and sections. It has no author.
- A page that already has versions is skipped, so it is safe to run again.
- It is safe to start twice. A second start while one is running in the
  same Strapi instance waits for that run and gets its report. Across
  instances the database refuses a second version 1.
- A page that was never published is skipped.
- One page that fails does not stop the others. Failures are listed and the
  command exits with code 1.
- It uses the database of the environment it runs in. On DigitalOcean App
  Platform that means running it from the app's console, or as a one-off
  job.

It is `backfill()` in `server/services/versions.js`, called by
`scripts/backfill-versions.js`.

How long it takes: on a copy of production on Postgres 17 (December 2026),
1378 live entries of 16 content types took 20 seconds through the button.
The version table was 5.9 MB afterwards, about 3.5 kB a version. The button
runs the backfill inside one request, so with much more content the
command line is the safer way.

## Admin API

Admin routes, for a logged in admin user. They are not part of the public
content API.

| Route | Returns |
|---|---|
| `GET /version-history/versions?contentType=&documentId=&locale=` | The versions of a page in one language, newest first, and whether it can be restored. `locale` is required for a translated content type. |
| `GET /version-history/versions/:id` | One version with its snapshot. |

**Permissions.** Versions have no permission of their own. A user who may
**update** a content type in the content manager may see its versions.
Everyone else gets `403`.

Settings routes, for roles with *Manage the Version
History settings*:

| Route | What it does |
|---|---|
| `GET /version-history/settings` | Every content type that can be versioned, with `uid`, `displayName` and `enabled`. |
| `PUT /version-history/settings` | Body `{ "contentTypes": [uid, ...] }`: the content types to switch on. 400 for a uid that cannot be versioned. |
| `POST /version-history/backfill` | Runs the backfill and returns its report. |

## Storage

Versions live in the plugin's own content type,
`plugin::version-history.version` (table `version_history_versions`).
Strapi creates the table at startup. It is hidden from the content manager
and the content-type builder.

A unique index on content type, page, language and version number makes
sure a version number is given out once, also when two publications or two
backfills run at the same moment. The one that comes second looks again
and stores nothing when the content is already there. The index does not
cover a content type that is not translated: it stores no language, and a
database does not compare empty values. All content types of this project
that can be versioned are translated.

## Deployment

Nothing extra. The plugin has no build step and no dependencies of its own:

- the server code is plain JavaScript that Strapi loads from
  `src/plugins/version-history`
- the admin code is bundled by `npm run build`, like the rest of the admin

So `npm install`, `npm run build` and `npm run start` on DigitalOcean App
Platform are enough. The `src` folder must be part of the deployed app.

## Tests

```
npm run test
```

| File | Tests |
|---|---|
| `tests/version-history.unit.test.js` | The snapshot functions. No Strapi needed, fast. |
| `tests/version-history.test.js` | Storing, restoring and the admin API, on a real Strapi with a throwaway SQLite database. |

## Code map

| File | Role |
|---|---|
| `server/index.js` | Wires the plugin together. |
| `server/config.js` | Default config and its validation. |
| `server/capture.js` | The middleware that notices a publication. |
| `server/snapshot.js` | Pure functions: entry to snapshot, snapshot to data. |
| `server/services/versions.js` | Stores, lists and restores versions. |
| `server/controllers/versions.js`, `server/routes/index.js` | The admin API. |
| `server/content-types/version/schema.json` | The version table. |
