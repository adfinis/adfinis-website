'use strict';

/** Proof of concept: the settings page of the plugin in the admin. */
const createSettingsController = ({ strapi }) => {
  const settings = () => strapi.plugin('version-history').service('settings');
  const versions = () => strapi.plugin('version-history').service('versions');

  const current = async () => ({ data: { contentTypes: await settings().available() } });

  return {
    find() {
      return current();
    },

    async update(ctx) {
      await settings().update({ contentTypes: ctx.request.body?.contentTypes });
      return current();
    },

    async backfill() {
      return { data: await versions().backfill() };
    },
  };
};

module.exports = createSettingsController;
