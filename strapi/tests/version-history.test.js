'use strict';

const request = require('supertest');
const { setupStrapi, cleanupStrapi } = require('./strapi');

const VERSION = 'plugin::version-history.version';
const PAGE = 'api::page.page';
const TAG = 'api::tag.tag';

const FOOTER = 'api::footer.footer';

/** Switched on for these tests. Nothing is versioned until it is switched on. */
const TRACKED = [
  PAGE,
  'api::page-case-study.page-case-study',
  'api::event-page.event-page',
  'api::news-page.news-page',
  'api::page-partner-and-product.page-partner-and-product',
  'api::solutions-page.solutions-page',
  'api::blog-page.blog-page',
];

beforeAll(async () => {
  await setupStrapi();
  await strapi.plugin('version-history').service('settings').update({ contentTypes: TRACKED });
});

afterAll(async () => {
  await cleanupStrapi();
});

const pages = () => strapi.documents(PAGE);
const versions = () => strapi.plugin('version-history').service('versions');

/** The versions of one page in one language, newest first, with their content. */
const versionsOf = async (documentId, locale = 'en') => {
  const found = await versions().list({ uid: PAGE, documentId, locale });
  return Promise.all(found.map((version) => versions().findOne(version.id)));
};

let pageCount = 0;
/** The required fields of a page. Every call gives a page with a new slug. */
const pageData = (fields = {}) => {
  const slug = `versioned-page-${++pageCount}`;
  return {
    internal_name: slug,
    metadata_title: slug,
    metadata_description: slug,
    slug,
    ...fields,
  };
};

const carousel = (title, tags) => ({
  __component: 'sections.filtered-carousel',
  title,
  resource: 'news',
  limit: 3,
  props: { background: 'neutral', padding: 'both-padding' },
  tags,
});

const tagBySlug = (slug) => strapi.documents(TAG).findFirst({ filters: { slug } });

let userCount = 0;
/** Creates an admin user with the given role and logs in. Returns the token. */
const loginAs = async (role, name = { firstname: 'Ada', lastname: 'Lovelace' }) => {
  const email = `editor-${++userCount}@example.org`;
  const password = 'Password123';
  await strapi.service('admin::user').create({
    ...name,
    email,
    password,
    isActive: true,
    roles: [role.id],
  });
  const { body } = await request(strapi.server.httpServer)
    .post('/admin/login')
    .send({ email, password })
    .expect(200);
  return body.data.token;
};

/** Adds Dutch as a second language, once. */
const ensureDutch = async () => {
  const locales = strapi.plugin('i18n').service('locales');
  if (!(await locales.findByCode('nl'))) await locales.create({ code: 'nl', name: 'Dutch' });
};

const superAdmin = () => strapi.service('admin::role').getSuperAdmin();

describe('plugin', () => {
  it('is loaded with its content type and config', () => {
    expect(strapi.plugin('version-history')).toBeDefined();
    expect(strapi.getModel(VERSION).collectionName).toBe('version_history_versions');

    const config = strapi.config.get('plugin::version-history');
    // which content types are versioned is a setting in the admin, not config
    expect(config.contentTypes).toBeUndefined();
    // every version is kept: there is no maximum to set
    expect(config.maxVersions).toBeUndefined();
  });

  it('has a name and a description for the list of plugins in the admin', () => {
    const { info } = strapi.config.get('enabledPlugins')['version-history'];

    expect(info.displayName).toBe('Version History');
    expect(info.description).toBe(
      'Keeps a restorable version of an entry each time it is published.'
    );
  });
});

