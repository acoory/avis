import type { MetadataRoute } from "next";
import { AVIS_BLUE } from "@/lib/brand-colors";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/dashboard",
    name: "Readyline",
    short_name: "Readyline",
    description: "Gestion des contrôles, réparations et dossiers véhicules.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#f9fafb",
    theme_color: AVIS_BLUE,
    lang: "fr",
    orientation: "any",
    categories: ["business", "productivity"],
    icons: [
      {
        src: "/favicon/web-app-manifest-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/favicon/web-app-manifest-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/favicon/web-app-manifest-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/favicon/web-app-manifest-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
