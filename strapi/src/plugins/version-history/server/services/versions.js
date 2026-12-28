'use strict';

const _ = require('lodash');
const { errors } = require('@strapi/utils');
const { buildPopulate, buildSnapshot, snapshotToData } = require('../snapshot');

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

  return {
    isLocalized,

    isTracked(uid) {
      return config('contentTypes').includes(uid);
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
      const previous = await latestIn(scope);
      if (previous && sameSnapshot(previous.snapshot, snapshot)) return null;

      const version = await versions().create({
        data: {
          ...scope,
          versionNumber: (previous?.versionNumber ?? 0) + 1,
          snapshot,
          author: user?.id ?? null,
          authorName: user ? authorNameOf(user) : null,
        },
      });
      await prune(scope);
      return version;
    },

    /** The versions of one page in one language, newest first, without content. */
    list({ uid, documentId, locale }) {
      return versions().findMany({
        where: scopeOf({ uid, documentId, locale }),
        orderBy: { versionNumber: 'desc' },
        select: ['id', 'versionNumber', 'createdAt', 'authorName'],
      });
    },

    findOne(id) {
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
