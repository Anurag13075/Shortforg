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
    <AbsoluteFill style={{ background: `radial-gradient(circle at 75% 35%, ${accent}45, ${bg} 68%)`, justifyContent: 'center', padding: 80, fontFamily: 'Anton, Inter, sans-serif' }}>
      <div style={{ maxWidth: 1080 }}>
        {sublabel && (
          <div style={{ display: 'inline-block', background: accent, color: '#08080E', fontSize: 34, fontWeight: 900, padding: '10px 24px', borderRadius: 12, letterSpacing: 2, marginBottom: 24 }}>
            {sublabel.toUpperCase()}
          </div>
        )}
        <div style={{ color: '#FFFFFF', fontSize: 136, fontWeight: 900, lineHeight: 0.98, textTransform: 'uppercase', textShadow: '0 12px 40px rgba(0,0,0,0.85)' }}>
          {headline}
        </div>
      </div>
    </AbsoluteFill>
  );
};
