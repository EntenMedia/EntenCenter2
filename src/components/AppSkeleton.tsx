import React from 'react';

export type AppSkeletonVariant =
  | 'tile'
  | 'tile-grid'
  | 'hero'
  | 'row'
  | 'list'
  | 'detail'
  | 'library'
  | 'stats';

interface AppSkeletonProps {
  variant?: AppSkeletonVariant;
  count?: number;
  reduceMotion?: boolean;
  isTv?: boolean;
  className?: string;
}

const SkeletonBone: React.FC<{
  className?: string;
  reduceMotion?: boolean;
}> = ({ className = '', reduceMotion = false }) => (
  <div
    aria-hidden="true"
    data-dp-skip="true"
    className={`rounded-lg bg-[#192030] ${reduceMotion ? '' : 'mc-skeleton-shimmer'} ${className}`}
  />
);

export const SkeletonHeroBanner: React.FC<{
  reduceMotion?: boolean;
  isTv?: boolean;
  className?: string;
}> = ({ reduceMotion = false, isTv = false, className = '' }) => (
  <div
    aria-hidden="true"
    data-dp-skip="true"
    className={`pointer-events-none select-none rounded-2xl bg-[#121722] border border-slate-800/80 overflow-hidden p-5 sm:p-7 flex flex-col justify-end gap-4 ${
      isTv ? 'min-h-[340px]' : 'min-h-[240px] sm:min-h-[270px]'
    } ${className}`}
  >
    <div className="space-y-2.5 max-w-xl">
      <SkeletonBone reduceMotion={reduceMotion} className="h-3.5 w-32" />
      <SkeletonBone reduceMotion={reduceMotion} className="h-7 sm:h-8 w-3/4" />
      <SkeletonBone reduceMotion={reduceMotion} className="h-3.5 w-full" />
      <SkeletonBone reduceMotion={reduceMotion} className="h-3.5 w-5/6" />
    </div>
    <div className="flex flex-wrap items-center gap-3 pt-1">
      <SkeletonBone reduceMotion={reduceMotion} className="h-10 w-36 rounded-xl" />
      <SkeletonBone reduceMotion={reduceMotion} className="h-10 w-28 rounded-xl" />
    </div>
  </div>
);

export const SkeletonTile: React.FC<{
  reduceMotion?: boolean;
  compactWidth?: boolean;
  className?: string;
}> = ({ reduceMotion = false, compactWidth = false, className = '' }) => (
  <div
    aria-hidden="true"
    data-dp-skip="true"
    className={`pointer-events-none select-none rounded-xl bg-[#121722] border border-slate-800/80 overflow-hidden flex flex-col shrink-0 ${
      compactWidth ? 'w-[155px] sm:w-[175px]' : 'w-full'
    } ${className}`}
  >
    <div className="w-full aspect-[2/3] bg-[#161D2C] overflow-hidden relative">
      <SkeletonBone reduceMotion={reduceMotion} className="w-full h-full rounded-none" />
    </div>
    <div className="p-3 space-y-2">
      <SkeletonBone reduceMotion={reduceMotion} className="h-3.5 w-4/5" />
      <SkeletonBone reduceMotion={reduceMotion} className="h-3 w-1/2" />
    </div>
  </div>
);

export const SkeletonListRow: React.FC<{
  reduceMotion?: boolean;
  withActions?: boolean;
  className?: string;
}> = ({ reduceMotion = false, withActions = true, className = '' }) => (
  <div
    aria-hidden="true"
    data-dp-skip="true"
    className={`pointer-events-none select-none p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-[#121722] ${className}`}
  >
    <div className="flex items-start sm:items-center gap-4 min-w-0 flex-1">
      <SkeletonBone
        reduceMotion={reduceMotion}
        className="w-16 h-24 sm:w-20 sm:h-28 rounded-lg shrink-0"
      />
      <div className="space-y-2.5 min-w-0 flex-1 max-w-xl">
        <SkeletonBone reduceMotion={reduceMotion} className="h-3 w-48" />
        <SkeletonBone reduceMotion={reduceMotion} className="h-5 w-3/5" />
        <SkeletonBone reduceMotion={reduceMotion} className="h-3.5 w-full" />
        <SkeletonBone reduceMotion={reduceMotion} className="h-3 w-2/3" />
      </div>
    </div>
    {withActions && (
      <div className="flex items-center gap-2 shrink-0">
        <SkeletonBone reduceMotion={reduceMotion} className="h-9 w-24 rounded-lg" />
        <SkeletonBone reduceMotion={reduceMotion} className="h-9 w-9 rounded-lg" />
      </div>
    )}
  </div>
);

