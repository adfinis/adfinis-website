'use strict';

const { errors } = require('@strapi/utils');

/** Where the choice made in the admin is kept (Strapi's core store). */
const STORE = { type: 'plugin', name: 'version-history' };
const KEY = 'settings';

/**
 * Proof of concept. Which content types get version history.
 *
 * The list starts as `contentTypes` in config/plugins.ts. Once it is saved
 * from the admin settings page, the saved list is used instead.
 *
 * The saved list is kept in memory, because it is asked on every document
 * action. It is read when Strapi starts and updated when it is saved. With
 * more than one Strapi instance, the others see a change after a restart.
 */
const createSettingsService = ({ strapi }) => {
  /** The saved list, or null while the config list applies. */
  let saved = null;

  const store = () => strapi.store(STORE);
  const fromConfig = () => strapi.config.get('plugin::version-history.contentTypes');

  /**
   * Version history hooks into publishing, so it only makes sense for the
   * project's own collection types that have draft and publish.
   */
  const canBeVersioned = (contentType) =>
    contentType.uid.startsWith('api::') &&
    contentType.kind === 'collectionType' &&
    Boolean(contentType.options?.draftAndPublish);

  return {
    /** Reads the saved list. Called when Strapi starts. */
    async load() {
      saved = (await store().get({ key: KEY }))?.contentTypes ?? null;
    },

    trackedContentTypes() {
      return saved ?? fromConfig();
    },

    /** Every content type that can be versioned, and whether it is now. */
    async available() {
      const tracked = this.trackedContentTypes();
      return Object.values(strapi.contentTypes)
        .filter(canBeVersioned)
        .map((contentType) => ({
          uid: contentType.uid,
          displayName: contentType.info.displayName,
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
      saved = unique;
    },

    /** Forgets the saved list, so the list from the config applies again. */
    async reset() {
      await store().delete({ key: KEY });
      saved = null;
    },
  };
};

module.exports = createSettingsService;
