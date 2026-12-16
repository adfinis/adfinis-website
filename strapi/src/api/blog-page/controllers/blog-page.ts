/**
 * blog-page controller
 */

import { factories } from '@strapi/strapi'
import { findOneBySlugOrDocumentId } from '../../../utils/find-one-by-slug'

export default factories.createCoreController('api::blog-page.blog-page', {
  findOne: findOneBySlugOrDocumentId('api::blog-page.blog-page'),
});
