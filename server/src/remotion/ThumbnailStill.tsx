import React from 'react';
import { AbsoluteFill } from 'remotion';

export interface ThumbnailProps {
  headline: string;
  sublabel: string;
  accent: string;
  bg: string;
}

export const ThumbnailStill: React.FC<ThumbnailProps> = ({ headline, sublabel, accent, bg }) => {
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(circle at 78% 30%, ${accent}55, transparent 55%), linear-gradient(135deg, ${bg} 0%, #05050a 100%)`,
        justifyContent: 'center',
        padding: 84,
        fontFamily: 'Anton, Inter, sans-serif',
        border: `10px solid ${accent}44`
      }}
    >
      <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 22, background: accent }} />
      <div style={{ maxWidth: 1080 }}>
        {sublabel && (
          <div
            style={{
              display: 'inline-block',
              background: accent,
              color: '#08080E',
              fontSize: 36,
              fontWeight: 900,
              padding: '12px 28px',
              borderRadius: 12,
              letterSpacing: 3,
              marginBottom: 28,
              boxShadow: `0 10px 32px ${accent}55`
            }}
          >
            {sublabel.toUpperCase()}
          </div>
        )}
        <div
          style={{
            color: '#FFFFFF',
            fontSize: 138,
            fontWeight: 900,
            lineHeight: 0.98,
            textTransform: 'uppercase',
            textShadow: `0 14px 44px rgba(0,0,0,0.9), 0 0 40px ${accent}33`
          }}
        >
          {headline}
        </div>
      </div>
    </AbsoluteFill>
  );
};
