/**
 * solutions-page controller
 */

import { factories } from '@strapi/strapi'
import { findOneBySlugOrDocumentId } from '../../../utils/find-one-by-slug'

export default factories.createCoreController('api::solutions-page.solutions-page', {
  findOne: findOneBySlugOrDocumentId('api::solutions-page.solutions-page'),
});
