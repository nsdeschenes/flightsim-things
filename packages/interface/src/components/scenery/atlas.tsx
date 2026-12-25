import * as stylex from '@stylexjs/stylex';
import {geoArea, geoCentroid, geoGraticule, geoPath, type GeoProjection} from 'd3-geo';
import {useMemo} from 'react';
import {feature, mesh} from 'topojson-client';
import type {GeometryCollection, Topology} from 'topojson-specification';
import data from 'world-atlas/countries-110m.json?raw';
import {colors} from '../../styles/colors.stylex';

const world: Topology<{
  land: GeometryCollection;
  countries: GeometryCollection<{name: string}>;
}> = JSON.parse(data);
const land = feature(world, world.objects.land);
const borders = mesh(world, world.objects.countries, (a, b) => a !== b);
const grid = geoGraticule().step([30, 30])();
const countries = feature(world, world.objects.countries)
  .features.map(({properties, geometry}) => {
    const parts =
      geometry.type === 'MultiPolygon'
        ? geometry.coordinates.map(coordinates => ({
            type: 'Polygon' as const,
            coordinates,
          }))
        : [geometry];
    const mainland = parts.reduce((largest, part) =>
      geoArea(part) > geoArea(largest) ? part : largest
    );
    const name = properties.name === 'United States of America' ? 'USA' : properties.name;
    const area = geoArea(mainland);
    const radius = name.length * 3.5 + 6;
    return {
      name,
      center: geoCentroid(mainland),
      area,
      radius,
      minScale: (radius * 1.25) / Math.sqrt(area),
    };
  })
  .sort((a, b) => b.area - a.area);

export function Atlas({
  projection,
  markers,
}: {
  projection: GeoProjection;
  markers: {x: number; y: number}[];
}) {
  const paths = useMemo(() => {
    const path = geoPath(projection);
    return {grid: path(grid)!, land: path(land)!, borders: path(borders)!};
  }, [projection]);
  const labels: {x: number; y: number; name: string; radius: number}[] = [];
  const scale = projection.scale();
  for (const {name, center, radius} of countries.filter(
    country => scale >= country.minScale
  )) {
    const [x, y] = projection(center)!;
    if (
      markers.some(
        marker => Math.abs(marker.x - x) < radius + 8 && Math.abs(marker.y - y) < 15
      )
    ) {
      continue;
    }
    if (
      !labels.some(
        label =>
          Math.abs(label.y - y) < 16 && Math.abs(label.x - x) < radius + label.radius
      )
    ) {
      labels.push({x, y, name, radius});
    }
  }
  return (
    <g aria-hidden="true" pointerEvents="none">
      <path
        d={paths.grid}
        fill="none"
        stroke={colors.mapLandBorder}
        strokeOpacity={0.5}
        strokeWidth={0.7}
      />
      <path
        data-testid="map-land"
        d={paths.land}
        fill={colors.mapLand}
        stroke={colors.mapLandBorder}
        strokeWidth={0.9}
      />
      <path
        d={paths.borders}
        fill="none"
        stroke={colors.mapLandBorder}
        strokeWidth={0.6}
      />
      <g {...stylex.props(styles.labels)} fill={colors.textMuted} textAnchor="middle">
        {labels.map(({x, y, name}) => (
          <text key={name} x={x} y={y}>
            {name}
          </text>
        ))}
      </g>
    </g>
  );
}

const styles = stylex.create({
  labels: {
    fontSize: '10px',
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
  },
});
