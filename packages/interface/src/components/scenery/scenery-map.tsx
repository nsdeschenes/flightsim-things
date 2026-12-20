import * as stylex from '@stylexjs/stylex';
import {dragEnable} from 'd3-drag';
import {geoMercator, type GeoProjection} from 'd3-geo';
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

const markerRadius = 8;

function equatorY({width, height}: Size) {
  return height / 2 + width / 16;
}

function mapProjection(size: Size, camera = zoomIdentity) {
  return geoMercator()
    .scale((size.width * camera.k) / (2 * Math.PI))
    .translate(camera.apply([size.width / 2, equatorY(size)]));
}

function project(projection: GeoProjection, [lon, lat]: Position) {
  return projection([lon, Math.max(-polarLimit, Math.min(polarLimit, lat))])!;
}

function visibleMarkers(
  groups: LocationGroup[],
  selected: LocationGroup | undefined,
  projection: GeoProjection,
  {width, height}: Size
) {
  const ordered = selected
    ? [...groups.filter(group => group !== selected), selected]
    : groups;
  return ordered
    .map(group => {
      const [x, y] = project(projection, group.position);
      return {group, x, y};
    })
    .filter(
      ({x, y}) =>
        x >= -markerRadius &&
        y >= -markerRadius &&
        x <= width + markerRadius &&
        y <= height + markerRadius
    );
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
    const {width} = size;
    const top = equatorY(size) - width / 2;
    behavior.current
      ?.scaleExtent([1, streets ? (tileSize * 2 ** 19) / width : 15])
      .translateExtent([
        [0, top],
        [width, top + width],
      ]);
  }, [size, streets]);

  const projection = useMemo(() => mapProjection(size, camera), [size, camera]);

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
    const [x, y] = project(mapProjection(size), selected.position);
    const scale = online ? (tileSize * 2 ** 12) / size.width : 6;
    move(
      zoomIdentity
        .translate(size.width / 2, size.height / 2)
        .scale(scale)
        .translate(-x, -y)
    );
  }

  const markers = visibleMarkers(groups, selected, projection, size);
  const markerScale = Math.min(1, 0.75 * Math.sqrt(camera.k));
  const active =
    markers.find(({group}) => group.records[0].id === hover)?.group ?? selected;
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
        <Button
          disabled={!selected}
          onClick={() => show(layer)}
          {...stylex.props(styles.focus)}
        >
          Focus airport
        </Button>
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
            {markers.map(({group, x, y}) => {
              const first = group.records[0];
              const highlighted = group === selected;
              return (
                <g
                  key={first.id}
                  transform={`translate(${x},${y}) scale(${highlighted ? 1 : markerScale})`}
                  {...stylex.props(styles.marker)}
                  onMouseEnter={() => setHover(first.id)}
                  onMouseLeave={() => setHover(null)}
                  onClick={() => onSelect(first.id)}
                >
                  <AirportMarker selected={highlighted} />
                </g>
              );
            })}
          </svg>
        </div>
        <div role="group" aria-label="Map controls" {...stylex.props(styles.zoom)}>
          <Button onClick={() => zoomBy(1 / 1.5)} aria-label="Zoom out">
            <span {...stylex.props(styles.sign)}>−</span>
          </Button>
          <Button onClick={() => zoomBy(1.5)} aria-label="Zoom in">
            <span {...stylex.props(styles.sign)}>+</span>
          </Button>
          <Button
            onClick={() => move(zoomIdentity)}
            aria-label="Reset map"
            {...stylex.props(styles.reset)}
          >
            Reset
          </Button>
        </div>
        <MapCredit streets={streets} />
      </div>
      <MapStatus active={active} layer={layer} />
    </section>
  );
}

function AirportMarker({selected}: {selected: boolean}) {
  return (
    <>
      <circle
        r={markerRadius}
        fill={colors.surface}
        stroke="transparent"
        strokeWidth={8}
      />
      <circle
        data-testid="airport-marker"
        r={6}
        strokeWidth={1.5}
        fill={selected ? colors.mapSelectedMarker : colors.mapMarker}
        stroke={colors.mapMarkerBorder}
      />
      <path
        pointerEvents="none"
        fill={colors.mapMarkerBorder}
        d="M-1 -3 Q0 -6 1 -3 L1 -1 L4.5 1 V2 L1 1 L0.75 3 L2 4 V4.5 L0 4 L-2 4.5 V4 L-0.75 3 L-1 1 L-4.5 2 V1 L-1 -1 Z"
      />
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
  focus: {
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
  },
  sign: {
    fontSize: '20px',
    lineHeight: 1,
  },
  reset: {
    gridColumn: '1 / -1',
  },
  zoom: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, 40px)',
    position: 'absolute',
    bottom: spacing.md,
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
