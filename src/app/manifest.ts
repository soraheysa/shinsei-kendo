import type { MetadataRoute } from "next";

/** Web app manifest: lets members "Add to Home Screen" and open the club app full screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Shinsei Challengers · RMIT Shinsei Kendo Club",
    short_name: "Shinsei",
    description: "Shiai tracking, Kendo Elo ranking and the SHC economy for Shinsei Kendo Club.",
    start_url: "/d/shinsei?source=pwa",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0d0d0d",
    theme_color: "#0d0d0d",
    categories: ["sports", "social"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Ladder", url: "/d/shinsei", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Challenges & Bet", url: "/d/shinsei/challenges", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Quests", url: "/d/shinsei/quests", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Wallet", url: "/d/shinsei/wallet", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
