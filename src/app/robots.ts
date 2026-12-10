import type { MetadataRoute } from "next";

/** Muni is private: no crawler may visit any of it (with X-Robots-Tag and the meta tag). */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", disallow: "/" },
  };
}
