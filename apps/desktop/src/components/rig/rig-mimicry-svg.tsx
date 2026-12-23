import type { Emotion, VisemeCode } from "@syntheframe/dsl";

export function renderMouthShape(
  viseme: VisemeCode,
  isRobot: boolean,
  accent: string
) {
  const fill = isRobot ? accent : "#3A141A";
  const stroke = isRobot ? accent : "#18181D";
  switch (viseme) {
    case "D":
      return <ellipse cx="100" cy="127" rx="12" ry="9" fill={fill} stroke={stroke} strokeWidth="2" />;
    case "E":
      return <ellipse cx="100" cy="127" rx="8" ry="7" fill={fill} stroke={stroke} strokeWidth="2" />;
    case "F":
      return <circle cx="100" cy="127" r="4.5" fill={fill} stroke={stroke} strokeWidth="2" />;
    case "C":
    case "H":
      return <rect x="89" y="122" width="22" height="9" rx="4.5" fill={fill} stroke={stroke} strokeWidth="2" />;
    case "B":
    case "G":
      return <rect x="90" y="124" width="20" height="4.5" rx="2.2" fill="#F5F5F7" stroke={stroke} strokeWidth="1.5" />;
    case "A":
      return <line x1="90" y1="126" x2="110" y2="126" stroke={stroke} strokeWidth="3" strokeLinecap="round" />;
    case "X":
    default:
      return <path d="M91 126 Q100 130 109 126" fill="none" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />;
  }
}

export function renderBrows(emotion: Emotion, color: string) {
  switch (emotion) {
    case "angry":
      return (
        <>
          <line x1="77" y1="88" x2="93" y2="95" stroke={color} strokeWidth="3.2" strokeLinecap="round" />
          <line x1="123" y1="88" x2="107" y2="95" stroke={color} strokeWidth="3.2" strokeLinecap="round" />
        </>
      );
    case "shock":
    case "manic":
      return (
        <>
          <path d="M77 87 Q86 79 94 87" fill="none" stroke={color} strokeWidth="2.8" strokeLinecap="round" />
          <path d="M106 87 Q114 79 123 87" fill="none" stroke={color} strokeWidth="2.8" strokeLinecap="round" />
        </>
      );
    case "smug":
    case "eye_roll":
      return (
        <>
          <line x1="78" y1="91" x2="93" y2="91" stroke={color} strokeWidth="2.6" strokeLinecap="round" />
          <path d="M106 90 Q114 83 122 89" fill="none" stroke={color} strokeWidth="2.8" strokeLinecap="round" />
        </>
      );
    case "tired":
      return (
        <>
          <line x1="78" y1="93" x2="93" y2="90" stroke={color} strokeWidth="2.5" strokeLinecap="round" />
          <line x1="122" y1="93" x2="107" y2="90" stroke={color} strokeWidth="2.5" strokeLinecap="round" />
        </>
      );
    case "joy":
      return (
        <>
          <path d="M78 90 Q86 85 94 90" fill="none" stroke={color} strokeWidth="2.6" strokeLinecap="round" />
          <path d="M106 90 Q114 85 122 90" fill="none" stroke={color} strokeWidth="2.6" strokeLinecap="round" />
        </>
      );
    default:
      return (
        <>
          <line x1="79" y1="91" x2="93" y2="91" stroke={color} strokeWidth="2.4" strokeLinecap="round" />
          <line x1="107" y1="91" x2="121" y2="91" stroke={color} strokeWidth="2.4" strokeLinecap="round" />
        </>
      );
  }
}

export function renderProceduralOpenEyes(
  emotion: Emotion,
  isRobot: boolean,
  accent: string,
  skin: string
) {
  const fill = isRobot ? accent : "#18181D";
  const pupilY = emotion === "eye_roll" ? 99 : 104;
  const r = emotion === "shock" ? 7.4 : emotion === "manic" ? 3.8 : 5.8;

  if (emotion === "joy") {
    return (
      <>
        <path d="M79 105 Q86 98 93 105" fill="none" stroke={fill} strokeWidth="3" strokeLinecap="round" />
        <path d="M107 105 Q114 98 121 105" fill="none" stroke={fill} strokeWidth="3" strokeLinecap="round" />
      </>
    );
  }

  return (
    <>
      {emotion === "manic" && (
        <>
          <circle cx="86" cy="104" r="7.5" fill="#FFFFFF" stroke={fill} strokeWidth="1.5" />
          <circle cx="114" cy="104" r="7.5" fill="#FFFFFF" stroke={fill} strokeWidth="1.5" />
        </>
      )}
      <circle cx="86" cy={pupilY} r={r} fill={fill} />
      <circle cx="114" cy={pupilY} r={r} fill={fill} />
      <circle cx="88" cy={pupilY - 2} r="1.9" fill="#FFFFFF" />
      <circle cx="116" cy={pupilY - 2} r="1.9" fill="#FFFFFF" />
      {emotion === "tired" && (
        <>
          <rect x="78" y="96" width="16" height="7" rx="2" fill={skin} />
          <rect x="106" y="96" width="16" height="7" rx="2" fill={skin} />
        </>
      )}
    </>
  );
}

export function renderProceduralBlink(isRobot: boolean, accent: string) {
  const stroke = isRobot ? accent : "#18181D";
  return (
    <>
      <line x1="79" y1="104" x2="93" y2="104" stroke={stroke} strokeWidth="3" strokeLinecap="round" />
      <line x1="107" y1="104" x2="121" y2="104" stroke={stroke} strokeWidth="3" strokeLinecap="round" />
    </>
  );
}

export function renderEmotionFx(fx?: string) {
  if (!fx) return null;
  switch (fx) {
    case "vape_smoke":
      return (
        <g data-rig-fx="vape_smoke" opacity="0.75">
          <circle cx="128" cy="118" r="7" fill="#CBD5E1" />
          <circle cx="140" cy="106" r="10" fill="#E2E8F0" opacity="0.7" />
          <circle cx="152" cy="90" r="13" fill="#F8FAFC" opacity="0.45" />
        </g>
      );
    case "sweat":
      return (
        <path
          data-rig-fx="sweat"
          d="M134 74 C139 82, 140 88, 134 90 C128 88, 129 82, 134 74 Z"
          fill="#64D2FF"
        />
      );
    case "anger":
      return (
        <path
          data-rig-fx="anger"
          d="M126 66 L132 72 M138 66 L132 72 M126 78 L132 72 M138 78 L132 72"
          stroke="#FF6961"
          strokeWidth="3"
          strokeLinecap="round"
        />
      );
    case "shock":
    case "sparkle":
      return (
        <g data-rig-fx="sparkle" stroke="#FACC15" strokeWidth="2.5" strokeLinecap="round">
          <line x1="52" y1="62" x2="42" y2="52" />
          <line x1="148" y1="62" x2="158" y2="52" />
          <line x1="100" y1="42" x2="100" y2="30" />
        </g>
      );
    default:
      return null;
  }
}
