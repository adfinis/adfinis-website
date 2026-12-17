'use strict';

const request = require('supertest');
const { setupStrapi, cleanupStrapi } = require('./strapi');

const PAGE = 'api::page.page';
const CASE_STUDY = 'api::page-case-study.page-case-study';

let apiToken;

/**
 * setupStrapi creates a new SQLite database when this file starts,
 * so the tests use a real, running Strapi.
 * The tests in this file further below will
 * add typical website content to the database.
 * Each page should use a unique slug.
 */
beforeAll(async () => {
  ({ apiToken } = await setupStrapi());
});

afterAll(async () => {
  await cleanupStrapi();
});

const get = (path) =>
  request(strapi.server.httpServer).get(`/api/${path}`).set('Authorization', `Bearer ${apiToken}`);

const page = (slug) => ({
  internal_name: slug,
  metadata_title: slug,
  metadata_description: slug,
  slug,
});

const carousel = (title) => ({
  __component: 'sections.filtered-carousel',
  title,
  resource: 'news',
  limit: 3,
  props: { background: 'neutral', padding: 'both-padding' },
});

const sectionTitles = async (slug, status) => {
  const { body } = await get(`pages/${slug}?locale=en&status=${status}`).expect(200);
  return body.data.sections.map((section) => section.title);
};

describe('page lookup', () => {
  it('finds a page by its slug', async () => {
    const { body } = await get('pages/page-with-carousel?locale=en&status=published').expect(200);

    expect(body.data.slug).toBe('page-with-carousel');
  });

  it('finds a page by its document id only when asked to', async () => {
    const { documentId } = await strapi.documents(PAGE).findFirst({
      filters: { slug: 'page-with-carousel' },
    });

    const byId = await get(`pages/${documentId}?byDocumentId=true&locale=en`).expect(200);
    const bySlug = await get(`pages/${documentId}?locale=en`);

    expect(byId.body.data.slug).toBe('page-with-carousel');
    expect(bySlug.body.data).toBeNull();
  });

  it('returns no page for an unknown slug', async () => {
    const { body } = await get('pages/no-such-page?locale=en');

    expect(body.data).toBeNull();
  });
});

describe('draft and publish', () => {
  it('keeps a draft out of the published answer', async () => {
    await strapi.documents(PAGE).create({ data: page('draft-only') });

    const published = await get('pages/draft-only?locale=en&status=published');
    const draft = await get('pages/draft-only?locale=en&status=draft').expect(200);

    expect(published.body.data).toBeNull();
    expect(draft.body.data.slug).toBe('draft-only');
  });

  it('keeps the sections of a page through update, publish and discard', async () => {
    const slug = 'page-with-edited-sections';
    const { documentId } = await strapi.documents(PAGE).create({
      data: { ...page(slug), sections: [carousel('First')] },
      status: 'published',
    });
    const draft = await strapi.documents(PAGE).findOne({
      documentId,
      populate: { sections: { populate: '*' } },
    });

    await strapi.documents(PAGE).update({
      documentId,
      data: {
        sections: [{ ...draft.sections[0], title: 'First, edited' }, carousel('Second')],
      },
    });

    expect(await sectionTitles(slug, 'draft')).toEqual(['First, edited', 'Second']);
    expect(await sectionTitles(slug, 'published')).toEqual(['First']);

    await strapi.documents(PAGE).publish({ documentId });

    expect(await sectionTitles(slug, 'published')).toEqual(['First, edited', 'Second']);

    await strapi.documents(PAGE).update({ documentId, data: { sections: [] } });
    await strapi.documents(PAGE).discardDraft({ documentId });

    expect(await sectionTitles(slug, 'draft')).toEqual(['First, edited', 'Second']);
  });

  it('removes the published page on unpublish and keeps the draft', async () => {
    const slug = 'page-to-unpublish';
    const { documentId } = await strapi.documents(PAGE).create({
      data: { ...page(slug), sections: [carousel('Stays in the draft')] },
      status: 'published',
    });

    await strapi.documents(PAGE).unpublish({ documentId });

    const published = await get(`pages/${slug}?locale=en&status=published`);
    expect(published.body.data).toBeNull();
    expect(await sectionTitles(slug, 'draft')).toEqual(['Stays in the draft']);
  });
});

describe('case study', () => {
  const caseStudy = (slug) => ({ ...page(slug), card_title: slug, card_subtitle: slug, intro: slug });

  it('gets today as publication date when none is given', async () => {
    const created = await strapi.documents(CASE_STUDY).create({ data: caseStudy('undated') });

    expect(created.publication_date).toBe(new Date().toISOString().slice(0, 10));
  });

  it('keeps a given publication date', async () => {
    const created = await strapi.documents(CASE_STUDY).create({
      data: { ...caseStudy('dated'), publication_date: '2020-03-04' },
    });

    expect(created.publication_date).toBe('2020-03-04');
  });
});

describe('preview address', () => {
  /**
   * The source is src/utils/build-preview-url.ts. Jest cannot load
   * TypeScript here, so this loads the JavaScript copy that Strapi
   * builds into dist when the tests start.
   */
  const previewUrl = (uid, documentId) =>
    require('../dist/src/utils/build-preview-url').buildPreviewUrl(strapi, uid, documentId, 'en');

  it.each([
    [PAGE, 'page-with-carousel', '/en/page-with-carousel'],
    ['api::news-page.news-page', 'news-red-hat', '/en/news/news-red-hat'],
    ['api::event-page.event-page', 'event-switzerland', '/en/events/event-switzerland'],
    [CASE_STUDY, 'case-study-kubernetes', '/en/case-studies/case-study-kubernetes'],
  ])('points %s at the page of its slug', async (uid, slug, expected) => {
    const { documentId } = await strapi.documents(uid).findFirst({ filters: { slug } });

    expect(await previewUrl(uid, documentId)).toBe(expected);
  });

  it('falls back to the preview route for an unknown document', async () => {
    expect(await previewUrl(PAGE, 'unknown-id')).toBe('/en/preview/page/unknown-id');
  });

  it('gives no address for content without a page of its own', async () => {
    expect(await previewUrl('api::footer.footer', 'any-id')).toBeNull();
  });
});
