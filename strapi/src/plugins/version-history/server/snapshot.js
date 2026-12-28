'use strict';

/**
 * Fields Strapi manages itself. They are not content, so a version
 * does not store them and a restore does not write them.
 */
const SYSTEM_FIELDS = [
  'id',
  'documentId',
  'createdAt',
  'updatedAt',
  'publishedAt',
  'createdBy',
  'updatedBy',
  'locale',
  'localizations',
];

const isContentField = (name, attribute) =>
  !SYSTEM_FIELDS.includes(name) &&
  attribute.type !== 'password' &&
  // a relation without a fixed target (polymorphic) cannot be stored as a reference
  !(attribute.type === 'relation' && !attribute.target);

const contentFields = (uid, getModel) =>
  Object.entries(getModel(uid).attributes).filter(([name, attribute]) =>
    isContentField(name, attribute)
  );

/**
 * Builds the `populate` needed to read an entry with everything a version
 * stores: all components and sections at any depth, and the relations and
 * media they point to.
 *
 * `parents` stops a component that contains itself from looping forever.
 */
function buildPopulate(uid, getModel, parents = []) {
  const populate = {};
  const nested = (componentUid) => {
    if (parents.includes(componentUid)) return true;
    const inner = buildPopulate(componentUid, getModel, [...parents, componentUid]);
    return Object.keys(inner).length ? { populate: inner } : true;
  };

  for (const [name, attribute] of contentFields(uid, getModel)) {
    if (attribute.type === 'relation' || attribute.type === 'media') {
      populate[name] = true;
    } else if (attribute.type === 'component') {
      populate[name] = nested(attribute.component);
    } else if (attribute.type === 'dynamiczone') {
      populate[name] = {
        on: Object.fromEntries(attribute.components.map((component) => [component, nested(component)])),
      };
    }
  }
  return populate;
}

const list = (value) => (Array.isArray(value) ? value : [value]).filter(Boolean);

const mediaReference = (file) => ({ id: file.id, name: file.name, url: file.url });

/**
 * Turns a fully populated entry into the data a version stores.
 *
 * - plain fields are copied
 * - components and sections are copied in full, without database ids
 * - a relation becomes a list of `{ documentId, label }`: the link is
 *   stored, not the content of the entry it points to
 * - media becomes `{ id, name, url }`
 *
 * `getLabel(uid, entry)` returns the text that names a related entry.
 */
function buildSnapshot(entry, uid, getModel, getLabel) {
  const snapshot = {};
  const component = (value, componentUid) =>
    buildSnapshot(value, componentUid, getModel, getLabel);

  for (const [name, attribute] of contentFields(uid, getModel)) {
    const value = entry[name];

    if (attribute.type === 'relation') {
      snapshot[name] = list(value).map((related) => ({
        documentId: related.documentId,
        label: getLabel(attribute.target, related),
      }));
    } else if (attribute.type === 'media') {
      if (attribute.multiple) snapshot[name] = list(value).map(mediaReference);
      else snapshot[name] = value ? mediaReference(value) : null;
    } else if (attribute.type === 'component') {
      if (attribute.repeatable) {
        snapshot[name] = list(value).map((item) => component(item, attribute.component));
      } else {
        snapshot[name] = value ? component(value, attribute.component) : null;
      }
    } else if (attribute.type === 'dynamiczone') {
      snapshot[name] = list(value)
        // a section whose component was removed from the code cannot be read
        .filter((item) => getModel(item.__component))
        .map((item) => ({
          __component: item.__component,
          ...component(item, item.__component),
        }));
    } else {
      snapshot[name] = value ?? null;
    }
  }
  return snapshot;
}

module.exports = { SYSTEM_FIELDS, buildPopulate, buildSnapshot };
