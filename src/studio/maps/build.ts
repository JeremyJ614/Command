/** Puts painted areas on a stage as a ready 3D scene. */
import type { Values } from "../items/types";
import type { Stage } from "../stage";
import type { paintAreas } from "./areas";
import { DrapeScene } from "./scene";

export const drapeAreas = (stage: Stage, painted: ReturnType<typeof paintAreas>, values: Values, lift = 0.3) =>
  new DrapeScene({
    ...onStage(stage, values), lift: lift * Number(values.lift ?? 1),
    frames: [painted.frame], heightCols: painted.heightCols, heightRows: painted.heightRows, edges: painted.edges,
  });

/** The parts of a scene that come from the stage alone. */
export const onStage = (stage: Stage, values: Values) => ({
  plate: stage.plate.canvas, elevation: stage.elevation, elevCols: stage.elevCols, elevRows: stage.elevRows, depth: stage.depth,
  lines: stage.lines, outlines: stage.outlines, focus: stage.focus,
  stage: [stage.layout.stage.x / 1080, stage.layout.stage.y / stage.layout.H, stage.layout.stage.w / 1080, stage.layout.stage.h / stage.layout.H] as [number, number, number, number],
  terrain: stage.relief * Number(values.terrain ?? 1),
  mask: stage.mask, maskCols: stage.cols, maskRows: stage.rows,
});
