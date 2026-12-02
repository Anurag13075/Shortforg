import React from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';

export type SceneBackdrop = 'cream_paper' | 'dark_bedroom' | 'sage_horizon' | 'warm_interior' | 'aged_parchment';
export type SceneFraming = 'medium_scene' | 'close_up_head' | 'prop_focus' | 'diagram_metaphor';
export type CharacterPose =
  | 'idle'
  | 'walking'
  | 'thinking'
  | 'slumped'
  | 'pointing'
  | 'panicking'
  | 'lightbulb'
  | 'phone_bed'
  | 'climbing'
  | 'talking_duo';
export type CharacterExpression = 'neutral' | 'stressed' | 'shocked' | 'sad' | 'smirk' | 'happy' | 'determined';
export type SceneProp =
  | 'none'
  | 'alarm_clock'
  | 'smartphone'
  | 'lightbulb'
  | 'brain_scribble'
  | 'signpost'
  | 'tally_marks'
  | 'three_blocks'
  | 'balance_scale'
  | 'arrow_callout'
  | 'mountain_curve';

export interface StickSceneSpec {
  backdrop: SceneBackdrop;
  framing: SceneFraming;
  pose: CharacterPose;
  expression: CharacterExpression;
  prop: SceneProp;
  shirtColor?: string;
  hairStyle?: 'bald' | 'spiky' | 'messy' | 'curly';
  onScreenText?: string;
  sfx?: 'pop' | 'whoosh' | 'ding' | 'boom' | 'tick' | 'none';
}

const INK = '#1F1C18';
const SHIRT_PALETTE = ['#6E7B68', '#5C768D', '#B86B52', '#C99E52', '#EFE9DC'];

export const InkFilterDefs: React.FC = () => (
  <svg width="0" height="0" style={{ position: 'absolute' }}>
    <defs>
      <filter id="ink-wobble" x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="0.032" numOctaves="2" result="noise" seed="3" />
        <feDisplacementMap in="SourceGraphic" in2="noise" scale="2.1" xChannelSelector="R" yChannelSelector="G" />
      </filter>
      <filter id="paper-grain" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="3" stitchTiles="stitch" />
        <feColorMatrix type="saturate" values="0" />
      </filter>
    </defs>
  </svg>
);

