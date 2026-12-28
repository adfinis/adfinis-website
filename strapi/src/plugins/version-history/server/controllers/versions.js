'use strict';

const { errors } = require('@strapi/utils');
const { diffSnapshots, listContent } = require('../diff');

const createVersionsController = ({ strapi }) => {
  const versions = () => strapi.plugin('version-history').service('versions');

  /**
   * Version history has no permissions of its own. Whoever may update a
   * content type in the content manager may see and restore its versions.
   */
  const assertCanUpdate = (ctx, uid) => {
    const checker = strapi
      .plugin('content-manager')
      .service('permission-checker')
      .create({ userAbility: ctx.state.userAbility, model: uid });
    if (checker.cannot.update()) throw new errors.ForbiddenError();
  };

  /** Loads the version named in the url and checks access to its page. */
  const versionFor = async (ctx) => {
    const version = await versions().findOne(ctx.params.id);
    if (!version) throw new errors.NotFoundError('Version not found');
    assertCanUpdate(ctx, version.contentType);
    return version;
  };

  const scopeOf = (version) => ({
    uid: version.contentType,
    documentId: version.relatedDocumentId,
    locale: version.locale,
  });

  return {
    async find(ctx) {
      const { contentType: uid, documentId, locale } = ctx.query;
      if (!uid || !documentId) {
        throw new errors.ValidationError('contentType and documentId are required');
      }
      if (!versions().isTracked(uid)) {
        return { data: [], meta: { tracked: false, currentVersionNumber: null, canRestore: false } };
      }
      assertCanUpdate(ctx, uid);
      if (!locale && versions().isLocalized(uid)) {
        // without it, the versions of all languages would be mixed
        throw new errors.ValidationError('locale is required for a translated content type');
      }

      const found = await versions().list({ uid, documentId, locale });
      return {
        data: found.map((version, index) => ({ ...version, isCurrent: index === 0 })),
        meta: {
          tracked: true,
          currentVersionNumber: found[0]?.versionNumber ?? null,
          canRestore: found.length > 1,
        },
      };
    },

    async findOne(ctx) {
      const version = await versionFor(ctx);
      const [current] = await versions().list(scopeOf(version));
      const previous = await versions().previousOf(version);

      return {
        data: {
          id: version.id,
          versionNumber: version.versionNumber,
          createdAt: version.createdAt,
          authorName: version.authorName,
          isCurrent: current.id === version.id,
          contentType: version.contentType,
          relatedDocumentId: version.relatedDocumentId,
          locale: version.locale,
          snapshot: version.snapshot,
          // what this version changed, compared with the one before it
          isInitial: !previous,
          changes: diffSnapshots(previous?.snapshot ?? null, version.snapshot),
          // a first version has nothing to compare with: list all it contains
          content: previous ? null : listContent(version.snapshot),
        },
      };
    },

    async restore(ctx) {
      const version = await versionFor(ctx);

      return { data: await versions().restore(version.id) };
    },
  };
};

module.exports = createVersionsController;
