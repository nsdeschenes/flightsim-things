import * as stylex from '@stylexjs/stylex';
import {dragEnable} from 'd3-drag';
import {geoEqualEarth, geoMercator, type GeoProjection} from 'd3-geo';
import {select} from 'd3-selection';
import {zoom, zoomIdentity, type ZoomBehavior} from 'd3-zoom';
import {useEffect, useMemo, useRef, useState} from 'react';
import {colors} from '../../styles/colors.stylex';
import {spacing} from '../../styles/spacing.stylex';
import {radii} from '../../styles/radii.stylex';
import {typography} from '../../styles/typography.stylex';
import {Button} from '../button';
import {Controls} from '../controls';
import {Atlas} from './atlas';
import type {LocationGroup, Position} from './model';
import {polarLimit, StreetTiles, tileSize} from './street-tiles';

type Layer = 'atlas' | 'streets' | 'unavailable';
type Size = {width: number; height: number};

function mapProjection({width, height}: Size, streets: boolean, camera = zoomIdentity) {
  const projection = streets
    ? geoMercator()
        .scale(width / (2 * Math.PI))
        .translate([width / 2, height / 2 + width / 16])
    : geoEqualEarth().fitExtent(
        [
          [15, 15],
          [Math.max(16, width - 15), Math.max(16, height - 15)],
        ],
        {type: 'Sphere'}
      );
  return projection
    .translate(camera.apply(projection.translate()))
    .scale(projection.scale() * camera.k);
}

function project(projection: GeoProjection, streets: boolean, [lon, lat]: Position) {
  return projection([
    lon,
    streets ? Math.max(-polarLimit, Math.min(polarLimit, lat)) : lat,
  ])!;
}

function visibleMarkers(
  groups: LocationGroup[],
  selected: LocationGroup | undefined,
  projection: GeoProjection,
  streets: boolean,
  {width, height}: Size
) {
  const ordered = selected
    ? [...groups.filter(group => group !== selected), selected]
    : groups;
  return ordered
    .map(group => {
      const [x, y] = project(projection, streets, group.position);
      const {airport} = group.records[0];
      return {group, x, y, code: airport.icaoCode || airport.iataCode};
    })
    .filter(({x, y}) => x >= -13 && y >= -13 && x <= width + 13 && y <= height + 13);
}

