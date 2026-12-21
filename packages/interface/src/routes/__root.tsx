import {NavigationMenu} from '@base-ui/react/navigation-menu';
import * as stylex from '@stylexjs/stylex';
import {useQuery} from '@tanstack/react-query';
import {createRootRouteWithContext, Link, Outlet} from '@tanstack/react-router';
import {HardDrive, LibraryBig, Map, Plane, Settings} from 'lucide-react';
import {EnrichmentNotices} from '../components/enrichment-notices';
import {desktopLoader, desktopQueries, type RouterContext} from '../queries';
import {colors} from '../styles/colors.stylex';
import {controls} from '../styles/controls.stylex';
import {radii} from '../styles/radii.stylex';
import {spacing} from '../styles/spacing.stylex';
import {typography} from '../styles/typography.stylex';

export const Route = createRootRouteWithContext<RouterContext>()({
  loader: desktopLoader(client => [
    client.query(desktopQueries.health),
    client.query(desktopQueries.library),
  ]),
  component: App,
});

const pages = [
  {to: '/', label: 'Library', icon: LibraryBig},
  {to: '/scenery', label: 'Scenery', icon: Map},
  {to: '/flights', label: 'Flights', icon: Plane},
  {to: '/settings', label: 'Settings', icon: Settings},
] as const;

function App() {
  const health = useQuery(desktopQueries.health);
  let status = 'Connecting to desktop…';
  if (!window.desktop) {
    status = 'Open the desktop app to connect.';
  } else if (health.isError) {
    status = 'Desktop connection failed. Restart the app to try again.';
  } else if (health.data) {
    status = `Database ${health.data.database}`;
  }
  return (
    <div {...stylex.props(styles.page)}>
      <aside {...stylex.props(styles.sidebar)}>
        <div {...stylex.props(styles.brand)}>
          <svg aria-hidden width="36" height="32" viewBox="0 0 42 36" fill="currentColor">
            <path d="M1 24 41 2 29 33l-8-9 11-13-17 12z" />
            <path opacity=".58" d="M4 27h12l-6 6H0z" />
          </svg>
          <h1 {...stylex.props(styles.heading)}>Flightsim Things</h1>
        </div>
        <NavigationMenu.Root
          aria-label="Main navigation"
          {...stylex.props(styles.navigation)}
        >
          <NavigationMenu.List {...stylex.props(styles.navigationList)}>
            {pages.map(({to, label, icon: Icon}) => (
              <NavigationMenu.Item
                key={to}
                {...stylex.props(to === '/settings' && styles.settings)}
              >
                <NavigationMenu.Link
                  {...stylex.props(styles.navigationLink)}
                  render={<Link to={to} activeOptions={{exact: to === '/'}} />}
                >
                  <Icon
                    size={19}
                    strokeWidth={1.8}
                    aria-hidden
                    {...stylex.props(styles.icon)}
                  />
                  {label}
                </NavigationMenu.Link>
              </NavigationMenu.Item>
            ))}
          </NavigationMenu.List>
        </NavigationMenu.Root>
        <p role="status" {...stylex.props(styles.status)}>
          <HardDrive size={16} aria-hidden {...stylex.props(styles.icon)} />
          {status}
        </p>
      </aside>
      <main {...stylex.props(styles.workspace)}>
        <div {...stylex.props(styles.content)}>
          <Outlet />
        </div>
        <EnrichmentNotices />
      </main>
    </div>
  );
}

const styles = stylex.create({
  page: {
    display: 'grid',
    gridTemplateColumns: {
      default: 'clamp(222px, 18vw, 270px) minmax(0, 1fr)',
      '@media (max-width: 900px)': 'minmax(0, 1fr)',
    },
    gridTemplateRows: {'@media (max-width: 900px)': 'auto 1fr'},
    minHeight: '100vh',
    color: colors.text,
    backgroundColor: colors.pageBackground,
  },
  sidebar: {
    display: 'flex',
    flexDirection: 'column',
    position: 'sticky',
    top: 0,
    height: '100vh',
    overflowY: 'auto',
    paddingBlock: 28,
    paddingInline: spacing.lg,
    gap: spacing.xl,
    backgroundColor: colors.sidebar,
    borderRightWidth: 1,
    borderRightColor: colors.border,
    '@media (max-width: 900px)': {
      position: 'static',
      height: 'auto',
      display: 'grid',
      gridTemplateColumns: 'auto 1fr',
      padding: spacing.lg,
      gap: spacing.md,
      borderRightWidth: 0,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    '@media (max-width: 480px)': {gridTemplateColumns: '1fr', gap: spacing.sm},
  },
  brand: {
    display: 'flex',
    alignItems: 'center',
    gap: spacing.sm,
    color: colors.primary,
    marginInline: 'auto',
    '@media (max-width: 900px)': {marginInline: 0},
  },
  heading: {
    fontSize: typography.title,
    color: colors.text,
    fontWeight: 780,
    lineHeight: 1.2,
    letterSpacing: '-0.04em',
  },
  navigation: {
    display: 'flex',
    flexGrow: 1,
    marginTop: spacing.md,
    '@media (max-width: 900px)': {gridColumn: '1 / -1', marginTop: 0},
  },
  navigationList: {
    display: 'flex',
    width: '100%',
    flexDirection: 'column',
    gap: spacing.xs,
    '@media (max-width: 900px)': {flexDirection: 'row', justifyContent: 'space-between'},
  },
  settings: {marginTop: 'auto', '@media (max-width: 900px)': {marginTop: 0}},
  navigationLink: {
    display: 'flex',
    alignItems: 'center',
    gap: spacing.md,
    paddingBlock: spacing.md,
    paddingInline: spacing.lg,
    borderRadius: radii.control,
    fontSize: 15,
    fontWeight: typography.medium,
    color: {
      default: colors.textMuted,
      ':hover:not([aria-current="page"])': colors.text,
      ':is([aria-current="page"])': colors.onSelected,
    },
    backgroundColor: {
      default: colors.transparent,
      ':hover:not([aria-current="page"])': colors.surfaceHover,
      ':is([aria-current="page"])': colors.selected,
    },
    outlineColor: colors.focusRing,
    outlineStyle: {default: 'none', ':focus-visible': 'solid'},
    outlineWidth: controls.focusWidth,
    outlineOffset: controls.focusOffset,
    textDecoration: 'none',
    '@media (max-width: 640px)': {
      padding: spacing.sm,
      fontSize: typography.small,
      flexDirection: 'column',
      gap: spacing.xs,
    },
    '@media (max-width: 360px)': {paddingInline: spacing.xs},
  },
  icon: {flexShrink: 0},
  status: {
    display: 'flex',
    alignItems: 'center',
    gap: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.lg,
    justifyContent: 'center',
    fontSize: 12,
    color: colors.textMuted,
    overflowWrap: 'anywhere',
    '@media (max-width: 900px)': {
      gridColumn: 2,
      gridRow: 1,
      justifyContent: 'end',
      borderTopWidth: 0,
      paddingTop: 0,
    },
    '@media (max-width: 480px)': {gridColumn: 1, gridRow: 2, justifyContent: 'start'},
  },
  workspace: {
    display: 'flex',
    flexDirection: 'column',
    minWidth: 0,
    paddingBlock: 30,
    paddingInline: 'clamp(24px, 3.3vw, 64px)',
    '@media (max-width: 700px)': {padding: spacing.lg},
    backgroundColor: colors.workspace,
  },
  content: {width: '100%', maxWidth: 1440, marginInline: 'auto'},
});
