export default ({ env }) => ({
  upload: {
    config: {
      provider: "aws-s3",
      providerOptions: {
        baseUrl: env("DO_SPACE_CDN_URL", "https://cdn.adfinis-staging.0x2.nl"),
        rootPath: env("DO_SPACE_DIRECTORY", "strapi-assets"),
        s3Options: {
          credentials: {
            accessKeyId: env("DO_SPACE_ACCESS_KEY"),
            secretAccessKey: env("DO_SPACE_SECRET_KEY"),
          },
          region: env("DO_SPACE_REGION"),
          endpoint: env("DO_SPACE_ENDPOINT"),
          params: {
            Bucket: env("DO_SPACE_BUCKET"),
          },
        },
      },
      actionOptions: {
        upload: {
          CacheControl: "public, max-age=31536000", // 1 year: 60*60*24*365 = 31536000
        },
        uploadStream: {
          CacheControl: "public, max-age=31536000", // 1 year: 60*60*24*365 = 31536000
        },
        delete: {},
      },
    },
  },
  "version-history": {
    enabled: true,
    resolve: "./src/plugins/version-history",
    config: {
      // Every publication of these content types is kept as a restorable version.
      contentTypes: [
        "api::page.page",
        "api::page-case-study.page-case-study",
        "api::event-page.event-page",
        "api::news-page.news-page",
        "api::page-partner-and-product.page-partner-and-product",
        "api::solutions-page.solutions-page",
        "api::blog-page.blog-page",
      ],
      // null keeps every version
      maxVersions: null,
    },
  },
});