export const SkeletonDetailPage: React.FC<{
  reduceMotion?: boolean;
  className?: string;
}> = ({ reduceMotion = false, className = '' }) => (
  <div
    aria-hidden="true"
    data-dp-skip="true"
    className={`pointer-events-none select-none space-y-6 ${className}`}
  >
    <div className="flex flex-col sm:flex-row gap-5">
      <SkeletonBone
        reduceMotion={reduceMotion}
        className="w-36 sm:w-44 aspect-[2/3] rounded-xl shrink-0"
      />
      <div className="flex-1 space-y-3 min-w-0">
        <SkeletonBone reduceMotion={reduceMotion} className="h-3.5 w-32" />
        <SkeletonBone reduceMotion={reduceMotion} className="h-7 w-2/3" />
        <SkeletonBone reduceMotion={reduceMotion} className="h-3.5 w-1/2" />
        <div className="space-y-2 pt-2">
          <SkeletonBone reduceMotion={reduceMotion} className="h-3.5 w-full" />
          <SkeletonBone reduceMotion={reduceMotion} className="h-3.5 w-11/12" />
          <SkeletonBone reduceMotion={reduceMotion} className="h-3.5 w-4/5" />
        </div>
        <div className="flex flex-wrap gap-2.5 pt-2">
          <SkeletonBone reduceMotion={reduceMotion} className="h-10 w-36 rounded-xl" />
          <SkeletonBone reduceMotion={reduceMotion} className="h-10 w-32 rounded-xl" />
        </div>
      </div>
    </div>
    <div className="space-y-2.5">
      {[1, 2, 3].map((idx) => (
        <div
          key={idx}
          className="p-3.5 rounded-xl bg-[#0B0E14] border border-slate-800/80 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <SkeletonBone reduceMotion={reduceMotion} className="w-20 h-12 rounded-lg shrink-0" />
            <div className="space-y-1.5 flex-1">
              <SkeletonBone reduceMotion={reduceMotion} className="h-3.5 w-1/2" />
              <SkeletonBone reduceMotion={reduceMotion} className="h-3 w-3/4" />
            </div>
          </div>
          <SkeletonBone reduceMotion={reduceMotion} className="h-8 w-20 rounded-lg shrink-0" />
        </div>
      ))}
    </div>
  </div>
);

export const AppSkeleton: React.FC<AppSkeletonProps> = ({
  variant = 'library',
  count = 4,
  reduceMotion = false,
  isTv = false,
  className = '',
}) => {
  if (variant === 'hero') {
    return <SkeletonHeroBanner reduceMotion={reduceMotion} isTv={isTv} className={className} />;
  }

  if (variant === 'tile') {
    return <SkeletonTile reduceMotion={reduceMotion} className={className} />;
  }

  if (variant === 'tile-grid') {
    const items = Array.from({ length: Math.max(1, count) }, (_, i) => i);
    return (
      <div
        aria-hidden="true"
        data-dp-skip="true"
        className={`pointer-events-none select-none grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4 sm:gap-5 ${className}`}
      >
        {items.map((idx) => (
          <SkeletonTile key={idx} reduceMotion={reduceMotion} />
        ))}
      </div>
    );
  }

  if (variant === 'row') {
    return (
      <div
        aria-hidden="true"
        data-dp-skip="true"
        className={`rounded-xl border border-slate-800/80 overflow-hidden ${className}`}
      >
        <SkeletonListRow reduceMotion={reduceMotion} />
      </div>
    );
  }

  if (variant === 'list') {
    const rows = Array.from({ length: Math.max(1, count) }, (_, i) => i);
    return (
      <div
        aria-hidden="true"
        data-dp-skip="true"
        className={`pointer-events-none select-none bg-[#121722] border border-slate-800/80 rounded-xl overflow-hidden divide-y divide-slate-800/80 ${className}`}
      >
        {rows.map((idx) => (
          <SkeletonListRow key={idx} reduceMotion={reduceMotion} />
        ))}
      </div>
    );
  }

  if (variant === 'detail') {
    return <SkeletonDetailPage reduceMotion={reduceMotion} className={className} />;
  }

  if (variant === 'stats') {
    return (
      <div
        aria-hidden="true"
        data-dp-skip="true"
        className={`pointer-events-none select-none space-y-6 ${className}`}
      >
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="p-4 rounded-xl bg-[#121722] border border-slate-800/80 space-y-2.5"
            >
              <SkeletonBone reduceMotion={reduceMotion} className="h-3 w-20" />
              <SkeletonBone reduceMotion={reduceMotion} className="h-7 w-24" />
              <SkeletonBone reduceMotion={reduceMotion} className="h-2.5 w-28" />
            </div>
          ))}
        </div>
        <div className="p-5 rounded-xl bg-[#121722] border border-slate-800/80 space-y-3">
          <SkeletonBone reduceMotion={reduceMotion} className="h-4 w-44" />
          <SkeletonBone reduceMotion={reduceMotion} className="h-56 w-full rounded-xl" />
        </div>
        <AppSkeleton variant="list" count={3} reduceMotion={reduceMotion} />
      </div>
    );
  }

  // 'library': Hero-Banner + waagerechte Rubrik-Zeile mit Kacheln + Kachel-Gitter
  return (
    <div
      aria-hidden="true"
      data-dp-skip="true"
      className={`pointer-events-none select-none space-y-7 ${className}`}
    >
      <SkeletonHeroBanner reduceMotion={reduceMotion} isTv={isTv} />
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <SkeletonBone reduceMotion={reduceMotion} className="h-5 w-44" />
          <SkeletonBone reduceMotion={reduceMotion} className="h-4 w-24" />
        </div>
        <div className="flex gap-4 overflow-hidden">
          {[1, 2, 3, 4, 5, 6].map((idx) => (
            <SkeletonTile key={idx} reduceMotion={reduceMotion} compactWidth />
          ))}
        </div>
      </div>
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <SkeletonBone reduceMotion={reduceMotion} className="h-5 w-36" />
          <SkeletonBone reduceMotion={reduceMotion} className="h-4 w-20" />
        </div>
        <div className="flex gap-4 overflow-hidden">
          {[1, 2, 3, 4, 5, 6].map((idx) => (
            <SkeletonTile key={idx} reduceMotion={reduceMotion} compactWidth />
          ))}
        </div>
      </div>
    </div>
  );
};
