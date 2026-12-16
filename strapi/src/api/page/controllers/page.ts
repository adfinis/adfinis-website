/**
 * page controller
 */

import { factories } from '@strapi/strapi'
import { findOneBySlugOrDocumentId } from '../../../utils/find-one-by-slug'

export default factories.createCoreController('api::page.page', {
  findOne: findOneBySlugOrDocumentId('api::page.page'),
});