describe('a version is stored', () => {
  it('when a draft is published', async () => {
    const { documentId } = await pages().create({ data: pageData() });
    expect(await versionsOf(documentId)).toHaveLength(0);

    await pages().publish({ documentId });

    const [version] = await versionsOf(documentId);
    expect(version.versionNumber).toBe(1);
    expect(version.contentType).toBe(PAGE);
    expect(version.locale).toBe('en');
  });

  it('with the next number on every later publication', async () => {
    const { documentId } = await pages().create({ data: pageData(), status: 'published' });

    await pages().update({ documentId, data: { metadata_title: 'Second title' } });
    await pages().publish({ documentId });

    const found = await versionsOf(documentId);
    expect(found.map((version) => version.versionNumber)).toEqual([2, 1]);
    expect(found[0].snapshot.metadata_title).toBe('Second title');
  });

  it('when a page is created as published', async () => {
    const { documentId } = await pages().create({ data: pageData(), status: 'published' });

    expect(await versionsOf(documentId)).toHaveLength(1);
  });

  it('when a page is updated as published', async () => {
    const { documentId } = await pages().create({ data: pageData(), status: 'published' });

    await pages().update({
      documentId,
      data: { metadata_title: 'Updated and published' },
      status: 'published',
    });

    const found = await versionsOf(documentId);
    expect(found).toHaveLength(2);
    expect(found[0].snapshot.metadata_title).toBe('Updated and published');
  });

  it('with the page fields and its sections', async () => {
    const tag = await tagBySlug('kubernetes');
    const data = pageData({ sections: [carousel('Latest news', [tag.documentId])] });
    const { documentId } = await pages().create({ data, status: 'published' });

    const [{ snapshot }] = await versionsOf(documentId);

    expect(snapshot.metadata_title).toBe(data.metadata_title);
    expect(snapshot.slug).toBe(data.slug);
    expect(snapshot.sections).toHaveLength(1);
    expect(snapshot.sections[0]).toMatchObject({
      __component: 'sections.filtered-carousel',
      title: 'Latest news',
      limit: 3,
      props: { background: 'neutral', padding: 'both-padding' },
      tags: [{ documentId: tag.documentId, label: 'Kubernetes' }],
    });
    expect(snapshot.sections[0].id).toBeUndefined();
  });

  it('for every language that is published at once', async () => {
    await ensureDutch();
    const { documentId } = await pages().create({ data: pageData(), locale: 'en' });
    await pages().update({ documentId, locale: 'nl', data: pageData() });

    await pages().publish({ documentId, locale: '*' });

    const english = await versionsOf(documentId, 'en');
    const dutch = await versionsOf(documentId, 'nl');
    expect(english.map((version) => version.versionNumber)).toEqual([1]);
    expect(dutch.map((version) => version.versionNumber)).toEqual([1]);
    expect(dutch[0].snapshot.slug).not.toBe(english[0].snapshot.slug);
  });

  it('without an author when no admin user is behind the publication', async () => {
    const { documentId } = await pages().create({ data: pageData(), status: 'published' });

    const [version] = await versionsOf(documentId);
    expect(version.authorName).toBeNull();
    expect(version.author).toBeNull();
  });

  it('with the admin user who published in the content manager', async () => {
    const token = await loginAs(await superAdmin(), { firstname: 'Grace', lastname: 'Hopper' });
    const { documentId } = await pages().create({ data: pageData() });

    await request(strapi.server.httpServer)
      .post(`/content-manager/collection-types/${PAGE}/${documentId}/actions/publish?locale=en`)
      .set('Authorization', `Bearer ${token}`)
      .send({})
      .expect(200);

    const [version] = await versionsOf(documentId);
    expect(version.authorName).toBe('Grace Hopper');
    expect(version.author.firstname).toBe('Grace');
  });

  it('for the page as it was live before it had any version', async () => {
    const data = pageData();
    const { documentId } = await pages().create({ data, status: 'published' });
    await strapi.db.query(VERSION).deleteMany({ where: { relatedDocumentId: documentId } });

    await pages().update({ documentId, data: { metadata_title: 'After the plugin' } });
    await pages().publish({ documentId });

    const found = await versionsOf(documentId);
    expect(found.map((version) => version.versionNumber)).toEqual([2, 1]);
    expect(found[1].snapshot.metadata_title).toBe(data.metadata_title);
    expect(found[1].authorName).toBeNull();
    expect(found[0].snapshot.metadata_title).toBe('After the plugin');
  });
});

describe('no version is stored', () => {
  it('when a draft is saved', async () => {
    const { documentId } = await pages().create({ data: pageData(), status: 'published' });

    await pages().update({ documentId, data: { metadata_title: 'Only a draft' } });

    expect(await versionsOf(documentId)).toHaveLength(1);
  });

  it('when a page is published again without a change', async () => {
    const { documentId } = await pages().create({ data: pageData(), status: 'published' });

    await pages().publish({ documentId });

    expect(await versionsOf(documentId)).toHaveLength(1);
  });

  it('for a content type that is not in the config', async () => {
    const { documentId } = await strapi
      .documents(TAG)
      .create({ data: { name: 'Untracked', slug: 'untracked', group: 'partner' } });

    const found = await strapi.db.query(VERSION).findMany({ where: { relatedDocumentId: documentId } });
    expect(found).toHaveLength(0);
  });
});

describe('housekeeping', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('keeps every version', async () => {
    const { documentId } = await pages().create({ data: pageData(), status: 'published' });

    for (const title of ['Second', 'Third', 'Fourth']) {
      await pages().update({ documentId, data: { metadata_title: title }, status: 'published' });
    }

    const found = await versionsOf(documentId);
    expect(found.map((version) => version.versionNumber)).toEqual([4, 3, 2, 1]);
  });

  it('removes the versions of a page that is deleted', async () => {
    const { documentId } = await pages().create({ data: pageData(), status: 'published' });

    await pages().delete({ documentId });

    expect(await versionsOf(documentId)).toHaveLength(0);
  });

  it('still publishes the page when storing the version fails', async () => {
    const { documentId } = await pages().create({ data: pageData() });
    jest
      .spyOn(versions(), 'capture')
      .mockRejectedValue(new Error('version table is unavailable'));

    await pages().publish({ documentId });

    const published = await pages().findOne({ documentId, status: 'published' });
    expect(published).not.toBeNull();
    expect(await versionsOf(documentId)).toHaveLength(0);
  });
});

