'use strict';

const {
  buildPopulate,
  buildSnapshot,
  snapshotToData,
} = require('../src/plugins/version-history/server/snapshot');
const { sameSnapshot } = require('../src/plugins/version-history/server/services/versions');

/**
 * A small stand-in for the Strapi schemas, so these tests need no database.
 * It has every kind of field a page can have.
 */
const MODELS = {
  'api::page.page': {
    attributes: {
      title: { type: 'string' },
      slug: { type: 'uid' },
      hero: { type: 'relation', relation: 'oneToOne', target: 'api::hero.hero' },
      image: { type: 'media', multiple: false },
      gallery: { type: 'media', multiple: true },
      seo: { type: 'component', repeatable: false, component: 'shared.seo' },
      sections: { type: 'dynamiczone', components: ['sections.text', 'sections.carousel'] },
      locale: { type: 'string' },
      localizations: { type: 'relation', relation: 'oneToMany', target: 'api::page.page' },
      createdBy: { type: 'relation', relation: 'oneToOne', target: 'admin::user' },
    },
  },
  'shared.seo': {
    attributes: {
      description: { type: 'text' },
      author: { type: 'relation', relation: 'oneToOne', target: 'api::author.author' },
    },
  },
  'sections.text': { attributes: { body: { type: 'richtext' } } },
  'sections.carousel': {
    attributes: {
      title: { type: 'string' },
      tags: { type: 'relation', relation: 'oneToMany', target: 'api::tag.tag' },
      links: { type: 'component', repeatable: true, component: 'shared.link' },
    },
  },
  'shared.link': { attributes: { url: { type: 'string' } } },
};
const getModel = (uid) => MODELS[uid];
const getLabel = (uid, entry) => entry.name;

const entry = {
  id: 7,
  documentId: 'page-doc',
  createdAt: '2026-01-01',
  updatedAt: '2026-01-02',
  publishedAt: '2026-01-02',
  locale: 'en',
  localizations: [{ documentId: 'page-doc' }],
  createdBy: { id: 1 },
  title: 'Home',
  slug: 'home',
  hero: { id: 4, documentId: 'hero-doc', name: 'Hero A' },
  image: { id: 3, name: 'a.png', url: '/a.png', width: 100 },
  gallery: [{ id: 5, name: 'b.png', url: '/b.png' }],
  seo: { id: 11, description: 'About us', author: null },
  sections: [
    { __component: 'sections.text', id: 21, body: 'Hello' },
    {
      __component: 'sections.carousel',
      id: 22,
      title: 'News',
      tags: [{ id: 9, documentId: 'tag-doc', name: 'Kubernetes' }],
      links: [{ id: 31, url: 'https://example.org' }],
    },
  ],
};

describe('buildSnapshot', () => {
  const snapshot = buildSnapshot(entry, 'api::page.page', getModel, getLabel);

  it('keeps the plain fields', () => {
    expect(snapshot.title).toBe('Home');
    expect(snapshot.slug).toBe('home');
  });

  it('leaves out the fields Strapi manages itself', () => {
    expect(Object.keys(snapshot).sort()).toEqual(
      ['gallery', 'hero', 'image', 'sections', 'seo', 'slug', 'title'].sort()
    );
  });

  it('stores a relation as a reference with a label', () => {
    expect(snapshot.hero).toEqual([{ documentId: 'hero-doc', label: 'Hero A' }]);
  });

  it('stores an empty relation as an empty list', () => {
    expect(snapshot.seo.author).toEqual([]);
  });

  it('stores media as id, name and url', () => {
    expect(snapshot.image).toEqual({ id: 3, name: 'a.png', url: '/a.png' });
    expect(snapshot.gallery).toEqual([{ id: 5, name: 'b.png', url: '/b.png' }]);
  });

  it('stores components in full, without their database id', () => {
    expect(snapshot.seo).toEqual({ description: 'About us', author: [] });
  });

  it('stores every section with its component name', () => {
    expect(snapshot.sections).toEqual([
      { __component: 'sections.text', body: 'Hello' },
      {
        __component: 'sections.carousel',
        title: 'News',
        tags: [{ documentId: 'tag-doc', label: 'Kubernetes' }],
        links: [{ url: 'https://example.org' }],
      },
    ]);
  });

  it('stores missing values as null', () => {
    const empty = buildSnapshot({}, 'api::page.page', getModel, getLabel);

    expect(empty).toEqual({
      title: null,
      slug: null,
      hero: [],
      image: null,
      gallery: [],
      seo: null,
      sections: [],
    });
  });
});

