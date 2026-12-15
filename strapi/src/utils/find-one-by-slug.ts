import type { Core, UID } from '@strapi/strapi'

export function findOneBySlugOrDocumentId(uid: UID.CollectionType) {
  return async function findOne(this: Core.CoreAPI.Controller.Base, ctx) {
    const { byDocumentId, ...query } = ctx.query
    ctx.query = query

    await this.validateQuery(ctx)
    const sanitizedQuery = await this.sanitizeQuery(ctx)

    const { id: param } = ctx.params
    const filters = byDocumentId === 'true' ? { documentId: param } : { slug: param }

    const entity = await strapi.documents(uid).findFirst({
      ...sanitizedQuery,
      filters,
    })

    const sanitizedEntity = await this.sanitizeOutput(entity, ctx)

    return this.transformResponse(sanitizedEntity)
  }
}
