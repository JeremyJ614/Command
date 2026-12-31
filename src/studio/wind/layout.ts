/** Where everything sits, in design units (1080 across). The data is framed inside `stage`. */
export function frameLayout(ratio: number) {
  const tall = ratio > 1.5, H = 1080 * ratio;
  return tall
    ? { H, title: 170, stage: { x: 40, y: 430, w: 1000, h: 880 }, panel: 1372, legend: 1570 }
    : { H, title: 40, stage: { x: 40, y: 282, w: 1000, h: 668 }, panel: 980, legend: 1164 };
}
export type Layout = ReturnType<typeof frameLayout>;
