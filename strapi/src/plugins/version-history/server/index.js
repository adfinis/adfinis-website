'use strict';

const config = require('./config');
const versionSchema = require('./content-types/version/schema.json');

module.exports = {
  config,
  contentTypes: {
    version: { schema: versionSchema },
  },
};
