'use strict';

const config = require('./config');
const versionSchema = require('./content-types/version/schema.json');
const { createCaptureMiddleware } = require('./capture');
const versions = require('./services/versions');
const versionsController = require('./controllers/versions');
const routes = require('./routes');

module.exports = {
  register({ strapi }) {
    // In register, so publications during bootstrap are seen as well.
    strapi.documents.use(createCaptureMiddleware(strapi));
  },
  config,
  contentTypes: {
    version: { schema: versionSchema },
  },
  services: { versions },
  controllers: { versions: versionsController },
  routes,
};