describe('a failing database write of the plugin', () => {
  afterEach(() => jest.restoreAllMocks());

  /**
   * The content manager publishes inside a database transaction, and the
   * plugin's queries run in that same transaction. On Postgres one failed
   * query makes the whole transaction unusable: without a savepoint the
   * publication would be rolled back, while the editor still gets a 200.
   * SQLite does not behave like that, so only Postgres can make this fail.
   */
  it('does not undo a publication from the content manager', async () => {
    const token = await loginAs(await superAdmin());
    const { documentId } = await pages().create({ data: pageData() });
    jest.spyOn(versions(), 'capture').mockImplementation(async () => {
      // joins the transaction of the request, like every query of the plugin
      await strapi.db.transaction(({ trx }) => trx.raw('select 1 from a_table_that_does_not_exist'));
    });

    await request(strapi.server.httpServer)
      .post(`/content-manager/collection-types/${PAGE}/${documentId}/actions/publish?locale=en`)
      .set('Authorization', `Bearer ${token}`)
      .send({})
      .expect(200);

    expect(await pages().findOne({ documentId, status: 'published' })).not.toBeNull();
  });
});

describe('restoring a version', () => {
  const draftOf = (documentId) =>
    pages().findOne({ documentId, status: 'draft', populate: { sections: { populate: '*' } } });
  const publishedOf = (documentId) => pages().findOne({ documentId, status: 'published' });

  it('puts its content in the draft and leaves the published page alone', async () => {
    const { documentId } = await pages().create({
      data: pageData({ metadata_title: 'A' }),
      status: 'published',
    });
    await pages().update({ documentId, data: { metadata_title: 'B' }, status: 'published' });
    const [, first] = await versionsOf(documentId);

    const result = await versions().restore(first.id);

    expect(result).toEqual({ documentId, locale: 'en', dropped: [] });
    expect((await draftOf(documentId)).metadata_title).toBe('A');
    expect((await publishedOf(documentId)).metadata_title).toBe('B');
  });

  it('does not add a version', async () => {
    const { documentId } = await pages().create({ data: pageData(), status: 'published' });
    await pages().update({ documentId, data: { metadata_title: 'B' }, status: 'published' });
    const [, first] = await versionsOf(documentId);

    await versions().restore(first.id);

    expect(await versionsOf(documentId)).toHaveLength(2);
  });

  it('brings back the sections with their fields and links', async () => {
    const tag = await tagBySlug('kubernetes');
    const { documentId } = await pages().create({
      data: pageData({ sections: [carousel('Latest news', [tag.documentId])] }),
      status: 'published',
    });
    await pages().update({ documentId, data: { sections: [] }, status: 'published' });
    const [, first] = await versionsOf(documentId);

    await versions().restore(first.id);

    const { sections } = await draftOf(documentId);
    expect(sections).toHaveLength(1);
    expect(sections[0]).toMatchObject({
      __component: 'sections.filtered-carousel',
      title: 'Latest news',
      props: { background: 'neutral', padding: 'both-padding' },
    });
    expect(sections[0].tags.map((related) => related.documentId)).toEqual([tag.documentId]);
  });

  it('leaves out a link to an entry that was deleted since, and reports it', async () => {
    const kept = await tagBySlug('kubernetes');
    const deleted = await strapi
      .documents(TAG)
      .create({ data: { name: 'Short lived', slug: 'short-lived', group: 'partner' } });
    const { documentId } = await pages().create({
      data: pageData({ sections: [carousel('News', [kept.documentId, deleted.documentId])] }),
      status: 'published',
    });
    await pages().update({ documentId, data: { sections: [] }, status: 'published' });
    await strapi.documents(TAG).delete({ documentId: deleted.documentId });
    const [, first] = await versionsOf(documentId);

    const { dropped } = await versions().restore(first.id);

    expect(dropped).toEqual([{ path: 'sections.0.tags', label: 'Short lived' }]);
    const { sections } = await draftOf(documentId);
    expect(sections[0].tags.map((related) => related.documentId)).toEqual([kept.documentId]);
  });

  it('leaves out a link to an entry that no longer exists in the language of the page', async () => {
    await ensureDutch();
    const tag = await strapi
      .documents(TAG)
      .create({ data: { name: 'Bilingual', slug: 'bilingual', group: 'partner' }, locale: 'en' });
    await strapi.documents(TAG).update({
      documentId: tag.documentId,
      locale: 'nl',
      data: { name: 'Tweetalig', slug: 'tweetalig', group: 'partner' },
    });
    const { documentId } = await pages().create({
      data: pageData({ sections: [carousel('Nieuws', [tag.documentId])] }),
      locale: 'nl',
      status: 'published',
    });
    await pages().update({ documentId, locale: 'nl', data: { sections: [] }, status: 'published' });
    await strapi.documents(TAG).delete({ documentId: tag.documentId, locale: 'nl' });
    const [, first] = await versionsOf(documentId, 'nl');

    const { dropped } = await versions().restore(first.id);

    expect(dropped).toEqual([{ path: 'sections.0.tags', label: 'Tweetalig' }]);
    const draft = await pages().findOne({
      documentId,
      locale: 'nl',
      status: 'draft',
      populate: { sections: { populate: '*' } },
    });
    expect(draft.sections[0].title).toBe('Nieuws');
    expect(draft.sections[0].tags).toEqual([]);
  });

  it('fails for a version that does not exist', async () => {
    await expect(versions().restore(999999)).rejects.toThrow('Version not found');
  });

  /**
   * Strapi checks unique fields when a page is published, not when a draft
   * is saved. So the restore itself works, and Strapi refuses to publish
   * the restored draft until the editor picks another name.
   */
  it('cannot be published while another published page has its unique name', async () => {
    const first = pageData();
    const { documentId } = await pages().create({ data: first, status: 'published' });
    await pages().update({
      documentId,
      data: { internal_name: 'renamed-page' },
      status: 'published',
    });
    await pages().create({
      data: pageData({ internal_name: first.internal_name }),
      status: 'published',
    });
    const [, firstVersion] = await versionsOf(documentId);

    await versions().restore(firstVersion.id);

    expect((await draftOf(documentId)).internal_name).toBe(first.internal_name);
    await expect(pages().publish({ documentId })).rejects.toThrow('must be unique');
    expect((await publishedOf(documentId)).internal_name).toBe('renamed-page');
  });
});