describe('buildPopulate', () => {
  const populate = buildPopulate('api::page.page', getModel);

  it('loads relations and media of the page, but not the managed ones', () => {
    expect(populate.hero).toBe(true);
    expect(populate.image).toBe(true);
    expect(populate.localizations).toBeUndefined();
    expect(populate.createdBy).toBeUndefined();
  });

  it('loads the relations inside a component', () => {
    expect(populate.seo).toEqual({ populate: { author: true } });
  });

  it('loads each kind of section with its own fields', () => {
    expect(populate.sections).toEqual({
      on: {
        'sections.text': true,
        'sections.carousel': { populate: { tags: true, links: true } },
      },
    });
  });
});

describe('sameSnapshot', () => {
  it('ignores the order of the keys, which Postgres changes when it stores JSON', () => {
    const stored = { b: [{ y: 2, x: 1 }], a: 1 };
    const fresh = { a: 1, b: [{ x: 1, y: 2 }] };

    expect(sameSnapshot(stored, fresh)).toBe(true);
  });

  it('sees a changed value', () => {
    expect(sameSnapshot({ a: 1 }, { a: 2 })).toBe(false);
  });

  it('sees sections in another order', () => {
    expect(sameSnapshot({ sections: [1, 2] }, { sections: [2, 1] })).toBe(false);
  });
});

describe('snapshotToData', () => {
  const everythingExists = async () => true;
  const snapshot = buildSnapshot(entry, 'api::page.page', getModel, getLabel);

  it('turns a snapshot back into data Strapi can save', async () => {
    const { data, dropped } = await snapshotToData(
      snapshot,
      'api::page.page',
      getModel,
      everythingExists
    );

    expect(dropped).toEqual([]);
    expect(data).toEqual({
      title: 'Home',
      slug: 'home',
      hero: 'hero-doc',
      image: 3,
      gallery: [5],
      seo: { description: 'About us', author: null },
      sections: [
        { __component: 'sections.text', body: 'Hello' },
        {
          __component: 'sections.carousel',
          title: 'News',
          tags: ['tag-doc'],
          links: [{ url: 'https://example.org' }],
        },
      ],
    });
  });

  it('skips fields and sections the schema no longer has', async () => {
    const old = {
      title: 'Home',
      removed_field: 'gone',
      sections: [
        { __component: 'sections.removed', text: 'gone' },
        { __component: 'sections.text', body: 'Hello' },
        // exists, but may not be used in this zone
        { __component: 'shared.link', url: 'https://example.org' },
      ],
    };

    const { data, dropped } = await snapshotToData(
      old,
      'api::page.page',
      getModel,
      everythingExists
    );

    expect(data).toEqual({
      title: 'Home',
      sections: [{ __component: 'sections.text', body: 'Hello' }],
    });
    expect(dropped).toEqual([]);
  });

  it('leaves out links to entries and files that no longer exist, and reports them', async () => {
    const exists = async (kind, uid, reference) =>
      !(reference.documentId === 'tag-doc' || reference.id === 3);

    const { data, dropped } = await snapshotToData(snapshot, 'api::page.page', getModel, exists);

    expect(data.sections[1].tags).toEqual([]);
    expect(data.image).toBeNull();
    expect(data.hero).toBe('hero-doc');
    expect(dropped).toEqual([
      { path: 'image', label: 'a.png' },
      { path: 'sections.1.tags', label: 'Kubernetes' },
    ]);
  });

  it('asks whether a link exists with its kind and target', async () => {
    const asked = [];
    const exists = async (kind, uid, reference) => {
      asked.push([kind, uid, reference.documentId ?? reference.id]);
      return true;
    };

    await snapshotToData(snapshot, 'api::page.page', getModel, exists);

    expect(asked).toEqual([
      ['relation', 'api::hero.hero', 'hero-doc'],
      ['media', 'plugin::upload.file', 3],
      ['media', 'plugin::upload.file', 5],
      ['relation', 'api::tag.tag', 'tag-doc'],
    ]);
  });
});

