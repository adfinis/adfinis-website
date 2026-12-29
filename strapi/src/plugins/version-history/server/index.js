'use strict';

const config = require('./config');
const versionSchema = require('./content-types/version/schema.json');
const { createCaptureMiddleware } = require('./capture');
const versions = require('./services/versions');
const versionsController = require('./controllers/versions');
const settings = require('./services/settings');
const settingsController = require('./controllers/settings');
const routes = require('./routes');

module.exports = {
  register({ strapi }) {
    // In register, so publications during bootstrap are seen as well.
    strapi.documents.use(createCaptureMiddleware(strapi));
  },
  async bootstrap({ strapi }) {
    await strapi.plugin('version-history').service('settings').load();

    // Shows up under Settings > Roles, so a role can be given the settings page.
    await strapi.service('admin::permission').actionProvider.registerMany([
      {
        section: 'settings',
        category: 'version history',
        displayName: 'Manage the Version History settings',
        uid: 'settings',
        pluginName: 'version-history',
      },
    ]);
  },
  config,
  contentTypes: {
    version: { schema: versionSchema },
  },
  services: { versions, settings },
  controllers: { versions: versionsController, settings: settingsController },
  routes,
};