describe('the admin api', () => {
  let adminToken;
  let readerToken;
  let documentId;

  const api = (token) => {
    const call = (method) => (path) => {
      const sent = request(strapi.server.httpServer)[method](`/version-history${path}`);
      return token ? sent.set('Authorization', `Bearer ${token}`) : sent;
    };
    return { get: call('get'), post: call('post') };
  };
  const listPath = (id = documentId, uid = PAGE) =>
    `/versions?contentType=${uid}&documentId=${id}&locale=en`;

  beforeAll(async () => {
    adminToken = await loginAs(await superAdmin());

    // A role that may read pages, but not change them.
    const reader = await strapi
      .service('admin::role')
      .create({ name: 'Reader', description: 'Reads pages' });
    await strapi.service('admin::role').assignPermissions(reader.id, [
      {
        action: 'plugin::content-manager.explorer.read',
        subject: PAGE,
        properties: { fields: Object.keys(strapi.getModel(PAGE).attributes), locales: ['en'] },
        conditions: [],
      },
    ]);
    readerToken = await loginAs(reader);

    ({ documentId } = await pages().create({
      data: pageData({ metadata_title: 'First' }),
      status: 'published',
    }));
  });

  describe('listing versions', () => {
    it('needs a logged in admin user', async () => {
      await api().get(listPath()).expect(401);
    });

    it('is refused for a user who may not update the content type', async () => {
      await api(readerToken).get(listPath()).expect(403);
    });

    it('needs a content type and a document', async () => {
      await api(adminToken).get('/versions?contentType=api::page.page').expect(400);
      await api(adminToken).get(`/versions?documentId=${documentId}`).expect(400);
    });

    it('needs a language for a content type that is translated', async () => {
      // Without it, the versions of all languages would be mixed.
      await api(adminToken).get(`/versions?contentType=${PAGE}&documentId=${documentId}`).expect(400);
    });

    it('says a page with one version cannot be restored', async () => {
      const { body } = await api(adminToken).get(listPath()).expect(200);

      expect(body.data).toHaveLength(1);
      expect(body.meta).toEqual({ tracked: true, currentVersionNumber: 1, canRestore: false });
    });

    it('returns the versions newest first and marks the current one', async () => {
      await pages().update({ documentId, data: { metadata_title: 'Second' }, status: 'published' });

      const { body } = await api(adminToken).get(listPath()).expect(200);

      expect(body.data.map((version) => [version.versionNumber, version.isCurrent])).toEqual([
        [2, true],
        [1, false],
      ]);
      expect(Object.keys(body.data[0]).sort()).toEqual(
        ['authorName', 'createdAt', 'id', 'isCurrent', 'versionNumber'].sort()
      );
      expect(body.meta).toEqual({ tracked: true, currentVersionNumber: 2, canRestore: true });
    });

    it('says so when the content type has no version history', async () => {
      const tag = await tagBySlug('kubernetes');

      const { body } = await api(adminToken).get(listPath(tag.documentId, TAG)).expect(200);

      expect(body).toEqual({
        data: [],
        meta: { tracked: false, currentVersionNumber: null, canRestore: false },
      });
    });

    it('returns nothing for a page that was never published', async () => {
      const draft = await pages().create({ data: pageData() });

      const { body } = await api(adminToken).get(listPath(draft.documentId)).expect(200);

      expect(body).toEqual({
        data: [],
        meta: { tracked: true, currentVersionNumber: null, canRestore: false },
      });
    });
  });

  describe('reading one version', () => {
    const firstVersion = async () => (await versionsOf(documentId)).at(-1);

    it('needs a logged in admin user', async () => {
      const { id } = await firstVersion();

      await api().get(`/versions/${id}`).expect(401);
    });

    it('is refused for a user who may not update the content type', async () => {
      const { id } = await firstVersion();

      await api(readerToken).get(`/versions/${id}`).expect(403);
    });

    it('returns the version with its content', async () => {
      const { id } = await firstVersion();

      const { body } = await api(adminToken).get(`/versions/${id}`).expect(200);

      expect(body.data).toMatchObject({
        id,
        versionNumber: 1,
        isCurrent: false,
        authorName: null,
        contentType: PAGE,
        relatedDocumentId: documentId,
        locale: 'en',
      });
      expect(body.data.snapshot.metadata_title).toBe('First');
    });

    it('answers 404 for a version that does not exist', async () => {
      await api(adminToken).get('/versions/999999').expect(404);
    });
  });

  describe('the changes of a version', () => {
    it('are the differences with the version before it', async () => {
      const [second] = await versionsOf(documentId);

      const { body } = await api(adminToken).get(`/versions/${second.id}`).expect(200);

      expect(body.data.isInitial).toBe(false);
      expect(body.data.changes).toEqual([
        {
          path: 'metadata_title',
          label: 'metadata_title',
          kind: 'changed',
          before: 'First',
          after: 'Second',
        },
      ]);
    });

    it('are empty for the first version, which is marked as the initial one', async () => {
      const first = (await versionsOf(documentId)).at(-1);

      const { body } = await api(adminToken).get(`/versions/${first.id}`).expect(200);

      expect(body.data.isInitial).toBe(true);
      expect(body.data.changes).toEqual([]);
    });

    it('come with the full content for the first version, as there is nothing to compare with', async () => {
      const first = (await versionsOf(documentId)).at(-1);

      const { body } = await api(adminToken).get(`/versions/${first.id}`).expect(200);

      expect(body.data.content).toContainEqual({
        path: 'metadata_title',
        label: 'metadata_title',
        kind: 'added',
        before: null,
        after: 'First',
      });
    });

    it('come without the full content for later versions', async () => {
      const [second] = await versionsOf(documentId);

      const { body } = await api(adminToken).get(`/versions/${second.id}`).expect(200);

      expect(body.data.content).toBeNull();
    });
  });

  describe('restoring through the api', () => {
    const restorePath = async () => `/versions/${(await versionsOf(documentId)).at(-1).id}/restore`;
    const titleOf = async (status) =>
      (await pages().findOne({ documentId, status })).metadata_title;

    it('needs a logged in admin user', async () => {
      await api().post(await restorePath()).expect(401);
    });

    it('is refused for a user who may not update the content type', async () => {
      await api(readerToken).post(await restorePath()).expect(403);

      expect(await titleOf('draft')).toBe('Second');
    });

    it('answers 404 for a version that does not exist', async () => {
      await api(adminToken).post('/versions/999999/restore').expect(404);
    });

    it('puts the version in the draft and leaves the published page alone', async () => {
      const { body } = await api(adminToken).post(await restorePath()).expect(200);

      expect(body).toEqual({ data: { documentId, locale: 'en', dropped: [] } });
      expect(await titleOf('draft')).toBe('First');
      expect(await titleOf('published')).toBe('Second');
    });
  });
});

