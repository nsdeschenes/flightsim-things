import {NavigationMenu} from '@base-ui/react/navigation-menu';
import * as stylex from '@stylexjs/stylex';
import {useQuery} from '@tanstack/react-query';
import {createRootRouteWithContext, Link, Outlet} from '@tanstack/react-router';
import {Plane} from 'lucide-react';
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
  {to: '/', label: 'Library'},
  {to: '/scenery', label: 'Scenery'},
  {to: '/flights', label: 'Flights'},
  {to: '/settings', label: 'Settings'},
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
      <header {...stylex.props(styles.header)}>
        <div {...stylex.props(styles.brand)}>
          <Plane size={30} strokeWidth={2.4} aria-hidden />
          <h1 {...stylex.props(styles.heading)}>Flightsim Things</h1>
        </div>
        <NavigationMenu.Root
          aria-label="Main navigation"
          {...stylex.props(styles.navigation)}
        >
          <NavigationMenu.List {...stylex.props(styles.navigationList)}>
            {pages.map(({to, label}) => (
              <NavigationMenu.Item key={to}>
                <NavigationMenu.Link
                  {...stylex.props(styles.navigationLink)}
                  render={<Link to={to} activeOptions={{exact: to === '/'}} />}
                >
                  {label}
                </NavigationMenu.Link>
              </NavigationMenu.Item>
            ))}
          </NavigationMenu.List>
        </NavigationMenu.Root>
        <p role="status" {...stylex.props(styles.status)}>
          {status}
        </p>
      </header>
      <EnrichmentNotices />
      <main {...stylex.props(styles.workspace)}>
        <div {...stylex.props(styles.content)}>
          <Outlet />
        </div>
      </main>
    </div>
  );
}

const styles = stylex.create({
  page: {minHeight: '100vh', color: colors.text, backgroundColor: colors.workspace},
  header: {
    display: 'grid',
    gridTemplateColumns: '1fr auto 1fr',
    alignItems: 'center',
    gap: spacing.sm,
    paddingInline: spacing.xl,
    paddingBlock: spacing.sm,
    minHeight: 61,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    '@media (max-width: 820px)': {
      gridTemplateColumns: 'auto 1fr',
      paddingInline: spacing.md,
    },
    '@media (max-width: 420px)': {gridTemplateColumns: '1fr'},
  },
  brand: {display: 'flex', alignItems: 'center', gap: spacing.md, color: colors.primary},
  heading: {fontSize: typography.title, fontWeight: 780, color: colors.text},
  navigation: {'@media (max-width: 820px)': {gridColumn: '1 / -1', gridRow: 2}},
  navigationList: {
    display: 'flex',
    gap: spacing.sm,
    justifyContent: 'center',
    '@media (max-width: 420px)': {gap: 0, justifyContent: 'space-between'},
  },
  navigationLink: {
    display: 'block',
    paddingBlock: 7,
    paddingInline: spacing.md,
    borderRadius: radii.control,
    fontWeight: typography.bold,
    '@media (max-width: 420px)': {paddingInline: 6, fontSize: typography.small},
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
  },
  status: {
    textAlign: 'right',
    color: colors.textMuted,
    fontSize: typography.small,
    '@media (max-width: 420px)': {textAlign: 'left'},
  },
  workspace: {
    paddingBlock: 18,
    paddingInline: spacing.xl,
    '@media (max-width: 700px)': {padding: spacing.md},
  },
  content: {maxWidth: 1440, marginInline: 'auto'},
});