function useMapCamera(streets: boolean) {
  const host = useRef<HTMLDivElement>(null);
  const behavior = useRef<ZoomBehavior<HTMLDivElement, unknown> | null>(null);
  const [size, setSize] = useState({width: 0, height: 0});
  const [camera, setCamera] = useState(zoomIdentity);
  useEffect(() => {
    const element = host.current!;
    let dragWindow: Window | null = null;
    const gesture = zoom<HTMLDivElement, unknown>().extent(
      (): [[number, number], [number, number]] => [
        [0, 0],
        [element.clientWidth, element.clientHeight],
      ]
    );
    gesture.on('start', event => {
      if (event.sourceEvent?.type === 'mousedown') {
        dragWindow = event.sourceEvent.view;
      }
    });
    gesture.on('end', event => {
      if (event.sourceEvent?.type === 'mouseup') {
        dragWindow = null;
      }
    });
    gesture.on('zoom', event => setCamera(event.transform));
    behavior.current = gesture;
    select(element).call(gesture);
    const observer = new ResizeObserver(() => {
      setSize({width: element.clientWidth, height: element.clientHeight});
      select(element).call(gesture.transform, zoomIdentity);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      gesture.on('start', null);
      gesture.on('end', null);
      gesture.on('zoom', null);
      select(element).on('.zoom', null);
      if (dragWindow) {
        select(dragWindow).on('mousemove.zoom mouseup.zoom', null);
        dragEnable(dragWindow);
      }
      behavior.current = null;
    };
  }, []);

  useEffect(() => {
    const {width, height} = size;
    const top = height / 2 + width / 16 - width / 2;
    behavior.current
      ?.scaleExtent([1, streets ? (tileSize * 2 ** 19) / width : 15])
      .translateExtent([
        [0, streets ? top : 0],
        [width, streets ? top + width : height],
      ]);
  }, [size, streets]);

  const projection = useMemo(
    () => mapProjection(size, streets, camera),
    [size, streets, camera]
  );

  function move(transform: typeof zoomIdentity) {
    if (host.current && behavior.current) {
      select(host.current).call(behavior.current.transform, transform);
    }
  }

  function zoomBy(factor: number) {
    if (host.current && behavior.current) {
      select(host.current).call(behavior.current.scaleBy, factor);
    }
  }

  return {host, size, projection, camera, move, zoomBy};
}

export function SceneryMap({
  groups,
  selected,
  onSelect,
}: {
  groups: LocationGroup[];
  selected?: LocationGroup;
  onSelect: (id: string) => void;
}) {
  const [layer, setLayer] = useState<Layer>('atlas');
  const [hover, setHover] = useState<string | null>(null);
  const streets = layer === 'streets';

  const {host, size, projection, camera, move, zoomBy} = useMapCamera(streets);

  function show(next: Layer) {
    setLayer(next);
    if (!selected || !size.width) {
      move(zoomIdentity);
      return;
    }
    const online = next === 'streets';
    const [x, y] = project(mapProjection(size, online), online, selected.position);
    const scale = online ? (tileSize * 2 ** 12) / size.width : 6;
    move(
      zoomIdentity
        .translate(size.width / 2, size.height / 2)
        .scale(scale)
        .translate(-x, -y)
    );
  }

  const markers = visibleMarkers(groups, selected, projection, streets, size);
  const active =
    markers.find(({group}) => group.records[0].id === hover)?.group ?? selected;
  const showCodes = codesFit(markers);
  return (
    <section aria-label="Scenery map" {...stylex.props(styles.section)}>
      <Controls>
        <div {...stylex.props(styles.layers)}>
          <Button aria-pressed={!streets} onClick={() => show('atlas')}>
            Atlas
          </Button>
          <Button
            aria-pressed={streets}
            onClick={() => show(streets ? 'atlas' : 'streets')}
          >
            OpenStreetMap
          </Button>
        </div>
        <div {...stylex.props(styles.actions)}>
          <Button onClick={() => move(zoomIdentity)}>World overview</Button>
          <Button disabled={!selected} onClick={() => show(layer)}>
            Focus airport
          </Button>
        </div>
      </Controls>
      <div {...stylex.props(styles.frame)}>
        <div
          ref={host}
          {...stylex.props(styles.map)}
          data-testid="scenery-map"
          data-camera={`${camera.x},${camera.y},${camera.k}`}
        >
          <svg
            width={size.width}
            height={size.height}
            aria-label="Installed airport locations"
          >
            {streets ? (
              <StreetTiles
                projection={projection}
                {...size}
                onError={() => show('unavailable')}
              />
            ) : (
              <Atlas projection={projection} markers={markers} />
            )}
            {markers.map(({group, x, y, code}) => {
              const first = group.records[0];
              return (
                <g
                  key={first.id}
                  transform={`translate(${x},${y})`}
                  {...stylex.props(styles.marker)}
                  onMouseEnter={() => setHover(first.id)}
                  onMouseLeave={() => setHover(null)}
                  onClick={() => onSelect(first.id)}
                >
                  <AirportMarker
                    count={group.records.length}
                    selected={group === selected}
                    code={showCodes || group === active ? code : null}
                    labelY={y < 35 ? 28 : -18}
                  />
                </g>
              );
            })}
          </svg>
        </div>
        <div {...stylex.props(styles.zoom)}>
          <Button onClick={() => zoomBy(1.5)} aria-label="Zoom in">
            +
          </Button>
          <Button onClick={() => zoomBy(1 / 1.5)} aria-label="Zoom out">
            −
          </Button>
        </div>
        <MapCredit streets={streets} />
      </div>
      <MapStatus active={active} layer={layer} />
    </section>
  );
}

function codesFit(markers: {x: number; y: number}[]) {
  return (
    markers.length <= 8 &&
    markers.every((point, index) =>
      markers
        .slice(0, index)
        .every(
          other => Math.abs(point.x - other.x) > 72 || Math.abs(point.y - other.y) > 46
        )
    )
  );
}

function AirportMarker({
  count,
  selected,
  code,
  labelY,
}: {
  count: number;
  selected: boolean;
  code: string | null;
  labelY: number;
}) {
  return (
    <>
      <circle r={13} fill={colors.surface} />
      <circle
        data-testid="airport-marker"
        r={10.5}
        strokeWidth={2}
        fill={selected ? colors.mapSelectedMarker : colors.mapMarker}
        stroke={colors.mapMarkerBorder}
      />
      <g pointerEvents="none" fill={colors.mapMarkerBorder}>
        {count > 1 ? (
          <text y={4} textAnchor="middle">
            {count}
          </text>
        ) : (
          <path d="M-1.5 -4.5 Q0 -10 1.5 -4.5 L1.5 -2 L7 1 V3 L1.5 1.5 L1 5 L3 6 V7 L0 6.5 L-3 7 V6 L-1 5 L-1.5 1.5 L-7 3 V1 L-1.5 -2 Z" />
        )}
        {code && (
          <text
            y={labelY}
            textAnchor="middle"
            stroke={colors.surface}
            strokeWidth={4}
            paintOrder="stroke"
          >
            {code}
          </text>
        )}
      </g>
    </>
  );
}

function MapCredit({streets}: {streets: boolean}) {
  return (
    <div {...stylex.props(styles.credit)}>
      {streets ? (
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
        >
          © OpenStreetMap contributors
        </a>
      ) : (
        <>
          Offline atlas ·{' '}
          <a
            href="https://www.naturalearthdata.com/about/terms-of-use/"
            target="_blank"
            rel="noreferrer"
          >
            Natural Earth
          </a>
        </>
      )}
    </div>
  );
}

function MapStatus({active, layer}: {active?: LocationGroup; layer: Layer}) {
  return (
    <p aria-live="polite">
      {layer === 'unavailable' &&
        'OpenStreetMap unavailable. Showing the offline atlas. '}
      {active
        ? active.records.map(record => record.name).join(' / ')
        : 'Drag to pan. Scroll to zoom. Select an airport on the map or in the list.'}
    </p>
  );
}

const styles = stylex.create({
  section: {
    display: 'flex',
    flexDirection: 'column',
    gap: spacing.sm,
    color: colors.textMuted,
    fontSize: typography.small,
  },
  actions: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: spacing.xs,
    alignSelf: 'center',
  },
  layers: {
    display: 'flex',
    padding: spacing.xs,
    backgroundColor: colors.surface,
    borderRadius: radii.panel,
    marginInlineEnd: 'auto',
  },
  frame: {
    position: 'relative',
  },
  map: {
    width: '100%',
    aspectRatio: '2 / 1',
    minHeight: 240,
    overflow: 'hidden',
    backgroundColor: colors.mapWater,
    borderRadius: radii.panel,
    touchAction: 'none',
    cursor: {default: 'grab', ':active': 'grabbing'},
  },
  marker: {
    cursor: 'pointer',
    fontWeight: typography.bold,
  },
  zoom: {
    display: 'flex',
    flexDirection: 'column',
    position: 'absolute',
    top: spacing.md,
    left: spacing.md,
    borderRadius: radii.control,
    backgroundColor: colors.surface,
  },
  credit: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    paddingBlock: spacing.xs,
    paddingInline: spacing.sm,
    borderStartStartRadius: radii.control,
    borderEndEndRadius: radii.panel,
    backgroundColor: colors.surface,
  },
});