/**
 * Gives every page that is already live a version 1, in
 * one go. Without it, a page only gets its first version the next time it
 * is published.
 */
describe('backfill', () => {
  const allVersions = () => strapi.db.query(VERSION);
  /** Puts the database in the state of a site where the plugin was just installed. */
  const forgetAllVersions = () => allVersions().deleteMany({ where: {} });

  it('stores version 1 for a live page that has no version, with its sections', async () => {
    const tag = await tagBySlug('kubernetes');
    const data = pageData({ sections: [carousel('Latest news', [tag.documentId])] });
    const { documentId } = await pages().create({ data, status: 'published' });
    await forgetAllVersions();

    await versions().backfill();

    const [version, ...others] = await versionsOf(documentId);
    expect(others).toHaveLength(0);
    expect(version.versionNumber).toBe(1);
    expect(version.authorName).toBeNull();
    expect(version.snapshot.metadata_title).toBe(data.metadata_title);
    expect(version.snapshot.sections[0]).toMatchObject({
      __component: 'sections.filtered-carousel',
      title: 'Latest news',
      tags: [{ documentId: tag.documentId, label: 'Kubernetes' }],
    });
  });

  it('stores the live content, not a newer draft', async () => {
    const { documentId } = await pages().create({
      data: pageData({ metadata_title: 'Live title' }),
      status: 'published',
    });
    await pages().update({ documentId, data: { metadata_title: 'Draft title' } });
    await forgetAllVersions();

    await versions().backfill();

    const [version] = await versionsOf(documentId);
    expect(version.snapshot.metadata_title).toBe('Live title');
  });

  it('stores one version for every language that is live', async () => {
    await ensureDutch();
    const { documentId } = await pages().create({ data: pageData(), locale: 'en' });
    await pages().update({ documentId, locale: 'nl', data: pageData() });
    await pages().publish({ documentId, locale: '*' });
    await forgetAllVersions();

    await versions().backfill();

    expect(await versionsOf(documentId, 'en')).toHaveLength(1);
    expect(await versionsOf(documentId, 'nl')).toHaveLength(1);
  });

  it('skips a page that was never published', async () => {
    const { documentId } = await pages().create({ data: pageData() });
    await forgetAllVersions();

    await versions().backfill();

    expect(await versionsOf(documentId)).toHaveLength(0);
  });

  it('leaves a page alone that already has versions', async () => {
    const { documentId } = await pages().create({ data: pageData(), status: 'published' });
    await pages().update({ documentId, data: { metadata_title: 'Second' }, status: 'published' });

    await versions().backfill();

    const found = await versionsOf(documentId);
    expect(found.map((version) => version.versionNumber)).toEqual([2, 1]);
  });

  it('covers every content type in the config, and no other', async () => {
    await forgetAllVersions();

    await versions().backfill();

    const stored = await allVersions().findMany({ select: ['contentType'] });
    const types = [...new Set(stored.map((version) => version.contentType))].sort();
    // the seed has live pages of these four types
    expect(types).toEqual([
      'api::event-page.event-page',
      'api::news-page.news-page',
      'api::page-case-study.page-case-study',
      'api::page.page',
    ]);
  });

  it('reports what it did, and does nothing the second time', async () => {
    await forgetAllVersions();
    const live = await strapi.db.query(PAGE).count({ where: { publishedAt: { $notNull: true } } });

    const first = await versions().backfill();
    const second = await versions().backfill();

    expect(first.byContentType[PAGE]).toEqual({ live, created: live, skipped: 0, failed: 0 });
    expect(first.created).toBe(await allVersions().count());
    expect(first.failed).toEqual([]);
    expect(second.created).toBe(0);
    expect(second.byContentType[PAGE]).toEqual({ live, created: 0, skipped: live, failed: 0 });
  });

  it('can report what it would do without storing anything', async () => {
    await forgetAllVersions();

    const report = await versions().backfill({ dryRun: true });

    expect(report.created).toBeGreaterThan(0);
    expect(report.dryRun).toBe(true);
    expect(await allVersions().count()).toBe(0);
  });

  it('goes on with the other pages when one page fails', async () => {
    await forgetAllVersions();
    const capture = versions().capture;
    let calls = 0;
    jest.spyOn(versions(), 'capture').mockImplementation((args) => {
      calls += 1;
      if (calls === 1) throw new Error('this page cannot be read');
      return capture(args);
    });

    const report = await versions().backfill();
    jest.restoreAllMocks();

    expect(report.failed).toHaveLength(1);
    expect(report.failed[0]).toMatchObject({ error: 'this page cannot be read' });
    expect(report.created).toBe((await allVersions().count()));
    expect(report.created).toBeGreaterThan(0);
  });
});

