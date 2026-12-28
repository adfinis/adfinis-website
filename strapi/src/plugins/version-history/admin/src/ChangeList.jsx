import * as React from 'react';
import { Box, Flex, Typography } from '@strapi/design-system';

const KIND_LABELS = { added: 'Added', removed: 'Removed', changed: 'Changed' };
const MAX_LENGTH = 400;
/** How much unchanged text is shown before the first difference. */
const LEAD = 80;

/**
 * Long texts are cut to a readable piece. For a changed text, the piece
 * starts just before the first difference, so the change is always in view.
 */
const excerptsOf = (before, after) => {
  let start = 0;
  if (before !== null && after !== null) {
    const shortest = Math.min(before.length, after.length);
    let same = 0;
    while (same < shortest && before[same] === after[same]) same += 1;
    start = Math.max(0, same - LEAD);
  }

  const excerpt = (text) => {
    if (text === null) return null;
    const piece = text.slice(start, start + MAX_LENGTH);
    return `${start > 0 ? '…' : ''}${piece}${start + MAX_LENGTH < text.length ? '…' : ''}`;
  };
  return { before: excerpt(before), after: excerpt(after) };
};

/**
 * One old or new value. The minus or plus sign tells them apart,
 * so the difference does not depend on colour alone.
 */
const Value = ({ sign, text, background }) => (
  <Box background={background} paddingLeft={2} paddingRight={2} paddingTop={1} paddingBottom={1} hasRadius>
    <Typography variant="omega" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
      {sign} {text}
    </Typography>
  </Box>
);

/** What one version changed, compared with the version before it. */
const ChangeList = ({ changes, isInitial }) => {
  if (isInitial) {
    return (
      <Typography textColor="neutral600">
        Initial version. This is the first version that was stored for this page.
      </Typography>
    );
  }
  if (!changes.length) {
    return <Typography textColor="neutral600">No changes</Typography>;
  }

  return (
    <Flex tag="ul" direction="column" alignItems="stretch" gap={4}>
      {changes.map(({ before, after, ...change }) => ({ ...change, ...excerptsOf(before, after) })).map((change) => (
        <Flex tag="li" key={`${change.kind}-${change.path}`} direction="column" alignItems="stretch" gap={1}>
          <Flex gap={2} justifyContent="space-between" alignItems="flex-start">
            <Typography fontWeight="bold" style={{ wordBreak: 'break-word' }}>
              {change.label}
            </Typography>
            <Typography variant="pi" textColor="neutral600">
              {KIND_LABELS[change.kind]}
            </Typography>
          </Flex>
          {change.before !== null && (
            <Value sign="-" text={change.before} background="danger100" />
          )}
          {change.after !== null && (
            <Value sign="+" text={change.after} background="success100" />
          )}
        </Flex>
      ))}
    </Flex>
  );
};

export { ChangeList };
