import { Fragment } from "react";
import {
  DEFAULT_LAYER_PLACES,
  DEFAULT_MIMICRY_PLACEMENT,
  createFullCanvasPlacement,
  resolveFaceSlotPlacement,
  type CharacterRig,
  type Emotion,
  type FaceSlotPlacement,
  type HandPose,
  type HeadMimicryPlacement,
  type RigPartPlacement,
  type VisemeCode,
} from "@syntheframe/dsl";
import {
  renderBrows,
  renderEmotionFx,
  renderMouthShape,
  renderProceduralBlink,
  renderProceduralOpenEyes,
} from "./rig-mimicry-svg";

export interface CharacterRigSvgProps {
  rig: CharacterRig;
  emotion?: Emotion;
  viseme?: VisemeCode;
  /** Назва пози: базова поза рук або кастомний варіант із `rig.poses` (emotionToPose). */
  pose?: HandPose | string;
  fx?: string;
  isBlinking?: boolean;
  /** Чи ширяє персонаж у повітрі (прибирає тінь на підлозі під ногами) */
  floating?: boolean;
  showBones?: boolean;
  deterministic?: boolean;
  className?: string;
  flip?: boolean;
  svgRef?: React.Ref<SVGSVGElement>;
}

function getPivotCoords(
  rig: CharacterRig,
  layerId: string
): { x: number; y: number } {
  const layer = rig.layers.find((l) => l.id === layerId);
  if (layer) return layer.pivot;
  if (layerId === "torso") return { x: rig.viewBox.width / 2, y: rig.viewBox.height * 0.9 };
  if (layerId === "head" || layerId === "head_base") return { x: rig.viewBox.width / 2, y: rig.viewBox.height * 0.38 };
  return { x: rig.viewBox.width / 2, y: rig.viewBox.height / 2 };
}

function getPivotStyle(rig: CharacterRig, layerId: string): React.CSSProperties {
  const { x: px, y: py } = getPivotCoords(rig, layerId);
  return {
    transformOrigin: `${px}px ${py}px`,
    transformBox: "view-box",
  };
}

function getPivotAttrs(rig: CharacterRig, layerId: string) {
  const { x, y } = getPivotCoords(rig, layerId);
  return {
    "data-pivot-x": String(x),
    "data-pivot-y": String(y),
  };
}

function isUploadedSrc(src?: string): src is string {
  if (!src) return false;
  return (
    src.startsWith("http://") ||
    src.startsWith("https://") ||
    src.startsWith("/api/") ||
    src.startsWith("blob:")
  );
}

function isFullCanvasRect(
  rect: RigPartPlacement,
  viewBox: { width: number; height: number }
): boolean {
  return (
    Math.abs(rect.x) < 0.01 &&
    Math.abs(rect.y) < 0.01 &&
    Math.abs(rect.width - viewBox.width) < 0.5 &&
    Math.abs(rect.height - viewBox.height) < 0.5
  );
}

function fitPlacementTransform(
  place: RigPartPlacement,
  base: RigPartPlacement
): string | undefined {
  const sx = place.width / base.width;
  const sy = place.height / base.height;
  const dx = place.x - base.x * sx;
  const dy = place.y - base.y * sy;
  if (
    Math.abs(sx - 1) < 0.0001 &&
    Math.abs(sy - 1) < 0.0001 &&
    Math.abs(dx) < 0.0001 &&
    Math.abs(dy) < 0.0001
  ) {
    return undefined;
  }
  return `translate(${dx} ${dy}) scale(${sx} ${sy})`;
}

function layerPlace(
  rig: CharacterRig,
  layerId: string
): RigPartPlacement | undefined {
  const layer = rig.layers.find((l) => l.id === layerId);
  return layer?.place ?? DEFAULT_LAYER_PLACES[layerId];
}

function renderRectImage(
  src: string,
  rect: RigPartPlacement,
  preserveAspectRatio: "none" | "xMidYMid meet" = "none"
): React.ReactElement {
  return (
    <image
      href={src}
      x={rect.x}
      y={rect.y}
      width={rect.width}
      height={rect.height}
      preserveAspectRatio={preserveAspectRatio}
    />
  );
}

