/**
 * news-page controller
 */

import { factories } from '@strapi/strapi'
import { findOneBySlugOrDocumentId } from '../../../utils/find-one-by-slug'

export default factories.createCoreController('api::news-page.news-page', {
  findOne: findOneBySlugOrDocumentId('api::news-page.news-page'),
});
