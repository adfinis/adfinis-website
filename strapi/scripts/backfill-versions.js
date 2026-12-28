'use strict';

/**
 * Proof of concept (AW-443). Gives every live page that has no version yet
 * a version 1, so the version history has a base for content that was
 * published before the version-history plugin was installed.
 *
 *   npm run versions:backfill -- --dry-run   # only report what would be stored
 *   npm run versions:backfill                # store the versions
 *
 * It uses the database of the environment it runs in. Safe to run again:
 * pages that already have versions are skipped.
 */

const { createStrapi, compileStrapi } = require('@strapi/strapi');

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const app = await createStrapi(await compileStrapi()).load();
  app.log.level = 'error';

  try {
    const started = Date.now();
    const report = await app.plugin('version-history').service('versions').backfill({ dryRun });

    console.log(dryRun ? 'Dry run: nothing is stored.' : 'Backfill of version history.');
    console.table(report.byContentType);
    console.log(
      `${dryRun ? 'Would create' : 'Created'} ${report.created}, skipped ${report.skipped}, ` +
        `failed ${report.failed.length}, in ${((Date.now() - started) / 1000).toFixed(1)}s`
    );
    for (const failure of report.failed) {
      console.error(`  failed: ${failure.uid} ${failure.documentId} (${failure.locale}): ${failure.error}`);
    }
    process.exitCode = report.failed.length ? 1 : 0;
  } finally {
    await app.destroy();
  }
}

main().then(
  () => process.exit(),
  (error) => {
    console.error(error);
    process.exit(1);
  }
);
