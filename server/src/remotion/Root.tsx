import React from 'react';
import { Composition, Still } from 'remotion';
import { DocumentaryComposition, DocumentaryProps } from './DocumentaryComposition.js';
import { ShortsComposition, ShortsProps } from './ShortsComposition.js';
import { ThumbnailStill, ThumbnailProps } from './ThumbnailStill.js';

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="DocumentaryMaster"
        component={DocumentaryComposition as any}
        durationInFrames={300}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={{
          title: 'GTA 6 Analysis',
          theme: { bg: '#090910', accent: '#00E5FF', secondary: '#FF2E93' },
          beats: []
        } satisfies DocumentaryProps}
        calculateMetadata={({ props }: { props: any }) => {
          const beats = props.beats || [];
          const lastEnd = beats.length > 0 ? Math.max(...beats.map((b: any) => Number(b.endSec) || 0)) : 10;
          return { durationInFrames: Math.max(90, Math.round((lastEnd + 3) * 30)) };
        }}
      />
      <Composition
        id="ShortsVertical"
        component={ShortsComposition as any}
        durationInFrames={900}
        fps={30}
        width={1080}
        height={1920}
        defaultProps={{
          hookTitle: 'HIDDEN DETAIL',
          theme: { bg: '#090910', accent: '#00E5FF', secondary: '#FF2E93' },
          beats: []
        } satisfies ShortsProps}
        calculateMetadata={({ props }: { props: any }) => {
          const beats = props.beats || [];
          const lastEnd = beats.length > 0 ? Math.max(...beats.map((b: any) => Number(b.endSec) || 0)) : 30;
          return { durationInFrames: Math.max(90, Math.round(lastEnd * 30)) };
        }}
      />
      <Still
        id="ThumbnailStill"
        component={ThumbnailStill as any}
        width={1280}
        height={720}
        defaultProps={{
          headline: 'HIDDEN RULE',
          sublabel: 'GTA 6',
          accent: '#00E5FF',
          bg: '#090910'
        } satisfies ThumbnailProps}
      />
    </>
  );
};
