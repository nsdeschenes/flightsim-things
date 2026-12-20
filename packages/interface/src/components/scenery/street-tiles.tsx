import type {GeoProjection} from 'd3-geo';
import {useEffect, useState} from 'react';

export const tileSize = 256;
export const polarLimit = 85.05112878;

function visibleTiles(projection: GeoProjection, width: number, height: number) {
  const world = projection.scale() * 2 * Math.PI;
  const z = Math.max(0, Math.round(Math.log2(world / tileSize)));
  const count = 2 ** z;
  const size = world / count;
  const [left, top] = projection([-180, polarLimit])!;
  const tiles = [];
  for (
    let x = Math.max(0, Math.floor(-left / size));
    x < Math.min(count, (width - left) / size);
    x++
  ) {
    for (
      let y = Math.max(0, Math.floor(-top / size));
      y < Math.min(count, (height - top) / size);
      y++
    ) {
      tiles.push({
        url: `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
        x: x / count,
        y: y / count,
        size: 1 / count,
      });
    }
  }
  return tiles;
}

export function StreetTiles({
  projection,
  width,
  height,
  onError,
}: {
  projection: GeoProjection;
  width: number;
  height: number;
  onError: () => void;
}) {
  const [tiles, setTiles] = useState(() => visibleTiles(projection, width, height));
  useEffect(() => {
    const timer = setTimeout(
      () => setTiles(visibleTiles(projection, width, height)),
      150
    );
    return () => clearTimeout(timer);
  }, [projection, width, height]);

  const [left, top] = projection([-180, polarLimit])!;
  const world = projection.scale() * 2 * Math.PI;
  return (
    <g aria-hidden="true" pointerEvents="none">
      {tiles.map(({url, x, y, size}) => (
        <image
          key={url}
          href={url}
          x={Math.round(left + x * world)}
          y={Math.round(top + y * world)}
          width={Math.round(left + (x + size) * world) - Math.round(left + x * world)}
          height={Math.round(top + (y + size) * world) - Math.round(top + y * world)}
          preserveAspectRatio="none"
          onError={onError}
        />
      ))}
    </g>
  );
}
