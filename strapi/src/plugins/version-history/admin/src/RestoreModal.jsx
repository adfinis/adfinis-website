import * as React from 'react';
import { Box, Button, Flex, Loader, Modal, Typography } from '@strapi/design-system';
import { useFetchClient } from '@strapi/strapi/admin';
import { ChangeList } from './ChangeList';

const formatDate = (value) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(value)
  );

const errorMessageOf = (error) =>
  error?.response?.data?.error?.message ?? error?.message ?? 'Something went wrong';

/**
 * Loads one version with its changes when it is selected.
 * Versions never change, so each one is fetched only once.
 */
const useVersionDetail = (id) => {
  const { get } = useFetchClient();
  const cache = React.useRef(new Map());
  const [state, setState] = React.useState({ id: null, detail: null, error: null });

  React.useEffect(() => {
    if (cache.current.has(id)) {
      setState({ id, detail: cache.current.get(id), error: null });
      return undefined;
    }

    let isCurrent = true;
    setState({ id, detail: null, error: null });
    get(`/version-history/versions/${id}`)
      .then(({ data }) => {
        cache.current.set(id, data.data);
        if (isCurrent) setState({ id, detail: data.data, error: null });
      })
      .catch((error) => isCurrent && setState({ id, detail: null, error: errorMessageOf(error) }));

    return () => {
      isCurrent = false;
    };
  }, [get, id]);

  // Never show the changes of the version that was selected before.
  return state.id === id ? state : { id, detail: null, error: null };
};

/** A version in the list on the left: a button that stays pressed while selected. */
const VersionOption = ({ version, isSelected, onSelect }) => (
  <Box
    tag="button"
    type="button"
    aria-pressed={isSelected}
    onClick={onSelect}
    padding={3}
    hasRadius
    background={isSelected ? 'primary100' : 'neutral0'}
    borderColor={isSelected ? 'primary600' : 'neutral200'}
    width="100%"
    style={{ textAlign: 'left', cursor: 'pointer' }}
  >
    <Flex direction="column" alignItems="flex-start" gap={1}>
      <Typography fontWeight="bold" textColor={isSelected ? 'primary700' : 'neutral800'}>
        Version {version.versionNumber}
        {version.isCurrent ? ' (current)' : ''}
      </Typography>
      <Typography variant="pi" textColor="neutral600">
        {formatDate(version.createdAt)}
      </Typography>
      <Typography variant="pi" textColor="neutral600">
        {version.authorName ?? 'System'}
      </Typography>
    </Flex>
  </Box>
);

/**
 * The dialog to pick a version and restore it.
 *
 * Left: the versions. Right: what the selected version changed. Selecting
 * a version only shows it. Nothing is restored until the editor presses
 * "Restore to this version", which works for every version but the current.
 *
 * A restore reloads the page. Edits that are typed but not saved would be
 * lost, or worse: saved over the restored draft. So they block the restore.
 */
const RestoreModal = ({ versions, draftModified, hasUnsavedEdits, onClose, onRestored }) => {
  const { post } = useFetchClient();
  const current = versions.find((version) => version.isCurrent);
  const [selectedId, setSelectedId] = React.useState(current?.id);
  const [isRestoring, setIsRestoring] = React.useState(false);
  const [restoreError, setRestoreError] = React.useState(null);
  const { detail, error } = useVersionDetail(selectedId);
  const selected = versions.find((version) => version.id === selectedId);

  const restore = async () => {
    setIsRestoring(true);
    setRestoreError(null);
    try {
      const { data } = await post(`/version-history/versions/${selectedId}/restore`);
      onRestored(selected, data.data);
    } catch (failure) {
      setRestoreError(errorMessageOf(failure));
      setIsRestoring(false);
    }
  };

  if (!selected) return null;

  return (
    <Modal.Root open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <Modal.Content>
        <Modal.Header>
          <Modal.Title>Restore a version</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <Flex alignItems="flex-start" gap={6}>
            <Flex
              role="group"
              aria-label="Versions"
              direction="column"
              alignItems="stretch"
              gap={2}
              width="14rem"
              shrink={0}
            >
              {versions.map((version) => (
                <VersionOption
                  key={version.id}
                  version={version}
                  isSelected={version.id === selectedId}
                  onSelect={() => setSelectedId(version.id)}
                />
              ))}
            </Flex>
            <Flex direction="column" alignItems="stretch" gap={4} flex="1" aria-live="polite">
              <Typography variant="delta" tag="h3">
                Changes in version {selected.versionNumber}
              </Typography>
              {error && <Typography textColor="danger600">{error}</Typography>}
              {!error && !detail && <Loader small>Loading the changes</Loader>}
              {detail && <ChangeList changes={detail.changes} isInitial={detail.isInitial} />}
            </Flex>
          </Flex>
        </Modal.Body>
        <Modal.Footer>
          <Flex direction="column" alignItems="flex-start" gap={1} flex="1">
            {hasUnsavedEdits && (
              <Typography textColor="danger600">
                This page has unsaved changes. Save or discard them before you restore a version.
              </Typography>
            )}
            {!hasUnsavedEdits && draftModified && (
              <Typography textColor="warning700">
                The draft has unpublished changes. Restoring overwrites them.
              </Typography>
            )}
            {restoreError && (
              <Typography textColor="danger600" role="alert">
                {restoreError}
              </Typography>
            )}
          </Flex>
          <Button onClick={restore} disabled={selected.isCurrent || isRestoring || hasUnsavedEdits} loading={isRestoring}>
            Restore to this version
          </Button>
        </Modal.Footer>
      </Modal.Content>
    </Modal.Root>
  );
};

export { RestoreModal };
