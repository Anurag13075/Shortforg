import React from 'react';
import { AbsoluteFill } from 'remotion';
import { InkFilterDefs, PaperBackdrop, StickCharacter, CharacterPose, CharacterExpression } from './StickFigureScenes.js';

export interface ThumbnailProps {
  headline: string;
  sublabel: string;
  accent: string;
  bg: string;
  pose?: CharacterPose;
  expression?: CharacterExpression;
}

export const ThumbnailStill: React.FC<ThumbnailProps> = ({
  headline,
  sublabel,
  accent,
  pose = 'panicking',
  expression = 'shocked'
}) => {
  return (
    <AbsoluteFill style={{ fontFamily: 'Anton, Inter, sans-serif' }}>
      <InkFilterDefs />
      <PaperBackdrop kind="cream_paper" />

      <svg viewBox="0 0 1280 720" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
        {/* Bold right-side dark contrast panel for psychology tension */}
        <path d="M 690 0 L 1280 0 L 1280 720 L 600 720 Z" fill="#1F1C18" />

        {/* Big expressive stick character on left cream paper */}
        <StickCharacter
          x={320}
          y={400}
          pose={pose}
          expression={expression}
          shirtColor={accent || '#B86B52'}
          hairStyle="messy"
          scale={1.45}
        />

        {/* Hand-drawn curved arrow pointing at character */}
        <path
          d="M 610 190 Q 500 130 420 215 M 415 182 L 415 220 L 452 216"
          stroke="#B86B52"
          strokeWidth="12"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          filter="url(#ink-wobble)"
        />
      </svg>

      {/* Bold YouTube-CTR Headline on right dark contrast half */}
      <div
        style={{
          position: 'absolute',
          right: 64,
          top: 0,
          bottom: 0,
          width: 560,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'flex-start'
        }}
      >
        {sublabel && (
          <div
            style={{
              background: accent || '#B86B52',
              color: '#FAF6EE',
              fontSize: 30,
              fontWeight: 900,
              padding: '8px 20px',
              borderRadius: 10,
              letterSpacing: 3,
              marginBottom: 22
            }}
          >
            {sublabel.toUpperCase()}
          </div>
        )}
        <div
          style={{
            color: '#FAF6EE',
            fontSize: 108,
            fontWeight: 900,
            lineHeight: 0.96,
            textTransform: 'uppercase',
            textShadow: '0 8px 24px rgba(0,0,0,0.45)'
          }}
        >
          {headline}
        </div>
      </div>
    </AbsoluteFill>
  );
};