describe('diffSnapshots', () => {
  const { diffSnapshots } = require('../src/plugins/version-history/server/diff');

  const text = (body) => ({ __component: 'sections.text', body });
  const news = (title, tags = []) => ({
    __component: 'sections.carousel',
    title,
    tags,
    links: [],
  });
  const tag = (name) => ({ documentId: `${name}-doc`, label: name });

  it('finds nothing between two equal snapshots', () => {
    const page = { title: 'Home', sections: [text('Hello')] };

    expect(diffSnapshots(page, { ...page })).toEqual([]);
  });

  it('finds nothing for the first version, which has nothing before it', () => {
    expect(diffSnapshots(null, { title: 'Home' })).toEqual([]);
  });

  it('shows a changed field with its old and new value', () => {
    expect(diffSnapshots({ title: 'Old', slug: 'home' }, { title: 'New', slug: 'home' })).toEqual([
      { path: 'title', label: 'title', kind: 'changed', before: 'Old', after: 'New' },
    ]);
  });

  it('shows a field that got its first value as added, and an emptied one as removed', () => {
    const changes = diffSnapshots({ intro: null, note: 'x' }, { intro: 'Hi', note: null });

    expect(changes).toEqual([
      { path: 'intro', label: 'intro', kind: 'added', before: null, after: 'Hi' },
      { path: 'note', label: 'note', kind: 'removed', before: 'x', after: null },
    ]);
  });

  it('shows numbers and booleans as text', () => {
    const changes = diffSnapshots({ limit: 3, visible: true }, { limit: 5, visible: false });

    expect(changes.map((change) => [change.before, change.after])).toEqual([
      ['3', '5'],
      ['true', 'false'],
    ]);
  });

  it('shows changed links by their labels', () => {
    const changes = diffSnapshots(
      { tags: [tag('Red Hat')] },
      { tags: [tag('Red Hat'), tag('Kubernetes')] }
    );

    expect(changes).toEqual([
      {
        path: 'tags',
        label: 'tags',
        kind: 'changed',
        before: 'Red Hat',
        after: 'Red Hat, Kubernetes',
      },
    ]);
  });

  it('ignores a link whose label changed but still points to the same entry', () => {
    const before = { hero: [{ documentId: 'hero-doc', label: 'Hero' }] };
    const after = { hero: [{ documentId: 'hero-doc', label: 'Hero renamed' }] };

    expect(diffSnapshots(before, after)).toEqual([]);
  });

  it('shows a changed file by its name', () => {
    const changes = diffSnapshots(
      { image: { id: 1, name: 'old.png', url: '/old.png' } },
      { image: { id: 2, name: 'new.png', url: '/new.png' } }
    );

    expect(changes).toEqual([
      { path: 'image', label: 'image', kind: 'changed', before: 'old.png', after: 'new.png' },
    ]);
  });

  it('shows a section added at the end', () => {
    const changes = diffSnapshots(
      { sections: [text('Hello')] },
      { sections: [text('Hello'), news('Latest news')] }
    );

    expect(changes).toEqual([
      {
        path: 'sections.1',
        label: 'sections > 2 (carousel)',
        kind: 'added',
        before: null,
        after: 'Latest news',
      },
    ]);
  });

  it('shows a removed section', () => {
    const changes = diffSnapshots(
      { sections: [text('Hello'), news('Latest news')] },
      { sections: [text('Hello')] }
    );

    expect(changes).toEqual([
      {
        path: 'sections.1',
        label: 'sections > 2 (carousel)',
        kind: 'removed',
        before: 'Latest news',
        after: null,
      },
    ]);
  });

  it('shows a section replaced by another kind as one removed and one added', () => {
    const changes = diffSnapshots({ sections: [text('Hello')] }, { sections: [news('News')] });

    expect(changes.map((change) => [change.label, change.kind])).toEqual([
      ['sections > 1 (text)', 'removed'],
      ['sections > 1 (carousel)', 'added'],
    ]);
  });

  it('shows a changed field inside a section with the way to it', () => {
    const changes = diffSnapshots(
      { sections: [text('Hello'), news('Old', [tag('Red Hat')])] },
      { sections: [text('Hello'), news('New', [tag('Red Hat')])] }
    );

    expect(changes).toEqual([
      {
        path: 'sections.1.title',
        label: 'sections > 2 (carousel) > title',
        kind: 'changed',
        before: 'Old',
        after: 'New',
      },
    ]);
  });

  it('looks inside single and repeated components', () => {
    const changes = diffSnapshots(
      { seo: { description: 'Old' }, links: [{ url: 'a' }, { url: 'b' }] },
      { seo: { description: 'New' }, links: [{ url: 'a' }, { url: 'c' }] }
    );

    expect(changes.map((change) => [change.path, change.label])).toEqual([
      ['seo.description', 'seo > description'],
      ['links.1.url', 'links > 2 > url'],
    ]);
  });

  it('shows a component that was filled in or emptied as a whole', () => {
    const changes = diffSnapshots({ seo: null, cta: { label: 'Go' } }, { seo: { description: 'x' }, cta: null });

    expect(changes.map((change) => [change.path, change.kind])).toEqual([
      ['seo', 'added'],
      ['cta', 'removed'],
    ]);
  });

  it('shows a field that only one of the versions has', () => {
    const changes = diffSnapshots({ old_field: 'x' }, { new_field: 'y' });

    expect(changes.map((change) => [change.path, change.kind])).toEqual([
      ['new_field', 'added'],
      ['old_field', 'removed'],
    ]);
  });
});