/**
 * Choose in the admin which content types get version
 * history, and run the backfill from there.
 */
describe('settings', () => {
  const settings = () => strapi.plugin('version-history').service('settings');
  const without = (uid) => TRACKED.filter((tracked) => tracked !== uid);
  const store = () => strapi.store({ type: 'plugin', name: 'version-history' });

  afterEach(() => settings().update({ contentTypes: TRACKED }));

  describe('which content types are versioned', () => {
    it('starts with nothing switched on', async () => {
      // the state of a site where the plugin was just installed
      await store().delete({ key: 'settings' });
      await settings().load();

      expect(settings().trackedContentTypes()).toEqual([]);

      const { documentId } = await pages().create({ data: pageData(), status: 'published' });
      expect(await versionsOf(documentId)).toHaveLength(0);
    });

    it('can be changed and is remembered', async () => {
      await settings().update({ contentTypes: [PAGE] });
      expect(settings().trackedContentTypes()).toEqual([PAGE]);

      // what a restart of Strapi does
      await settings().load();
      expect(settings().trackedContentTypes()).toEqual([PAGE]);
    });

    it('lists every content type that can be versioned, with its name and state', async () => {
      await settings().update({ contentTypes: [PAGE] });

      const available = await settings().available();

      expect(available).toContainEqual({
        uid: PAGE,
        displayName: 'Page',
        kind: 'collectionType',
        enabled: true,
      });
      expect(available).toContainEqual({
        uid: 'api::news-page.news-page',
        displayName: 'Page News',
        kind: 'collectionType',
        enabled: false,
      });
      // plugin and admin types are not offered
      expect(available.every((type) => type.uid.startsWith('api::'))).toBe(true);
    });

    it('lists single types too', async () => {
      expect(await settings().available()).toContainEqual({
        uid: FOOTER,
        displayName: 'Footer',
        kind: 'singleType',
        enabled: false,
      });
    });

    it('lists every content type of the project that has draft and publish, and no other', async () => {
      const own = Object.values(strapi.contentTypes)
        .filter((type) => type.uid.startsWith('api::') && type.options?.draftAndPublish)
        .map((type) => type.uid);

      const available = await settings().available();

      expect(available.map((type) => type.uid).sort()).toEqual(own.sort());
    });

    it('leaves out a content type without draft and publish, and refuses to switch it on', async () => {
      // a version is stored at publication, and a restore goes into the draft
      const available = await settings().available();

      expect(available.map((type) => type.uid)).not.toContain(TAG);
      await expect(settings().update({ contentTypes: [TAG] })).rejects.toThrow(
        'api::tag.tag cannot have version history'
      );
    });

    it('refuses a content type that does not exist', async () => {
      await expect(settings().update({ contentTypes: ['api::nope.nope'] })).rejects.toThrow(
        'api::nope.nope cannot have version history'
      );
      expect(settings().trackedContentTypes()).toEqual(TRACKED);
    });

    it('stops storing versions for a content type that is switched off', async () => {
      await settings().update({ contentTypes: without(PAGE) });

      const { documentId } = await pages().create({ data: pageData(), status: 'published' });

      expect(await versionsOf(documentId)).toHaveLength(0);
    });

    it('stores versions again once it is switched back on', async () => {
      await settings().update({ contentTypes: without(PAGE) });
      const { documentId } = await pages().create({ data: pageData(), status: 'published' });
      await settings().update({ contentTypes: TRACKED });

      await pages().update({ documentId, data: { metadata_title: 'Changed' }, status: 'published' });

      // the content that was live while it was off is kept as version 1
      const found = await versionsOf(documentId);
      expect(found.map((version) => version.versionNumber)).toEqual([2, 1]);
    });

    it('keeps the versions of a content type that is switched off', async () => {
      const { documentId } = await pages().create({ data: pageData(), status: 'published' });

      await settings().update({ contentTypes: without(PAGE) });

      expect(await versionsOf(documentId)).toHaveLength(1);
    });

    it('limits the backfill to the content types that are switched on', async () => {
      await strapi.db.query(VERSION).deleteMany({ where: {} });
      await settings().update({ contentTypes: [PAGE] });

      const report = await versions().backfill();

      expect(Object.keys(report.byContentType)).toEqual([PAGE]);
    });
  });

  describe('through the admin api', () => {
    let adminToken;
    let editorToken;

    const call = (method, path, token) => {
      const sent = request(strapi.server.httpServer)[method](`/version-history${path}`);
      return token ? sent.set('Authorization', `Bearer ${token}`) : sent;
    };

    beforeAll(async () => {
      adminToken = await loginAs(await superAdmin());
      // The default Editor role may edit content, but has no access to these settings.
      const editor = await strapi.db.query('admin::role').findOne({ where: { code: 'strapi-editor' } });
      editorToken = await loginAs(editor);
    });

    it('needs a logged in admin user', async () => {
      await call('get', '/settings').expect(401);
      await call('put', '/settings').send({ contentTypes: [] }).expect(401);
      await call('post', '/backfill').expect(401);
    });

    it('is refused for a user without the right to manage the settings', async () => {
      await call('get', '/settings', editorToken).expect(403);
      await call('put', '/settings', editorToken).send({ contentTypes: [] }).expect(403);
      await call('post', '/backfill', editorToken).expect(403);
    });

    it('returns the content types and whether they are versioned', async () => {
      const { body } = await call('get', '/settings', adminToken).expect(200);

      expect(body.data.contentTypes).toContainEqual({
        uid: PAGE,
        displayName: 'Page',
        kind: 'collectionType',
        enabled: true,
      });
    });

    it('saves which content types are versioned', async () => {
      const { body } = await call('put', '/settings', adminToken)
        .send({ contentTypes: [PAGE] })
        .expect(200);

      expect(body.data.contentTypes.filter((type) => type.enabled)).toEqual([
        { uid: PAGE, displayName: 'Page', kind: 'collectionType', enabled: true },
      ]);
      expect(settings().trackedContentTypes()).toEqual([PAGE]);
    });

    it('answers 400 for a list it cannot save', async () => {
      await call('put', '/settings', adminToken).send({ contentTypes: 'all' }).expect(400);
      await call('put', '/settings', adminToken).send({ contentTypes: ['api::nope.nope'] }).expect(400);
    });

    it('runs the backfill and returns its report', async () => {
      // every other live page gets its version first, so one page is left
      await versions().backfill();
      const { documentId } = await pages().create({ data: pageData(), status: 'published' });
      await strapi.db.query(VERSION).deleteMany({ where: { relatedDocumentId: documentId } });

      const { body } = await call('post', '/backfill', adminToken).expect(200);

      expect(body.data.created).toBe(1);
      expect(body.data.failed).toEqual([]);
      expect(await versionsOf(documentId)).toHaveLength(1);

      // running it again changes nothing
      const again = await call('post', '/backfill', adminToken).expect(200);
      expect(again.body.data.created).toBe(0);
    });
  });
});

