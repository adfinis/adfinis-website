'use strict';

const _ = require('lodash');
const { errors } = require('@strapi/utils');
const { buildPopulate, buildSnapshot, snapshotToData } = require('../snapshot');

/** The largest id the database can hold (a 32 bit integer). */
const MAX_ID = 2147483647;
/** How often a version is offered again when its number was taken meanwhile. */
const MAX_ATTEMPTS = 3;

/** The unique index on the version number refused the row: Postgres, SQLite, MySQL. */
const isNumberTaken = (error) =>
  error?.code === '23505' ||
  error?.code === 'ER_DUP_ENTRY' ||
  String(error?.code).startsWith('SQLITE_CONSTRAINT') ||
  /unique constraint/i.test(error?.message ?? '');

const VERSION_UID = 'plugin::version-history.version';

/** The first of these fields that has a value names a related entry. */
const LABEL_FIELDS = ['internal_name', 'name', 'title', 'slug'];

const labelOf = (uid, entry) => {
  const field = LABEL_FIELDS.find((name) => entry[name]);
  return String(field ? entry[field] : entry.documentId);
};

const authorNameOf = (user) =>
  [user.firstname, user.lastname].filter(Boolean).join(' ') || user.username || user.email;

/**
 * Two snapshots are the same when their content is the same. The order of
 * the keys does not count: Postgres returns stored JSON with reordered keys.
 */
const sameSnapshot = (first, second) => _.isEqual(first, second);

