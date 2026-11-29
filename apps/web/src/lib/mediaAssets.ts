export interface ResponsiveMediaAsset {
  src: string;
  srcSet: string;
  sizes: string;
  width: number;
  height: number;
  alt: string;
}

function buildResponsiveSizes(
  rules: Array<{ minWidth: number; slot: string }>,
  fallbackSlot: string,
): string {
  const parts = rules.map(({ minWidth, slot }) => `(min-width: ${minWidth}` + `px) ${slot}`);
  parts.push(fallbackSlot);
  return parts.join(", ");
}

export const MEDIA_ASSETS = {
  campusAerial: {
    src: "/photography/campus-aerial.webp",
    srcSet: "/photography/campus-aerial-640w.webp 640w, /photography/campus-aerial.webp 960w",
    sizes: buildResponsiveSizes([{ minWidth: 1024, slot: "50vw" }], "100vw"),
    width: 960,
    height: 480,
    alt: "Panoramic aerial view of a sunlit university campus surrounded by green hills and brick academic halls",
  },
  campusHeritage: {
    src: "/photography/campus-heritage.webp",
    srcSet: "/photography/campus-heritage-640w.webp 640w, /photography/campus-heritage.webp 1024w",
    sizes: buildResponsiveSizes([{ minWidth: 1024, slot: "44vw" }], "100vw"),
    width: 1024,
    height: 511,
    alt: "Classical red-brick university quadrangle featuring ornate collegiate towers and stone colonnades",
  },
  campusModern: {
    src: "/photography/campus-modern.webp",
    srcSet: "/photography/campus-modern-640w.webp 640w, /photography/campus-modern.webp 980w",
    sizes: buildResponsiveSizes([{ minWidth: 1024, slot: "48vw" }], "100vw"),
    width: 980,
    height: 490,
    alt: "Modern hillside university campus overlooking a blue coastal bay and surrounding mountain ridges",
  },
  campusRiverside: {
    src: "/photography/campus-riverside.webp",
    srcSet: "/photography/campus-riverside-640w.webp 640w, /photography/campus-riverside.webp 960w",
    sizes: buildResponsiveSizes([{ minWidth: 1024, slot: "48vw" }], "100vw"),
    width: 960,
    height: 480,
    alt: "Classical university architecture and white clocktower framed behind a multi-arch red-brick river bridge",
  },
} as const satisfies Record<string, ResponsiveMediaAsset>;
