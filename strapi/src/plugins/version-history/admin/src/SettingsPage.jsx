import * as React from 'react';
import { Box, Button, Checkbox, Flex, Tabs, Typography } from '@strapi/design-system';
import { Check } from '@strapi/icons';
import { Layouts, Page, useFetchClient, useNotification } from '@strapi/strapi/admin';

/** The right to open this page: given per role under Settings > Roles. */
const PERMISSIONS = [{ action: 'plugin::version-history.settings', subject: null }];

const KINDS = [
  { kind: 'collectionType', title: 'Collection Types' },
  { kind: 'singleType', title: 'Single Types' },
];

/** The measures of the permissions table on Strapi's role page. */
const LABEL_WIDTH = '20rem';
const CELL_WIDTH = '16rem';
const ROW_HEIGHT = '5.3rem';

/**
 * One tab of content types, laid out like the permissions of a role: a
 * column heading with a checkbox for all of them, and one row per content
 * type with a single checkbox.
 */
const ContentTypeTable = ({ contentTypes, enabled, onToggle, onToggleAll }) => {
  if (!contentTypes.length) {
    return (
      <Box padding={6}>
        <Typography textColor="neutral600">No content types with draft and publish.</Typography>
      </Box>
    );
  }

  const count = contentTypes.filter((type) => enabled.includes(type.uid)).length;
  const all = count === contentTypes.length;

  return (
    <Box background="neutral0">
      <Box paddingTop={6} paddingBottom={4} style={{ paddingLeft: LABEL_WIDTH }}>
        <Flex width={CELL_WIDTH} direction="column" alignItems="center" gap={3}>
          <Typography variant="sigma" textColor="neutral500">
            Versioning enabled
          </Typography>
          <Checkbox
            aria-label="Versioning enabled for all"
            checked={count > 0 && !all ? 'indeterminate' : all}
            onCheckedChange={(value) => onToggleAll(contentTypes, Boolean(value))}
          />
        </Flex>
      </Box>
      {contentTypes.map((type, index) => (
        <Flex
          key={type.uid}
          height={ROW_HEIGHT}
          alignItems="center"
          background={index % 2 === 0 ? 'neutral100' : 'neutral0'}
        >
          <Flex width={LABEL_WIDTH} shrink={0} paddingLeft={6} paddingRight={2}>
            <Typography ellipsis title={type.uid}>
              {type.displayName}
            </Typography>
          </Flex>
          <Flex width={CELL_WIDTH} shrink={0} justifyContent="center">
            <Checkbox
              aria-label={`Versioning enabled for ${type.displayName}`}
              checked={enabled.includes(type.uid)}
              onCheckedChange={(value) => onToggle(type.uid, Boolean(value))}
            />
          </Flex>
        </Flex>
      ))}
    </Box>
  );
};

const Card = ({ title, description, children }) => (
  <Box background="neutral0" hasRadius shadow="filterShadow" paddingTop={6} paddingBottom={6} paddingLeft={7} paddingRight={7}>
    <Flex direction="column" alignItems="stretch" gap={4}>
      <Flex direction="column" alignItems="stretch" gap={1}>
        <Typography variant="delta" tag="h2">
          {title}
        </Typography>
        <Typography textColor="neutral600">{description}</Typography>
      </Flex>
      {children}
    </Flex>
  </Box>
);

/** What the last backfill did, per content type that had live pages. */
const BackfillReport = ({ report, names }) => {
  const rows = Object.entries(report.byContentType).filter(([, counts]) => counts.live > 0);

  return (
    <Flex direction="column" alignItems="stretch" gap={2} role="status">
      <Typography fontWeight="bold">
        {report.created
          ? `Created version 1 for ${report.created} live ${report.created === 1 ? 'page' : 'pages'}.`
          : 'Every live page already has a version. Nothing was created.'}
      </Typography>
      {rows.map(([uid, counts]) => (
        <Typography key={uid} textColor="neutral600">
          {names[uid] ?? uid}: {counts.created} created, {counts.skipped} already had versions
          {counts.failed ? `, ${counts.failed} failed` : ''}
        </Typography>
      ))}
      {report.failed.map((failure) => (
        <Typography key={`${failure.uid}-${failure.documentId}-${failure.locale}`} textColor="danger600">
          Failed: {names[failure.uid] ?? failure.uid} {failure.documentId} ({failure.locale}): {failure.error}
        </Typography>
      ))}
    </Flex>
  );
};

/**
 * Proof of concept. Settings > Version History:
 * - choose which content types get version history
 * - give live pages that have no version yet their version 1 (backfill)
 */
