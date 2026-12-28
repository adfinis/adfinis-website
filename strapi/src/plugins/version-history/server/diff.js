'use strict';

const _ = require('lodash');

/**
 * Compares two snapshots and lists what changed, for people to read.
 *
 * It works on the snapshots alone, without the schema, so it also works
 * for versions made with an older schema. It tells the kinds of value
 * apart by their shape, as `snapshot.js` writes them.
 */

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const hasExactly = (value, keys) =>
  isObject(value) && _.isEqual(Object.keys(value).sort(), [...keys].sort());

/** A link to another entry: `{ documentId, label }`. */
const isReference = (value) => hasExactly(value, ['documentId', 'label']);
/** A file: `{ id, name, url }`. */
const isFile = (value) => hasExactly(value, ['id', 'name', 'url']);

const isListOf = (check) => (value) =>
  Array.isArray(value) && value.length > 0 && value.every(check);
const isReferenceList = isListOf(isReference);
const isFileList = isListOf(isFile);
/** Repeated components, or the sections of a dynamic zone. */
const isItemList = isListOf(isObject);

const isEmpty = (value) =>
  value === null || value === undefined || value === '' || (Array.isArray(value) && !value.length);

/** The value as text for the editor, or null when there is none. */
const toText = (value) => {
  if (isEmpty(value)) return null;
  if (isReferenceList(value)) return value.map((reference) => reference.label).join(', ');
  if (isFileList(value)) return value.map((file) => file.name).join(', ');
  if (isFile(value)) return value.name;
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
};

/** What identifies a value, to decide whether it changed. */
const identityOf = (value) => {
  if (isEmpty(value)) return null;
  // The label of a link is only for display: the link is the same entry.
  if (isReferenceList(value)) return value.map((reference) => reference.documentId);
  if (isFileList(value)) return value.map((file) => file.id);
  if (isFile(value)) return value.id;
  return value;
};

/** `sections.filtered-carousel` → `filtered-carousel` */
const componentName = (item) => item.__component?.split('.').pop();

/** A few words that tell an editor which section or component this is. */
const summaryOf = (item) =>
  ['title', 'name', 'internal_name', 'label']
    .map((field) => item[field])
    .find((text) => typeof text === 'string' && text) ?? null;

function diffSnapshots(previous, current) {
  if (!previous) return [];
  const changes = [];

  const add = (at, kind, before, after) =>
    changes.push({
      path: at.map((step) => step.key).join('.'),
      label: at.map((step) => step.label).join(' > '),
      kind,
      before,
      after,
    });

  const compareFields = (before, after, at) => {
    const names = [...Object.keys(after), ...Object.keys(before).filter((name) => !(name in after))];
    for (const name of names) {
      if (name === '__component') continue;
      compare(before[name], after[name], [...at, { key: name, label: name }]);
    }
  };

  const compareItems = (before, after, at) => {
    const length = Math.max(before.length, after.length);
    for (let index = 0; index < length; index += 1) {
      const [old, fresh] = [before[index], after[index]];
      const step = (item) => {
        const name = componentName(item);
        return [...at, { key: index, label: name ? `${index + 1} (${name})` : `${index + 1}` }];
      };

      if (old && fresh && old.__component === fresh.__component) {
        compareFields(old, fresh, step(fresh));
      } else {
        if (old) add(step(old), 'removed', summaryOf(old), null);
        if (fresh) add(step(fresh), 'added', null, summaryOf(fresh));
      }
    }
  };

  const compare = (before, after, at) => {
    if (isEmpty(before) && isEmpty(after)) return;
    // The side that has a value tells what kind of field this is.
    const sample = isEmpty(after) ? before : after;
    const isLeaf = isReferenceList(sample) || isFileList(sample) || isFile(sample);

    if (!isLeaf && isItemList(sample)) {
      compareItems(isEmpty(before) ? [] : before, isEmpty(after) ? [] : after, at);
    } else if (!isLeaf && isObject(sample)) {
      if (isEmpty(before)) add(at, 'added', null, summaryOf(after));
      else if (isEmpty(after)) add(at, 'removed', summaryOf(before), null);
      else compareFields(before, after, at);
    } else if (!_.isEqual(identityOf(before), identityOf(after))) {
      const kind = isEmpty(before) ? 'added' : isEmpty(after) ? 'removed' : 'changed';
      add(at, kind, toText(before), toText(after));
    }
  };

  compareFields(previous, current, []);
  return changes;
}

module.exports = { diffSnapshots };
