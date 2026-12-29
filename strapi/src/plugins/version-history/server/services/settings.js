'use strict';

const { errors } = require('@strapi/utils');

/** Where the choice made in the admin is kept (Strapi's core store). */
const STORE = { type: 'plugin', name: 'version-history' };
const KEY = 'settings';

/**
 * Proof of concept. Which content types get version history.
 *
 * This is chosen in the admin, under Settings > Version History, for any
 * single or collection type of the project. Nothing is versioned until a
 * content type is switched on there.
 *
 * The list is kept in memory, because it is asked on every document
 * action. It is read when Strapi starts and updated when it is saved. With
 * more than one Strapi instance, the others see a change after a restart.
 */
const createSettingsService = ({ strapi }) => {
  let tracked = [];

  const store = () => strapi.store(STORE);

  /** The project's own content types: not those of Strapi or of plugins. */
  const isOwn = (contentType) => contentType.uid.startsWith('api::');

  /**
   * A version is stored when a page is published, and a restore goes into
   * the draft. A content type without draft and publish has neither.
   */
  const canBeVersioned = (contentType) =>
    isOwn(contentType) && Boolean(contentType.options?.draftAndPublish);

  return {
    /** Reads the saved list. Called when Strapi starts. */
    async load() {
      tracked = (await store().get({ key: KEY }))?.contentTypes ?? [];
    },

    trackedContentTypes() {
      return tracked;
    },

    /** Every content type of the project, and whether it is versioned now. */
    async available() {
      return Object.values(strapi.contentTypes)
        .filter(isOwn)
        .map((contentType) => ({
          uid: contentType.uid,
          displayName: contentType.info.displayName,
          kind: contentType.kind,
          versionable: canBeVersioned(contentType),
          enabled: tracked.includes(contentType.uid),
        }))
        .sort((first, second) => first.displayName.localeCompare(second.displayName));
    },

    /**
     * Saves which content types are versioned. Versions that exist are
     * never deleted by this: switching a type off only stops new ones.
     */
    async update({ contentTypes }) {
      if (!Array.isArray(contentTypes) || contentTypes.some((uid) => typeof uid !== 'string')) {
        throw new errors.ValidationError('contentTypes must be a list of content type uids');
      }
      for (const uid of contentTypes) {
        const contentType = strapi.contentTypes[uid];
        if (!contentType || !canBeVersioned(contentType)) {
          throw new errors.ValidationError(`${uid} cannot have version history`);
        }
      }

      const unique = [...new Set(contentTypes)];
      await store().set({ key: KEY, value: { contentTypes: unique } });
      tracked = unique;
    },
  };
};

module.exports = createSettingsService;
