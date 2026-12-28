const PLUGIN_ID = 'version-history';

export default {
  register(app) {
    app.registerPlugin({ id: PLUGIN_ID, name: PLUGIN_ID });

    // Proof of concept: Settings > Version History.
    app.addSettingsLink(
      { id: PLUGIN_ID, intlLabel: { id: `${PLUGIN_ID}.settings.section`, defaultMessage: 'Version History' } },
      {
        id: `${PLUGIN_ID}-settings`,
        intlLabel: { id: `${PLUGIN_ID}.settings.link`, defaultMessage: 'Settings' },
        to: PLUGIN_ID,
        Component: () =>
          import('./SettingsPage').then((module) => ({ default: module.ProtectedSettingsPage })),
        permissions: [{ action: 'plugin::version-history.settings', subject: null }],
      }
    );
  },
};