const SettingsPage = () => {
  const { get, put, post } = useFetchClient();
  const { toggleNotification } = useNotification();
  /** As saved on the server, and as chosen on screen. */
  const [contentTypes, setContentTypes] = React.useState(null);
  const [enabled, setEnabled] = React.useState([]);
  const [failedToLoad, setFailedToLoad] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);
  const [isBackfilling, setIsBackfilling] = React.useState(false);
  const [report, setReport] = React.useState(null);

  const show = React.useCallback((types) => {
    setContentTypes(types);
    setEnabled(types.filter((type) => type.enabled).map((type) => type.uid));
  }, []);

  React.useEffect(() => {
    let ignore = false;
    get('/version-history/settings').then(
      ({ data }) => !ignore && show(data.data.contentTypes),
      () => !ignore && setFailedToLoad(true)
    );
    return () => {
      ignore = true;
    };
  }, [get, show]);

  if (failedToLoad) return <Page.Error />;
  if (!contentTypes) return <Page.Loading />;

  const saved = contentTypes.filter((type) => type.enabled).map((type) => type.uid);
  const isChanged = saved.length !== enabled.length || saved.some((uid) => !enabled.includes(uid));
  const names = Object.fromEntries(contentTypes.map((type) => [type.uid, type.displayName]));
  const messageOf = (error) => error?.response?.data?.error?.message ?? 'Something went wrong.';

  const toggle = (uid, on) =>
    setEnabled((current) => (on ? [...current, uid] : current.filter((other) => other !== uid)));

  const toggleAll = (types, on) =>
    setEnabled((current) => {
      const uids = types.map((type) => type.uid);
      const others = current.filter((uid) => !uids.includes(uid));
      return on ? [...others, ...uids] : others;
    });

  const save = async (event) => {
    event.preventDefault();
    setIsSaving(true);
    try {
      const { data } = await put('/version-history/settings', { contentTypes: enabled });
      show(data.data.contentTypes);
      toggleNotification({ type: 'success', message: 'Version History settings saved.' });
    } catch (error) {
      toggleNotification({ type: 'danger', message: messageOf(error) });
    } finally {
      setIsSaving(false);
    }
  };

  const backfill = async () => {
    setIsBackfilling(true);
    setReport(null);
    try {
      const { data } = await post('/version-history/backfill');
      setReport(data.data);
    } catch (error) {
      toggleNotification({ type: 'danger', message: messageOf(error) });
    } finally {
      setIsBackfilling(false);
    }
  };

  return (
    <Page.Main aria-busy={isSaving || isBackfilling}>
      <Page.Title>Settings - Version History</Page.Title>
      <form onSubmit={save}>
        <Layouts.Header
          title="Version History"
          subtitle="Choose which content gets a version at every publication"
          primaryAction={
            <Button type="submit" startIcon={<Check />} disabled={!isChanged} loading={isSaving}>
              Save
            </Button>
          }
        />
        <Layouts.Content>
          <Flex direction="column" alignItems="stretch" gap={7}>
            <Box background="neutral0" hasRadius shadow="filterShadow">
              <Box paddingTop={6} paddingBottom={6} paddingLeft={7} paddingRight={7}>
                <Flex direction="column" alignItems="stretch" gap={1}>
                  <Typography variant="delta" tag="h2">
                    Content types
                  </Typography>
                  <Typography textColor="neutral600">
                    Nothing is versioned until it is switched on here. A content type that is
                    switched on gets a new version each time one of its entries is published.
                    Switching it off stops new versions. The versions that exist are kept.
                  </Typography>
                  <Typography textColor="neutral600">
                    Only content types with draft and publish are listed. A version is stored when
                    an entry is published, and a restore is put in its draft. A content type
                    without draft and publish has neither. To add one, turn on draft and publish
                    for it in the Content-Type Builder.
                  </Typography>
                </Flex>
              </Box>
              <Tabs.Root defaultValue={KINDS[0].kind}>
                <Tabs.List aria-label="Content types by kind">
                  {KINDS.map(({ kind, title }) => (
                    <Tabs.Trigger key={kind} value={kind}>
                      {title}
                    </Tabs.Trigger>
                  ))}
                </Tabs.List>
                {KINDS.map(({ kind }) => (
                  <Tabs.Content key={kind} value={kind}>
                    <ContentTypeTable
                      contentTypes={contentTypes.filter((type) => type.kind === kind)}
                      enabled={enabled}
                      onToggle={toggle}
                      onToggleAll={toggleAll}
                    />
                  </Tabs.Content>
                ))}
              </Tabs.Root>
            </Box>

            <Card
              title="Backfill"
              description="For content that was published before version history was switched on. Every live page that has no version yet gets its live content stored as version 1. Pages that already have versions are left alone, so it is safe to run more than once."
            >
              <Flex direction="column" alignItems="flex-start" gap={2}>
                <Button
                  variant="secondary"
                  onClick={backfill}
                  loading={isBackfilling}
                  disabled={isChanged || !saved.length}
                >
                  Create missing versions
                </Button>
                {isChanged && (
                  <Typography variant="pi" textColor="neutral600">
                    Save your changes first: the backfill uses the saved content types.
                  </Typography>
                )}
                {!isChanged && !saved.length && (
                  <Typography variant="pi" textColor="neutral600">
                    No content type is switched on.
                  </Typography>
                )}
              </Flex>
              {report && <BackfillReport report={report} names={names} />}
            </Card>
          </Flex>
        </Layouts.Content>
      </form>
    </Page.Main>
  );
};

const ProtectedSettingsPage = () => (
  <Page.Protect permissions={PERMISSIONS}>
    <SettingsPage />
  </Page.Protect>
);

export { ProtectedSettingsPage, PERMISSIONS };
