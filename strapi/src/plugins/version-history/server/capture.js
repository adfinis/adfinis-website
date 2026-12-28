'use strict';

/** The admin user behind the current request, or null (scripts, API tokens). */
const currentAdminUser = (strapi) => {
  const state = strapi.requestContext.get()?.state;
  return state?.auth?.strategy?.name === 'admin' ? (state.user ?? null) : null;
};

/**
 * Document Service middleware. It runs around every document action and
 * stores a version when a tracked page is published.
 *
 * Strapi publishes in three ways: `publish`, and `create` or `update` with
 * `status: 'published'`. The last two publish internally, without a
 * separate `publish` action, so all three are handled here.
 */
const createCaptureMiddleware = (strapi) => async (context, next) => {
  const { action, params = {} } = context;
  const uid = context.contentType.uid;
  const versions = () => strapi.plugin('version-history').service('versions');

  const publishes =
    action === 'publish' ||
    ((action === 'create' || action === 'update') && params.status === 'published');
  if (!(publishes || action === 'delete') || !versions().isTracked(uid)) {
    return next();
  }

  /**
   * Version history must never stand in the way of publishing or deleting.
   *
   * The content manager publishes inside a database transaction, and the
   * queries below join it. On Postgres one failed query makes a whole
   * transaction unusable, and the publication would be lost with it. A
   * savepoint limits the damage to the plugin's own queries.
   */
  const safely = async (work) => {
    try {
      await (strapi.db.inTransaction() ? strapi.db.savepoint(work) : work());
    } catch (error) {
      strapi.log.error(`[version-history] ${action} of ${uid}: ${error.stack ?? error}`);
    }
  };

  if (publishes && params.documentId) {
    await safely(() => storeBaseline(strapi, uid, params.documentId));
  }

  const result = await next();

  await safely(async () => {
    if (action === 'delete') {
      const locales = new Set((result?.entries ?? []).map((entry) => entry.locale));
      for (const locale of locales) {
        await versions().deleteFor({ uid, documentId: result.documentId, locale });
      }
      return;
    }

    const user = currentAdminUser(strapi);
    const published = action === 'publish' ? result.entries : [result];
    for (const entry of published) {
      await versions().capture({
        uid,
        documentId: entry.documentId,
        locale: entry.locale,
        user,
      });
    }
  });

  return result;
};

/**
 * A page that was live before it had any version gets that live content as
 * version 1, so it can be restored later. Nobody is recorded as its author.
 */
async function storeBaseline(strapi, uid, documentId) {
  const versions = strapi.plugin('version-history').service('versions');
  const live = await strapi.db.query(uid).findMany({
    where: { documentId, publishedAt: { $notNull: true } },
    select: ['locale'],
  });

  for (const { locale } of live) {
    if (!(await versions.hasVersions({ uid, documentId, locale }))) {
      await versions.capture({ uid, documentId, locale, user: null });
    }
  }
}

module.exports = { createCaptureMiddleware };
