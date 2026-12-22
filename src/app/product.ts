export const product = {
  name: "MotionForge",
  id: "motionforge",
  headline: "Turn a sequence of screenshots into a product video.",
  description: "Put screenshots on a timeline, aim the camera, cut on the beat of the music and export a video. Everything happens in your browser.",
  url: "https://motionforge.deadlymind.com",
  source: "https://github.com/Deadlymind/motionforge",
} as const;

export const pages = [
  { href: "/editor/", title: "Editor" },
  { href: "/guide/", title: "How it works" },
  { href: "/faq/", title: "FAQ" },
  { href: "/privacy/", title: "Privacy" },
] as const;

export function pageMetadata(path: string, title: string, description: string = product.description) {
  const full = `${title} · ${product.name}`;
  return {
    title: full,
    description,
    alternates: { canonical: path },
    openGraph: { title: full, description, url: path, siteName: product.name, type: "website" as const, images: [{ url: "/social/en.png", width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image" as const, title: full, description, images: ["/social/en.png"] },
  };
}
