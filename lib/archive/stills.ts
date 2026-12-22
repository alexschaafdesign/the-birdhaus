// Videos from these nights have black borders inside the picture, and so do
// their YouTube stills. The zoom crops the border off. Pure: no imports.
const STILL_ZOOM: Record<string, number> = {
  'BH-260417': 1.35, // four-up in 4:3, black at the sides
  'BH-260522': 1.9, // a small frame in the middle of the picture
};

export function stillZoom(nightId: string): number | undefined {
  return STILL_ZOOM[nightId];
}
