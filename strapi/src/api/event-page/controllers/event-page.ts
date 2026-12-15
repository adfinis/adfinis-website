/**
 * event-page controller
 */

import { factories } from '@strapi/strapi'
import { findOneBySlugOrDocumentId } from '../../../utils/find-one-by-slug'

export default factories.createCoreController('api::event-page.event-page', {
  findOne: findOneBySlugOrDocumentId('api::event-page.event-page'),
});
