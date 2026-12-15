/**
 * page-partner-and-product controller
 */

import { factories } from '@strapi/strapi'
import { findOneBySlugOrDocumentId } from '../../../utils/find-one-by-slug'

export default factories.createCoreController('api::page-partner-and-product.page-partner-and-product', {
  findOne: findOneBySlugOrDocumentId('api::page-partner-and-product.page-partner-and-product'),
});
