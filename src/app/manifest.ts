import type { MetadataRoute } from "next";
import { BRAND } from "@/components/icons";

/** Lets a phone put the register on its home screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: BRAND,
    short_name: BRAND,
    description: "A register for post-dated cheques",
    start_url: "/diary",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#0d3f3c",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