export const PaperBackdrop: React.FC<{ kind: SceneBackdrop }> = ({ kind }) => {
  const palette: Record<SceneBackdrop, { bg: string; floor: string; sky?: string; dark?: boolean }> = {
    cream_paper: { bg: '#F4EDE0', floor: '#E8DEC9' },
    dark_bedroom: { bg: '#252822', floor: '#38332B', dark: true },
    sage_horizon: { bg: '#C6D2CD', floor: '#D5C3A3', sky: '#B9C7C2' },
    warm_interior: { bg: '#EDE4D3', floor: '#D7C4A5' },
    aged_parchment: { bg: '#D7C5A7', floor: '#C4B08E' }
  };
  const cfg = palette[kind] || palette.cream_paper;

  return (
    <AbsoluteFill style={{ backgroundColor: cfg.bg }}>
      {/* Subtle watercolor wash */}
      <AbsoluteFill
        style={{
          background: cfg.dark
            ? 'radial-gradient(circle at 70% 25%, rgba(92,118,141,0.18), transparent 60%), radial-gradient(circle at 20% 80%, rgba(184,107,82,0.12), transparent 55%)'
            : 'radial-gradient(circle at 30% 20%, rgba(255,255,255,0.55), transparent 60%), radial-gradient(circle at 80% 85%, rgba(184,107,82,0.08), transparent 55%)'
        }}
      />

      {/* Environment floor / room details */}
      {kind === 'sage_horizon' && (
        <svg viewBox="0 0 1920 1080" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
          <rect x="0" y="760" width="1920" height="320" fill={cfg.floor} />
          <path d="M 0 760 Q 480 746 960 760 T 1920 758" stroke={INK} strokeWidth="4" fill="none" filter="url(#ink-wobble)" />
          {/* Sparse grass tufts */}
          {[220, 540, 1180, 1560].map((gx, i) => (
            <path key={i} d={`M ${gx} 760 l -8 -22 m 8 22 l 2 -26 m -2 26 l 12 -18`} stroke={INK} strokeWidth="3.5" strokeLinecap="round" fill="none" />
          ))}
        </svg>
      )}

      {(kind === 'warm_interior' || kind === 'dark_bedroom') && (
        <svg viewBox="0 0 1920 1080" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
          <rect x="0" y="780" width="1920" height="300" fill={cfg.floor} />
          <line x1="0" y1="780" x2="1920" y2="780" stroke={INK} strokeWidth="4.5" filter="url(#ink-wobble)" />
          <line x1="0" y1="845" x2="1920" y2="845" stroke={INK} strokeWidth="2" opacity="0.25" />
          <line x1="0" y1="920" x2="1920" y2="920" stroke={INK} strokeWidth="2" opacity="0.25" />
          {kind === 'dark_bedroom' && (
            <g transform="translate(1320, 160)" filter="url(#ink-wobble)">
              <rect x="0" y="0" width="280" height="340" rx="8" fill="#182028" stroke={INK} strokeWidth="5" />
              <line x1="140" y1="0" x2="140" y2="340" stroke={INK} strokeWidth="5" />
              <line x1="0" y1="170" x2="280" y2="170" stroke={INK} strokeWidth="5" />
              <circle cx="205" cy="80" r="28" fill="#E8DEC9" opacity="0.85" />
            </g>
          )}
          {kind === 'warm_interior' && (
            <g transform="translate(260, 180)" filter="url(#ink-wobble)" opacity="0.72">
              <rect x="0" y="0" width="210" height="160" fill="#F4EDE0" stroke={INK} strokeWidth="4" />
              <path d="M 30 120 L 85 60 L 130 105 L 165 75 L 185 120" stroke="#6E7B68" strokeWidth="4" fill="none" />
            </g>
          )}
        </svg>
      )}

      {kind === 'aged_parchment' && (
        <svg viewBox="0 0 1920 1080" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
          <rect x="44" y="44" width="1832" height="992" fill="none" stroke={INK} strokeWidth="3" opacity="0.3" filter="url(#ink-wobble)" />
        </svg>
      )}

      {/* Subtle SVG paper texture overlay */}
      <AbsoluteFill style={{ opacity: cfg.dark ? 0.06 : 0.08, pointerEvents: 'none', mixBlendMode: 'multiply' }}>
        <svg width="100%" height="100%">
          <rect width="100%" height="100%" filter="url(#paper-grain)" />
        </svg>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

export const StickFace: React.FC<{ expression: CharacterExpression; lookRight?: boolean; scale?: number }> = ({
  expression,
  lookRight = true,
  scale = 1
}) => {
  const frame = useCurrentFrame();
  const blink = frame % 95 >= 91;
  const dir = lookRight ? 8 : -8;

  return (
    <g transform={`translate(${dir}, 0) scale(${scale})`}>
      {/* Eyes */}
      {blink ? (
        <>
          <line x1="-22" y1="-8" x2="-8" y2="-8" stroke={INK} strokeWidth="4.5" strokeLinecap="round" />
          <line x1="8" y1="-8" x2="22" y2="-8" stroke={INK} strokeWidth="4.5" strokeLinecap="round" />
        </>
      ) : expression === 'shocked' ? (
        <>
          <circle cx="-15" cy="-10" r="8" fill="#FFFFFF" stroke={INK} strokeWidth="3.5" />
          <circle cx="15" cy="-10" r="8" fill="#FFFFFF" stroke={INK} strokeWidth="3.5" />
          <circle cx="-15" cy="-10" r="3" fill={INK} />
          <circle cx="15" cy="-10" r="3" fill={INK} />
        </>
      ) : (
        <>
          <circle cx="-15" cy="-8" r="5" fill={INK} />
          <circle cx="15" cy="-8" r="5" fill={INK} />
        </>
      )}

      {/* Tired under-eye creases for stressed/sad */}
      {(expression === 'stressed' || expression === 'sad') && (
        <>
          <path d="M -22 2 Q -15 6 -8 2" stroke={INK} strokeWidth="2.4" fill="none" opacity="0.65" />
          <path d="M 8 2 Q 15 6 22 2" stroke={INK} strokeWidth="2.4" fill="none" opacity="0.65" />
        </>
      )}

      {/* Brows */}
      {expression === 'stressed' && (
        <>
          <line x1="-25" y1="-22" x2="-6" y2="-28" stroke={INK} strokeWidth="3.8" strokeLinecap="round" />
          <line x1="6" y1="-28" x2="25" y2="-22" stroke={INK} strokeWidth="3.8" strokeLinecap="round" />
        </>
      )}
      {expression === 'determined' && (
        <>
          <line x1="-25" y1="-26" x2="-6" y2="-18" stroke={INK} strokeWidth="4" strokeLinecap="round" />
          <line x1="6" y1="-18" x2="25" y2="-26" stroke={INK} strokeWidth="4" strokeLinecap="round" />
        </>
      )}
      {(expression === 'shocked' || expression === 'smirk') && (
        <>
          <path d="M -25 -26 Q -15 -34 -6 -26" stroke={INK} strokeWidth="3.5" fill="none" strokeLinecap="round" />
          <path d="M 6 -23 Q 15 -28 25 -23" stroke={INK} strokeWidth="3.5" fill="none" strokeLinecap="round" />
        </>
      )}

      {/* Mouth */}
      {expression === 'neutral' && <line x1="-12" y1="22" x2="12" y2="22" stroke={INK} strokeWidth="4" strokeLinecap="round" />}
      {expression === 'stressed' && <path d="M -16 24 Q -6 17 0 24 Q 8 30 16 22" stroke={INK} strokeWidth="4" fill="none" strokeLinecap="round" />}
      {expression === 'sad' && <path d="M -15 28 Q 0 14 15 28" stroke={INK} strokeWidth="4.2" fill="none" strokeLinecap="round" />}
      {expression === 'shocked' && <ellipse cx="0" cy="25" rx="9" ry="12" fill="#2A241E" stroke={INK} strokeWidth="3.5" />}
      {expression === 'smirk' && <path d="M -12 22 Q 4 28 16 17" stroke={INK} strokeWidth="4" fill="none" strokeLinecap="round" />}
      {expression === 'happy' && <path d="M -16 18 Q 0 34 16 18" stroke={INK} strokeWidth="4.2" fill="none" strokeLinecap="round" />}
      {expression === 'determined' && <line x1="-14" y1="23" x2="14" y2="20" stroke={INK} strokeWidth="4.2" strokeLinecap="round" />}
    </g>
  );
};

export const StickCharacter: React.FC<{
  x: number;
  y: number;
  pose: CharacterPose;
  expression: CharacterExpression;
  shirtColor?: string;
  hairStyle?: 'bald' | 'spiky' | 'messy' | 'curly';
  scale?: number;
  flipX?: boolean;
}> = ({ x, y, pose, expression, shirtColor = '#6E7B68', hairStyle = 'bald', scale = 1, flipX = false }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const entrance = spring({ frame, fps, config: { damping: 14, stiffness: 120 } });
  const bob = Math.sin(frame * 0.14) * (pose === 'panicking' ? 5 : 2.5);
  const walkSwing = pose === 'walking' || pose === 'climbing' ? Math.sin(frame * 0.25) * 26 : 0;
  const headTilt = pose === 'thinking' ? -8 : pose === 'slumped' ? 14 : pose === 'lightbulb' ? -5 : 0;
  const jitter = pose === 'panicking' ? Math.sin(frame * 0.9) * 3 : 0;

  return (
    <g
      transform={`translate(${x + jitter}, ${y + (1 - entrance) * 24}) scale(${flipX ? -scale : scale}, ${scale})`}
      filter="url(#ink-wobble)"
    >
      {/* Shadow on floor */}
      <ellipse cx="0" cy="215" rx="52" ry="11" fill="rgba(0,0,0,0.16)" />

      {/* Legs */}
      <g stroke={INK} strokeWidth="8.5" strokeLinecap="round" fill="none">
        <path d={`M -14 105 L ${-22 + walkSwing} 205 L ${-34 + walkSwing} 208`} />
        <path d={`M 14 105 L ${22 - walkSwing} 205 L ${34 - walkSwing} 208`} />
      </g>

      {/* Tapered minimalist torso / shirt */}
      <path
        d={`M -26 ${-10 + bob} L 26 ${-10 + bob} L 22 ${108 + bob * 0.5} L -22 ${108 + bob * 0.5} Z`}
        fill={shirtColor}
        stroke={INK}
        strokeWidth="5.5"
        strokeLinejoin="round"
      />

      {/* Arms by pose */}
      <g stroke={INK} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" fill="none">
        {pose === 'pointing' ? (
          <>
            <path d={`M -26 ${8 + bob} L -48 ${68 + bob} L -32 ${102 + bob}`} />
            <path d={`M 26 ${6 + bob} L 86 ${-14 + bob} L 128 ${-18 + bob}`} />
          </>
        ) : pose === 'thinking' ? (
          <>
            <path d={`M -26 ${10 + bob} L -45 ${75 + bob} L -22 ${105 + bob}`} />
            <path d={`M 26 ${10 + bob} L 54 ${32 + bob} L 16 ${-22 + bob}`} />
          </>
        ) : pose === 'slumped' ? (
          <>
            <path d={`M -26 ${12 + bob} L -52 ${-22 + bob} L -24 ${-65 + bob}`} />
            <path d={`M 26 ${12 + bob} L 52 ${-22 + bob} L 24 ${-65 + bob}`} />
          </>
        ) : pose === 'panicking' || pose === 'lightbulb' ? (
          <>
            <path d={`M -26 ${6 + bob} L -66 ${-38 + bob} L -52 ${-86 + bob}`} />
            <path d={`M 26 ${6 + bob} L 66 ${-38 + bob} L 52 ${-86 + bob}`} />
          </>
        ) : (
          <>
            <path d={`M -26 ${10 + bob} L ${-48 - walkSwing * 0.6} ${96 + bob}`} />
            <path d={`M 26 ${10 + bob} L ${48 + walkSwing * 0.6} ${96 + bob}`} />
          </>
        )}
      </g>

      {/* Oversized circular head (~1/3 character height) */}
      <g transform={`translate(0, ${-68 + bob}) rotate(${headTilt})`}>
        <circle cx="0" cy="0" r="54" fill="#FAF6EE" stroke={INK} strokeWidth="5.5" />
        <StickFace expression={expression} />

        {/* Hair variants */}
        {hairStyle === 'spiky' && (
          <path d="M -38 -40 L -24 -68 L -8 -48 L 6 -72 L 20 -46 L 38 -62 L 42 -36" stroke={INK} strokeWidth="5" fill="none" strokeLinejoin="round" />
        )}
        {hairStyle === 'messy' && (
          <path d="M -44 -28 Q -30 -72 0 -64 Q 32 -70 46 -26 Q 20 -46 -44 -28 Z" fill={INK} />
        )}
        {hairStyle === 'curly' && (
          <path d="M -42 -30 C -50 -62 -20 -72 0 -58 C 18 -74 52 -62 42 -30" stroke={INK} strokeWidth="7" fill="none" strokeLinecap="round" />
        )}
      </g>

      {/* Pose floating indicators */}
      {pose === 'thinking' && (
        <text x="72" y={-110 + bob} fill={INK} fontSize="48" fontWeight="900" fontFamily="Inter, sans-serif">?</text>
      )}
      {pose === 'lightbulb' && (
        <g transform={`translate(0, ${-175 + bob})`}>
          <circle cx="0" cy="0" r="24" fill="#FDE68A" stroke={INK} strokeWidth="4.5" />
          <path d="M -10 22 L 10 22 L 8 34 L -8 34 Z" fill="#A8A29E" stroke={INK} strokeWidth="3.5" />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
            <line
              key={deg}
              x1={Math.cos((deg * Math.PI) / 180) * 32}
              y1={Math.sin((deg * Math.PI) / 180) * 32}
              x2={Math.cos((deg * Math.PI) / 180) * 46}
              y2={Math.sin((deg * Math.PI) / 180) * 46}
              stroke="#D97706"
              strokeWidth="4"
              strokeLinecap="round"
            />
          ))}
        </g>
      )}
    </g>
  );
};

