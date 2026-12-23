import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: "https://snappro.app/",
      lastModified: new Date("2026-12-22"),
      changeFrequency: "monthly",
    },
  ];
}