describe('listContent', () => {
  const { listContent } = require('../src/plugins/version-history/server/diff');

  it('lists every filled field of a snapshot, also inside components and sections', () => {
    const content = listContent({
      title: 'Home',
      intro: null,
      limit: 3,
      hero: [{ documentId: 'hero-doc', label: 'Hero A' }],
      image: { id: 3, name: 'a.png', url: '/a.png' },
      seo: { description: 'About us', keywords: '' },
      sections: [
        { __component: 'sections.text', body: 'Hello' },
        {
          __component: 'sections.carousel',
          title: 'News',
          tags: [{ documentId: 'tag-doc', label: 'Kubernetes' }],
          links: [{ url: 'https://example.org' }],
        },
      ],
    });

    expect(content.map((field) => [field.label, field.after])).toEqual([
      ['title', 'Home'],
      ['limit', '3'],
      ['hero', 'Hero A'],
      ['image', 'a.png'],
      ['seo > description', 'About us'],
      ['sections > 1 (text) > body', 'Hello'],
      ['sections > 2 (carousel) > title', 'News'],
      ['sections > 2 (carousel) > tags', 'Kubernetes'],
      ['sections > 2 (carousel) > links > 1 > url', 'https://example.org'],
    ]);
  });

  it('gives every field the shape of an added change', () => {
    expect(listContent({ title: 'Home' })).toEqual([
      { path: 'title', label: 'title', kind: 'added', before: null, after: 'Home' },
    ]);
  });

  it('keeps a section that has no filled field of its own', () => {
    const content = listContent({ sections: [{ __component: 'sections.divider' }] });

    expect(content).toEqual([
      { path: 'sections.0', label: 'sections > 1 (divider)', kind: 'added', before: null, after: null },
    ]);
  });

  it('is empty for an empty snapshot', () => {
    expect(listContent({ title: null, sections: [] })).toEqual([]);
  });
});