const ScenePropLayer: React.FC<{ prop: SceneProp; label?: string; accent: string; framing: SceneFraming }> = ({
  prop,
  label,
  accent,
  framing
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame, fps, config: { damping: 12, stiffness: 120 } });
  const isMacro = framing === 'prop_focus' || framing === 'diagram_metaphor';
  const cx = isMacro ? 960 : 1320;
  const cy = isMacro ? 470 : 480;
  const sc = isMacro ? 1.45 : 0.95;

  if (prop === 'none') return null;

  return (
    <g transform={`translate(${cx}, ${cy}) scale(${sc * (0.9 + pop * 0.1)})`} filter="url(#ink-wobble)">
      {prop === 'alarm_clock' && (
        <g transform={`rotate(${Math.sin(frame * 0.9) * 5})`}>
          <circle cx="-75" cy="-92" r="30" fill="#B86B52" stroke={INK} strokeWidth="5" />
          <circle cx="75" cy="-92" r="30" fill="#B86B52" stroke={INK} strokeWidth="5" />
          <circle cx="0" cy="0" r="105" fill="#FAF6EE" stroke={INK} strokeWidth="7" />
          <line x1="0" y1="0" x2="0" y2="-56" stroke={INK} strokeWidth="7" strokeLinecap="round" />
          <line x1="0" y1="0" x2="46" y2="24" stroke="#B86B52" strokeWidth="6" strokeLinecap="round" />
          <path d="M -140 -95 Q -165 -120 -135 -145" stroke={INK} strokeWidth="5" fill="none" strokeLinecap="round" />
          <path d="M 140 -95 Q 165 -120 135 -145" stroke={INK} strokeWidth="5" fill="none" strokeLinecap="round" />
          <text x="0" y="162" textAnchor="middle" fill={INK} fontSize="34" fontWeight="900">{label || '2:00 AM'}</text>
        </g>
      )}

      {prop === 'smartphone' && (
        <g>
          <rect x="-85" y="-150" width="170" height="300" rx="22" fill="#18181B" stroke={INK} strokeWidth="6" />
          <rect x="-70" y="-122" width="140" height="236" rx="10" fill="#93C5FD" opacity={0.8 + Math.sin(frame * 0.2) * 0.15} />
          <line x1="-45" y1="-65" x2="45" y2="-65" stroke={INK} strokeWidth="6" strokeLinecap="round" />
          <line x1="-45" y1="-25" x2="30" y2="-25" stroke={INK} strokeWidth="6" strokeLinecap="round" />
          <rect x="-45" y="15" width="90" height="65" rx="8" fill="#FFFFFF" stroke={INK} strokeWidth="4" />
        </g>
      )}

      {prop === 'brain_scribble' && (
        <g>
          <path d="M -110 130 L -110 45 C -130 -40 -85 -135 15 -135 C 110 -135 145 -45 120 35 L 138 68 L 106 82 L 96 130 Z" fill="#FAF6EE" stroke={INK} strokeWidth="6" />
          <path d="M -55 -40 C -20 -95 45 -10 5 -55 C -40 -85 75 -95 55 -20 C 30 25 -45 15 -25 -35 C 5 -60 75 5 25 35" stroke={accent} strokeWidth="5.5" fill="none" strokeLinecap="round" />
          <path d="M 185 -55 L 95 -25 L 116 -5 M 95 -25 L 122 -42" stroke={INK} strokeWidth="6" fill="none" strokeLinecap="round" />
        </g>
      )}

      {prop === 'signpost' && (
        <g>
          <rect x="-12" y="-150" width="24" height="330" fill="#8C6D46" stroke={INK} strokeWidth="5" />
          <path d="M -180 -110 L 140 -110 L 185 -70 L 140 -30 L -180 -30 Z" fill="#D5B88B" stroke={INK} strokeWidth="5" />
          <text x="-10" y="-58" textAnchor="middle" fill={INK} fontSize="34" fontWeight="900">{(label || 'THE TOLL').slice(0, 18)}</text>
          <path d="M -140 15 L 170 15 L 170 85 L -140 85 L -185 50 Z" fill="#C9A878" stroke={INK} strokeWidth="5" />
          <text x="5" y="60" textAnchor="middle" fill={INK} fontSize="28" fontWeight="800">SHORTCUT</text>
        </g>
      )}

      {prop === 'tally_marks' && (
        <g>
          {[0, 1, 2, 3].map((grp) => {
            const visible = frame > grp * 6;
            if (!visible) return null;
            const gx = -210 + grp * 135;
            return (
              <g key={grp} transform={`translate(${gx}, 0)`}>
                {[0, 22, 44, 66].map((lx) => (
                  <line key={lx} x1={lx} y1="-55" x2={lx} y2="55" stroke={INK} strokeWidth="8" strokeLinecap="round" />
                ))}
                <line x1="-12" y1="35" x2="80" y2="-35" stroke={accent} strokeWidth="8" strokeLinecap="round" />
              </g>
            );
          })}
          {label && <text x="0" y="130" textAnchor="middle" fill={INK} fontSize="36" fontWeight="900">{label}</text>}
        </g>
      )}

      {prop === 'three_blocks' && (
        <g>
          {[-200, 0, 200].map((bx, i) => (
            <rect key={i} x={bx - 65} y="-70" width="130" height="140" rx="8" fill="#E3D4B9" stroke={INK} strokeWidth="5.5" />
          ))}
          <path d="M -300 0 Q -150 -45 0 0 T 300 0" stroke={accent} strokeWidth="7" fill="none" strokeLinecap="round" />
          {label && <text x="0" y="135" textAnchor="middle" fill={INK} fontSize="34" fontWeight="900">{label}</text>}
        </g>
      )}

      {prop === 'balance_scale' && (
        <g>
          <path d="M -70 150 L 70 150 L 0 90 Z" fill="#8C6D46" stroke={INK} strokeWidth="5" />
          <line x1="0" y1="90" x2="0" y2="-95" stroke={INK} strokeWidth="7" />
          <g transform={`rotate(${Math.sin(frame * 0.08) * 10 - 6}, 0, -90)`}>
            <line x1="-190" y1="-90" x2="190" y2="-90" stroke={INK} strokeWidth="7" />
            <line x1="-175" y1="-90" x2="-210" y2="10" stroke={INK} strokeWidth="4" />
            <line x1="-175" y1="-90" x2="-140" y2="10" stroke={INK} strokeWidth="4" />
            <path d="M -230 10 Q -175 45 -120 10 Z" fill="#D5C3A3" stroke={INK} strokeWidth="4.5" />
            <line x1="175" y1="-90" x2="140" y2="10" stroke={INK} strokeWidth="4" />
            <line x1="175" y1="-90" x2="210" y2="10" stroke={INK} strokeWidth="4" />
            <path d="M 120 10 Q 175 45 230 10 Z" fill={accent} stroke={INK} strokeWidth="4.5" />
          </g>
          {label && <text x="0" y="-145" textAnchor="middle" fill={INK} fontSize="34" fontWeight="900">{label}</text>}
        </g>
      )}

      {prop === 'mountain_curve' && (
        <g>
          <line x1="-260" y1="120" x2="260" y2="120" stroke={INK} strokeWidth="5" />
          <line x1="-260" y1="120" x2="-260" y2="-140" stroke={INK} strokeWidth="5" />
          <path d="M -250 110 Q -40 105 90 -10 T 240 -125" stroke={accent} strokeWidth="8" fill="none" strokeLinecap="round" />
          {label && <text x="0" y="175" textAnchor="middle" fill={INK} fontSize="34" fontWeight="900">{label}</text>}
        </g>
      )}

      {(prop === 'arrow_callout' || prop === 'lightbulb') && (
        <g>
          <path d="M 180 0 L -150 0 M -95 -48 L -155 0 L -95 48" stroke={accent} strokeWidth="14" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          {label && <text x="15" y="-65" textAnchor="middle" fill={INK} fontSize="40" fontWeight="900">{label}</text>}
        </g>
      )}
    </g>
  );
};