function renderPlacementImage(
  src: string,
  placement: FaceSlotPlacement,
  viewBox: { width: number; height: number }
): React.ReactElement {
  if (placement.mode === "full_canvas") {
    return renderRectImage(
      src,
      { x: 0, y: 0, width: viewBox.width, height: viewBox.height },
      "xMidYMid meet"
    );
  }
  return renderRectImage(src, {
    x: placement.x,
    y: placement.y,
    width: placement.w,
    height: placement.h,
  });
}

const VISEME_MORPH_TRANSFORM: Record<
  VisemeCode,
  { sx: number; sy: number; dy: number }
> = {
  A: { sx: 1.02, sy: 0.96, dy: 0 },
  B: { sx: 1.03, sy: 0.99, dy: 0.3 },
  C: { sx: 0.99, sy: 1.04, dy: 0.8 },
  D: { sx: 0.95, sy: 1.09, dy: 1.5 },
  E: { sx: 0.93, sy: 1.06, dy: 0.9 },
  F: { sx: 0.94, sy: 1.02, dy: 0.4 },
  G: { sx: 1.01, sy: 1.03, dy: 0.6 },
  H: { sx: 1.07, sy: 0.97, dy: 0.5 },
  X: { sx: 1, sy: 1, dy: 0 },
};

const WAVE_DEFORM_LAYERS = new Set([
  "hair",
  "hair_front",
  "hair_back",
  "tail",
  "tail_base",
  "tail_mid",
  "tail_tip",
  "cape",
]);

function domLayerId(layerId: string): string {
  if (layerId === "head_base") return "head";
  if (layerId === "hair_front") return "hair";
  if (layerId === "arm_left_upper") return "arm_left";
  if (layerId === "arm_right_upper") return "arm_right";
  if (layerId === "tail_base") return "tail";
  return layerId;
}

const BASE_200x300 = { width: 200, height: 300 };
const BASE_RECT_200x300: RigPartPlacement = {
  x: 0,
  y: 0,
  width: 200,
  height: 300,
};

