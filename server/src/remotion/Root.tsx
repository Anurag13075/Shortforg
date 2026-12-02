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
          title: 'The Psychology of Discipline',
          theme: { bg: '#F5EFE2', accent: '#B86B52', secondary: '#5C768D' },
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
          hookTitle: 'WHY IT HAPPENS',
          theme: { bg: '#F5EFE2', accent: '#B86B52', secondary: '#5C768D' },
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
          headline: 'THE 2 AM TRAP',
          sublabel: 'PSYCHOLOGY',
          accent: '#B86B52',
          bg: '#F5EFE2',
          pose: 'phone_bed',
          expression: 'stressed'
        } satisfies ThumbnailProps}
      />
    </>
  );
};
