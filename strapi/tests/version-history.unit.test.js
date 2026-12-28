'use strict';

const {
  buildPopulate,
  buildSnapshot,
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