export const StickFigureScene: React.FC<{
  scene: StickSceneSpec;
  accent: string;
  text: string;
  beatIndex: number;
}> = ({ scene, accent, beatIndex }) => {
  const frame = useCurrentFrame();
  const shirt = scene.shirtColor || SHIRT_PALETTE[beatIndex % SHIRT_PALETTE.length];
  const subtleZoom = interpolate(frame, [0, 120], [1, 1.035], { extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill>
      <InkFilterDefs />
      <PaperBackdrop kind={scene.backdrop} />

      <AbsoluteFill style={{ transform: `scale(${subtleZoom})` }}>
        <svg viewBox="0 0 1920 1080" style={{ width: '100%', height: '100%' }}>
          {scene.framing === 'close_up_head' ? (
            <>
              <g transform="translate(820, 620) scale(3.1)" filter="url(#ink-wobble)">
                <circle cx="0" cy="-68" r="54" fill="#FAF6EE" stroke={INK} strokeWidth="4.5" />
                <g transform="translate(0, -68)">
                  <StickFace expression={scene.expression} />
                </g>
              </g>
              <ScenePropLayer prop={scene.prop} label={scene.onScreenText} accent={accent} framing={scene.framing} />
            </>
          ) : scene.framing === 'prop_focus' || scene.framing === 'diagram_metaphor' ? (
            <ScenePropLayer prop={scene.prop === 'none' ? 'three_blocks' : scene.prop} label={scene.onScreenText} accent={accent} framing={scene.framing} />
          ) : scene.pose === 'phone_bed' ? (
            <g filter="url(#ink-wobble)">
              {/* Minimalist bed + 2 AM glowing smartphone */}
              <rect x="340" y="650" width="760" height="130" rx="14" fill="#5C768D" stroke={INK} strokeWidth="6" />
              <rect x="320" y="590" width="70" height="190" fill="#8C6D46" stroke={INK} strokeWidth="5.5" />
              <circle cx="465" cy="595" r="56" fill="#FAF6EE" stroke={INK} strokeWidth="5.5" />
              <g transform="translate(465, 595)">
                <StickFace expression={scene.expression} />
              </g>
              <rect x="640" y="505" width="46" height="82" rx="8" fill="#93C5FD" stroke={INK} strokeWidth="4.5" />
              <path d="M 640 530 L 495 575 M 640 560 L 495 615" stroke="#93C5FD" strokeWidth="3" opacity="0.55" />
              <ScenePropLayer prop={scene.prop} label={scene.onScreenText} accent={accent} framing="medium_scene" />
            </g>
          ) : scene.pose === 'talking_duo' ? (
            <>
              <StickCharacter x={620} y={560} pose="pointing" expression="determined" shirtColor="#6E7B68" scale={1.12} />
              <StickCharacter x={1180} y={585} pose="slumped" expression={scene.expression} shirtColor="#5C768D" hairStyle="messy" scale={0.96} flipX />
            </>
          ) : (
            <>
              <StickCharacter
                x={scene.prop === 'none' ? 960 : 620}
                y={570}
                pose={scene.pose}
                expression={scene.expression}
                shirtColor={shirt}
                hairStyle={scene.hairStyle || (beatIndex % 3 === 0 ? 'messy' : 'bald')}
                scale={1.12}
              />
              <ScenePropLayer prop={scene.prop} label={scene.onScreenText} accent={accent} framing="medium_scene" />
            </>
          )}

          {/* Minimal diegetic label badge when medium_scene has text & no signpost */}
          {scene.onScreenText && scene.prop === 'none' && (
            <g transform="translate(960, 150)" filter="url(#ink-wobble)">
              <rect x="-260" y="-42" width="520" height="84" rx="10" fill="#FAF6EE" stroke={INK} strokeWidth="4.5" />
              <text x="0" y="14" textAnchor="middle" fill={INK} fontSize="42" fontWeight="900" fontFamily="Inter, sans-serif">
                {scene.onScreenText.toUpperCase()}
              </text>
            </g>
          )}
        </svg>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
