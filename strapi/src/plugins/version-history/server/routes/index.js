'use strict';

/**
 * Admin routes: only reachable for a logged in admin user, under
 * /version-history. The controller checks the rights on the content type.
 */
const route = (method, path, handler) => ({
  method,
  path,
  handler: `versions.${handler}`,
  config: { policies: ['admin::isAuthenticatedAdmin'] },
});

module.exports = {
  admin: {
    type: 'admin',
    routes: [route('GET', '/versions', 'find'), route('GET', '/versions/:id', 'findOne')],
  },
};