export function CharacterRigSvg({
  rig,
  emotion = "calm",
  viseme = "X",
  pose = "stand",
  fx,
  isBlinking = false,
  floating = false,
  showBones = false,
  deterministic = false,
  className = "h-full w-full",
  flip = false,
  svgRef,
}: CharacterRigSvgProps) {
  const { palette, archetype, mimicry, poses } = rig;
  const isRobot = archetype === "robot";
  const browColor = isRobot ? palette.accent : palette.hair;

  const rawPlacement = mimicry?.placement;
  const placement: Required<HeadMimicryPlacement> = {
    head: rawPlacement?.head ?? DEFAULT_MIMICRY_PLACEMENT.head,
    brows: rawPlacement?.brows ?? DEFAULT_MIMICRY_PLACEMENT.brows,
    eyes: rawPlacement?.eyes ?? DEFAULT_MIMICRY_PLACEMENT.eyes,
    mouth: rawPlacement?.mouth ?? DEFAULT_MIMICRY_PLACEMENT.mouth,
    fx:
      rawPlacement?.fx ??
      DEFAULT_MIMICRY_PLACEMENT.fx ??
      createFullCanvasPlacement(),
  };

  const headRect = resolveFaceSlotPlacement(
    placement.head,
    DEFAULT_MIMICRY_PLACEMENT.head,
    rig.viewBox
  );
  const browsRect = resolveFaceSlotPlacement(
    placement.brows,
    DEFAULT_MIMICRY_PLACEMENT.brows,
    rig.viewBox
  );
  const eyesRect = resolveFaceSlotPlacement(
    placement.eyes,
    DEFAULT_MIMICRY_PLACEMENT.eyes,
    rig.viewBox
  );
  const mouthRect = resolveFaceSlotPlacement(
    placement.mouth,
    DEFAULT_MIMICRY_PLACEMENT.mouth,
    rig.viewBox
  );
  const fxRect = resolveFaceSlotPlacement(
    placement.fx,
    DEFAULT_MIMICRY_PLACEMENT.fx ?? createFullCanvasPlacement(),
    rig.viewBox
  );

  const baseBrowsRect = resolveFaceSlotPlacement(
    DEFAULT_MIMICRY_PLACEMENT.brows,
    DEFAULT_MIMICRY_PLACEMENT.brows,
    BASE_200x300
  );
  const baseEyesRect = resolveFaceSlotPlacement(
    DEFAULT_MIMICRY_PLACEMENT.eyes,
    DEFAULT_MIMICRY_PLACEMENT.eyes,
    BASE_200x300
  );
  const baseMouthRect = resolveFaceSlotPlacement(
    DEFAULT_MIMICRY_PLACEMENT.mouth,
    DEFAULT_MIMICRY_PLACEMENT.mouth,
    BASE_200x300
  );
  const baseHeadRect = resolveFaceSlotPlacement(
    DEFAULT_MIMICRY_PLACEMENT.head,
    DEFAULT_MIMICRY_PLACEMENT.head,
    BASE_200x300
  );

  const activePose = poses?.[pose];
  const legsSrc = rig.layers.find((l) => l.id === "legs")?.src;
  const torsoSrc = activePose?.torsoSrc ?? rig.layers.find((l) => l.id === "torso")?.src;
  const headSrc = rig.layers.find((l) => l.id === "head")?.src;
  const hairSrc = rig.layers.find((l) => l.id === "hair")?.src;
  const armLeftSrc = activePose?.armLeftSrc ?? rig.layers.find((l) => l.id === "arm_left")?.src;
  const armRightSrc = activePose?.armRightSrc ?? rig.layers.find((l) => l.id === "arm_right")?.src;

  const bodyLayersWithSrc = rig.layers.filter(
    (l) =>
      Boolean(l.src) &&
      l.id !== "eyes" &&
      l.id !== "eyes_blink" &&
      l.id !== "mouth" &&
      l.id !== "brows" &&
      !l.id.startsWith("mouth_")
  );
  const hasScriptLayerIds = bodyLayersWithSrc.some(
    (l) => l.id === "head_base" || l.id === "hair_back" || l.id === "hair_front"
  );
  const allBodyLayersFullCanvas =
    bodyLayersWithSrc.length > 0 &&
    bodyLayersWithSrc.every(
      (l) => Boolean(l.place) && isFullCanvasRect(l.place!, rig.viewBox)
    );
  const useFullCanvasComposite = hasScriptLayerIds || allBodyLayersFullCanvas;

  const legsPlace = layerPlace(rig, "legs");
  const torsoPlace = layerPlace(rig, "torso");
  const armLeftPlace = layerPlace(rig, "arm_left");
  const armRightPlace = layerPlace(rig, "arm_right");
  const hairPlace = layerPlace(rig, "hair");

  const customEyeSrc =
    mimicry?.eyesByEmotion?.[emotion] ??
    mimicry?.eyesByEmotion?.calm ??
    mimicry?.eyesByEmotion?.idle;
  const customBrowSrc = mimicry?.browsByEmotion?.[emotion];
  const customBlinkSrc =
    mimicry?.blinkSrc ?? rig.layers.find((l) => l.id === "eyes_blink")?.src;
  const customMouthSrc =
    mimicry?.mouthByViseme?.[viseme] ??
    rig.layers.find((l) => l.id === `mouth_${viseme}`)?.src;
  const customFxSrc = fx ? mimicry?.fxByKey?.[fx] : undefined;

  const hasCustomAsset = (src?: string): src is string =>
    useFullCanvasComposite ? Boolean(src) : isUploadedSrc(src);

  const hasUploadedBody =
    isUploadedSrc(activePose?.fullSrc) ||
    isUploadedSrc(torsoSrc) ||
    isUploadedSrc(headSrc);

  // Процедурна міміка живе у власних координатах 200×300, тому режим
  // full_canvas (призначений для завантажених PNG на все полотно) не масштабує її
  // як full-canvas, а повертає до базової рамки, пропорційної viewBox.
  const resolvedDefaultRect = (slot: FaceSlotPlacement): RigPartPlacement => {
    const base = resolveFaceSlotPlacement(slot, slot, BASE_200x300);
    const sx = rig.viewBox.width / BASE_200x300.width;
    const sy = rig.viewBox.height / BASE_200x300.height;
    return {
      x: base.x * sx,
      y: base.y * sy,
      width: base.width * sx,
      height: base.height * sy,
    };
  };
  const proceduralBrowsRect =
    placement.brows.mode === "full_canvas"
      ? resolvedDefaultRect(DEFAULT_MIMICRY_PLACEMENT.brows)
      : browsRect;
  const proceduralEyesRect =
    placement.eyes.mode === "full_canvas"
      ? resolvedDefaultRect(DEFAULT_MIMICRY_PLACEMENT.eyes)
      : eyesRect;
  const proceduralMouthRect =
    placement.mouth.mode === "full_canvas"
      ? resolvedDefaultRect(DEFAULT_MIMICRY_PLACEMENT.mouth)
      : mouthRect;
  const proceduralHeadRect =
    placement.head.mode === "full_canvas"
      ? resolvedDefaultRect(DEFAULT_MIMICRY_PLACEMENT.head)
      : headRect;

  const browsTransform = fitPlacementTransform(proceduralBrowsRect, baseBrowsRect);
  const eyesTransform = fitPlacementTransform(proceduralEyesRect, baseEyesRect);
  const mouthTransform = fitPlacementTransform(proceduralMouthRect, baseMouthRect);
  const headTransform = fitPlacementTransform(proceduralHeadRect, baseHeadRect);
  const fxTransform = fitPlacementTransform(fxRect, BASE_RECT_200x300);

  function renderBrowsContent(): React.ReactNode {
    if (hasCustomAsset(customBrowSrc)) {
      return renderPlacementImage(customBrowSrc, placement.brows, rig.viewBox);
    }
    if (mimicry?.proceduralFallback === false && hasCustomAsset(customEyeSrc)) {
      return null;
    }
    return (
      <g transform={browsTransform}>{renderBrows(emotion, browColor)}</g>
    );
  }

  function renderEyesOpenContent(): React.ReactNode {
    if (hasCustomAsset(customEyeSrc)) {
      return renderPlacementImage(customEyeSrc, placement.eyes, rig.viewBox);
    }
    return (
      <g transform={eyesTransform}>
        {renderProceduralOpenEyes(emotion, isRobot, palette.accent, palette.skin)}
      </g>
    );
  }

  function renderEyesBlinkContent(): React.ReactNode {
    if (hasCustomAsset(customBlinkSrc)) {
      return renderPlacementImage(customBlinkSrc, placement.eyes, rig.viewBox);
    }
    return (
      <g transform={eyesTransform}>
        {renderProceduralBlink(isRobot, palette.accent)}
      </g>
    );
  }

  function renderMouthContent(): React.ReactNode {
    if (hasCustomAsset(customMouthSrc)) {
      return renderPlacementImage(customMouthSrc, placement.mouth, rig.viewBox);
    }
    return (
      <g transform={mouthTransform}>
        {renderMouthShape(viseme, isRobot, palette.accent)}
      </g>
    );
  }

  function renderFxContent(): React.ReactNode {
    if (hasCustomAsset(customFxSrc)) {
      return renderPlacementImage(customFxSrc, placement.fx, rig.viewBox);
    }
    if (!fx) return null;
    return (
      <g transform={fxTransform}>{renderEmotionFx(fx)}</g>
    );
  }

  function renderHeadMimicry(): React.ReactNode {
    return (
      <>
        {/* Очі та брови (кастомні PNG/SVG слої емоцій або процедурний фолбек) */}
        <g
          data-rig-layer="eyes"
          data-rig-id="eyes"
          {...getPivotAttrs(rig, "eyes")}
          style={getPivotStyle(rig, "eyes")}
        >
          <g data-rig-part="brows">{renderBrowsContent()}</g>

          <g data-rig-sub="eyes_open" style={{ opacity: isBlinking ? 0 : 1 }}>
            {renderEyesOpenContent()}
          </g>

          <g data-rig-sub="eyes_blink" style={{ opacity: isBlinking ? 1 : 0 }}>
            {renderEyesBlinkContent()}
          </g>
        </g>

        {/* Рот / Ліпсінк A–H, X (кастомні віземи або процедурний вектор) */}
        <g
          data-rig-layer="mouth"
          data-rig-id="mouth"
          {...getPivotAttrs(rig, "mouth")}
          style={getPivotStyle(rig, "mouth")}
        >
          <g data-rig-part="mouth">{renderMouthContent()}</g>
        </g>

        {renderFxContent()}
      </>
    );
  }

  function renderFullCanvasComposite(): React.ReactNode {
    const isMimicryLayer = (id: string) =>
      id === "eyes" ||
      id === "eyes_blink" ||
      id === "mouth" ||
      id === "brows" ||
      id.startsWith("mouth_");

    const structuralLayers = rig.layers.filter(
      (l) => l.visible && Boolean(l.src) && !isMimicryLayer(l.id)
    );
    const layerIds = new Set(structuralLayers.map((l) => l.id));
    const childrenByParent = new Map<string | null, typeof structuralLayers>();
    for (const layer of structuralLayers) {
      const pKey = layer.parent && layerIds.has(layer.parent) ? layer.parent : null;
      const arr = childrenByParent.get(pKey) ?? [];
      arr.push(layer);
      childrenByParent.set(pKey, arr);
    }
    for (const arr of childrenByParent.values()) {
      arr.sort((a, b) => a.zIndex - b.zIndex);
    }

    const deformCfg = rig.deform;
    const jawMorphScale =
      deformCfg?.enabled === false ? 0 : (deformCfg?.jawMorphStrength ?? 0.08) / 0.08;
    const vm = VISEME_MORPH_TRANSFORM[viseme] ?? VISEME_MORPH_TRANSFORM.X;
    const mouthSx = 1 + (vm.sx - 1) * jawMorphScale;
    const mouthSy = 1 + (vm.sy - 1) * jawMorphScale;
    const mouthDy = vm.dy * jawMorphScale;
    const waveScale =
      deformCfg?.enabled !== false && (deformCfg?.waveTurbulence ?? 0) > 0
        ? Math.round((deformCfg?.waveTurbulence ?? 0) * 5.5 * 10) / 10
        : 0;
    const waveFilterId = `sf-wave-${rig.id}`;

    const renderMimicryInsideHead = () => (
      <>
        <g
          data-rig-layer="eyes"
          data-rig-id="eyes"
          {...getPivotAttrs(rig, "eyes")}
          style={getPivotStyle(rig, "eyes")}
        >
          <g data-rig-sub="eyes_open" style={{ opacity: isBlinking ? 0 : 1 }}>
            {renderEyesOpenContent()}
          </g>
          <g data-rig-sub="eyes_blink" style={{ opacity: isBlinking ? 1 : 0 }}>
            {renderEyesBlinkContent()}
          </g>
        </g>
        <g
          data-rig-layer="mouth"
          data-rig-id="mouth"
          {...getPivotAttrs(rig, "mouth")}
          style={{
            ...getPivotStyle(rig, "mouth"),
            transform:
              jawMorphScale > 0 && (mouthSx !== 1 || mouthSy !== 1 || mouthDy !== 0)
                ? `translate(0px, ${mouthDy.toFixed(2)}px) scale(${mouthSx.toFixed(3)}, ${mouthSy.toFixed(3)})`
                : undefined,
            transition: deterministic ? "none" : "transform 65ms ease-out",
          }}
        >
          <g data-rig-part="mouth">{renderMouthContent()}</g>
        </g>
        <g
          data-rig-layer="brows"
          data-rig-id="brows"
          {...getPivotAttrs(rig, "brows")}
          style={getPivotStyle(rig, "brows")}
        >
          <g data-rig-part="brows">{renderBrowsContent()}</g>
        </g>
        {(fx || customFxSrc) && (
          <g data-rig-layer="fx">{renderFxContent()}</g>
        )}
      </>
    );

    let renderedFace = false;

    const waveRootIds = new Set<string>();
    const layerById = new Map(rig.layers.map((l) => [l.id, l]));
    for (const layer of structuralLayers) {
      if (!WAVE_DEFORM_LAYERS.has(layer.id)) continue;
      let parentId = layer.parent;
      let nestedInWave = false;
      while (parentId) {
        if (WAVE_DEFORM_LAYERS.has(parentId)) {
          nestedInWave = true;
          break;
        }
        parentId = layerById.get(parentId)?.parent ?? null;
      }
      if (!nestedInWave) waveRootIds.add(layer.id);
    }

    const renderLayerNode = (layer: (typeof structuralLayers)[number]): React.ReactNode => {
      const isHeadLayer = layer.id === "head" || layer.id === "head_base";
      const rect = isHeadLayer
        ? headRect
        : layer.place ?? {
            x: 0,
            y: 0,
            width: rig.viewBox.width,
            height: rig.viewBox.height,
          };
      const preserve = isHeadLayer
        ? placement.head.mode === "full_canvas"
          ? "xMidYMid meet"
          : "none"
        : layer.place
          ? isFullCanvasRect(layer.place, rig.viewBox)
            ? "xMidYMid meet"
            : "none"
          : "xMidYMid meet";

      const children = childrenByParent.get(layer.id) ?? [];
      const behind = children.filter((c) => c.zIndex < layer.zIndex);
      const inFront = children.filter((c) => c.zIndex >= layer.zIndex);

      if (isHeadLayer) renderedFace = true;

      const applyWave = waveScale > 0 && waveRootIds.has(layer.id);
      const parentLayer = layer.parent
        ? rig.layers.find((l) => l.id === layer.parent)
        : undefined;
      const boneColor = layer.parent === null
        ? "#FACC15"
        : layer.spring
          ? "#FF3B5C"
          : "#00B8D4";

      const renderBoneGizmo = () => {
        if (!showBones) return null;
        const { x: x2, y: y2 } = layer.pivot;
        let diamondPath: string | null = null;
        if (parentLayer) {
          const { x: x1, y: y1 } = parentLayer.pivot;
          const dx = x2 - x1;
          const dy = y2 - y1;
          const len = Math.hypot(dx, dy);
          if (len > 2) {
            const nx = -dy / len;
            const ny = dx / len;
            const mx = x1 + dx * 0.22;
            const my = y1 + dy * 0.22;
            const w = Math.min(4.2, Math.max(1.8, len * 0.12));
            diamondPath = `M ${x1} ${y1} L ${mx + nx * w} ${my + ny * w} L ${x2} ${y2} L ${mx - nx * w} ${my - ny * w} Z`;
          }
        }
        return (
          <g data-rig-bone-gizmo={layer.id} pointerEvents="none">
            {diamondPath && (
              <path
                d={diamondPath}
                fill={`${boneColor}33`}
                stroke={boneColor}
                strokeWidth={1.25}
              />
            )}
            <circle
              cx={x2}
              cy={y2}
              r={layer.parent === null ? 4.2 : 2.8}
              fill="#0A0A0C"
              stroke={boneColor}
              strokeWidth={1.5}
            />
          </g>
        );
      };

      return (
        <g
          key={`layer-${layer.id}`}
          data-rig-layer={domLayerId(layer.id)}
          data-rig-id={layer.id}
          {...getPivotAttrs(rig, layer.id)}
          style={getPivotStyle(rig, layer.id)}
          filter={applyWave ? `url(#${waveFilterId})` : undefined}
        >
          {behind.map((c) => renderLayerNode(c))}
          {renderRectImage(layer.src!, rect, preserve)}
          {isHeadLayer && renderMimicryInsideHead()}
          {inFront.map((c) => renderLayerNode(c))}
          {renderBoneGizmo()}
        </g>
      );
    };

    const roots = childrenByParent.get(null) ?? [];
    return (
      <>
        {waveScale > 0 && (
          <defs>
            <filter id={waveFilterId} x="-12%" y="-12%" width="124%" height="124%">
              <feTurbulence
                type="turbulence"
                baseFrequency="0.025 0.06"
                numOctaves={2}
                seed={3}
                result="turb"
              />
              <feDisplacementMap
                in="SourceGraphic"
                in2="turb"
                scale={waveScale}
                xChannelSelector="R"
                yChannelSelector="G"
              />
            </filter>
          </defs>
        )}
        {roots.map((r) => renderLayerNode(r))}
        {!renderedFace && renderMimicryInsideHead()}
      </>
    );
  }

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${rig.viewBox.width} ${rig.viewBox.height}`}
      className={className}
      style={flip ? { transform: "scaleX(-1)" } : undefined}
    >
      {!floating && (
        <ellipse
          cx={rig.viewBox.width / 2}
          cy={rig.viewBox.height - 22}
          rx={Math.min(46, rig.viewBox.width * 0.23)}
          ry={10}
          fill="rgba(0,0,0,0.42)"
        />
      )}

      {useFullCanvasComposite ? (
        renderFullCanvasComposite()
      ) : isUploadedSrc(activePose?.fullSrc) ? (
        <g data-rig-layer="torso" data-rig-id="torso" {...getPivotAttrs(rig, "torso")} style={getPivotStyle(rig, "torso")}>
          <image href={activePose.fullSrc} x="16" y="24" width="168" height="254" preserveAspectRatio="xMidYMid meet" />
          <g data-rig-layer="head" data-rig-id="head" {...getPivotAttrs(rig, "head")} style={getPivotStyle(rig, "head")}>
            {renderHeadMimicry()}
          </g>
        </g>
      ) : hasUploadedBody ? (
        <g data-rig-layer="torso" data-rig-id="torso" {...getPivotAttrs(rig, "torso")} style={getPivotStyle(rig, "torso")}>
          {isUploadedSrc(armLeftSrc) && armLeftPlace && (
            <g data-rig-layer="arm_left" data-rig-id="arm_left" {...getPivotAttrs(rig, "arm_left")} style={getPivotStyle(rig, "arm_left")}>
              {renderRectImage(armLeftSrc, armLeftPlace)}
            </g>
          )}
          {isUploadedSrc(legsSrc) && legsPlace && (
            <g data-rig-layer="legs" data-rig-id="legs" {...getPivotAttrs(rig, "legs")} style={getPivotStyle(rig, "legs")}>
              {renderRectImage(legsSrc, legsPlace)}
            </g>
          )}
          {isUploadedSrc(torsoSrc) && torsoPlace && (
            renderRectImage(torsoSrc, torsoPlace)
          )}
          {isUploadedSrc(armRightSrc) && armRightPlace && (
            <g data-rig-layer="arm_right" data-rig-id="arm_right" {...getPivotAttrs(rig, "arm_right")} style={getPivotStyle(rig, "arm_right")}>
              {renderRectImage(armRightSrc, armRightPlace)}
            </g>
          )}
          <g data-rig-layer="head" data-rig-id="head" {...getPivotAttrs(rig, "head")} style={getPivotStyle(rig, "head")}>
            {isUploadedSrc(headSrc) ? (
              renderPlacementImage(headSrc, placement.head, rig.viewBox)
            ) : (
              <g transform={headTransform}>
                <rect x="64" y="66" width="72" height="78" rx="34" fill={palette.skin} />
              </g>
            )}
            <g data-rig-layer="hair" data-rig-id="hair" {...getPivotAttrs(rig, "hair")} style={getPivotStyle(rig, "hair")}>
              {isUploadedSrc(hairSrc) && hairPlace && renderRectImage(hairSrc, hairPlace)}
            </g>
            {renderHeadMimicry()}
          </g>
        </g>
      ) : (
        <g data-rig-layer="torso" data-rig-id="torso" {...getPivotAttrs(rig, "torso")} style={getPivotStyle(rig, "torso")}>
          <g data-rig-layer="arm_left" data-rig-id="arm_left" {...getPivotAttrs(rig, "arm_left")} style={getPivotStyle(rig, "arm_left")}>
            <rect x="48" y="158" width="18" height="68" rx="9" fill={palette.secondary} stroke={palette.primary} strokeWidth="2" />
            <circle cx="57" cy="228" r="9" fill={palette.skin} />
          </g>

          <rect x="75" y="232" width="18" height="42" rx="8" fill={palette.secondary} />
          <rect x="107" y="232" width="18" height="42" rx="8" fill={palette.secondary} />

          {isRobot ? (
            <g>
              <rect x="58" y="152" width="84" height="90" rx="22" fill={palette.skin} stroke={palette.primary} strokeWidth="3" />
              <rect x="72" y="168" width="56" height="32" rx="10" fill={palette.secondary} />
              <circle cx="100" cy="184" r="9" fill={palette.accent} opacity="0.85" />
            </g>
          ) : (
            <g>
              <rect x="64" y="152" width="72" height="88" rx="24" fill={palette.primary} />
              <path d="M84 152 L100 182 L116 152" fill={palette.secondary} opacity="0.7" />
              <rect x="92" y="182" width="16" height="58" rx="4" fill={palette.accent} opacity="0.28" />
            </g>
          )}

          <g data-rig-layer="arm_right" data-rig-id="arm_right" {...getPivotAttrs(rig, "arm_right")} style={getPivotStyle(rig, "arm_right")}>
            <rect x="134" y="158" width="18" height="68" rx="9" fill={palette.primary} stroke="rgba(255,255,255,0.16)" strokeWidth="1.5" />
            <circle cx="143" cy="228" r="9" fill={palette.skin} />
          </g>

          <g data-rig-layer="head" data-rig-id="head" {...getPivotAttrs(rig, "head")} style={getPivotStyle(rig, "head")}>
            {!isRobot && <rect x="90" y="138" width="20" height="18" rx="6" fill={palette.skin} />}
            {isRobot ? (
              <g>
                <rect x="62" y="76" width="76" height="68" rx="18" fill={palette.skin} stroke={palette.primary} strokeWidth="3" />
                <rect x="70" y="84" width="60" height="52" rx="12" fill="#0F1016" />
              </g>
            ) : (
              <g>
                <circle cx="62" cy="108" r="8" fill={palette.skin} />
                <circle cx="138" cy="108" r="8" fill={palette.skin} />
                <rect x="64" y="66" width="72" height="78" rx="34" fill={palette.skin} />
              </g>
            )}

            <g data-rig-layer="hair" data-rig-id="hair" {...getPivotAttrs(rig, "hair")} style={getPivotStyle(rig, "hair")}>
              {isRobot ? (
                <g>
                  <line x1="100" y1="76" x2="100" y2="44" stroke={palette.primary} strokeWidth="4" strokeLinecap="round" />
                  <circle cx="100" cy="40" r="8" fill={palette.accent} />
                </g>
              ) : (
                <path d="M60 98 C60 54, 140 50, 142 98 C134 78, 118 76, 100 78 C82 80, 68 82, 60 98 Z" fill={palette.hair} />
              )}
            </g>

            {renderHeadMimicry()}
          </g>
        </g>
      )}

      {showBones && !useFullCanvasComposite && (
        <g data-rig-bones-overlay="true" pointerEvents="none">
          {rig.layers.map((layer) => {
            const parentLayer = layer.parent
              ? rig.layers.find((l) => l.id === layer.parent)
              : undefined;
            const color =
              layer.parent === null ? "#FACC15" : layer.spring ? "#FF3B5C" : "#00B8D4";
            return (
              <g key={`bone-${layer.id}`}>
                {parentLayer && (
                  <line
                    x1={parentLayer.pivot.x}
                    y1={parentLayer.pivot.y}
                    x2={layer.pivot.x}
                    y2={layer.pivot.y}
                    stroke={color}
                    strokeWidth={1.4}
                    strokeDasharray="3 2"
                  />
                )}
                <circle
                  cx={layer.pivot.x}
                  cy={layer.pivot.y}
                  r={layer.parent === null ? 4.2 : 2.8}
                  fill="#0A0A0C"
                  stroke={color}
                  strokeWidth={1.5}
                />
              </g>
            );
          })}
        </g>
      )}
    </svg>
  );
}