const createVersionsService = ({ strapi }) => {
  const versions = () => strapi.db.query(VERSION_UID);
  const config = (key) => strapi.config.get(`plugin::version-history.${key}`);
  const getModel = (uid) => strapi.getModel(uid);
  /** The content types that get version history: see services/settings.js. */
  const trackedContentTypes = () =>
    strapi.plugin('version-history').service('settings').trackedContentTypes();

  const isLocalized = (uid) =>
    Boolean(strapi.plugin('i18n')?.service('content-types').isLocalizedContentType(getModel(uid)));

  /** The filter for all versions of one page in one language. */
  const scopeOf = ({ uid, documentId, locale }) => ({
    contentType: uid,
    relatedDocumentId: documentId,
    ...(locale && isLocalized(uid) ? { locale } : {}),
  });

  const latestIn = (scope) =>
    versions().findOne({ where: scope, orderBy: { versionNumber: 'desc' } });

  const prune = async (scope) => {
    const max = config('maxVersions');
    if (!max) return;

    const tooOld = await versions().findMany({
      where: scope,
      orderBy: { versionNumber: 'desc' },
      offset: max,
      select: ['id'],
    });
    if (tooOld.length) {
      await versions().deleteMany({ where: { id: { $in: tooOld.map((version) => version.id) } } });
    }
  };

  /** The backfill that is running in this Strapi instance, if any. */
  let runningBackfill = null;

  /**
   * Runs a query so that its failure does not spoil a transaction it is
   * part of. On Postgres one failed query makes the whole transaction
   * unusable; a savepoint keeps that to this query.
   */
  const onItsOwn = (work) => (strapi.db.inTransaction() ? strapi.db.savepoint(work) : work());

  return {
    isLocalized,

    isTracked(uid) {
      return trackedContentTypes().includes(uid);
    },

    /**
     * Stores the published entry of a page as its next version.
     * Returns null when nothing is published, or when the content is the
     * same as in the latest version.
     */
    async capture({ uid, documentId, locale, user }) {
      const entry = await strapi.documents(uid).findOne({
        documentId,
        locale,
        status: 'published',
        populate: buildPopulate(uid, getModel),
      });
      if (!entry) return null;

      // through JSON, so dates compare the same before and after storing
      const snapshot = JSON.parse(JSON.stringify(buildSnapshot(entry, uid, getModel, labelOf)));
      const scope = scopeOf({ uid, documentId, locale: entry.locale });

      // Someone else can store a version of the same page at the same
      // moment: a second backfill, or a publication on another instance.
      // The database then refuses the number that was just taken. Look
      // again: mostly the other one stored this very content.
      for (let attempt = 1; ; attempt += 1) {
        const previous = await latestIn(scope);
        if (previous && sameSnapshot(previous.snapshot, snapshot)) return null;

        try {
          const version = await onItsOwn(() =>
            versions().create({
              data: {
                ...scope,
                versionNumber: (previous?.versionNumber ?? 0) + 1,
                snapshot,
                author: user?.id ?? null,
                authorName: user ? authorNameOf(user) : null,
              },
            })
          );
          await prune(scope);
          return version;
        } catch (error) {
          if (!isNumberTaken(error) || attempt === MAX_ATTEMPTS) throw error;
        }
      }
    },

    /** The versions of one page in one language, newest first, without content. */
    list({ uid, documentId, locale }) {
      return versions().findMany({
        where: scopeOf({ uid, documentId, locale }),
        orderBy: { versionNumber: 'desc' },
        select: ['id', 'versionNumber', 'createdAt', 'authorName'],
      });
    },

    /** `id` may be text, as it comes from a url. Null when there is no such version. */
    async findOne(id) {
      // Postgres answers an id that is not a whole number in range with an error
      if (!/^[1-9]\d{0,9}$/.test(String(id)) || Number(id) > MAX_ID) return null;

      return versions().findOne({
        where: { id },
        populate: { author: { select: ['id', 'firstname', 'lastname', 'username'] } },
      });
    },

    /**
     * Copies the content of a version into the draft of its page.
     * The published page does not change and no version is added: that
     * happens when an editor publishes the restored draft.
     *
     * Returns the links that could not be restored in `dropped`.
     */
    async restore(id) {
      const version = await versions().findOne({ where: { id } });
      if (!version) throw new errors.NotFoundError('Version not found');

      const { contentType: uid, relatedDocumentId: documentId, locale } = version;
      const stillExists = async (kind, targetUid, reference) => {
        const where =
          kind === 'media'
            ? { id: reference.id }
            : {
                documentId: reference.documentId,
                // a translated entry must exist in the language of the page
                ...(locale && isLocalized(targetUid) ? { locale } : {}),
              };
        return (await strapi.db.query(targetUid).count({ where })) > 0;
      };
      const { data, dropped } = await snapshotToData(
        version.snapshot,
        uid,
        getModel,
        stillExists
      );

      // No status: this writes the draft only.
      const draft = await strapi.documents(uid).update({ documentId, locale, data });
      if (!draft) throw new errors.NotFoundError('The page of this version no longer exists');

      return { documentId, locale, dropped };
    },

    /**
     * Proof of concept. Gives every live page that has no version yet a
     * version 1, so the content at the moment of the backfill is the base
     * every later change is compared with.
     *
     * Safe to run again, and safe to start twice: a page that has versions
     * is skipped. One page that fails does not stop the others. With `dryRun` nothing is stored and
     * the report tells what would be created.
     */
    async backfill({ dryRun = false } = {}) {
      // A dry run stores nothing, so it never has to wait.
      if (dryRun) return this.runBackfill({ dryRun });

      // One at a time: a second call while one runs gets the report of that run.
      runningBackfill ??= this.runBackfill({ dryRun }).finally(() => {
        runningBackfill = null;
      });
      return runningBackfill;
    },

    async runBackfill({ dryRun }) {
      const report = { dryRun, created: 0, skipped: 0, failed: [], byContentType: {} };

      for (const uid of trackedContentTypes()) {
        if (!getModel(uid)) continue;

        const live = await strapi.db.query(uid).findMany({
          where: { publishedAt: { $notNull: true } },
          select: ['documentId', 'locale'],
        });
        const counts = { live: live.length, created: 0, skipped: 0, failed: 0 };
        report.byContentType[uid] = counts;

        // One page at a time: each needs a deep read of all its sections.
        for (const { documentId, locale } of live) {
          try {
            if (await this.hasVersions({ uid, documentId, locale })) {
              counts.skipped += 1;
            } else {
              // null: another instance stored it in the meantime
              const stored = dryRun || (await this.capture({ uid, documentId, locale, user: null }));
              counts[stored ? 'created' : 'skipped'] += 1;
            }
          } catch (error) {
            counts.failed += 1;
            report.failed.push({ uid, documentId, locale, error: error.message });
          }
        }

        report.created += counts.created;
        report.skipped += counts.skipped;
      }
      return report;
    },

    async hasVersions({ uid, documentId, locale }) {
      return (await versions().count({ where: scopeOf({ uid, documentId, locale }) })) > 0;
    },

    async deleteFor({ uid, documentId, locale }) {
      await versions().deleteMany({ where: scopeOf({ uid, documentId, locale }) });
    },
  };
};

module.exports = createVersionsService;
module.exports.sameSnapshot = sameSnapshot;
module.exports.VERSION_UID = VERSION_UID;
