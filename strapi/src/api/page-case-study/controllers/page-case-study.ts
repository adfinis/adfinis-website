/**
 * page-case-study controller
 */

import { factories } from '@strapi/strapi'
import { findOneBySlugOrDocumentId } from '../../../utils/find-one-by-slug'

export default factories.createCoreController('api::page-case-study.page-case-study', {
  findOne: findOneBySlugOrDocumentId('api::page-case-study.page-case-study'),
});