/** Version history for a single type, switched on in the settings. */
describe('a single type', () => {
  const settings = () => strapi.plugin('version-history').service('settings');
  const footer = () => strapi.documents(FOOTER);
  const footerVersions = async (documentId) => {
    const found = await versions().list({ uid: FOOTER, documentId, locale: 'en' });
    return Promise.all(found.map((version) => versions().findOne(version.id)));
  };
  /** Publishes the footer with this description. Returns its documentId. */
  const publishFooter = async (description) => {
    const existing = await footer().findFirst({ locale: 'en' });
    const saved = existing
      ? await footer().update({ documentId: existing.documentId, locale: 'en', data: { description }, status: 'published' })
      : await footer().create({ locale: 'en', data: { description }, status: 'published' });
    return saved.documentId;
  };

  beforeAll(() => settings().update({ contentTypes: [...TRACKED, FOOTER] }));
  afterAll(() => settings().update({ contentTypes: TRACKED }));

  it('gets a version at every publication', async () => {
    const documentId = await publishFooter('First footer');
    await strapi.db.query(VERSION).deleteMany({ where: { contentType: FOOTER } });

    await publishFooter('Second footer');
    await publishFooter('Third footer');

    const found = await footerVersions(documentId);
    // the footer that was live before is kept as version 1
    expect(found.map((version) => version.snapshot.description)).toEqual([
      'Third footer',
      'Second footer',
      'First footer',
    ]);
  });

  it('can be restored into the draft', async () => {
    const documentId = await publishFooter('Footer to go back to');
    await publishFooter('Newer footer');
    const [, older] = await footerVersions(documentId);

    await versions().restore(older.id);

    expect((await footer().findFirst({ locale: 'en', status: 'draft' })).description).toBe('Footer to go back to');
    expect((await footer().findFirst({ locale: 'en', status: 'published' })).description).toBe('Newer footer');
  });

  it('is covered by the backfill', async () => {
    const documentId = await publishFooter('Live footer');
    await strapi.db.query(VERSION).deleteMany({ where: { contentType: FOOTER } });

    const report = await versions().backfill();

    expect(report.byContentType[FOOTER]).toMatchObject({ created: 1, failed: 0 });
    expect(await footerVersions(documentId)).toHaveLength(1);
  });

  it('has its versions listed by the admin api', async () => {
    const documentId = await publishFooter('Listed footer');
    const token = await loginAs(await superAdmin());

    const { body } = await request(strapi.server.httpServer)
      .get('/version-history/versions')
      .query({ contentType: FOOTER, documentId, locale: 'en' })
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(body.meta.tracked).toBe(true);
    expect(body.data.length).toBeGreaterThan(0);
  });
});

