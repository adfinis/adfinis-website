import * as React from 'react';
import { Button, Flex, Typography } from '@strapi/design-system';
import { useFetchClient, useForm, useNotification } from '@strapi/strapi/admin';
import { RestoreModal } from './RestoreModal';

/**
 * After a restore the page is reloaded, so the edit view shows the restored
 * draft. The message for the editor is kept here until the page is back.
 */
const NOTICE_KEY = 'version-history.restored';

const noticeFor = (version, { dropped }) => {
  const restored = `Version ${version.versionNumber} restored as draft.`;
  if (!dropped.length) return restored;
  const labels = dropped.map((link) => link.label).join(', ');
  return `${restored} Some links no longer exist and were left out: ${labels}`;
};

const readNotice = () => {
  try {
    return JSON.parse(window.sessionStorage.getItem(NOTICE_KEY));
  } catch {
    return null;
  }
};

/**
 * Shows the message of a restore that happened just before a reload.
 * Only on the page that was restored: the message is dropped elsewhere.
 */
const useRestoredNotice = (documentId) => {
  const { toggleNotification } = useNotification();

  React.useEffect(() => {
    if (!documentId) return;
    const notice = readNotice();
    window.sessionStorage.removeItem(NOTICE_KEY);
    if (notice?.documentId === documentId) {
      toggleNotification({ type: 'success', message: notice.message, timeout: 8000 });
    }
  }, [toggleNotification, documentId]);
};

/** Opens the draft tab of the current page, with fresh data. */
const reloadAsDraft = () => {
  const url = new URL(window.location.href);
  url.searchParams.set('status', 'draft');
  window.location.assign(url);
};

/**
 * Loads the versions of the page that is open in the edit view.
 * Returns null until they are loaded, and when the user may not see them.
 *
 * `page` names the page and language on screen. The result is only
 * returned for that same page, never for the one that was open before.
 */
const useVersions = ({ model, documentId, locale, refreshOn }) => {
  const { get } = useFetchClient();
  const page = documentId ? `${model}/${documentId}/${locale}` : null;
  const [loaded, setLoaded] = React.useState({ page: null, versions: null });

  React.useEffect(() => {
    if (!page) return undefined;

    let isCurrent = true;
    get('/version-history/versions', { params: { contentType: model, documentId, locale } })
      .then(({ data }) => isCurrent && setLoaded({ page, versions: data }))
      .catch(() => isCurrent && setLoaded({ page, versions: null }));

    return () => {
      isCurrent = false;
    };
    // refreshOn changes when the page is saved or published
  }, [get, page, model, documentId, locale, refreshOn]);

  return loaded.page === page ? loaded.versions : null;
};

/**
 * The "Versions" block in the side panel of the edit view.
 *
 * It shows the number of the latest published version, and a button to
 * restore an older one. Strapi calls this function like a component and
 * renders the title and content it returns. Returning null hides the block.
 */
const VersionsPanel = ({ model, documentId, document, collectionType }) => {
  const [isRestoring, setIsRestoring] = React.useState(false);
  const hasUnsavedEdits = useForm('VersionsPanel', (state) => state.modified);

  /**
   * The page on screen must be a saved entry. Strapi also passes a
   * documentId while a page is being duplicated, or when a translation
   * does not exist yet. That id belongs to another entry, so there is no
   * `document` to go with it and the block stays hidden.
   */
  const savedDocumentId =
    // a single type has no documentId in its address: the entry on screen is the one
    collectionType === 'single-types' || document?.documentId === documentId
      ? document?.documentId
      : undefined;

  useRestoredNotice(savedDocumentId);
  const versions = useVersions({
    model,
    documentId: savedDocumentId,
    locale: document?.locale,
    refreshOn: `${document?.updatedAt}-${document?.status}`,
  });

  // Never keep the dialog open for a page that is no longer on screen.
  React.useEffect(() => setIsRestoring(false), [savedDocumentId, document?.locale]);

  if (!versions?.meta.tracked) return null;
  const { currentVersionNumber, canRestore } = versions.meta;

  return {
    title: 'Versions',
    content: (
      <Flex direction="column" alignItems="stretch" gap={3} width="100%">
        {currentVersionNumber ? (
          <Typography fontWeight="bold">Version {currentVersionNumber}</Typography>
        ) : (
          <Typography textColor="neutral600">No version stored yet</Typography>
        )}
        <Button
          // the same weight as "Open preview" in the block above
          variant="tertiary"
          fullWidth
          disabled={!canRestore}
          onClick={() => setIsRestoring(true)}
        >
          Restore
        </Button>
        {isRestoring && (
          <RestoreModal
            versions={versions.data}
            draftModified={document?.status === 'modified'}
            hasUnsavedEdits={hasUnsavedEdits}
            onClose={() => setIsRestoring(false)}
            onRestored={(version, result) => {
              setIsRestoring(false);
              window.sessionStorage.setItem(
                NOTICE_KEY,
                JSON.stringify({ documentId: savedDocumentId, message: noticeFor(version, result) })
              );
              reloadAsDraft();
            }}
          />
        )}
      </Flex>
    ),
  };
};

export { VersionsPanel };