describe('a version id that is not a usable number', () => {
  // Postgres refuses such an id with an error, where SQLite just finds nothing.
  it.each(['abc', '1.5', '-1', '0', '99999999999999999999', '2147483648'])(
    'is not looked up in the database: %s',
    async (id) => {
      const query = jest.spyOn(strapi.db, 'query');

      const found = await versions().findOne(id);
      const queried = query.mock.calls.length;
      query.mockRestore();

      expect(found).toBeNull();
      expect(queried).toBe(0);
    }
  );

  it('still finds a version by its id as text, as it comes from a url', async () => {
    const { documentId } = await pages().create({ data: pageData(), status: 'published' });
    const [version] = await versionsOf(documentId);

    expect((await versions().findOne(String(version.id))).id).toBe(version.id);
  });

  it('answers 404 through the admin api', async () => {
    const token = await loginAs(await superAdmin());

    await request(strapi.server.httpServer)
      .get('/version-history/versions/abc')
      .set('Authorization', `Bearer ${token}`)
      .expect(404);
  });
});

describe('when two things store a version at the same moment', () => {
  const rowsOf = (documentId) =>
    strapi.db.query(VERSION).findMany({ where: { relatedDocumentId: documentId } });

  it('the database refuses a second version with the same number', async () => {
    const { documentId } = await pages().create({ data: pageData(), status: 'published' });
    const [{ contentType, relatedDocumentId, locale, versionNumber, snapshot }] =
      await rowsOf(documentId);

    await expect(
      strapi.db.query(VERSION).create({
        data: { contentType, relatedDocumentId, locale, versionNumber, snapshot },
      })
    ).rejects.toThrow();
    expect(await rowsOf(documentId)).toHaveLength(1);
  });

  it('the same content is stored once', async () => {
    const { documentId } = await pages().create({ data: pageData(), status: 'published' });
    await strapi.db.query(VERSION).deleteMany({ where: { relatedDocumentId: documentId } });
    const capture = () => versions().capture({ uid: PAGE, documentId, locale: 'en', user: null });

    await Promise.all([capture(), capture(), capture()]);

    const rows = await rowsOf(documentId);
    expect(rows.map((row) => row.versionNumber)).toEqual([1]);
  });

  it('two backfills create every version once and give the same report', async () => {
    await strapi.db.query(VERSION).deleteMany({ where: {} });

    const [first, second] = await Promise.all([versions().backfill(), versions().backfill()]);

    const rows = await strapi.db.query(VERSION).findMany({});
    const keys = rows.map((row) => `${row.contentType} ${row.relatedDocumentId} ${row.locale}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(first.created).toBe(rows.length);
    expect(second).toEqual(first);
    expect(first.failed).toEqual([]);
  });

  it('a backfill can be started again once the first has finished', async () => {
    await versions().backfill();

    const again = await versions().backfill();

    expect(again.created).toBe(0);
  });

  it('a dry run does not wait for or join a backfill that is running', async () => {
    await strapi.db.query(VERSION).deleteMany({ where: {} });

    const [real, dry] = await Promise.all([
      versions().backfill(),
      versions().backfill({ dryRun: true }),
    ]);

    expect(real.dryRun).toBe(false);
    expect(dry.dryRun).toBe(true);
  });
});
